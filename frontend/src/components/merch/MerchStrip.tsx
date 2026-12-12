import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { stepToward } from "../../lib/branchGrid";
import { IDLE_MS, RESUME_MS, cardLook, clampCamera, settleIndex, shouldAutoplay, stepIndex } from "../../lib/featured";

/** What a slide shows: its key, the page it opens, its picture, its name, and a caption (the price, or what it is). */
export interface ShelfItem { key: string; name: string; href: string; image: string | null; caption: string; featured?: boolean; soldOut?: boolean }

const GAP = 14; // px between items (also in the CSS)
const reduced = () => typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

/**
 * Every item of the shop in one row that slides (a column when `vertical`), with the motion of the homepage's Featured articles: a drag or a
 * flick glides it, the arrow keys step it, and when nobody is touching it, it moves on by itself. The chosen item is full size; the rest sink away.
 */
export function MerchStrip({ items, vertical = false, value, onChange, label = "All items" }: { items: ShelfItem[]; vertical?: boolean; value?: number; onChange?: (i: number) => void; label?: string }) {
  const n = items.length;
  const [own, setOwn] = useState(0);
  const sel = value ?? own; // a parent that gives `value` decides the choice itself
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const [inView, setInView] = useState(true);
  const [hovering, setHovering] = useState(false);
  const [bump, setBump] = useState(0);
  const lastTouch = useRef(-1e9);
  const resumeTimer = useRef<number | undefined>(undefined);
  const rootRef = useRef<HTMLElement>(null);
  const stripRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const cardRefs = useRef<(HTMLAnchorElement | null)[]>([]);
  const cam = useRef({ x: 0, target: 0, raf: 0, last: 0, pitch: 200, size: 200, dragging: false, moved: false, startX: 0, startCam: 0, vel: 0, lastX: 0, lastT: 0 });
  const selRef = useRef(0);
  const along = (e: { clientX: number; clientY: number }) => (vertical ? e.clientY : e.clientX);

  // ---- choosing an item (by hand, by drag, or by the idle timer)
  const choose = useCallback((i: number) => {
    if (i === selRef.current) return;
    selRef.current = i;
    setOwn(i);
    onChangeRef.current?.(i);
  }, []);
  useEffect(() => { selRef.current = sel; }, [sel]); // a choice from the parent moves the camera too
  const touched = useCallback(() => {
    lastTouch.current = performance.now();
    window.clearTimeout(resumeTimer.current);
    resumeTimer.current = window.setTimeout(() => setBump((b) => b + 1), RESUME_MS + 50);
    setBump((b) => b + 1); // cancels the timer that was about to move on
  }, []);
  useEffect(() => () => window.clearTimeout(resumeTimer.current), []);

  // ---- idle: move on by itself, but not off-screen, in a hidden tab, under the pointer, or right after someone used it
  useEffect(() => {
    const ok = shouldAutoplay({ count: n, reducedMotion: reduced(), hidden: document.hidden, inView, sinceTouchMs: performance.now() - lastTouch.current, hovering });
    if (!ok) return;
    const id = window.setTimeout(() => choose(stepIndex(sel, n)), IDLE_MS);
    return () => window.clearTimeout(id);
  }, [sel, n, inView, hovering, bump, choose]);
  useEffect(() => {
    const on = () => setBump((b) => b + 1);
    document.addEventListener("visibilitychange", on);
    return () => document.removeEventListener("visibilitychange", on);
  }, []);
  useEffect(() => {
    const el = rootRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(([e]) => setInView(e.isIntersecting), { threshold: 0.2 });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  // ---- the row: one camera, moved by exponential approach; each item's size and fade follow its distance from the middle
  const paint = useCallback(() => {
    const c = cam.current;
    if (trackRef.current) {
      trackRef.current.style.transform = vertical
        ? `translate3d(0,${((stripRef.current?.clientHeight ?? 0) - c.size) / 2 - c.x}px,0)` // a column: the chosen card sits in the middle
        : `translate3d(${-c.x}px,0,0)`;
    }
    cardRefs.current.forEach((el, i) => {
      if (!el) return;
      const look = cardLook((i * c.pitch - c.x) / c.pitch);
      el.style.transform = `scale(${look.scale.toFixed(3)})`;
      el.style.opacity = look.opacity.toFixed(3);
    });
  }, [vertical]);
  const run = useCallback(() => {
    const c = cam.current;
    if (c.raf || c.dragging) return;
    c.last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - c.last) / 1000);
      c.last = now;
      c.x = stepToward(c.x, c.target, dt, 7);
      paint();
      c.raf = c.dragging || c.x === c.target ? 0 : requestAnimationFrame(tick);
    };
    c.raf = requestAnimationFrame(tick);
  }, [paint]);
  const measure = useCallback(() => {
    const first = cardRefs.current[0];
    if (!first) return;
    cam.current.size = vertical ? first.offsetHeight : first.offsetWidth;
    cam.current.pitch = cam.current.size + GAP;
    cam.current.x = cam.current.target = selRef.current * cam.current.pitch; // a new size: jump rather than travel
    paint();
  }, [paint, vertical]);
  useLayoutEffect(() => { measure(); }, [n, measure]);
  useEffect(() => {
    const el = stripRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => measure());
    ro.observe(el);
    return () => ro.disconnect();
  }, [measure]);
  useEffect(() => { // a new choice: the camera travels to its item
    const c = cam.current;
    c.target = sel * c.pitch;
    if (reduced()) { c.x = c.target; paint(); } else run();
  }, [sel, run, paint]);
  useEffect(() => () => { if (cam.current.raf) cancelAnimationFrame(cam.current.raf); }, []);

  // ---- hands: drag or flick the row (a short press is a click on an item)
  function down(e: React.PointerEvent) {
    const c = cam.current;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    c.dragging = false; c.moved = false; c.startX = along(e); c.startCam = c.x; c.vel = 0; c.lastX = along(e); c.lastT = performance.now();
    (e.currentTarget as HTMLElement).dataset.down = "1";
  }
  function move(e: React.PointerEvent) {
    const el = e.currentTarget as HTMLElement;
    const c = cam.current;
    if (el.dataset.down !== "1") return;
    const d = along(e) - c.startX;
    if (!c.moved && Math.abs(d) > 6) { c.moved = true; c.dragging = true; if (c.raf) { cancelAnimationFrame(c.raf); c.raf = 0; } try { el.setPointerCapture(e.pointerId); } catch { /* fine without capture */ } touched(); }
    if (!c.moved) return;
    const t = performance.now();
    const v = ((c.lastX - along(e)) / Math.max(1, t - c.lastT)) * 1000; // camera px/s (the camera moves against the pointer)
    c.vel = c.vel * 0.6 + v * 0.4;
    c.lastX = along(e); c.lastT = t;
    c.x = clampCamera(c.startCam - d, c.pitch, n);
    paint();
  }
  function up(e: React.PointerEvent) {
    const el = e.currentTarget as HTMLElement;
    const c = cam.current;
    delete el.dataset.down;
    if (!c.moved) return;
    c.dragging = false;
    try { el.releasePointerCapture(e.pointerId); } catch { /* not captured */ }
    const idx = settleIndex(c.x, c.vel, c.pitch, n);
    if (idx !== selRef.current) choose(idx); else { c.target = selRef.current * c.pitch; run(); }
    window.setTimeout(() => { c.moved = false; }, 0); // the click that ends a drag is not a choice
  }
  function itemClick(e: React.MouseEvent, i: number) {
    if (cam.current.moved) { e.preventDefault(); return; }
    touched();
    if (i !== selRef.current) { e.preventDefault(); choose(i); } // the chosen item's link opens it
  }
  function key(e: React.KeyboardEvent) {
    const step = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    touched();
    const j = stepIndex(selRef.current, n, step);
    choose(j);
    cardRefs.current[j]?.focus();
  }

  return (
    <section ref={rootRef} className={`merch-shelf${vertical ? " merch-shelf-v" : ""}`} aria-roledescription="carousel" aria-label={label} onPointerEnter={(e) => { if (e.pointerType === "mouse") setHovering(true); }} onPointerLeave={() => setHovering(false)} onFocus={() => touched()}>
      <div ref={stripRef} className={`merch-strip${vertical ? " merch-strip-v" : ""}`} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onKeyDown={key} role="group" aria-label="Drag, flick or use the arrow keys to slide through the items" data-testid="merch-strip">
        <div ref={trackRef} className={`merch-track${vertical ? " merch-track-v" : ""}`}>
          {items.map((it, i) => (
            <Link
              key={it.key}
              to={it.href}
              ref={(el) => { cardRefs.current[i] = el; }}
              className={`merch-slide${i === sel ? " on" : ""}`}
              aria-current={i === sel ? "true" : undefined}
              aria-label={`${it.name}, ${it.caption}${it.soldOut ? ", sold out" : ""}`}
              onClick={(e) => itemClick(e, i)}
              draggable={false}
              style={{ ["--d" as string]: `${-((i * 1.7) % 5).toFixed(2)}s` }}
              data-testid="merch-slide"
            >
              <span className="merch-slide-in">
                {it.image ? <img src={it.image} alt="" loading="lazy" decoding="async" draggable={false} /> : <span className="merch-card-blank" aria-hidden="true">{it.name.slice(0, 1)}</span>}
                {it.featured && <span className="merch-badge">Featured</span>}
                {it.soldOut && <span className="merch-badge merch-badge-out">Sold out</span>}
                <span className="merch-slide-text"><b>{it.name}</b><span>{it.caption}</span></span>
              </span>
            </Link>
          ))}
        </div>
      </div>
    </section>
  );
}
