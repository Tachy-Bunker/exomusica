import { useEffect, useMemo, useState, type DragEvent, type ReactNode } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { forgetHubs, loadPosts, loadStudies, loadWikiPages, useLoaded } from "../lib/hubs";
import { isTypingTarget } from "../lib/isTypingTarget";
import { ancestorIds, buildTree, folderIds, visibleRows, type Row, type WikiSummary } from "../lib/logTree";
import { useIsDesktop } from "../lib/useIsDesktop";

const AUTO_OPEN_LIMIT = 40; // a small wiki opens fully; a big one opens only along the path to the page you are reading
type DropZone = "before" | "inside" | "after";
export type LogCurrent = { kind: "page" | "news" | "study"; slug?: string };

/** The Log's tree: wiki pages, news and studies. Admins can drag a page onto another to nest it, or onto the top or bottom edge of a row to place it beside that row. */
export function LogTree({ current, embedded = false }: { current: LogCurrent; embedded?: boolean }) {
  const { user } = useAuth();
  const isDesktop = useIsDesktop();
  const navigate = useNavigate();
  const loadedPages = useLoaded(loadWikiPages).data;
  const posts = useLoaded(loadPosts).data;
  const studies = useLoaded(loadStudies).data;
  const [localPages, setLocalPages] = useState<WikiSummary[] | null>(null); // the order after a drag, until the next load
  const pages = localPages ?? loadedPages;
  const nodes = useMemo(() => buildTree(pages ?? []), [pages]);
  const byId = useMemo(() => new Map((pages ?? []).map((p) => [p.id, p])), [pages]);

  const [open, setOpen] = useState<Set<number>>(new Set());
  const [newsOpen, setNewsOpen] = useState(true);
  const [studiesOpen, setStudiesOpen] = useState(true);
  const [query, setQuery] = useState("");
  const [initialised, setInitialised] = useState(false);
  useEffect(() => {
    if (!pages || initialised) return;
    setOpen(new Set(pages.length <= AUTO_OPEN_LIMIT ? folderIds(nodes) : []));
    setInitialised(true);
  }, [pages, nodes, initialised]);
  useEffect(() => { // reading a page opens the way to it
    if (!pages || current.kind !== "page" || !current.slug) return;
    const above = ancestorIds(pages, current.slug);
    if (above.length) setOpen((o) => (above.every((id) => o.has(id)) ? o : new Set([...o, ...above])));
  }, [pages, current.kind, current.slug]);

  const rows = useMemo(() => visibleRows({ nodes, posts: posts ?? [], open, newsOpen, query, studies: studies ?? [], studiesOpen }), [nodes, posts, open, newsOpen, query, studies, studiesOpen]);
  const currentKey =
    current.kind === "study" ? (current.slug ? `study-${current.slug}` : "")
    : current.kind === "news" ? (current.slug ? `post-${posts?.find((p) => p.slug === current.slug)?.id}` : "news")
    : current.slug ? `page-${pages?.find((p) => p.slug === current.slug)?.id}` : "";
  const [selectedKey, setSelectedKey] = useState("");
  useEffect(() => { if (currentKey) setSelectedKey(currentKey); }, [currentKey]);

  useEffect(() => { // ↑ ↓ move through what's drawn; Enter (or T) opens it
    if (!isDesktop || embedded) return;
    function onKeyDown(e: KeyboardEvent) {
      if (isTypingTarget(e.target) || e.ctrlKey || e.metaKey || e.altKey) return;
      const i = rows.findIndex((r) => r.key === selectedKey);
      if (e.code === "ArrowUp") { e.preventDefault(); setSelectedKey(rows[Math.max(0, i - 1)]?.key ?? ""); }
      else if (e.code === "ArrowDown") { e.preventDefault(); setSelectedKey(rows[Math.min(rows.length - 1, i + 1)]?.key ?? ""); }
      else if (e.code === "Enter" || e.key.toLowerCase() === "t") { const r = rows[i]; if (r) navigate(r.to); }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isDesktop, embedded, rows, selectedKey, navigate]);

  const toggle = (r: Row) => (r.kind === "news-folder" ? setNewsOpen((v) => !v) : r.kind === "studies" ? setStudiesOpen((v) => !v) : setOpen((o) => { const n = new Set(o); if (n.has(r.id!)) n.delete(r.id!); else n.add(r.id!); return n; }));
  const searching = query.trim().length > 0;

  // ---- admin: reorder by dragging. Only while nothing is being searched, so every page is on screen.
  const canEdit = !!user?.isAdmin && !searching;
  const [dragId, setDragId] = useState<number | null>(null);
  const [drop, setDrop] = useState<{ id: number; zone: DropZone } | null>(null);
  const [orderError, setOrderError] = useState<string | null>(null);

  const zoneFor = (e: DragEvent<HTMLLIElement>): DropZone => {
    const box = e.currentTarget.getBoundingClientRect();
    const y = (e.clientY - box.top) / Math.max(1, box.height);
    return y < 0.25 ? "before" : y > 0.75 ? "after" : "inside";
  };
  // A page can't go into itself or into one of its own children: that would cut it off from the tree.
  const legalMove = (src: number, target: number, zone: DropZone): boolean => {
    if (src === target) return false;
    let p: number | null = zone === "inside" ? target : (byId.get(target)?.parentId ?? null);
    for (let guard = 0; p !== null && guard < 500; guard++) {
      if (p === src) return false;
      p = byId.get(p)?.parentId ?? null;
    }
    return true;
  };

  async function moveRow(srcId: number, targetId: number, zone: DropZone) {
    if (!pages) return;
    const src = byId.get(srcId);
    const tgt = byId.get(targetId);
    if (!src || !tgt) return;
    const newParent = zone === "inside" ? tgt.id : tgt.parentId;
    const siblings = (parent: number | null) => pages.filter((p) => p.parentId === parent && p.id !== srcId).map((p) => p.id);
    const list = siblings(newParent);
    const at = zone === "inside" ? list.length : list.indexOf(tgt.id) + (zone === "after" ? 1 : 0);
    list.splice(at, 0, srcId);
    const items: { id: number; parentId: number | null; position: number }[] = list.map((id, i) => ({ id, parentId: newParent, position: i }));
    if (src.parentId !== newParent) siblings(src.parentId).forEach((id, i) => items.push({ id, parentId: src.parentId, position: i }));

    const moved = new Map(items.map((i) => [i.id, i]));
    const next = pages.map((p) => { const m = moved.get(p.id); return m ? { ...p, parentId: m.parentId, position: m.position } : p; });
    next.sort((a, b) => (a.position ?? 0) - (b.position ?? 0) || a.title.localeCompare(b.title));
    setLocalPages(next);
    setOrderError(null);
    try {
      await api("/api/admin/wiki/order", { method: "PUT", body: JSON.stringify({ items }) });
      forgetHubs();
    } catch (err) {
      setOrderError(err instanceof Error ? err.message : "Could not save the order");
      forgetHubs();
      setLocalPages(null);
      loadWikiPages().then(setLocalPages).catch(() => {});
    }
  }

  const onDragStart = (e: DragEvent<HTMLLIElement>, id: number) => {
    setDragId(id);
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData("text/plain", String(id));
  };
  const onDragOver = (e: DragEvent<HTMLLIElement>, r: Row) => {
    if (!canEdit || dragId === null || r.kind !== "page" || r.id === undefined) return;
    const zone = zoneFor(e);
    if (!legalMove(dragId, r.id, zone)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    const id = r.id;
    setDrop((d) => (d && d.id === id && d.zone === zone ? d : { id, zone }));
  };
  const onDrop = (e: DragEvent<HTMLLIElement>, r: Row) => {
    e.preventDefault();
    const zone = zoneFor(e);
    if (dragId !== null && r.id !== undefined && legalMove(dragId, r.id, zone)) void moveRow(dragId, r.id, zone);
    setDragId(null);
    setDrop(null);
  };
  const endDrag = () => {
    setDragId(null);
    setDrop(null);
  };

  return (
    <nav className="log-tree" aria-label="Log contents">
      <div className="log-tree-tools">
        <input type="search" className="log-tree-search" placeholder="Search the Log" aria-label="Search the Log" value={query} onChange={(e) => setQuery(e.target.value)} data-testid="log-search" />
        <span className="log-tree-buttons">
          <button type="button" className="btn" onClick={() => { setOpen(new Set(folderIds(nodes))); setNewsOpen(true); setStudiesOpen(true); }} disabled={searching} data-testid="log-expand">Open all</button>
          <button type="button" className="btn" onClick={() => { setOpen(new Set()); setNewsOpen(false); setStudiesOpen(false); }} disabled={searching} data-testid="log-collapse">Close all</button>
          <a className="btn" href="/api/log/export.zip" download data-testid="log-export" title="Every wiki page, news post and study as Markdown files, plus one Exomusica Log.md with all of it">Download the Log (.zip)</a>
        </span>
      </div>
      {orderError && <p className="home-dim" role="alert">{orderError}</p>}
      {rows.length === 0 ? (
        <p className="home-dim" data-testid="log-empty">Nothing in the Log matches. Try fewer words.</p>
      ) : (
        <ul className="log-rows" role="tree" data-testid="log-tree">
          {rows.map((r) => {
            const isCurrent = r.key === currentKey;
            const draggable = canEdit && r.kind === "page";
            const dropHere = drop && r.kind === "page" && drop.id === r.id ? ` log-drop-${drop.zone}` : "";
            return (
              <li
                key={r.key}
                role="treeitem"
                aria-level={r.depth + 1}
                aria-expanded={r.hasChildren && !searching ? r.open : undefined}
                aria-selected={isCurrent}
                className={`log-row${isCurrent ? " current" : ""}${isDesktop && r.key === selectedKey ? " selected" : ""}${r.kind === "news-folder" || r.kind === "studies" ? " log-row-top" : ""}${dragId !== null && dragId === r.id ? " log-row-dragging" : ""}${dropHere}`}
                style={{ paddingLeft: `${r.depth * 0.9}rem` }}
                data-kind={r.kind}
                draggable={draggable || undefined}
                onDragStart={draggable ? (e) => onDragStart(e, r.id!) : undefined}
                onDragOver={(e) => onDragOver(e, r)}
                onDrop={(e) => onDrop(e, r)}
                onDragEnd={endDrag}
              >
                {r.hasChildren && !searching ? (
                  <button type="button" className="log-chev" aria-label={`${r.open ? "Close" : "Open"} ${r.label}`} aria-expanded={r.open} onClick={() => toggle(r)} data-testid={`toggle-${r.key}`}>{r.open ? "▾" : "▸"}</button>
                ) : (
                  <span className="log-chev log-chev-none" aria-hidden="true" />
                )}
                <Link to={r.to} aria-current={isCurrent ? "page" : undefined}>{r.label}</Link>
                {r.kind === "studies" && <span className="home-dim log-hint"> <Link to="/xenolab?tab=studies" data-testid="log-xenolab-link">from XenoLab</Link></span>}
              </li>
            );
          })}
        </ul>
      )}
    </nav>
  );
}

/** The Log beside any article: a side column on desktop, a collapsible "Browse the Log" above the text on phones. */
export function LogFrame({ current, children }: { current: LogCurrent; children: ReactNode }) {
  const isDesktop = useIsDesktop();
  if (!isDesktop) {
    return (
      <>
        <details className="log-browse">
          <summary>Browse the Log</summary>
          <LogTree current={current} />
        </details>
        {children}
      </>
    );
  }
  return (
    <div className="log-layout">
      <aside>
        <h2 className="log-tree-title">Log</h2>
        <LogTree current={current} />
      </aside>
      <div className="log-main">{children}</div>
    </div>
  );
}
