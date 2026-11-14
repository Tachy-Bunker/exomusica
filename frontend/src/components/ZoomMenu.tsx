import { useEffect, useRef, useState } from "react";
import { useContentScaleStore } from "../lib/contentScaleStore";
import { saveZoom } from "../lib/zoomPref";
import { useIsDesktop } from "../lib/useIsDesktop";

const MIN = 100, MAX = 300, STEP = 10;
const clamp = (p: number) => Math.min(MAX, Math.max(MIN, Math.round(p / STEP) * STEP));

/** The magnifier in the faceplate: a slider and +/- for the text size of the pages, so a phone can zoom in to read. It sets the text scale for the device you are on and remembers it on this device. */
export function ZoomMenu() {
  const isDesktop = useIsDesktop();
  const [open, setOpen] = useState(false);
  const desktop = useContentScaleStore((s) => s.desktop);
  const mobile = useContentScaleStore((s) => s.mobile);
  const setScale = useContentScaleStore((s) => s.setScale);
  const percent = Math.round((isDesktop ? desktop : mobile) * 100);
  const wrap = useRef<HTMLSpanElement>(null);

  function apply(p: number) {
    const v = clamp(p) / 100;
    const d = isDesktop ? v : desktop;
    const m = isDesktop ? mobile : v;
    const root = document.documentElement.style;
    root.setProperty("--content-scale-desktop", String(d));
    root.setProperty("--content-scale-mobile", String(m));
    setScale(d, m);
    saveZoom({ desktop: d, mobile: m });
  }

  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => { if (!wrap.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [open]);

  return (
    <span className="zoom-menu" ref={wrap}>
      <button type="button" className={`fp-btn${open ? " fp-on" : ""}`} onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-controls="zoom-pop" aria-label={`Text zoom ${percent}%`} data-testid="fp-zoom">
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true" focusable="false"><circle cx="10.5" cy="10.5" r="6.5" /><path d="M15.5 15.5L21 21" /></svg>
        <span className="fp-btn-label">Zoom</span>
      </button>
      {open && (
        <div id="zoom-pop" role="dialog" aria-label="Text zoom" className="zoom-pop" data-testid="zoom-pop">
          <div className="zoom-row">
            <button type="button" className="btn" onClick={() => apply(percent - STEP)} disabled={percent <= MIN} aria-label="Zoom out">−</button>
            <output className="zoom-pct" aria-live="polite">{percent}%</output>
            <button type="button" className="btn" onClick={() => apply(percent + STEP)} disabled={percent >= MAX} aria-label="Zoom in">+</button>
          </div>
          <input type="range" min={MIN} max={MAX} step={STEP} value={percent} onChange={(e) => apply(Number(e.target.value))} aria-label="Zoom level" className="zoom-slider" />
        </div>
      )}
    </span>
  );
}
