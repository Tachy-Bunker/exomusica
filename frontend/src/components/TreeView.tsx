import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { SignalBars } from "./SpaceGlyph";
import { useChatDockStore } from "../lib/chatDockStore";
import { timeAgo } from "../lib/relativeTime";
import { SIGNAL_LABEL, type Conversation } from "../lib/spaceHubs";

const BRANCHES = "Branches";

/** The chats by category: the branches first, then the other categories A to Z. Inside each, the order it came in (busiest first). */
export function groupTree(list: Conversation[]): { name: string; chats: Conversation[] }[] {
  const byName = new Map<string, Conversation[]>();
  for (const c of list) {
    const key = c.branch ? BRANCHES : c.category?.trim() || "Other";
    const bucket = byName.get(key) ?? [];
    bucket.push(c);
    byName.set(key, bucket);
  }
  return [...byName.entries()]
    .sort(([a], [b]) => (a === BRANCHES ? -1 : b === BRANCHES ? 1 : a.localeCompare(b)))
    .map(([name, chats]) => ({ name, chats }));
}

/**
 * The tree of every chat, by category. A chat is chosen to see its preview; its own button opens it in the dock (on a phone, the sheet),
 * and its page is one more click. Used as the Tree view of Telemetry, and in the chat dock's tree (`onPicked` closes that).
 */
export function TreeView({ conversations, onPicked }: { conversations: Conversation[]; onPicked?: () => void }) {
  const groups = useMemo(() => groupTree(conversations), [conversations]);
  const [closed, setClosed] = useState<Set<string>>(() => new Set());
  const [chosen, setChosen] = useState<string | null>(null);
  const current = conversations.find((c) => c.slug === chosen) ?? null;

  const toggle = (name: string) => setClosed((s) => { const n = new Set(s); if (n.has(name)) n.delete(name); else n.add(name); return n; });
  const openChat = (c: Conversation) => {
    useChatDockStore.getState().openChat(c.slug, c.name, c.branch?.slug);
    onPicked?.();
  };

  if (conversations.length === 0) return <p className="home-dim tree-empty">No chats match.</p>;
  return (
    <div className="tree" data-testid="tree-view">
      <nav className="tree-list" aria-label="Chats by category">
        {groups.map((g) => {
          const isOpen = !closed.has(g.name);
          return (
            <div key={g.name} className="tree-group">
              <button type="button" className="tree-node tree-category" aria-expanded={isOpen} onClick={() => toggle(g.name)} data-testid="tree-category">
                <span className="tree-twist" aria-hidden="true">{isOpen ? "▾" : "▸"}</span>
                <span>{g.name}</span>
                <span className="tree-count home-dim">{g.chats.length}</span>
              </button>
              {isOpen && (
                <ul className="tree-leaves">
                  {g.chats.map((c) => (
                    <li key={c.slug}>
                      <button type="button" className={`tree-node tree-leaf${chosen === c.slug ? " on" : ""}`} aria-pressed={chosen === c.slug} onClick={() => setChosen(c.slug)} data-testid="tree-chat">
                        <SignalBars level={c.level} label={SIGNAL_LABEL[c.level]} />
                        <span className="tree-name">{c.name}</span>
                        {c.lastAt ? <span className="tree-when home-dim">{timeAgo(c.lastAt)}</span> : null}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          );
        })}
      </nav>
      <aside className="tree-preview" aria-live="polite" data-testid="tree-preview">
        {current ? (
          <article className="tree-card">
            <h3 className="tree-card-title">{current.name}</h3>
            <p className="home-dim">{[current.branch?.name, current.category].filter(Boolean).join(" · ") || "Chat"}</p>
            {current.blurb && <p className="tree-blurb">{current.blurb}</p>}
            {current.lastText ? <p className="tree-last"><b>{current.lastBy}</b> {current.lastText}</p> : <p className="home-dim">Nothing said yet.</p>}
            <p className="home-dim">{current.lastAt ? `Last spoke ${timeAgo(current.lastAt)}` : ""}{current.week ? ` · ${current.week} this week` : ""}</p>
            {current.studies.length > 0 && <p className="tree-studies">Studies: {current.studies.map((s, i) => <span key={s.slug}>{i > 0 && ", "}<Link to={`/study/${s.slug}`}>{s.title}</Link></span>)}</p>}
            <div className="tree-actions">
              <button type="button" className="btn btn-primary" onClick={() => openChat(current)} data-testid="tree-open">Open the chat</button>
              <Link className="btn" to={current.href} onClick={() => onPicked?.()}>Its page</Link>
            </div>
          </article>
        ) : (
          <p className="home-dim">Choose a chat to see what it holds before you go there.</p>
        )}
      </aside>
    </div>
  );
}

/** The icon in the chat dock's header: a small tree, drawn in the dock's colour. */
export function TreeIcon({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
      <circle cx="12" cy="4.5" r="2" />
      <circle cx="6" cy="19" r="2" />
      <circle cx="18" cy="19" r="2" />
      <circle cx="12" cy="12" r="2" />
      <path d="M12 6.5V10M12 14v3M12 17l-4.5 0M12 17l4.5 0" />
    </svg>
  );
}
