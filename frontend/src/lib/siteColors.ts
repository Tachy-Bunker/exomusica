// Admin colour overrides. One store, one writer path: every other module that touches
// these variables (skin, Season shift) calls applySiteColors() last, so the saved colours
// can no longer be wiped by a later reset. Precedence: a chosen skin owns the palette vars
// it sets (see SKIN_OWNED); everything else the admin set stays on top of Season shift.
const SKIN_OWNED = new Set(["--text", "--text-dim", "--accent-forum", "--accent-forum-dim"]);

let site: Record<string, string> = {};

/** Stores the admin's values (null/invalid = not set) and puts them on the page. */
export function setSiteColors(map: Record<string, string | null | undefined>): void {
  site = {};
  for (const [prop, v] of Object.entries(map)) if (v) site[prop] = v;
  applySiteColors();
}

/** Re-applies the stored overrides. Never removes a property: unset means the stylesheet or Season shift decides. */
export function applySiteColors(root: HTMLElement = document.documentElement): void {
  const skinned = !!root.dataset.skin;
  for (const [prop, v] of Object.entries(site)) {
    if (skinned && SKIN_OWNED.has(prop)) continue;
    root.style.setProperty(prop, v);
  }
}
