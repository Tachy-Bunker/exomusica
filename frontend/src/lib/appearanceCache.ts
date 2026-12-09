import type { FontInfo } from "./useCustomFont";

/** The site's look as it was last applied on this device (its colours, text scale and font), so the next visit paints it at once. */
export function saveAppearance(vars: Record<string, string | null | undefined>, font: FontInfo | null | undefined): void {
  const kept: Record<string, string> = {};
  for (const [k, v] of Object.entries(vars)) if (v) kept[k] = v;
  try {
    localStorage.setItem("exomusica_appearance", JSON.stringify({ vars: kept, font: font ?? null }));
  } catch {
    // storage refused: the next visit waits for the settings, as a first visit does
  }
}
