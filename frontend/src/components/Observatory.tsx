import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { BranchChatSheet } from "./BranchChatSheet";
import { Joystick } from "./Joystick";
import { api } from "../lib/api";
import { hash } from "../lib/branchGrid";
import { useChatDockStore } from "../lib/chatDockStore";
import { loadConversations, useLoaded } from "../lib/hubs";
import { isTypingTarget } from "../lib/isTypingTarget";
import { useHome, type HomeBranch } from "../lib/home";
import { useLivePoll } from "../lib/livePoll";
import { normalizeConversations, type ConversationsData, type Conversation } from "../lib/spaceHubs";
import { useTerminalStore } from "../lib/terminalStore";
import { useToastStore } from "../lib/toastStore";
import { useIsDesktop } from "../lib/useIsDesktop";
import { clampPan, clampZoom, FIELD_H, FIELD_W, panToward, type Pt, rescalePan, visibleOf, ZOOM_MAX, ZOOM_MIN, ZOOM_STEP } from "../lib/observatoryView";

/**
 * Observatory: the branches as points on a field of stars. Drag the field, use the arrow keys, the pad, the zoom buttons or + and −, or
 * the wheel on a desktop; pinch is not used. Choose a point to focus it; then its chat and its star (follow) become live at the foot of
 * the view. A phone opens the chat as a sheet; a desktop uses the dock. A busier chat is a bigger point, and a chat that gets a message
 * pulses. Tab goes round the branches busiest first; the "Go to" list does the same with the keyboard or a screen reader. A desktop has a
 * minimap. The map is drawn here, not the forum map, so it stays light on a phone.
 */

const MARGIN = 150;
const STEP = 120; // one press of the pad or one arrow key
const PULSE_MS = 2400;
const MAP_W = 150;
const STICK_SPEED = 9; // pixels per frame at the full push of the joystick

/** Where each branch sits: its own layout hint from the server, scaled to the field; a branch without one gets a steady spot from its name. */
function layoutOf(branches: HomeBranch[]): Map<string, Pt> {
  const out = new Map<string, Pt>();
  const placed = branches.filter((b) => typeof b.posX === "number" && typeof b.posY === "number" && Number.isFinite(b.posX) && Number.isFinite(b.posY));
  const xs = placed.map((b) => b.posX as number);
  const ys = placed.map((b) => b.posY as number);
  const minX = Math.min(...xs, 0), maxX = Math.max(...xs, 1), minY = Math.min(...ys, 0), maxY = Math.max(...ys, 1);
  const spanX = maxX - minX || 1, spanY = maxY - minY || 1;
  for (const b of branches) {
    if (typeof b.posX === "number" && typeof b.posY === "number" && Number.isFinite(b.posX) && Number.isFinite(b.posY)) {
      out.set(b.slug, {
        x: MARGIN + ((b.posX - minX) / spanX) * (FIELD_W - 2 * MARGIN),
        y: MARGIN + ((b.posY - minY) / spanY) * (FIELD_H - 2 * MARGIN),
      });
    } else {
      out.set(b.slug, { x: MARGIN + (hash(b.slug) % 1000) / 1000 * (FIELD_W - 2 * MARGIN), y: MARGIN + (hash(`${b.slug}#y`) % 1000) / 1000 * (FIELD_H - 2 * MARGIN) });
    }
  }
  return out;
}

/** A fixed, seeded scatter of stars: the same sky on every visit. */
function stars(count: number): { x: number; y: number; r: number; o: number }[] {
  let s = 20261119;
  const rnd = () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  return Array.from({ length: count }, () => ({ x: rnd() * FIELD_W, y: rnd() * FIELD_H, r: 0.5 + rnd() * 1.3, o: 0.2 + rnd() * 0.7 }));
}
const SKY = stars(260);

/** A branch's chat level (0 to 4, how alive it is). A branch with no chat is quiet. */
const levelOf = (b: HomeBranch, chats: Map<string, Conversation>): number => (b.chatSlug ? chats.get(b.chatSlug)?.level ?? 0 : 0);

/** `controls` sit below the branch list: the members button and the views (the Observatory has the whole height above them). */
export function Observatory({ controls }: { controls?: ReactNode } = {}) {
  const { home } = useHome();
  const isDesktop = useIsDesktop();
  const branches = useMemo(() => home?.branches ?? [], [home]);
  const at = useMemo(() => layoutOf(branches), [branches]);

  // How alive each chat is: the conversations feed Telemetry uses. It refreshes while the Observatory is on screen.
  const { data: firstConv } = useLoaded(loadConversations);
  const [conv, setConv] = useState<ConversationsData | null>(null);
  useEffect(() => { if (firstConv) setConv(normalizeConversations(firstConv)); }, [firstConv]);
  const refreshConv = useCallback(() => api<ConversationsData>("/api/conversations").then((d) => setConv(normalizeConversations(d))).catch(() => {}), []);
  useLivePoll(refreshConv, true);
  const chats = useMemo(() => new Map((conv?.conversations ?? []).map((c) => [c.slug, c])), [conv]);
  // Busiest first: this is the Tab order and the order of the "Go to" list.
  const ordered = useMemo(() => [...branches].sort((a, b) => levelOf(b, chats) - levelOf(a, chats) || a.name.localeCompare(b.name)), [branches, chats]);

  // A chat that has a newer message since the last look pulses its branch for a moment. The first load pulses nothing.
  const [pulsing, setPulsing] = useState<Set<string>>(() => new Set());
  const seen = useRef(new Map<string, number | null>());
  useEffect(() => {
    if (!conv) return;
    const fresh = new Set<string>();
    for (const c of conv.conversations) {
      const before = seen.current.get(c.slug);
      if (typeof before === "number" && c.lastAt !== null && c.lastAt > before) fresh.add(c.slug);
      seen.current.set(c.slug, c.lastAt);
    }
    const names = branches.filter((b) => b.chatSlug && fresh.has(b.chatSlug)).map((b) => b.slug);
    if (names.length === 0) return;
    setPulsing((p) => new Set([...p, ...names]));
    window.setTimeout(() => setPulsing((p) => { const n = new Set(p); for (const x of names) n.delete(x); return n; }), PULSE_MS);
  }, [conv, branches]);

  const [focus, setFocus] = useState<string | null>(null);
  const focused = branches.find((b) => b.slug === focus) ?? null;
  const focusChat = focused?.chatSlug ?? null;
  const [pan, setPan] = useState<Pt>({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const zoomRef = useRef(1); // the keys and the wheel read the zoom as it is now, not as it was when they were set up
  zoomRef.current = zoom;
  const [gliding, setGliding] = useState(false); // a recentre glides; a drag or a key press moves at once
  const [chatOpen, setChatOpen] = useState(false);
  const [following, setFollowing] = useState(false);
  const drag = useRef<{ x: number; y: number; px: number; py: number; moved: boolean } | null>(null);
  const justDragged = useRef(false);
  const viewRef = useRef<HTMLDivElement>(null);
  const [view, setView] = useState({ w: 0, h: 0 });

  // The star: follow the focused branch's conversation (needs an account; the server says so if not).
  useEffect(() => {
    setFollowing(false);
    if (!focusChat) return;
    let alive = true;
    api<{ following: boolean }>(`/api/channels/${encodeURIComponent(focusChat)}/follow`).then((r) => alive && setFollowing(!!r.following)).catch(() => {});
    return () => { alive = false; };
  }, [focusChat]);

  // The joystick (a phone): held over, the field keeps moving in that direction; let go, it stops where it is.
  const stick = useRef({ x: 0, y: 0 });
  useEffect(() => {
    let raf = 0;
    const frame = () => {
      const v = stick.current;
      if (v.x !== 0 || v.y !== 0) {
        setGliding(false);
        setPan((p) => clampPan({ x: p.x - v.x * STICK_SPEED, y: p.y - v.y * STICK_SPEED }, zoomRef.current));
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, []);

  const nudge = (dx: number, dy: number) => {
    setGliding(false);
    setPan((p) => clampPan({ x: p.x + dx, y: p.y + dy }, zoomRef.current));
  };
  const zoomTo = (next: number, glide = true) => {
    const from = zoomRef.current;
    const to = clampZoom(next);
    if (to === from) return;
    zoomRef.current = to;
    setGliding(glide);
    setPan((p) => rescalePan(p, from, to));
    setZoom(to);
  };
  // Arrow keys pan the field, + and − zoom it, while it is on screen and nothing else is being typed into.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isTypingTarget(e.target) || e.altKey || e.ctrlKey || e.metaKey) return;
      if (e.key === "ArrowLeft") nudge(STEP, 0);
      else if (e.key === "ArrowRight") nudge(-STEP, 0);
      else if (e.key === "ArrowUp") nudge(0, STEP);
      else if (e.key === "ArrowDown") nudge(0, -STEP);
      else if (e.key === "+" || e.key === "=") zoomTo(zoomRef.current * ZOOM_STEP);
      else if (e.key === "-" || e.key === "_") zoomTo(zoomRef.current / ZOOM_STEP);
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  // The wheel zooms on a desktop (a phone has its buttons and its pad).
  useEffect(() => {
    const el = viewRef.current;
    if (!el || !isDesktop) return;
    const onWheel = (e: WheelEvent) => { e.preventDefault(); zoomTo(zoomRef.current * (e.deltaY < 0 ? 1.1 : 1 / 1.1), false); };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [isDesktop]);
  // The size of the view, for the minimap.
  useEffect(() => {
    const el = viewRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => setView({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  function choose(slug: string) {
    if (justDragged.current) return;
    setFocus(slug);
    const p = at.get(slug);
    if (p) { setGliding(true); setPan(panToward(p, zoomRef.current)); }
  }
  function pickOnMap(e: PointerEvent<SVGSVGElement>) {
    const r = e.currentTarget.getBoundingClientRect();
    const p = { x: ((e.clientX - r.left) / r.width) * FIELD_W, y: ((e.clientY - r.top) / r.height) * FIELD_H };
    setGliding(true);
    setPan(panToward(p, zoomRef.current));
  }

  function down(e: PointerEvent<HTMLDivElement>) {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    drag.current = { x: e.clientX, y: e.clientY, px: pan.x, py: pan.y, moved: false };
  }
  function move(e: PointerEvent<HTMLDivElement>) {
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.x, dy = e.clientY - d.y;
    if (!d.moved && Math.hypot(dx, dy) > 5) {
      d.moved = true;
      setGliding(false);
      try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* fine without capture */ }
    }
    if (d.moved) setPan(clampPan({ x: d.px + dx, y: d.py + dy }, zoomRef.current));
  }
  function up() {
    const d = drag.current;
    drag.current = null;
    if (!d?.moved) return;
    justDragged.current = true;
    window.setTimeout(() => { justDragged.current = false; }, 0);
  }

  const openChat = () => {
    if (!focused?.chatSlug) return;
    if (isDesktop) useChatDockStore.getState().openChat(focused.chatSlug, focused.name, focused.slug);
    else setChatOpen(true);
  };
  async function toggleFollow() {
    if (!focusChat) return;
    try {
      await api(`/api/channels/${encodeURIComponent(focusChat)}/follow`, { method: following ? "DELETE" : "POST" });
      setFollowing(!following);
      useToastStore.getState().showToast(following ? "Unfollowed" : "Following ✓");
    } catch {
      useToastStore.getState().showToast("Log in to follow a conversation");
    }
  }

  const lines = branches.filter((b) => b.parentSlug && at.has(b.parentSlug)).map((b) => ({ a: at.get(b.parentSlug!)!, b: at.get(b.slug)! }));
  const chatReady = !!focusChat;
  const shown = visibleOf(pan, zoom, view.w, view.h);

  return (
    <section className="obs" data-testid="observatory">
      <div className="obs-view" ref={viewRef} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
        <div className={`obs-field${gliding ? " glide" : ""}`} style={{ transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})` }}>
          <svg className="obs-sky" width={FIELD_W} height={FIELD_H} viewBox={`0 0 ${FIELD_W} ${FIELD_H}`} aria-hidden="true">
            {SKY.map((s, i) => <circle key={i} cx={s.x} cy={s.y} r={s.r} opacity={s.o} />)}
            {lines.map((l, i) => <line key={i} x1={l.a.x} y1={l.a.y} x2={l.b.x} y2={l.b.y} />)}
          </svg>
          {ordered.map((b) => {
            const p = at.get(b.slug);
            if (!p) return null;
            const on = b.slug === focus;
            return (
              <button
                key={b.slug}
                type="button"
                className={`obs-node${on ? " on" : ""}${b.seed ? " seed" : ""}${pulsing.has(b.slug) ? " pulse" : ""}`}
                style={{ left: p.x, top: p.y, ["--lv" as string]: levelOf(b, chats) }}
                onClick={() => choose(b.slug)}
                aria-pressed={on}
                aria-label={b.name}
                data-testid="obs-node"
              >
                <span className="obs-dot" />
                <span className="obs-label">{b.name}</span>
              </button>
            );
          })}
        </div>
        {isDesktop && view.w > 0 && (
          <svg className="obs-map" viewBox={`0 0 ${FIELD_W} ${FIELD_H}`} width={MAP_W} height={MAP_W * (FIELD_H / FIELD_W)} aria-hidden="true" data-testid="obs-map" onPointerDown={(e) => { e.stopPropagation(); pickOnMap(e); }}>
            <rect className="obs-map-bg" width={FIELD_W} height={FIELD_H} />
            {branches.map((b) => {
              const p = at.get(b.slug);
              return p ? <circle key={b.slug} className="obs-map-node" cx={p.x} cy={p.y} r={26 + levelOf(b, chats) * 8} /> : null;
            })}
            <rect className="obs-map-view" x={shown.x} y={shown.y} width={shown.w} height={shown.h} />
          </svg>
        )}
        {isDesktop && <p className="obs-hint">Drag the map, use the arrow keys, or + and −.</p>}
      </div>

      <div className="obs-bar" data-testid="obs-bar">
        {!isDesktop && (
          <div className="obs-stick">
            <Joystick onMove={(x, y) => { stick.current = { x, y }; }} onRelease={() => { stick.current = { x: 0, y: 0 }; }} />
          </div>
        )}
        <div className="obs-zoom" role="group" aria-label="Zoom">
          <button type="button" className="obs-key" onClick={() => zoomTo(zoomRef.current / ZOOM_STEP)} disabled={zoom <= ZOOM_MIN} aria-label="Zoom out" title="Zoom out (−)">−</button>
          <button type="button" className="obs-key" onClick={() => zoomTo(zoomRef.current * ZOOM_STEP)} disabled={zoom >= ZOOM_MAX} aria-label="Zoom in" title="Zoom in (+)">+</button>
        </div>
        <button type="button" className="obs-act obs-chat" onClick={openChat} disabled={!chatReady} aria-label={focused ? `Chat: ${focused.name}` : "Chat"} title={focused ? `Chat: ${focused.name}` : "Choose a branch first"} data-testid="obs-chat">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" aria-hidden="true"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z" /></svg>
        </button>
        <button type="button" className={`obs-act obs-star${following ? " on" : ""}`} onClick={toggleFollow} disabled={!chatReady} aria-label={following ? "Following" : "Follow"} aria-pressed={following} title={following ? "Following ✓" : "Follow this conversation"} data-testid="obs-star">
          <svg width="20" height="20" viewBox="0 0 24 24" fill={following ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2" strokeLinejoin="round" aria-hidden="true"><path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z" /></svg>
        </button>
        {isDesktop && (
          <button type="button" className="obs-act obs-console" onClick={() => useTerminalStore.getState().show()} data-testid="obs-console">Console <kbd>Ctrl+K</kbd></button>
        )}
        <select className="obs-jump" aria-label="Go to a branch" value={focus ?? ""} onChange={(e) => { if (e.target.value) choose(e.target.value); }} data-testid="obs-jump">
          <option value="">Go to…</option>
          {ordered.map((b) => <option key={b.slug} value={b.slug}>{b.name}</option>)}
        </select>
        <span className="obs-focus" aria-live="polite">
          {focused ? <><Link to={`/soundbay?open=${encodeURIComponent(focused.slug)}`}>{focused.name}</Link>{focused.albums > 0 ? <span className="home-dim"> · {focused.albums} album{focused.albums === 1 ? "" : "s"}</span> : null}</> : <span className="home-dim">Choose a branch</span>}
        </span>
        {controls && <div className="obs-controls">{controls}</div>}
      </div>

      <BranchChatSheet open={chatOpen && chatReady} channelSlug={focusChat} name={focused?.name ?? ""} onClose={() => setChatOpen(false)} />
    </section>
  );
}
