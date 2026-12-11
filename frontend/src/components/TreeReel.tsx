import { useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent } from "react";
import { useChatDockStore } from "../lib/chatDockStore";
import { useHome } from "../lib/home";
import { identityOf, isHexColor } from "../lib/branchIdentity";
import { type Conversation, type ConversationKind } from "../lib/spaceHubs";
import { categoryOf, columnOf, useReelLayoutStore, type ReelLayout } from "../lib/reelLayout";

// Every chat as a reel of text, by category, in the columns the admin chose. The middle one is the chat under the hand: drag the reel
// (anywhere that is not a button) to bring the others past it, or pull the hand along the bar below, and let go to choose the chat in
// the middle. The chat in the middle is shown in brackets.

/** How far the reel bends away from the middle: far rows shrink and fade, so a few chats read at a time. */
const BEND = 0.0045;
const HAND_GAIN = 3.2;
/** The font is as big as the widest name lets it be in one column, within these sizes (px). */
const MIN_FONT = 11, MAX_FONT = 40;
/** Room in a column, in ems, beside the name: the kind icon and its gap, and some air on both sides. */
const ICON_EM = 1.45, AIR_EM = 2.2;

interface Metrics { row: number; head: number; gap: number }
interface HeadRow { kind: "head"; key: string; label: string; count: number; col: number; y: number; h: number }
interface ChatRow { kind: "chat"; key: string; conv: Conversation; color: string; hue: number; col: number; y: number; h: number }
type Row = HeadRow | ChatRow;

const measurer = typeof document !== "undefined" ? document.createElement("canvas").getContext("2d") : null;

/** Hue in degrees (0 to 360) of a colour, so the chats of one category can be arranged next to their nearest colours. */
function hueOf(color: string): number {
  const hsl = /hsl\(\s*([\d.]+)/i.exec(color);
  if (hsl) return Number(hsl[1]) % 360;
  const m = /^#?([0-9a-f]{6})$/i.exec(color);
  if (!m) return 0;
  const n = parseInt(m[1], 16);
  const r = ((n >> 16) & 255) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  if (d === 0) return 0;
  const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return (h * 60 + 360) % 360;
}

/** The biggest font size (px) at which the widest chat name, with its brackets and icon, fits one column. */
export function fitFontPx(columnWidth: number, names: string[], family: string): number {
  if (!measurer || columnWidth <= 0 || names.length === 0) return 14;
  measurer.font = `500 100px ${family}`;
  let widest = 0;
  for (const n of names) widest = Math.max(widest, measurer.measureText(`[ ${n} ]`).width);
  const em = widest / 100 + ICON_EM + AIR_EM;
  return Math.max(MIN_FONT, Math.min(MAX_FONT, columnWidth / em));
}

/** The rows of the reel: each category's heading, then its chats in colour order, in the column the layout gives the category. */
export function buildReel(list: Conversation[], branchColor: Map<string, string | null>, layout: ReelLayout, m: Metrics): { rows: Row[]; chats: ChatRow[] } {
  const groups = new Map<string, Conversation[]>();
  for (const c of list) {
    const k = categoryOf(c);
    const bucket = groups.get(k) ?? [];
    bucket.push(c);
    groups.set(k, bucket);
  }
  const names = [...groups.keys()].sort((a, b) => (a === "Branches" ? -1 : b === "Branches" ? 1 : a.localeCompare(b)));
  const ys = Array.from({ length: layout.columns }, () => 0);
  const rows: Row[] = [];
  for (const name of names) {
    const col = columnOf(name, layout);
    const chats = (groups.get(name) ?? []).map((c) => {
      const color = identityOf({ slug: c.branch?.slug ?? c.slug, color: c.branch ? branchColor.get(c.branch.slug) ?? null : null, glyph: null, seed: false }).color;
      return { conv: c, color, hue: hueOf(color) };
    }).sort((a, b) => a.hue - b.hue || a.conv.name.localeCompare(b.conv.name));
    rows.push({ kind: "head", key: `h:${name}`, label: name, count: chats.length, col, y: ys[col], h: m.head });
    ys[col] += m.head;
    for (const ch of chats) {
      rows.push({ kind: "chat", key: ch.conv.slug, conv: ch.conv, color: ch.color, hue: ch.hue, col, y: ys[col], h: m.row });
      ys[col] += m.row;
    }
    ys[col] += m.gap;
  }
  const chats = rows.filter((r): r is ChatRow => r.kind === "chat");
  return { rows, chats };
}

/** A small icon for the kind of chat, drawn in the chat's colour. */
export function KindIcon({ kind, color, level }: { kind: ConversationKind; color: string; level: number }) {
  const style = { color, opacity: 0.55 + level * 0.11 } as CSSProperties;
  const common = { width: "1em", height: "1em", viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: 1.6, strokeLinejoin: "round" as const, "aria-hidden": true, style, className: "tr-icon" };
  if (kind === "branch") return <svg {...common}><circle cx="8" cy="8" r="6" /><circle cx="8" cy="8" r="2" fill="currentColor" /></svg>;
  if (kind === "study") return <svg {...common}><path d="M8 1.5 14.5 8 8 14.5 1.5 8Z" fill="currentColor" fillOpacity="0.35" /></svg>;
  if (kind === "question") return <svg {...common}><path d="M8 1.5 14.5 14h-13Z" fill="currentColor" fillOpacity="0.35" /><path d="M6.4 11.2h3.2" /></svg>;
  return <svg {...common}><path d="M2.5 3h11v8h-6l-3 2.5V11h-2Z" /></svg>;
}

/** The hand that is pulled along the bar. */
function Hand() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M7 12V5.5a1.5 1.5 0 0 1 3 0V11M10 11V4a1.5 1.5 0 0 1 3 0v7M13 11V5.5a1.5 1.5 0 0 1 3 0V12M16 12.5a1.5 1.5 0 0 1 3 0V15a7 7 0 0 1-7 7h-1.5a6 6 0 0 1-4.9-2.5L4 15.5a1.5 1.5 0 0 1 2.2-2L7 15" />
    </svg>
  );
}

export function TreeReel({ conversations, onPicked, variant = "page" }: { conversations: Conversation[]; onPicked?: () => void; variant?: "page" | "overlay" | "dock" }) {
  const { home } = useHome();
  const layout = useReelLayoutStore((s) => s.layout);
  const branchColor = useMemo(() => new Map((home?.branches ?? []).map((b) => [b.slug, isHexColor(b.color) ? b.color : null])), [home]);
  const view = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });
  const [family, setFamily] = useState("sans-serif");
  const [barW, setBarW] = useState(0);

  useEffect(() => {
    const el = view.current;
    if (!el) return;
    const measure = () => { setBox({ w: el.clientWidth, h: el.clientHeight }); setFamily(getComputedStyle(el).fontFamily || "sans-serif"); };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  useEffect(() => {
    const el = bar.current;
    if (!el) return;
    const measure = () => setBarW(el.clientWidth);
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const columns = layout.columns;
  const fs = useMemo(() => fitFontPx(box.w / columns, conversations.map((c) => c.name), family), [box.w, columns, conversations, family]);
  const metrics = useMemo<Metrics>(() => ({ row: fs * 1.75, head: fs * 1.6, gap: fs * 1.2 }), [fs]);
  const { rows, chats } = useMemo(() => buildReel(conversations, branchColor, layout, metrics), [conversations, branchColor, layout, metrics]);
  const viewH = box.h;
  const [pos, setPos] = useState(() => (chats[0] ? chats[0].y + chats[0].h / 2 : 0));
  const posRef = useRef(pos);
  posRef.current = pos;
  const drag = useRef<{ y: number; start: number; moved: boolean; lastY: number; lastT: number; v: number } | null>(null);
  const suppressClick = useRef(false);
  const anim = useRef(0);
  const [handX, setHandX] = useState(0);
  useEffect(() => () => cancelAnimationFrame(anim.current), []);

  /** The chat nearest the middle, and its distance from the middle. */
  const nearest = (p: number): ChatRow | null => {
    let best: ChatRow | null = null, bd = Infinity;
    for (const c of chats) { const d = Math.abs(c.y + c.h / 2 - p); if (d < bd) { bd = d; best = c; } }
    return best;
  };
  const current = nearest(pos);

  function glide(to: number, ms: number) {
    cancelAnimationFrame(anim.current);
    const from = posRef.current, t0 = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, (now - t0) / ms), e = 1 - Math.pow(1 - t, 3);
      setPos(from + (to - from) * e);
      if (t < 1) anim.current = requestAnimationFrame(step);
    };
    anim.current = requestAnimationFrame(step);
  }

  function choose(c: ChatRow | null) {
    if (!c) return;
    useChatDockStore.getState().openChat(c.conv.slug, c.conv.name, c.conv.branch?.slug);
    onPicked?.();
  }

  // Drag the reel: the window follows the finger; a quick flick carries on, then settles on the nearest chat.
  function down(e: ReactPointerEvent<HTMLDivElement>) {
    if ((e.target as Element).closest(".tr-hand,.tr-bar")) return;
    cancelAnimationFrame(anim.current);
    drag.current = { y: e.clientY, start: posRef.current, moved: false, lastY: e.clientY, lastT: performance.now(), v: 0 };
    const move = (ev: PointerEvent) => {
      const d = drag.current; if (!d) return;
      const dy = ev.clientY - d.y;
      if (Math.abs(dy) > 6) d.moved = true;
      const now = performance.now();
      d.v = (ev.clientY - d.lastY) / Math.max(1, now - d.lastT);
      d.lastY = ev.clientY; d.lastT = now;
      if (d.moved) setPos(d.start - dy);
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      const d = drag.current; drag.current = null;
      if (!d || !d.moved) return;
      suppressClick.current = true;
      window.setTimeout(() => { suppressClick.current = false; }, 0);
      // inertia, then settle on the nearest chat
      let v = d.v * 16, p = posRef.current;
      const coast = () => {
        v *= 0.92;
        p -= v;
        setPos(p);
        if (Math.abs(v) > 0.2) { anim.current = requestAnimationFrame(coast); }
        else { const c = nearest(p); if (c) glide(c.y + c.h / 2, 260); }
      };
      cancelAnimationFrame(anim.current);
      anim.current = requestAnimationFrame(coast);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
  }

  // The hand, on the bar below: pulled along, it moves the reel; let go, and the chat in the middle is chosen.
  function handDown(e: ReactPointerEvent<HTMLButtonElement>) {
    e.stopPropagation();
    cancelAnimationFrame(anim.current);
    const x0 = e.clientX, start = posRef.current, half = Math.max(1, barW / 2);
    let moved = false;
    const move = (ev: PointerEvent) => {
      const dx = ev.clientX - x0;
      if (Math.abs(dx) > 4) moved = true;
      setHandX(Math.max(-half, Math.min(half, dx)));
      setPos(start + dx * HAND_GAIN);
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      setHandX(0);
      const c = nearest(posRef.current);
      if (moved && c) glide(c.y + c.h / 2, 200);
      choose(c);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
  }

  // Up and down stay in the column; left and right go to the neighbouring column at the same height.
  function key(e: ReactKeyboardEvent) {
    if (!current) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const inCol = chats.filter((c) => c.col === current.col);
      const i = inCol.indexOf(current);
      const next = inCol[Math.max(0, Math.min(inCol.length - 1, i + (e.key === "ArrowDown" ? 1 : -1)))];
      if (next) glide(next.y + next.h / 2, 160);
    } else if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
      e.preventDefault();
      const target = current.col + (e.key === "ArrowRight" ? 1 : -1);
      let best: ChatRow | null = null, bd = Infinity;
      for (const c of chats) if (c.col === target) { const d = Math.abs(c.y - current.y); if (d < bd) { bd = d; best = c; } }
      if (best) glide(best.y + best.h / 2, 160);
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      choose(current);
    }
  }

  const middle = viewH / 2;
  const colW = 100 / columns;
  return (
    <div className={`tr tr-${variant}`} data-testid="tree-reel">
      <div className="tr-view" ref={view} onPointerDown={down} onDragStart={(e) => e.preventDefault()} tabIndex={0} onKeyDown={key} role="listbox" aria-label="All chats, by category. Drag to browse; pull the hand, or press Enter, to choose the chat in the middle.">
        {rows.map((r) => {
          const d = r.y + r.h / 2 - pos;
          const sy = d / (1 + BEND * Math.abs(d));
          const s = 1 / (1 + BEND * Math.abs(d));
          const op = Math.max(0.14, 1 - Math.abs(d) / (fs * 28));
          const style = { left: `${r.col * colW}%`, width: `${colW}%`, height: r.h, fontSize: fs, transform: `translate3d(0, ${middle + sy - r.h / 2}px, 0) scale(${s})`, opacity: op } as CSSProperties;
          if (r.kind === "head") return <div key={r.key} className="tr-head" style={style}>{r.label} <span>{r.count}</span></div>;
          const isCurrent = current?.key === r.key;
          return (
            <div key={r.key} className={`tr-chat${isCurrent ? " on" : ""}`} style={{ ...style, ["--c" as string]: r.color } as CSSProperties}
              role="option" aria-selected={isCurrent} data-testid="tree-chat"
              onClick={() => { if (!suppressClick.current) { if (isCurrent) choose(r); else glide(r.y + r.h / 2, 200); } }}>
              <KindIcon kind={r.conv.kind} color={r.color} level={r.conv.level} />
              <span className="tr-name">{r.conv.name}</span>
            </div>
          );
        })}
      </div>
      <div className="tr-bar" ref={bar} aria-hidden="true">
        <button type="button" className="tr-hand" style={{ transform: `translate(calc(-50% + ${handX}px), -50%)` }} onPointerDown={handDown} aria-label="Pull to choose the chat in the middle" tabIndex={-1}>
          <Hand />
        </button>
        <span className="tr-current">{current ? current.conv.name : ""}</span>
      </div>
    </div>
  );
}
