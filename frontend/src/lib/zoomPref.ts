// The viewer's own text zoom (the magnifier in the faceplate), per device class: a phone and a laptop each keep theirs.
// No saved zoom means the site setting applies. Broken or blocked storage just means the zoom lasts for this visit.
const KEY = "exomusica_zoom_v1";
export interface ZoomPref { desktop?: number; mobile?: number }
const ok = (n: unknown): n is number => typeof n === "number" && n >= 1 && n <= 3;

export function loadZoom(): ZoomPref {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return {};
    const v = JSON.parse(raw) as ZoomPref;
    return { desktop: ok(v.desktop) ? v.desktop : undefined, mobile: ok(v.mobile) ? v.mobile : undefined };
  } catch {
    return {};
  }
}

export function saveZoom(z: ZoomPref): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(z));
  } catch {
    /* private window or blocked storage: the zoom lasts for this visit */
  }
}
