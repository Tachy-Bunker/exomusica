import { useEffect, useMemo, useRef, useState, type PointerEvent } from "react";
import { Link } from "react-router-dom";
import { BranchChatSheet } from "./BranchChatSheet";
import { api } from "../lib/api";
import { hash } from "../lib/branchGrid";
import { useChatDockStore } from "../lib/chatDockStore";
import { isTypingTarget } from "../lib/isTypingTarget";
import { useHome, type HomeBranch } from "../lib/home";
import { useTerminalStore } from "../lib/terminalStore";
import { useToastStore } from "../lib/toastStore";
import { useIsDesktop } from "../lib/useIsDesktop";

/**
 * Observatory: the branches as points on a field of stars. Drag the field (or use the arrow keys, or on a phone the pad). Choose a point to
 * focus it; then its chat and its star (follow) become live at the foot of the view. A phone opens the chat as a sheet; a desktop uses the dock.
 * The map is drawn here, not the forum map, so it stays light on a phone.
 */

const FW = 1800; // the field, in px at 100% zoom
const FH = 1200;
const MARGIN = 150;
const STEP = 120; // one press of the pad or one arrow key

interface Point { x: number; y: number }

/** Where each branch sits: its own layout hint from the server, scaled to the field; a branch without one gets a steady spot from its name. */
function layoutOf(branches: HomeBranch[]): Map<string, Point> {
  const out = new Map<string, Point>();
  const placed = branches.filter((b) => typeof b.posX === "number" && typeof b.posY === "number" && Number.isFinite(b.posX) && Number.isFinite(b.posY));
  const xs = placed.map((b) => b.posX as number);
  const ys = placed.map((b) => b.posY as number);
  const minX = Math.min(...xs, 0), maxX = Math.max(...xs, 1), minY = Math.min(...ys, 0), maxY = Math.max(...ys, 1);
  const spanX = maxX - minX || 1, spanY = maxY - minY || 1;
  for (const b of branches) {
    if (typeof b.posX === "number" && typeof b.posY === "number" && Number.isFinite(b.posX) && Number.isFinite(b.posY)) {
      out.set(b.slug, {
        x: MARGIN + ((b.posX - minX) / spanX) * (FW - 2 * MARGIN),
        y: MARGIN + ((b.posY - minY) / spanY) * (FH - 2 * MARGIN),
      });
    } else {
      out.set(b.slug, { x: MARGIN + (hash(b.slug) % 1000) / 1000 * (FW - 2 * MARGIN), y: MARGIN + (hash(`${b.slug}#y`) % 1000) / 1000 * (FH - 2 * MARGIN) });
    }
  }
  return out;
}

/** A fixed, seeded scatter of stars: the same sky on every visit. */
function stars(count: number): { x: number; y: number; r: number; o: number }[] {
  let s = 20261119;
  const rnd = () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  return Array.from({ length: count }, () => ({ x: rnd() * FW, y: rnd() * FH, r: 0.5 + rnd() * 1.3, o: 0.2 + rnd() * 0.7 }));
}
const SKY = stars(260);
const clampPan = (v: number, limit: number) => Math.max(-limit, Math.min(limit, v));

export function Observatory() {
  const { home } = useHome();
  const isDesktop = useIsDesktop();
  const branches = useMemo(() => home?.branches ?? [], [home]);
  const at = useMemo(() => layoutOf(branches), [branches]);
  const [focus, setFocus] = useState<string | null>(null);
  const focused = branches.find((b) => b.slug === focus) ?? null;
  const focusChat = focused?.chatSlug ?? null;
  const [pan, setPan] = useState<Point>({ x: 0, y: 0 });
  const [gliding, setGliding] = useState(false); // a recentre glides; a drag or a key press moves at once
  const [chatOpen, setChatOpen] = useState(false);
  const [following, setFollowing] = useState(false);
  const drag = useRef<{ x: number; y: number; px: number; py: number; moved: boolean } | null>(null);
  const justDragged = useRef(false);

  // The star: follow the focused branch's conversation (needs an account; the server says so if not).
  useEffect(() => {
    setFollowing(false);
    if (!focusChat) return;
    let alive = true;
    api<{ following: boolean }>(`/api/channels/${encodeURIComponent(focusChat)}/follow`).then((r) => alive && setFollowing(!!r.following)).catch(() => {});
    return () => { alive = false; };
  }, [focusChat]);

  const nudge = (dx: number, dy: number) => {
    setGliding(false);
    setPan((p) => ({ x: clampPan(p.x + dx, FW / 2), y: clampPan(p.y + dy, FH / 2) }));
  };
  // Arrow keys pan the field while it is on screen and nothing else is being typed into.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isTypingTarget(e.target) || e.altKey || e.ctrlKey || e.metaKey) return;
      if (e.key === "ArrowLeft") nudge(STEP, 0);
      else if (e.key === "ArrowRight") nudge(-STEP, 0);
      else if (e.key === "ArrowUp") nudge(0, STEP);
      else if (e.key === "ArrowDown") nudge(0, -STEP);
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  function recentre() {
    const p = focused ? at.get(focused.slug) : null;
    setGliding(true);
    setPan(p ? { x: clampPan(FW / 2 - p.x, FW / 2), y: clampPan(FH / 2 - p.y, FH / 2) } : { x: 0, y: 0 });
  }
  function choose(slug: string) {
    if (justDragged.current) return;
    setFocus(slug);
    const p = at.get(slug);
    if (p) { setGliding(true); setPan({ x: clampPan(FW / 2 - p.x, FW / 2), y: clampPan(FH / 2 - p.y, FH / 2) }); }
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
    if (d.moved) setPan({ x: clampPan(d.px + dx, FW / 2), y: clampPan(d.py + dy, FH / 2) });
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
  const hasFocus = !!focused;
  const chatReady = !!focusChat;

  const pad = (
    <div className="obs-pad" role="group" aria-label="Move the map">
      <span />
      <button type="button" className="obs-key" onClick={() => nudge(0, STEP)} aria-label="Move up">▲</button>
      <span />
      <button type="button" className="obs-key" onClick={() => nudge(STEP, 0)} aria-label="Move left">◀</button>
      <button type="button" className="obs-key obs-centre" onClick={recentre} aria-label={hasFocus ? `Centre on ${focused!.name}` : "Centre the map"} title={hasFocus ? `Centre on ${focused!.name}` : "Centre"} />
      <button type="button" className="obs-key" onClick={() => nudge(-STEP, 0)} aria-label="Move right">▶</button>
      <span />
      <button type="button" className="obs-key" onClick={() => nudge(0, -STEP)} aria-label="Move down">▼</button>
      <span />
    </div>
  );

  return (
    <section className="obs" data-testid="observatory">
      <div className="obs-view" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
        <div className={`obs-field${gliding ? " glide" : ""}`} style={{ transform: `translate3d(${pan.x}px, ${pan.y}px, 0)` }}>
          <svg className="obs-sky" width={FW} height={FH} viewBox={`0 0 ${FW} ${FH}`} aria-hidden="true">
            {SKY.map((s, i) => <circle key={i} cx={s.x} cy={s.y} r={s.r} opacity={s.o} />)}
            {lines.map((l, i) => <line key={i} x1={l.a.x} y1={l.a.y} x2={l.b.x} y2={l.b.y} />)}
          </svg>
          {branches.map((b) => {
            const p = at.get(b.slug);
            if (!p) return null;
            const on = b.slug === focus;
            return (
              <button key={b.slug} type="button" className={`obs-node${on ? " on" : ""}${b.seed ? " seed" : ""}`} style={{ left: p.x, top: p.y }} onClick={() => choose(b.slug)} aria-pressed={on} aria-label={b.name} data-testid="obs-node">
                <span className="obs-dot" />
                <span className="obs-label">{b.name}</span>
              </button>
            );
          })}
        </div>
        {isDesktop && <p className="obs-hint">Drag the map, or use the arrow keys.</p>}
      </div>

      <div className="obs-bar" data-testid="obs-bar">
        {!isDesktop && pad}
        <button type="button" className="obs-act obs-chat" onClick={openChat} disabled={!chatReady} aria-label={focused ? `Chat: ${focused.name}` : "Chat"} title={focused ? `Chat: ${focused.name}` : "Choose a branch first"} data-testid="obs-chat">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" aria-hidden="true"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z" /></svg>
        </button>
        <button type="button" className={`obs-act obs-star${following ? " on" : ""}`} onClick={toggleFollow} disabled={!chatReady} aria-label={following ? "Following" : "Follow"} aria-pressed={following} title={following ? "Following ✓" : "Follow this conversation"} data-testid="obs-star">
          <svg width="20" height="20" viewBox="0 0 24 24" fill={following ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2" strokeLinejoin="round" aria-hidden="true"><path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z" /></svg>
        </button>
        {isDesktop && (
          <button type="button" className="obs-act obs-console" onClick={() => useTerminalStore.getState().show()} data-testid="obs-console">Console <kbd>Ctrl+K</kbd></button>
        )}
        <span className="obs-focus" aria-live="polite">
          {focused ? <><Link to={`/soundbay?open=${encodeURIComponent(focused.slug)}`}>{focused.name}</Link>{focused.albums > 0 ? <span className="home-dim"> · {focused.albums} album{focused.albums === 1 ? "" : "s"}</span> : null}</> : <span className="home-dim">Choose a branch</span>}
        </span>
      </div>

      <BranchChatSheet open={chatOpen && chatReady} channelSlug={focusChat} name={focused?.name ?? ""} onClose={() => setChatOpen(false)} />
    </section>
  );
}
