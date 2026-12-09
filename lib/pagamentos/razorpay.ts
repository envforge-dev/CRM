import { z } from "zod";
import { env } from "@/lib/env";

const endpoint = "https://api.razorpay.com/v1/payment_links";
const linkId = z.string().regex(/^plink_[a-zA-Z0-9]{1,100}$/);
const paymentId = z.string().regex(/^pay_[a-zA-Z0-9]{1,100}$/);
const amount = z.number().int().positive();
const url = z.url().refine((value) => {
  if (!URL.canParse(value)) return false;
  const parsed = new URL(value);
  return parsed.protocol === "https:" && !parsed.username && !parsed.password &&
    (parsed.hostname === "rzp.io" || parsed.hostname === "rzp.link" || parsed.hostname === "razorpay.com");
});

const linkSchema = z.object({
  id: linkId,
  amount,
  currency: z.literal("INR"),
  reference_id: z.uuid(),
  short_url: url,
  status: z.enum(["created", "paid"]),
});
type Link = z.infer<typeof linkSchema>;

export function configRazorpay() {
  const { RAZORPAY_ORGANIZATION_ID, RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET,
    RAZORPAY_WEBHOOK_SECRET, RAZORPAY_ACCOUNT_ID } = env;
  if (!RAZORPAY_ORGANIZATION_ID || !RAZORPAY_KEY_ID || !RAZORPAY_KEY_SECRET ||
    !RAZORPAY_WEBHOOK_SECRET || !RAZORPAY_ACCOUNT_ID) return null;
  return {
    orgId: RAZORPAY_ORGANIZATION_ID,
    authorization: `Basic ${Buffer.from(`${RAZORPAY_KEY_ID}:${RAZORPAY_KEY_SECRET}`).toString("base64")}`,
    secret: RAZORPAY_WEBHOOK_SECRET,
    accountId: RAZORPAY_ACCOUNT_ID,
  };
}

type Config = NonNullable<ReturnType<typeof configRazorpay>>;

export async function criarOuRecuperarLinkRazorpay(config: Config, id: string, paise: number): Promise<Link | null> {
  const headers = { Authorization: config.authorization, "Content-Type": "application/json" };
  const buscar = async () => {
    const query = new URLSearchParams({ reference_id: id });
    const response = await fetch(`${endpoint}?${query}`, {
      headers, redirect: "error", cache: "no-store", signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) throw new Error("Razorpay link lookup failed.");
    const result = z.object({ payment_links: z.array(z.unknown()).nullable() }).parse(await response.json());
    return (result.payment_links ?? []).map((item) => linkSchema.safeParse(item))
      .find((item) => item.success && item.data.reference_id === id && item.data.amount === paise);
  };
  try {
    const existing = await buscar();
    if (existing?.success) return existing.data;
    const response = await fetch(endpoint, {
      method: "POST", headers, redirect: "error", signal: AbortSignal.timeout(8000),
      body: JSON.stringify({
        reference_id: id, amount: paise, currency: "INR", accept_partial: false,
        description: "Booking deposit", notify: { sms: false, email: false },
        reminder_enable: false,
      }),
    });
    if (response.ok) {
      const result = linkSchema.safeParse(await response.json());
      return result.success && result.data.reference_id === id && result.data.amount === paise ? result.data : null;
    }
    // The provider rejects a duplicate reference if an earlier attempt won the race.
    if (response.status !== 400 && response.status !== 409) return null;
    const recovered = await buscar();
    return recovered?.success ? recovered.data : null;
  } catch {
    return null;
  }
}

export const eventoRazorpaySchema = z.object({ event: z.string(), account_id: z.string() });
export const pagamentoRazorpaySchema = eventoRazorpaySchema.extend({
  event: z.literal("payment_link.paid"),
  payload: z.object({
    payment_link: z.object({ entity: z.object({
      reference_id: z.uuid(), id: linkId, status: z.literal("paid"),
      currency: z.literal("INR"), amount, amount_paid: amount, accept_partial: z.literal(false),
    }) }),
    payment: z.object({ entity: z.object({
      id: paymentId, status: z.literal("captured"), amount, currency: z.literal("INR"),
    }) }),
  }),
});
