/** What a person can be credited for on a track. An empty list means the plain, default credit: composer. */
export const CREDIT_ROLES = ["composer", "lyrics", "vocals", "instrument", "field recording", "mixing", "mastering", "artwork"] as const;
export type CreditRole = string;

/** A custom tag: letters, digits, spaces and . ' & - only, starting with a letter or digit, up to 24 characters. */
const CUSTOM_TAG = /^[\p{L}\p{N}][\p{L}\p{N} .'&-]{0,23}$/u;

/** The standard roles and any custom tag an admin types, trimmed, lower-cased, de-duplicated; at most 8 per person. */
export function cleanRoles(v: unknown): CreditRole[] {
  if (!Array.isArray(v)) return [];
  const out: CreditRole[] = [];
  for (const r of v) {
    if (typeof r !== "string") continue;
    const t = r.trim().replace(/\s+/g, " ").toLowerCase();
    if (!CUSTOM_TAG.test(t) || out.includes(t)) continue;
    out.push(t);
  }
  return out.slice(0, 8);
}

/** How often someone is credited in each role, most frequent first. A credit with no roles counts as composer. */
export function roleSummary(credits: { roles: string[] }[]): { role: string; count: number }[] {
  const m = new Map<string, number>();
  for (const c of credits) for (const r of c.roles.length ? c.roles : ["composer"]) m.set(r, (m.get(r) ?? 0) + 1);
  return [...m].map(([role, count]) => ({ role, count })).sort((a, b) => b.count - a.count || a.role.localeCompare(b.role));
}
