import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { gradientTable } from "../lib/studioDsp";
import { STRIP_ROWS } from "../lib/chatStrip";

const W = 10;
let table: Uint8Array | null = null;

/** A moment in the room's time (unix seconds), in UTC: the archive is kept in UTC. */
export const stampOf = (sec: number): string => new Date(sec * 1000).toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "UTC", timeZoneName: "short" });

/** The first index whose moment is at or after `sec` (the list is in time order). */
function indexAt(times: number[], sec: number): number {
  let lo = 0, hi = times.length;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (times[mid] < sec) lo = mid + 1; else hi = mid; }
  return lo;
}

/**
 * The room's time, as the scrollbar beside the messages. It paints where the talk is, the lit part is what is on screen, and the moment
 * under the pointer is shown as its date and time. Letting go (or a click) opens the messages at that moment. One stop per message.
 */
export function ChatStrip({ times, from, to, onJump }: { times: number[]; from: number | null; to: number | null; onJump: (sec: number) => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const [hover, setHover] = useState<{ y: number; idx: number } | null>(null);
  const drag = useRef(false);
  const n = times.length;

  useEffect(() => {
    const cv = canvas.current;
    if (!cv || n === 0) return;
    // how many messages fall in each row of the strip: the busier the row, the brighter
    const counts = new Uint16Array(STRIP_ROWS);
    for (let i = 0; i < n; i++) counts[Math.min(STRIP_ROWS - 1, Math.floor((i / n) * STRIP_ROWS))]++;
    const peak = Math.max(1, ...counts);
    table ??= gradientTable();
    const ctx = cv.getContext("2d");
    if (!ctx) return;
    const img = ctx.createImageData(W, STRIP_ROWS), d = img.data;
    for (let y = 0; y < STRIP_ROWS; y++) {
      const v = Math.min(255, Math.round((counts[y] / peak) * 255)) * 3;
      for (let x = 0; x < W; x++) {
        const o = (y * W + x) * 4;
        if (counts[y] === 0) { d[o] = 20; d[o + 1] = 24; d[o + 2] = 40; d[o + 3] = 255; }
        else { d[o] = table[v]; d[o + 1] = table[v + 1]; d[o + 2] = table[v + 2]; d[o + 3] = 255; }
      }
    }
    ctx.putImageData(img, 0, 0);
  }, [times, n]);

  const at = (e: ReactPointerEvent) => {
    const box = wrap.current;
    if (!box || n === 0) return null;
    const r = box.getBoundingClientRect();
    const f = Math.max(0, Math.min(1, (e.clientY - r.top) / r.height));
    return { y: e.clientY - r.top, idx: Math.min(n - 1, Math.round(f * (n - 1))) };
  };

  if (n < 2) return null;
  const lo = from === null ? 0 : indexAt(times, from);
  const hi = to === null ? n - 1 : Math.min(n - 1, indexAt(times, to));
  const shown = hover ? stampOf(times[hover.idx]) : null;
  return (
    <div className="chat-strip" ref={wrap} data-testid="chat-strip" role="slider" aria-orientation="vertical" aria-label="Go to a moment in this room"
      aria-valuemin={times[0]} aria-valuemax={times[n - 1]} aria-valuenow={times[hover?.idx ?? hi]} aria-valuetext={shown ?? stampOf(times[hi])}
      onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); drag.current = true; setHover(at(e)); }}
      onPointerMove={(e) => { const h = at(e); if (h) setHover(h); }}
      onPointerUp={(e) => { const h = at(e); drag.current = false; if (h) { onJump(times[h.idx]); } }}
      onPointerCancel={() => { drag.current = false; setHover(null); }}
      onPointerLeave={() => { if (!drag.current) setHover(null); }}>
      <canvas ref={canvas} width={W} height={STRIP_ROWS} aria-hidden="true" />
      <div className="chat-strip-view" aria-hidden="true" style={{ top: `${(lo / n) * 100}%`, height: `${Math.max(0.6, ((hi - lo + 1) / n) * 100)}%` }} />
      {hover && <div className="chat-strip-tip" style={{ top: hover.y }} data-testid="strip-tip" aria-hidden="true">{shown}</div>}
    </div>
  );
}
