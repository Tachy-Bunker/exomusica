/** Keep in step with backend/src/lib/creditRoles.ts. */
export const CREDIT_ROLES = ["composer", "lyrics", "vocals", "instrument", "field recording", "mixing", "mastering", "artwork"] as const;

/** A custom tag an admin types: letters, digits, spaces and . ' & - only, starting with a letter or digit, up to 24 characters. Keep in step with backend. */
export const CUSTOM_TAG_RE = /^[\p{L}\p{N}][\p{L}\p{N} .'&-]{0,23}$/u;

/** "name (mixing, vocals)": the default credit (no roles, or only composer) shows the name alone. */
export function creditLabel(name: string, roles: string[] | undefined): string {
  const shown = (roles ?? []).filter((r) => r !== "composer");
  return shown.length ? `${name} (${shown.join(", ")})` : name;
}
