import type { SupabaseClient } from "@supabase/supabase-js";
import type { NextRequest } from "next/server";
import { checkRateLimit } from "@/lib/ai/dispatcher/rate-limit";
import { lerCorpoComTeto } from "@/lib/api/corpo-com-teto";
import { fail, ok } from "@/lib/api/wrappers";
import { audit } from "@/lib/audit";
import { ipDoCliente } from "@/lib/http/ip-do-cliente";
import { confirmarPagamento } from "./confirmar";
import { COLUNAS_DO_RECEBIMENTO, registrarRecebimento, type Recebimento } from "./registrar";
import { assinaturaRazorpayValida } from "./razorpay-assinatura";
import { configRazorpay, criarOuRecuperarLinkRazorpay, eventoRazorpaySchema, pagamentoRazorpaySchema } from "./razorpay";
import { LIMITE_DO_CORPO } from "./vocabulario";

async function lerDeposito(admin: SupabaseClient, orgId: string, id: string) {
  const { data, error } = await admin.from("pagamento_recebimentos").select(COLUNAS_DO_RECEBIMENTO)
    .eq("organization_id", orgId).eq("id", id).eq("provedor", "razorpay").maybeSingle();
  return { receipt: data as unknown as Recebimento | null, error };
}

export async function criarDeposito(
  admin: SupabaseClient,
  input: { orgId: string; conversationId: string; id: string; paise: number; userId: string; requestId: string },
) {
  const { orgId, conversationId, id, paise, userId, requestId } = input;
  const config = configRazorpay();
  if (!config || config.orgId !== orgId) {
    return fail("unavailable", "Razorpay is not configured for this workspace.", 503, { requestId });
  }

  const initial = await lerDeposito(admin, orgId, id);
  if (initial.error) return fail("internal_error", "Could not load the deposit.", 500, { requestId });
  let receipt = initial.receipt;
  let created = false;
  if (!receipt) {
    const result = await registrarRecebimento(admin, {
      id, organizationId: orgId, conversationId, provedor: "razorpay", valorCents: paise, moeda: "INR",
    });
    created = result.ok;
    receipt = result.ok ? result.recebimento : (await lerDeposito(admin, orgId, id)).receipt;
    if (!receipt) return fail("internal_error", "Could not save the deposit.", 500, { requestId });
  }
  if (receipt.conversation_id !== conversationId || receipt.valor_cents !== paise || receipt.moeda !== "INR") {
    return fail("validation_failed", "This request key belongs to a different deposit.", 409, { requestId });
  }

  const link = await criarOuRecuperarLinkRazorpay(config, receipt.id, paise);
  if (!link) return fail("unavailable", "Could not get a payment link. Retry this deposit.", 503, { requestId });
  let linked = false;
  if (receipt.status === "pendente" && !receipt.external_id) {
    const { data, error } = await admin.from("pagamento_recebimentos").update({ external_id: link.id })
      .eq("id", receipt.id).eq("organization_id", orgId).eq("provedor", "razorpay")
      .eq("status", "pendente").is("external_id", null).select("id");
    if (error) return fail("internal_error", "Could not attach the payment link. Retry this deposit.", 500, { requestId });
    linked = Boolean(data?.length);
  }
  if (receipt.status === "pendente" && receipt.external_id && receipt.external_id !== link.id) {
    return fail("internal_error", "The payment link does not match the deposit.", 500, { requestId });
  }

  if (linked) await audit({
    action: "pagamento.link_registrado", actorUserId: userId, organizationId: orgId,
    resourceType: "pagamento_recebimento", resourceId: id, requestId,
    metadata: { provedor: "razorpay", valor_cents: paise, moeda: "INR" },
  });
  return ok({ payment_url: link.short_url, status: link.status, recebimento_id: receipt.id },
    { status: created ? 201 : 200, requestId, headers: { "Cache-Control": "no-store" } });
}

export async function receberDepositoRazorpay(admin: SupabaseClient, req: NextRequest, requestId: string) {
  const config = configRazorpay();
  if (!config) return fail("not_found", "Not found", 404, { requestId });
  const request = await lerCorpoComTeto(req, LIMITE_DO_CORPO, { requestId, acimaDoTeto: "Webhook body too large." });
  if (!request.ok) return request.response;
  const bytes = new Uint8Array(await request.corpo.arrayBuffer());
  if (!assinaturaRazorpayValida(bytes, req.headers.get("X-Razorpay-Signature"), config.secret)) {
    const ip = ipDoCliente(req.headers) ?? "unknown";
    const rate = await checkRateLimit(`razorpay-webhook-rejected:${ip}`, 120, 60);
    return rate.allowed
      ? fail("forbidden", "Invalid webhook signature.", 403, { requestId })
      : fail("rate_limited", "Too many rejected webhooks.", 429, { requestId });
  }
  let raw: unknown;
  try {
    raw = JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return fail("validation_failed", "Invalid webhook body.", 400, { requestId });
  }
  const event = eventoRazorpaySchema.safeParse(raw);
  if (!event.success) return fail("validation_failed", "Invalid webhook event.", 400, { requestId });
  if (event.data.account_id !== config.accountId || event.data.event !== "payment_link.paid") {
    return ok({ ignored: true }, { requestId });
  }
  const paid = pagamentoRazorpaySchema.safeParse(raw);
  if (!paid.success) return fail("validation_failed", "Invalid paid event.", 422, { requestId });
  const link = paid.data.payload.payment_link.entity;
  const payment = paid.data.payload.payment.entity;
  if (link.amount !== link.amount_paid || link.amount !== payment.amount) return ok({ ignored: true }, { requestId });

  const { receipt, error } = await lerDeposito(admin, config.orgId, link.reference_id);
  if (error) return fail("internal_error", "Could not load the payment receipt.", 500, { requestId });
  if (!receipt || receipt.moeda !== "INR" || receipt.valor_cents !== link.amount) {
    return ok({ ignored: true }, { requestId });
  }
  if (receipt.status !== "pendente") return ok({ duplicate: true }, { requestId });
  if (!receipt.external_id) return fail("unavailable", "The payment link is still being recorded.", 503, { requestId });
  if (receipt.external_id !== link.id) return ok({ ignored: true }, { requestId });

  const result = await confirmarPagamento(admin, {
    recebimento: receipt, idNoProvedor: payment.id, valorAvisadoCents: payment.amount, quando: new Date(),
  });
  if (!result.ok) return fail(result.code, result.message, result.status, { requestId });
  if (result.efeito !== "pago") return ok({ result: result.efeito }, { requestId });
  await audit({
    action: "pagamento.confirmado", actorUserId: null, organizationId: config.orgId,
    resourceType: "pagamento_recebimento", resourceId: receipt.id, requestId,
    metadata: {
      provedor: "razorpay", moeda: "INR", valor_cents: payment.amount,
      negocio: result.movido.moveu ? "movido" : result.movido.motivo,
    },
  });
  return ok({ status: "paga", moved: result.movido.moveu }, { requestId });
}
