import { useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";

/** Index wrapped into 0..n-1 (so -1 is the last one). */
export const wrapIndex = (i: number, n: number): number => (n <= 0 ? 0 : ((i % n) + n) % n);

/**
 * How far item i is from the selected one, going the shorter way round the ring. The range is [-floor(n/2), ceil(n/2)-1], so every item gets
 * exactly one distance, even when n is even.
 */
export function ringDistance(i: number, selected: number, n: number): number {
  const half = Math.floor(n / 2);
  return wrapIndex(i - selected + half, n) - half;
}

interface CyclicStripProps {
  count: number;
  index: number; // the selected item
  onIndex: (i: number) => void;
  pitch: number; // px from one item's centre to the next
  visible: number; // how many items fit on screen; with fewer than this, the strip is a plain row and never slides
  label: (i: number) => string;
  renderItem: (i: number, on: boolean) => ReactNode;
  testId?: string;
  className?: string;
  axis?: "x" | "y"; // y: the ring runs down the page (a column), x: along it (a row). Default x.
  chosen?: number; // the item marked as on (chosen); defaults to index. Lets the centred item differ from the chosen one (-1 = none).
  ring?: boolean; // always a ring, even when everything fits (so the centred item is the middle one)
}

/**
 * A row that slides and wraps round like the Featured articles strip: the last item sits next to the first. Drag it, flick it, click an item
 * or use the arrow keys. A short row (everything fits) is laid out in order and does not move, unless it is asked to be a ring.
 */
export function CyclicStrip({ count, index, onIndex, pitch, visible, label, renderItem, testId, className, axis = "x", chosen, ring = false }: CyclicStripProps) {
  const vertical = axis === "y";
  const current = chosen ?? index; // the marked item
  const along = (e: { clientX: number; clientY: number }) => (vertical ? e.clientY : e.clientX);
  const drag = useRef<{ x: number; moved: boolean; id: number } | null>(null);
  const justDragged = useRef(false);
  const [dx, setDx] = useState(0); // px dragged so far (0 when at rest)
  const cyclic = ring || count > visible;
  const frac = dx / Math.max(1, pitch); // how many items the drag has moved the ring by
  const reach = Math.ceil(visible / 2) + 2; // items further than this from the middle are never drawn

  function down(e: PointerEvent<HTMLDivElement>) {
    if (!cyclic || (e.pointerType === "mouse" && e.button !== 0)) return;
    drag.current = { x: along(e), moved: false, id: e.pointerId };
  }
  function move(e: PointerEvent<HTMLDivElement>) {
    const d = drag.current;
    if (!d) return;
    const delta = along(e) - d.x;
    if (!d.moved && Math.abs(delta) > 6) {
      d.moved = true;
      try { e.currentTarget.setPointerCapture(d.id); } catch { /* fine without capture */ }
    }
    if (d.moved) setDx(delta);
  }
  function up() {
    const d = drag.current;
    drag.current = null;
    if (!d || !d.moved) return;
    const steps = Math.round(-dx / Math.max(1, pitch)); // dragging to the left (or up, on a column) brings the next item in
    setDx(0);
    justDragged.current = true; // the click that ends a drag is not a choice
    window.setTimeout(() => { justDragged.current = false; }, 0);
    if (steps !== 0) onIndex(wrapIndex(index + steps, count));
  }
  function keys(e: KeyboardEvent<HTMLDivElement>) {
    const next = vertical ? "ArrowDown" : "ArrowRight";
    const prev = vertical ? "ArrowUp" : "ArrowLeft";
    if (e.key !== next && e.key !== prev) return;
    e.preventDefault();
    onIndex(wrapIndex(index + (e.key === next ? 1 : -1), count));
  }
  function click(i: number) {
    if (justDragged.current) return;
    if (i !== current) onIndex(i);
  }

  const items: ReactNode[] = [];
  for (let i = 0; i < count; i++) {
    const on = i === current;
    if (!cyclic) {
      items.push(<button key={i} type="button" className={`cs-item${on ? " on" : ""}${i === index ? " mid" : ""}`} aria-current={on ? "true" : undefined} aria-label={label(i)} onClick={() => click(i)} data-testid={testId ? `${testId}-item` : undefined}><span className="cs-in">{renderItem(i, on)}</span></button>);
      continue;
    }
    const d = ringDistance(i, index, count);
    if (Math.abs(d) > reach) continue;
    const at = d + frac; // the items follow the finger: dragging right moves them right
    items.push(
      <button key={i} type="button" className={`cs-item${on ? " on" : ""}${i === index ? " mid" : ""}`} style={{ transform: vertical ? `translate(-50%, calc(-50% + ${at.toFixed(3)} * var(--cs-pitch)))` : `translate(calc(-50% + ${at.toFixed(3)} * var(--cs-pitch)), -50%)` }} aria-current={on ? "true" : undefined} aria-label={label(i)} onClick={() => click(i)} data-testid={testId ? `${testId}-item` : undefined} tabIndex={on ? 0 : -1}>
        <span className="cs-in">{renderItem(i, on)}</span>
      </button>,
    );
  }

  return (
    <div
      className={`cs${cyclic ? " cs-ring" : vertical ? " cs-col" : " cs-row"}${vertical ? " cs-v" : ""}${dx ? " cs-drag" : ""}${className ? ` ${className}` : ""}`}
      style={{ ["--cs-pitch" as string]: `${pitch}px` }}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
      onKeyDown={keys}
      role="group"
      aria-roledescription={cyclic ? "carousel" : undefined}
      aria-label={testId ? undefined : "Choices"}
      data-testid={testId}
    >
      {items}
    </div>
  );
}
