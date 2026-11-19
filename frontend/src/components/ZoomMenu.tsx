import { useEffect, useRef, useState } from "react";
import { ZOOM_MAX, ZOOM_MIN, ZOOM_STEP, usePageZoom } from "../lib/pageZoom";
import { useIsDesktop } from "../lib/useIsDesktop";

/** The magnifier in the faceplate: zooms the whole site the way Ctrl + and Ctrl - do in a browser. It is set for the device you are on and remembered on this device. */
export function ZoomMenu() {
  const isDesktop = useIsDesktop();
  const [open, setOpen] = useState(false);
  const zoom = usePageZoom((s) => (isDesktop ? s.desktop : s.mobile));
  const setPercent = usePageZoom((s) => s.setPercent);
  const percent = Math.round(zoom * 100);
  const wrap = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => { if (!wrap.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [open]);

  return (
    <span className="zoom-menu" ref={wrap}>
      <button type="button" className={`fp-btn${open ? " fp-on" : ""}`} onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-controls="zoom-pop" aria-label={`Zoom ${percent}%`} data-testid="fp-zoom">
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true" focusable="false"><circle cx="10.5" cy="10.5" r="6.5" /><path d="M15.5 15.5L21 21" /></svg>
        <span className="fp-btn-label">Zoom</span>
      </button>
      {open && (
        <div id="zoom-pop" role="dialog" aria-label="Zoom" className="zoom-pop" data-testid="zoom-pop">
          <div className="zoom-row">
            <button type="button" className="btn" onClick={() => setPercent(isDesktop, percent - ZOOM_STEP)} disabled={percent <= ZOOM_MIN} aria-label="Zoom out">−</button>
            <output className="zoom-pct" aria-live="polite">{percent}%</output>
            <button type="button" className="btn" onClick={() => setPercent(isDesktop, percent + ZOOM_STEP)} disabled={percent >= ZOOM_MAX} aria-label="Zoom in">+</button>
          </div>
          <input type="range" min={ZOOM_MIN} max={ZOOM_MAX} step={ZOOM_STEP} value={percent} onChange={(e) => setPercent(isDesktop, Number(e.target.value))} aria-label="Zoom level" className="zoom-slider" />
        </div>
      )}
    </span>
  );
}
