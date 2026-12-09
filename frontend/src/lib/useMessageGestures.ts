import { useCallback, useEffect, useRef } from "react";
import { stillHolding, swipeIntent } from "./gesture";
import { buzz } from "./haptics";

interface Opts {
  enabled: boolean;
  /** The finger stayed down: open the fan at this point of the screen. */
  onHold: (x: number, y: number) => void;
  /** While the fan is open and the finger is still down: how far it has moved from where it started. */
  onHoldMove: (dx: number, dy: number) => void;
  /** The finger lifted after a hold. */
  onHoldEnd: (dx: number, dy: number) => void;
  /** A clear swipe to the right. */
  onSwipeRight: () => void;
}
export const HOLD_MS = 450;
/** After a hold ends, the click the browser may send to whatever is under the finger is swallowed for this long. */
const SWALLOW_MS = 350;

/**
 * Touch gestures on one message: hold for the fan, swipe right to pocket what it links to. Mouse and pen are left alone (they have the menu).
 * Props to spread on the row.
 *
 * The press is followed on the window, not on the row: a finger that lifts after the row has been taken away (a fan that closed under it)
 * still ends the press, so the next press always works. A click that follows a hold is swallowed, so a release never picks what is under it.
 */
export function useMessageGestures(o: Opts) {
  const row = useRef<HTMLDivElement>(null);
  const st = useRef({ id: -1, x: 0, y: 0, held: false, swiping: false, timer: 0, swallow: false, swallowTimer: 0 });
  const opts = useRef(o); opts.current = o;
  const detach = useRef<(() => void) | null>(null);

  const reset = useCallback(() => {
    const s = st.current;
    window.clearTimeout(s.timer);
    s.id = -1; s.held = false; s.swiping = false;
    detach.current?.(); detach.current = null;
    const el = row.current;
    if (el) { el.style.transition = "transform .18s ease"; el.style.transform = ""; el.style.setProperty("--sw", "0"); }
  }, []);

  useEffect(() => () => {
    window.clearTimeout(st.current.timer);
    window.clearTimeout(st.current.swallowTimer);
    detach.current?.();
  }, []);

  return {
    ref: row,
    onPointerDown(e: React.PointerEvent) {
      if (!opts.current.enabled || e.pointerType !== "touch") return;
      if (st.current.id !== -1) reset(); // a press that never reported its end must not block the next one
      if ((e.target as Element).closest("a,button,input,textarea,audio,video,.voice-strip,pre,code")) return; // those keep their own touches
      const s = st.current;
      s.id = e.pointerId; s.x = e.clientX; s.y = e.clientY; s.held = false; s.swiping = false;
      const el = row.current; if (el) el.style.transition = "none";
      s.timer = window.setTimeout(() => { s.held = true; buzz("snap"); opts.current.onHold(s.x, s.y); }, HOLD_MS);

      const move = (ev: PointerEvent) => {
        const cur = st.current;
        if (ev.pointerId !== cur.id) return;
        const dx = ev.clientX - cur.x, dy = ev.clientY - cur.y;
        if (cur.held) { opts.current.onHoldMove(dx, dy); return; }
        if (!stillHolding(dx, dy, 12)) window.clearTimeout(cur.timer);
        if (!cur.swiping && dx > 14 && dx > Math.abs(dy) * 2) cur.swiping = true;
        if (cur.swiping) {
          const node = row.current; const d = Math.max(0, Math.min(dx, 110));
          if (node) { node.style.transform = `translateX(${d}px)`; node.style.setProperty("--sw", String(Math.min(1, d / 64))); }
        }
      };
      const up = (ev: PointerEvent) => {
        const cur = st.current;
        if (ev.pointerId !== cur.id) return;
        const dx = ev.clientX - cur.x, dy = ev.clientY - cur.y;
        const wasHeld = cur.held;
        if (wasHeld) opts.current.onHoldEnd(dx, dy);
        else if (cur.swiping && swipeIntent(dx, dy) === "right") { buzz("tick"); opts.current.onSwipeRight(); }
        if (wasHeld) {
          cur.swallow = true;
          window.clearTimeout(cur.swallowTimer);
          cur.swallowTimer = window.setTimeout(() => { cur.swallow = false; }, SWALLOW_MS);
        }
        reset();
      };
      const cancel = (ev: PointerEvent) => { if (ev.pointerId === st.current.id) reset(); };
      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", up);
      window.addEventListener("pointercancel", cancel);
      detach.current = () => {
        window.removeEventListener("pointermove", move);
        window.removeEventListener("pointerup", up);
        window.removeEventListener("pointercancel", cancel);
      };
    },
    /** The click after a hold is not a choice: it is swallowed here, before it reaches anything under the finger. */
    onClickCapture(e: React.MouseEvent) {
      if (!st.current.swallow) return;
      st.current.swallow = false;
      e.preventDefault();
      e.stopPropagation();
    },
    onContextMenu(e: React.MouseEvent) { if (st.current.held) e.preventDefault(); },
  };
}
