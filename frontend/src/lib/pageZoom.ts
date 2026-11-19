// The viewer's own zoom of the whole site, the way the browser's Ctrl + and Ctrl - work. Kept per device class: a phone and a laptop each have theirs.
// It is CSS zoom on the page root. Viewport units (vh, vw) are divided by the zoom (see --page-zoom in global.css), so full-height parts still
// fill the screen. Breakpoints stay where they are, so a high zoom runs out of room sooner than a browser's own zoom does.
import { create } from "zustand";

export const ZOOM_MIN = 80; // percent
export const ZOOM_MAX = 200;
export const ZOOM_STEP = 10;
const KEY = "exomusica_zoom_v2";

export interface PageZoom { desktop: number; mobile: number } // 1 = 100%

const clampPct = (p: number) => Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, Math.round(p / ZOOM_STEP) * ZOOM_STEP));
const fromStorage = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? clampPct(v * 100) / 100 : 1);

function load(): PageZoom {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "{}") as { desktop?: unknown; mobile?: unknown };
    return { desktop: fromStorage(v.desktop), mobile: fromStorage(v.mobile) };
  } catch {
    return { desktop: 1, mobile: 1 };
  }
}

function save(z: PageZoom): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(z));
  } catch {
    /* private window or blocked storage: the zoom lasts for this visit */
  }
}

export const usePageZoom = create<PageZoom & { setPercent: (desktop: boolean, percent: number) => void }>((set) => ({
  ...load(),
  setPercent: (desktop, percent) => set((s) => {
    const next: PageZoom = { desktop: s.desktop, mobile: s.mobile };
    if (desktop) next.desktop = clampPct(percent) / 100;
    else next.mobile = clampPct(percent) / 100;
    save(next);
    return next;
  }),
}));

/** Puts a zoom on the page: the root's CSS zoom, and the variable the viewport-unit rules divide by. */
export function paintPageZoom(z: number): void {
  const root = document.documentElement;
  root.style.zoom = String(z);
  root.style.setProperty("--page-zoom", String(z));
}
