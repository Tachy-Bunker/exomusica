/**
 * The Observatory's field in one place: its size, zoom and pan. Zoom scales the field around its centre. The pan is the field centre's
 * offset from the middle of the view, in px at 100%. Pure, so the drag, the keys, the zoom buttons, the wheel and the minimap agree.
 */
export const FIELD_W = 1800;
export const FIELD_H = 1200;
export const ZOOM_MIN = 0.5;
export const ZOOM_MAX = 2;
export const ZOOM_STEP = 1.25;

export interface Pt { x: number; y: number }

export const clampZoom = (z: number): number => Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, z));

/** The pan may bring any edge of the field to the middle of the view at this zoom, and no further. */
export function clampPan(p: Pt, zoom: number): Pt {
  const lx = (FIELD_W / 2) * zoom, ly = (FIELD_H / 2) * zoom;
  return { x: Math.max(-lx, Math.min(lx, p.x)), y: Math.max(-ly, Math.min(ly, p.y)) };
}

/** The pan that puts field point p in the middle of the view at this zoom. */
export function panToward(p: Pt, zoom: number): Pt {
  return clampPan({ x: -(p.x - FIELD_W / 2) * zoom, y: -(p.y - FIELD_H / 2) * zoom }, zoom);
}

/** Keeps the same field point in the middle of the view when the zoom changes. */
export function rescalePan(pan: Pt, from: number, to: number): Pt {
  return clampPan({ x: (pan.x * to) / from, y: (pan.y * to) / from }, to);
}

/** The part of the field the view shows, in field units (for the minimap). */
export function visibleOf(pan: Pt, zoom: number, viewW: number, viewH: number): { x: number; y: number; w: number; h: number } {
  return { x: FIELD_W / 2 - (viewW / 2 + pan.x) / zoom, y: FIELD_H / 2 - (viewH / 2 + pan.y) / zoom, w: viewW / zoom, h: viewH / zoom };
}
