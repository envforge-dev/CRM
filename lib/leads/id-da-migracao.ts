import { createHash } from "node:crypto";

/** The existing primary key supplies the uniqueness guarantee across concurrent imports. */
export function idDaMigracao(orgId: string, origem: string, idExterno: string): string {
  const hash = createHash("sha256")
    .update(JSON.stringify(["crm-deal-import", orgId, origem.trim().toLowerCase(), idExterno.trim()]))
    .digest("hex");
  return `${hash.slice(0, 8)}-${hash.slice(8, 12)}-8${hash.slice(13, 16)}-8${hash.slice(17, 20)}-${hash.slice(20, 32)}`;
}
