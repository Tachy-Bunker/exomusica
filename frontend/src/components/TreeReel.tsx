import { useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent } from "react";
import { useChatDockStore } from "../lib/chatDockStore";
import { useHome } from "../lib/home";
import { identityOf } from "../lib/branchIdentity";
import { branchChatAppearance } from "../lib/branchBiomes";
import { type Conversation, type ConversationKind } from "../lib/spaceHubs";
import { categoryOf, columnOf, orderByName, useReelLayoutStore, type ReelLayout } from "../lib/reelLayout";

// Every chat as a reel, by category, in the columns the admin chose. Each column is a lane, the first (branches) on top.
// The hand starts at the far left: there every lane shows all its chat names. Pull the hand right and the lanes split: the lane the
// hand is in opens and fills the view, its chats run as a reel (drag it, the chat in the middle is shown in brackets and opens on a
// second tap), and the other lanes shrink to a heading. Pull the hand back left to see all the lanes again.

const BEND = 0.0045;
/** The hand's size and the travel it has along the bar (px). */
const HAND_PX = 44;
/** The height of a closed lane's heading (px). */
const HEAD_PX = 34;
/** The font of the names in the overview (px). */
const FLOW_PX = 12.5;
/** The font is as big as the widest name lets it be in one column, within these sizes (px). */
const MIN_FONT = 11, MAX_FONT = 40;
/** The reel's own font is kept to a reading size even when a lane is the whole width. */
const REEL_MIN = 14, REEL_MAX = 26;
/** Room in a column, in ems, beside the name: the kind icon and its gap, and some air on both sides. */
const ICON_EM = 1.45, AIR_EM = 2.2;

interface Metrics { row: number; head: number; gap: number }
interface HeadRow { kind: "head"; key: string; label: string; count: number; col: number; y: number; h: number }
interface ChatRow { kind: "chat"; key: string; conv: Conversation; color: string; hue: number; col: number; y: number; h: number }
type Row = HeadRow | ChatRow;
interface Group { key: string; label: string; count: number; chats: ChatRow[] }
interface Lane { k: number; rows: Row[]; chats: ChatRow[]; groups: Group[]; label: string; count: number; start: number }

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
export function buildReel(list: Conversation[], branchColor: ReturnType<typeof branchChatAppearance>, layout: ReelLayout, m: Metrics): { rows: Row[]; chats: ChatRow[] } {
  const groups = new Map<string, Conversation[]>();
  for (const c of list) {
    const k = categoryOf(c);
    const bucket = groups.get(k) ?? [];
    bucket.push(c);
    groups.set(k, bucket);
  }
  const categoryOrder = orderByName(layout.categoryOrder);
  const topicOrder = orderByName(layout.topicOrder);
  const names = [...groups.keys()].sort((a, b) => categoryOrder(a, b) || (a === "Branches" ? -1 : b === "Branches" ? 1 : a.localeCompare(b)));
  const ys = Array.from({ length: layout.columns }, () => 0);
  const rows: Row[] = [];
  for (const name of names) {
    const col = columnOf(name, layout);
    const chats = (groups.get(name) ?? []).map((c) => {
      const style = c.branch ? branchColor.get(c.branch.slug) : undefined;
      const color = style?.color ?? identityOf({ slug: c.branch?.slug ?? c.slug }).color;
      return { conv: c, color, hue: hueOf(color), biome: style?.order ?? 99 };
    }).sort((a, b) => a.biome - b.biome || topicOrder(a.conv.slug, b.conv.slug) || (name === "Branches" ? 0 : a.hue - b.hue) || a.conv.name.localeCompare(b.conv.name));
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
  const branchColor = useMemo(() => branchChatAppearance(home?.branches ?? []), [home]);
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
  const names = useMemo(() => conversations.map((c) => c.name), [conversations]);
  const reelFs = useMemo(() => Math.max(REEL_MIN, Math.min(REEL_MAX, fitFontPx(box.w, names, family))), [box.w, names, family]);
  const metrics = useMemo<Metrics>(() => ({ row: reelFs * 1.75, head: reelFs * 1.6, gap: reelFs * 1.2 }), [reelFs]);
  const { rows, chats } = useMemo(() => buildReel(conversations, branchColor, layout, metrics), [conversations, branchColor, layout, metrics]);
  const lanes = useMemo<Lane[]>(() => Array.from({ length: columns }, (_, k) => {
    const laneRows = rows.filter((r) => r.col === k);
    const laneChats = chats.filter((c) => c.col === k);
    const groups: Group[] = [];
    for (const r of laneRows) {
      if (r.kind === "head") groups.push({ key: r.key, label: r.label, count: r.count, chats: [] });
      else groups[groups.length - 1]?.chats.push(r);
    }
    const first = laneChats.reduce<ChatRow | null>((a, c) => (a === null || c.y < a.y ? c : a), null);
    return { k, rows: laneRows, chats: laneChats, groups, label: groups.map((g) => g.label).join(" · ") || "Empty", count: laneChats.length, start: first ? first.y + first.h / 2 : 0 };
  }), [rows, chats, columns]);

  // The hand: from the far left (all lanes) to the right, one stop per lane. Stops are the zones of the bar.
  const zones = columns + 1;
  const travel = Math.max(0, barW - HAND_PX);
  const zoneAt = (x: number) => (travel <= 0 ? 0 : Math.min(columns, Math.floor((x / travel) * zones)));
  const xOfZone = (z: number) => (z <= 0 ? 0 : ((z + 0.5) / zones) * travel);
  const [handX, setHandX] = useState(0);
  const handRef = useRef(0);
  const [snap, setSnap] = useState(false);
  const zone = zoneAt(Math.min(handX, travel)); // 0: all lanes; k: lane k - 1 is open
  const open = zone - 1;
  const setHand = (x: number) => { handRef.current = x; setHandX(x); };
  function goZone(z: number) {
    setSnap(true);
    setHand(xOfZone(Math.max(0, Math.min(columns, z))));
  }

  // Each open lane keeps its own place in the reel; the start is its first chat.
  const [, setPosTick] = useState(0);
  const posRef = useRef<number[]>([]);
  const laneAt = (k: number) => posRef.current[k] ?? lanes[k]?.start ?? 0;
  function setLane(k: number, p: number) {
    const next = posRef.current.slice();
    next[k] = p;
    posRef.current = next;
    setPosTick((t) => t + 1);
  }

  const drag = useRef<{ y: number; start: number; moved: boolean; lastY: number; lastT: number; v: number } | null>(null);
  const suppressClick = useRef(false);
  const anim = useRef(0);
  useEffect(() => () => cancelAnimationFrame(anim.current), []);

  /** The chat nearest the middle of a lane, at a place in that lane. */
  const nearest = (k: number, p: number): ChatRow | null => {
    let best: ChatRow | null = null, bd = Infinity;
    for (const c of lanes[k]?.chats ?? []) { const d = Math.abs(c.y + c.h / 2 - p); if (d < bd) { bd = d; best = c; } }
    return best;
  };
  const focus = zone > 0 ? nearest(open, laneAt(open)) : null;

  function glide(k: number, to: number, ms: number) {
    cancelAnimationFrame(anim.current);
    const from = laneAt(k), t0 = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, (now - t0) / ms), e = 1 - Math.pow(1 - t, 3);
      setLane(k, from + (to - from) * e);
      if (t < 1) anim.current = requestAnimationFrame(step);
    };
    anim.current = requestAnimationFrame(step);
  }

  function choose(c: ChatRow | null) {
    if (!c) return;
    useChatDockStore.getState().openChat(c.conv.slug, c.conv.name, c.conv.branch?.slug);
    onPicked?.();
  }

  // Drag the open lane: the reel follows the finger; a quick flick carries on, then settles on the nearest chat.
  function down(e: ReactPointerEvent<HTMLDivElement>) {
    if (zone === 0) return;
    if ((e.target as Element).closest("button,.tr-hand")) return;
    const k = open;
    cancelAnimationFrame(anim.current);
    drag.current = { y: e.clientY, start: laneAt(k), moved: false, lastY: e.clientY, lastT: performance.now(), v: 0 };
    const move = (ev: PointerEvent) => {
      const d = drag.current; if (!d) return;
      const dy = ev.clientY - d.y;
      if (Math.abs(dy) > 6) d.moved = true;
      const now = performance.now();
      d.v = (ev.clientY - d.lastY) / Math.max(1, now - d.lastT);
      d.lastY = ev.clientY; d.lastT = now;
      if (d.moved) setLane(k, d.start - dy);
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      const d = drag.current; drag.current = null;
      if (!d || !d.moved) return;
      suppressClick.current = true;
      window.setTimeout(() => { suppressClick.current = false; }, 0);
      let v = d.v * 16, p = laneAt(k);
      const coast = () => {
        v *= 0.92;
        p -= v;
        setLane(k, p);
        if (Math.abs(v) > 0.2) { anim.current = requestAnimationFrame(coast); }
        else { const c = nearest(k, p); if (c) glide(k, c.y + c.h / 2, 260); }
      };
      cancelAnimationFrame(anim.current);
      anim.current = requestAnimationFrame(coast);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
  }

  // The hand: pulled along, it moves through the lanes; let go, and it settles on the lane it is in.
  function handDown(e: ReactPointerEvent<HTMLButtonElement>) {
    e.stopPropagation();
    setSnap(false);
    const x0 = e.clientX, start = handRef.current;
    const move = (ev: PointerEvent) => setHand(Math.max(0, Math.min(travel, start + ev.clientX - x0)));
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      goZone(zoneAt(handRef.current));
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
  }

  // A tap on the bar moves the hand to that place.
  function trackDown(e: ReactPointerEvent<HTMLDivElement>) {
    if ((e.target as Element).closest(".tr-hand")) return;
    const left = bar.current?.getBoundingClientRect().left ?? 0;
    goZone(zoneAt(Math.max(0, Math.min(travel, e.clientX - left - HAND_PX / 2))));
  }

  // Where each lane sits: all lanes share the view when idle; the open lane takes the room the others leave, and the others are headings.
  const H = box.h;
  function laneBox(k: number): { top: number; height: number } {
    if (zone === 0) return { top: (k * H) / columns, height: H / columns };
    if (k === open) return { top: open * HEAD_PX, height: Math.max(0, H - (columns - 1) * HEAD_PX) };
    if (k < open) return { top: k * HEAD_PX, height: HEAD_PX };
    return { top: H - (columns - k) * HEAD_PX, height: HEAD_PX };
  }

  // Keys: left and right move the hand; up and down move through the open lane; Enter opens the chat in the middle.
  function key(e: ReactKeyboardEvent) {
    if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
      e.preventDefault();
      goZone(zone + (e.key === "ArrowRight" ? 1 : -1));
    } else if (zone > 0 && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
      e.preventDefault();
      const list = lanes[open]?.chats ?? [];
      const cur = nearest(open, laneAt(open));
      const i = cur ? list.indexOf(cur) : 0;
      const next = list[Math.max(0, Math.min(list.length - 1, i + (e.key === "ArrowDown" ? 1 : -1)))];
      if (next) glide(open, next.y + next.h / 2, 160);
    } else if (zone > 0 && (e.key === "Enter" || e.key === " ")) {
      e.preventDefault();
      choose(focus);
    }
  }

  return (
    <div className={`tr tr-${variant}`} data-testid="tree-reel">
      <div className={`tr-view${zone === 0 ? " idle" : ""}`} ref={view} onPointerDown={down} onDragStart={(e) => e.preventDefault()} tabIndex={0} onKeyDown={key} role="group" aria-label="All chats, by category. Pull the hand right to open a lane; pull it back to the left to see every lane.">
        {lanes.map((L) => {
          const b = laneBox(L.k);
          const style = { top: b.top, height: b.height } as CSSProperties;
          if (zone === 0) {
            return (
              <div key={L.k} className="tr-lane flow" style={style} data-testid="tree-lane" data-lane={L.k}>
                {L.groups.length === 0 && <p className="tr-empty">Nothing here yet.</p>}
                {L.groups.map((g) => (
                  <section key={g.key} className="tr-flow-group">
                    <h4 className="tr-flow-head">{g.label} <span>{g.count}</span></h4>
                    <div className="tr-flow">
                      {g.chats.map((c) => (
                        <button key={c.key} type="button" className="tr-flow-chat" style={{ ["--c" as string]: c.color } as CSSProperties} data-testid="tree-chat" onClick={() => choose(c)}>
                          <KindIcon kind={c.conv.kind} color={c.color} level={c.conv.level} />
                          <span className="tr-name">{c.conv.name}</span>
                        </button>
                      ))}
                    </div>
                  </section>
                ))}
              </div>
            );
          }
          if (L.k !== open) {
            return (
              <div key={L.k} className="tr-lane tr-lane-closed" style={style} data-testid="tree-lane" data-lane={L.k}>
                <button type="button" className="tr-lane-head" onClick={() => goZone(L.k + 1)} aria-label={`Open ${L.label}`}>
                  <span>{L.label}</span> <span className="tr-lane-count">{L.count}</span>
                </button>
              </div>
            );
          }
          const middle = b.height / 2;
          const at = laneAt(L.k);
          return (
            <div key={L.k} className="tr-lane open" style={style} data-testid="tree-lane" data-lane={L.k}>
              {L.rows.map((r) => {
                const d = r.y + r.h / 2 - at;
                const sy = d / (1 + BEND * Math.abs(d));
                const s = 1 / (1 + BEND * Math.abs(d));
                const op = Math.max(0.14, 1 - Math.abs(d) / (reelFs * 28));
                const pos = { height: r.h, fontSize: reelFs, transform: `translate3d(0, ${middle + sy - r.h / 2}px, 0) scale(${s})`, opacity: op } as CSSProperties;
                if (r.kind === "head") return <div key={r.key} className="tr-head" style={pos}>{r.label} <span>{r.count}</span></div>;
                const isCurrent = focus?.key === r.key;
                return (
                  <div key={r.key} className={`tr-chat${isCurrent ? " on" : ""}`} style={{ ...pos, ["--c" as string]: r.color } as CSSProperties}
                    role="option" aria-selected={isCurrent} data-testid="tree-chat"
                    onClick={() => { if (!suppressClick.current) { if (isCurrent) choose(r); else glide(L.k, r.y + r.h / 2, 200); } }}>
                    <KindIcon kind={r.conv.kind} color={r.color} level={r.conv.level} />
                    <span className="tr-name">{r.conv.name}</span>
                  </div>
                );
              })}
            </div>
          );
        })}
      </div>
      <div className="tr-bar" ref={bar} aria-hidden="true" onPointerDown={trackDown}>
        {Array.from({ length: zones }, (_, z) => (
          <span key={z} className="tr-tick" style={{ left: xOfZone(z) + HAND_PX / 2 }} />
        ))}
        <button type="button" className={`tr-hand${snap ? " snap" : ""}`} style={{ left: Math.min(handX, travel) }} onPointerDown={handDown} aria-label="Pull the hand to open a lane" tabIndex={-1}>
          <Hand />
        </button>
      </div>
      <p className="tr-current" aria-live="polite">{zone === 0 ? "All chats" : focus ? focus.conv.name : ""}</p>
    </div>
  );
}
