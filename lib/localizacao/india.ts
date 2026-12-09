export const INDIA = {
  country: "IN",
  currency: "INR",
  locale: "en",
  timeZone: "Asia/Kolkata",
} as const;

/** Preserve an explicit international prefix and accept Indian national numbers. */
export function normalizarTelefoneIndiano(valor: string): string | null {
  const limpo = valor.trim().replace(/[\s().-]/g, "").replace(/^00/, "+");
  if (limpo.startsWith("+")) {
    if (limpo.startsWith("+91") && !/^\+91[1-9]\d{9}$/.test(limpo)) return null;
    return /^\+[1-9]\d{7,14}$/.test(limpo) ? limpo : null;
  }
  const nacional = limpo.replace(/^(?:0|91)(?=[1-9]\d{9}$)/, "");
  return /^[1-9]\d{9}$/.test(nacional) ? `+91${nacional}` : null;
}

export function pinIndianoValido(valor: string): boolean {
  return /^[1-9]\d{5}$/.test(valor);
}
