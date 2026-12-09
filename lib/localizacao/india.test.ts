import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { idDaMigracao } from "@/lib/leads/id-da-migracao";
import { formatCents, parseReaisToCents } from "@/lib/money";
import { assinaturaRazorpayValida } from "@/lib/pagamentos/razorpay-assinatura";
import { INDIA, normalizarTelefoneIndiano, pinIndianoValido } from "./india";

describe("India CRM", () => {
  it("normalizes Indian numbers and preserves explicit foreign country codes", () => {
    expect(normalizarTelefoneIndiano("098765 43210")).toBe("+919876543210");
    expect(normalizarTelefoneIndiano("91 98765 43210")).toBe("+919876543210");
    expect(normalizarTelefoneIndiano("0044 20 7946 0958")).toBe("+442079460958");
    expect(normalizarTelefoneIndiano("+91 98765")).toBeNull();
    expect(normalizarTelefoneIndiano("98765 43210 x123")).toBeNull();
    expect(pinIndianoValido("560001")).toBe(true);
    expect(pinIndianoValido("056000")).toBe(false);
  });

  it("formats and reads amounts in lakhs and paise", () => {
    expect(formatCents(12345678, INDIA.currency)).toBe("₹1,23,456.78");
    expect(parseReaisToCents("1,23,456.78", INDIA.currency)).toBe(12345678);
  });

  it("deduplicates source records within the organization and origin", () => {
    const id = idDaMigracao("one", "Zoho", "103");
    expect(idDaMigracao("one", " zoho ", "103")).toBe(id);
    expect(idDaMigracao("two", "zoho", "103")).not.toBe(id);
    expect(idDaMigracao("one", "hubspot", "103")).not.toBe(id);
  });

  it("verifies the raw webhook body and rejects altered bytes", () => {
    const body = Buffer.from('{"event":"payment_link.paid"}\n');
    const secret = "example-test-secret";
    const signature = createHmac("sha256", secret).update(body).digest("hex");
    expect(assinaturaRazorpayValida(body, signature, secret)).toBe(true);
    expect(assinaturaRazorpayValida(body.subarray(0, -1), signature, secret)).toBe(false);
    expect(assinaturaRazorpayValida(body, "invalid", secret)).toBe(false);
  });
});
