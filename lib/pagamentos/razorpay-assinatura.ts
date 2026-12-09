import { createHmac, timingSafeEqual } from "node:crypto";

export function assinaturaRazorpayValida(
  corpo: Uint8Array,
  assinatura: string | null,
  segredo: string,
): boolean {
  if (!segredo || !assinatura || !/^[a-f\d]{64}$/i.test(assinatura)) return false;
  const esperada = createHmac("sha256", segredo).update(corpo).digest();
  return timingSafeEqual(esperada, Buffer.from(assinatura, "hex"));
}
