import { useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from "react";
import { Link } from "react-router-dom";
import { api } from "../lib/api";
import { useChatDockStore } from "../lib/chatDockStore";
import { useHome, type HomeBranch } from "../lib/home";
import { identityOf } from "../lib/branchIdentity";
import { hash } from "../lib/branchGrid";
import { timeAgo } from "../lib/relativeTime";
import { FIELD_H, FIELD_W } from "../lib/observatoryView";
import { type Conversation, type ConversationKind } from "../lib/spaceHubs";

// The chats as a figure, placed the way the forum spacemap places its rooms: branches where they are on the map, every other chat in a ring
// round its category. Hover (or tap) a chat for a preview of what it last said; "Open" takes you there.

interface Placed { key: string; x: number; y: number; conv: Conversation; color: string; cat: string; branchName: string | null }
interface Hub { key: string; name: string; x: number; y: number; count: number }
type Filter = "all" | ConversationKind;

const KIND_LABEL: Record<ConversationKind, string> = { branch: "Branch", study: "Study", question: "Question", topic: "Topic" };
const KIND_COLOR: Record<ConversationKind, string> = { branch: "#4fa8e0", study: "#4fd4c4", question: "#b99cff", topic: "#e2703f" };
const KIND_CHIPS: [Filter, string][] = [["all", "All"], ["branch", "Branches"], ["study", "Studies"], ["question", "Questions"], ["topic", "Topics"]];
const MARGIN = 150;
const MIN_ZOOM = 0.35, MAX_ZOOM = 2.4;

const messageCache = new Map<string, Promise<{ id: number; authorUsername: string; contentRaw: string }[]>>();
/** The last few messages of a chat, fetched once per visit to the map. */
function lastMessages(slug: string) {
  if (!messageCache.has(slug)) messageCache.set(slug, api<{ id: number; authorUsername: string; contentRaw: string }[]>(`/api/channels/${encodeURIComponent(slug)}/messages?limit=3`).catch(() => []));
  return messageCache.get(slug)!;
}

/** Branches at their own places on the map (as the Observatory places them); a branch with no place gets a steady spot from its name. */
function branchPlaces(branches: HomeBranch[]): Map<string, { x: number; y: number }> {
  const out = new Map<string, { x: number; y: number }>();
  const placed = branches.filter((b) => Number.isFinite(b.posX) && Number.isFinite(b.posY));
  const xs = placed.map((b) => b.posX), ys = placed.map((b) => b.posY);
  const minX = Math.min(...xs, 0), maxX = Math.max(...xs, 1), minY = Math.min(...ys, 0), maxY = Math.max(...ys, 1);
  const spanX = maxX - minX || 1, spanY = maxY - minY || 1;
  for (const b of branches) {
    if (Number.isFinite(b.posX) && Number.isFinite(b.posY)) {
      out.set(b.slug, { x: MARGIN + ((b.posX - minX) / spanX) * (FIELD_W - 2 * MARGIN), y: MARGIN + ((b.posY - minY) / spanY) * (FIELD_H - 2 * MARGIN) });
    } else {
      out.set(b.slug, { x: MARGIN + (hash(b.slug) % 1000) / 1000 * (FIELD_W - 2 * MARGIN), y: MARGIN + (hash(`${b.slug}#y`) % 1000) / 1000 * (FIELD_H - 2 * MARGIN) });
    }
  }
  return out;
}

/** The figure: where every chat sits. Pure, so it is the same on every visit. */
export function placeChats(list: Conversation[], branches: HomeBranch[]): { nodes: Placed[]; hubs: Hub[] } {
  const places = branchPlaces(branches);
  const branchBy = new Map(branches.map((b) => [b.slug, b]));
  const cx = FIELD_W / 2, cy = FIELD_H / 2;
  const nodes: Placed[] = [];
  const groups = new Map<string, Conversation[]>();
  for (const c of list) {
    const b = c.branch ? branchBy.get(c.branch.slug) : undefined;
    if (c.kind === "branch" && c.branch && places.has(c.branch.slug)) {
      const p = places.get(c.branch.slug)!;
      const color = identityOf({ slug: c.branch.slug, color: b?.color ?? null, glyph: b?.glyph ?? null, seed: b?.seed ?? false }).color;
      nodes.push({ key: c.slug, x: p.x, y: p.y, conv: c, color, cat: "Branches", branchName: c.branch.name });
      continue;
    }
    const cat = c.kind === "study" ? "Studies" : c.kind === "question" ? "Questions" : c.category?.trim() || "Topics";
    const bucket = groups.get(cat) ?? [];
    bucket.push(c);
    groups.set(cat, bucket);
  }
  const names = [...groups.keys()].sort((a, b) => a.localeCompare(b));
  const hubs: Hub[] = [];
  const ringR = names.length <= 1 ? 0 : Math.min(FIELD_W, FIELD_H) / 2 * 0.52;
  names.forEach((name, i) => {
    const a = (-Math.PI / 2) + (i / names.length) * Math.PI * 2;
    const hx = cx + Math.cos(a) * ringR, hy = cy + Math.sin(a) * ringR;
    const chats = groups.get(name)!;
    hubs.push({ key: `hub:${name}`, name, x: hx, y: hy, count: chats.length });
    const r = Math.max(70, 40 + 13 * Math.sqrt(chats.length));
    chats.forEach((c, j) => {
      const t = (j / chats.length) * Math.PI * 2 + a;
      const color = KIND_COLOR[c.kind];
      nodes.push({ key: c.slug, x: hx + Math.cos(t) * r, y: hy + Math.sin(t) * r, conv: c, color, cat: name, branchName: c.branch?.name ?? null });
    });
  });
  return { nodes, hubs };
}

export function TreeMap({ conversations, onPicked }: { conversations: Conversation[]; onPicked?: () => void }) {
  const { home } = useHome();
  const branches = useMemo(() => home?.branches ?? [], [home]);
  const { nodes, hubs } = useMemo(() => placeChats(conversations, branches), [conversations, branches]);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [selected, setSelected] = useState<string | null>(null);
  const [hovered, setHovered] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [msgs, setMsgs] = useState<{ id: number; authorUsername: string; contentRaw: string }[] | null>(null);
  const view = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const zoomRef = useRef(1);
  zoomRef.current = zoom;
  const drag = useRef<{ x: number; y: number; px: number; py: number; moved: boolean } | null>(null);
  const didFit = useRef(false);

  const q = query.trim().toLowerCase();
  const matches = (n: Placed): boolean => {
    if (filter !== "all" && n.conv.kind !== filter) return false;
    if (!q) return true;
    return `${n.conv.name} ${n.branchName ?? ""} ${n.cat} ${n.conv.studies.map((s) => s.title).join(" ")}`.toLowerCase().includes(q);
  };
  const shownCount = nodes.filter(matches).length;

  useEffect(() => {
    const el = view.current;
    if (!el) return;
    if (typeof ResizeObserver !== "undefined") {
      const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
      ro.observe(el);
      return () => ro.disconnect();
    }
    setSize({ w: el.clientWidth, h: el.clientHeight });
  }, []);
  // The wheel zooms on a desktop; the page does not scroll under the map.
  useEffect(() => {
    const el = view.current;
    if (!el) return;
    const wheel = (e: WheelEvent) => { e.preventDefault(); setZoom((z) => Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, z * (e.deltaY < 0 ? 1.1 : 1 / 1.1)))); };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, []);

  // Fit the whole figure once the view has its size; then the map is only moved by hand or by the search.
  useEffect(() => {
    if (didFit.current || size.w === 0 || nodes.length === 0) return;
    didFit.current = true;
    fit();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [size.w, nodes.length]);

  function fit() {
    if (!nodes.length || !size.w) return;
    const xs = nodes.map((n) => n.x), ys = nodes.map((n) => n.y);
    const x0 = Math.min(...xs) - 80, x1 = Math.max(...xs) + 80, y0 = Math.min(...ys) - 60, y1 = Math.max(...ys) + 60;
    const z = Math.max(MIN_ZOOM, Math.min(1.2, Math.min(size.w / (x1 - x0), size.h / (y1 - y0))));
    setZoom(z);
    setPan({ x: size.w / 2 - ((x0 + x1) / 2) * z, y: size.h / 2 - ((y0 + y1) / 2) * z });
  }

  // A search goes to its first match.
  useEffect(() => {
    if (!q || size.w === 0) return;
    const first = nodes.find(matches);
    if (!first) return;
    setPan({ x: size.w / 2 - first.x * zoom, y: size.h / 2 - first.y * zoom });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);

  // The preview: the chat under the pointer, or the one chosen.
  const focus = hovered ?? selected;
  const focusNode = nodes.find((n) => n.key === focus) ?? null;
  useEffect(() => {
    setMsgs(null);
    if (!focusNode) return;
    let alive = true;
    void lastMessages(focusNode.conv.slug).then((m) => { if (alive) setMsgs(m); });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusNode?.conv.slug]);

  function down(e: ReactPointerEvent<HTMLDivElement>) {
    if ((e.target as Element).closest(".tm-node,.tm-hub,.tm-card,.tm-tools")) return;
    drag.current = { x: e.clientX, y: e.clientY, px: pan.x, py: pan.y, moved: false };
  }
  function move(e: ReactPointerEvent<HTMLDivElement>) {
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.x, dy = e.clientY - d.y;
    if (Math.hypot(dx, dy) > 4) d.moved = true;
    if (d.moved) setPan({ x: d.px + dx, y: d.py + dy });
  }
  function up() { drag.current = null; }
  function zoomBy(f: number) { setZoom((z) => Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, z * f))); }
  const open = (c: Conversation) => {
    useChatDockStore.getState().openChat(c.slug, c.name, c.branch?.slug);
    onPicked?.();
  };

  const card = focusNode && size.w > 0 ? (() => {
    const sx = pan.x + focusNode.x * zoom, sy = pan.y + focusNode.y * zoom;
    const left = Math.max(8, Math.min(size.w - 292, sx + 22));
    const top = Math.max(8, Math.min(size.h - 230, sy - 40));
    return { left, top };
  })() : null;

  return (
    <div className="tm">
      <div className="tm-bar" role="group" aria-label="Find a chat">
        <input type="search" className="space-search" placeholder="Find a branch, chat or category" aria-label="Find a branch, chat or category" value={query} onChange={(e) => setQuery(e.target.value)} data-testid="tree-search" />
        <div className="space-chips" role="group" aria-label="Kind of chat">
          {KIND_CHIPS.map(([id, label]) => (
            <button key={id} type="button" className="space-chip" aria-pressed={filter === id} onClick={() => setFilter(id)} data-testid={`tree-kind-${id}`}>{label}</button>
          ))}
        </div>
        <span className="home-dim tm-count">{shownCount} of {nodes.length}</span>
      </div>
      <div className="tm-view" ref={view} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
        <div className="tm-field" style={{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})` }}>
          <svg className="tm-lines" width={FIELD_W} height={FIELD_H} viewBox={`0 0 ${FIELD_W} ${FIELD_H}`} aria-hidden="true">
            {nodes.map((n) => { const h = hubOf(n, hubs); return h ? <line key={`l-${n.key}`} x1={h.x} y1={h.y} x2={n.x} y2={n.y} className={matches(n) ? "" : "dim"} /> : null; })}
          </svg>
          {hubs.map((h) => (
            <div key={h.key} className="tm-hub" style={{ left: h.x, top: h.y }} data-testid="tree-hub">
              <span className="tm-hub-name">{h.name}</span>
              <span className="tm-hub-n">{h.count}</span>
            </div>
          ))}
          {nodes.map((n) => {
            const on = matches(n);
            const active = n.key === focus;
            const style = { left: n.x, top: n.y, "--c": n.color, "--lv": n.conv.level } as CSSProperties;
            return (
              <button key={n.key} type="button" className={`tm-node k-${n.conv.kind}${on ? "" : " dim"}${active ? " on" : ""}`} style={style}
                aria-label={`${n.conv.name}, ${KIND_LABEL[n.conv.kind]}`} aria-pressed={selected === n.key} data-testid="tree-chat"
                onMouseEnter={() => setHovered(n.key)} onMouseLeave={() => setHovered((h) => (h === n.key ? null : h))}
                onFocus={() => setHovered(n.key)} onBlur={() => setHovered((h) => (h === n.key ? null : h))}
                onClick={() => setSelected((s) => (s === n.key ? null : n.key))}>
                <span className="tm-dot" aria-hidden="true" />
                <span className={`tm-label${n.conv.kind === "branch" || zoom >= 0.9 || active ? "" : " quiet"}`}>{n.conv.name}</span>
              </button>
            );
          })}
        </div>
        {card && focusNode && (
          <aside className="tm-card" style={{ left: card.left, top: card.top }} data-testid="tree-preview" onPointerDown={(e) => e.stopPropagation()}>
            <p className="tm-card-kind">{KIND_LABEL[focusNode.conv.kind]} · {focusNode.cat}{focusNode.branchName && focusNode.cat !== focusNode.branchName ? ` · ${focusNode.branchName}` : ""}</p>
            <h3 className="tm-card-title">{focusNode.conv.name}</h3>
            {focusNode.conv.blurb && <p className="tm-card-blurb">{focusNode.conv.blurb}</p>}
            <ul className="tm-card-msgs" aria-label="The last messages">
              {msgs === null ? <li className="home-dim">…</li> : msgs.length === 0 ? <li className="home-dim">Nothing said yet.</li> : [...msgs].reverse().map((m) => (
                <li key={m.id}><b>{m.authorUsername}</b> {m.contentRaw.replace(/\[([^\]]+)\]\([^)]*\)/g, "$1").replace(/\s+/g, " ").slice(0, 90)}</li>
              ))}
            </ul>
            <p className="home-dim tm-card-foot">{focusNode.conv.lastAt ? `Last spoke ${timeAgo(focusNode.conv.lastAt)}` : ""}{focusNode.conv.week ? ` · ${focusNode.conv.week} this week` : ""}</p>
            <div className="tm-card-actions">
              <button type="button" className="btn btn-primary" onClick={() => open(focusNode.conv)} data-testid="tree-open">Open</button>
              <Link className="btn" to={focusNode.conv.href} onClick={() => onPicked?.()}>Page</Link>
            </div>
          </aside>
        )}
        <div className="tm-tools" role="group" aria-label="Move and zoom">
          <button type="button" className="btn" onClick={() => zoomBy(1 / 1.25)} aria-label="Zoom out">−</button>
          <button type="button" className="btn" onClick={() => zoomBy(1.25)} aria-label="Zoom in">+</button>
          <button type="button" className="btn" onClick={fit} aria-label="Show all">All</button>
        </div>
      </div>
      <p className="home-dim tm-legend">
        {(Object.keys(KIND_LABEL) as ConversationKind[]).map((k) => <span key={k} className="tm-legend-item"><i className={`tm-dot k-${k}`} style={{ "--c": KIND_COLOR[k] } as CSSProperties} aria-hidden="true" />{KIND_LABEL[k]}</span>)}
        <span>Brighter and larger: more talk lately.</span>
      </p>
    </div>
  );
}

function hubOf(n: Placed, hubs: Hub[]): Hub | undefined {
  return hubs.find((h) => h.name === n.cat);
}
