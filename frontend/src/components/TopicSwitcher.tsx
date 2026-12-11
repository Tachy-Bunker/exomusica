import { useState, type DragEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router-dom";
import { useChatDockStore } from "../lib/chatDockStore";
import { TreeOverlay } from "./TreeOverlay";

/** The branch a topic belongs to: its icon and frequency are shown first, and the icon leads to the branch. */
export interface TopicBranch { name: string; href: string; icon: ReactNode; freq: ReactNode; onDragStart?: (e: DragEvent<HTMLAnchorElement>) => void }

/**
 * The room's title button: it opens the tree of every chat, to find another room (or a branch) and go there. On a desktop the tree opens
 * in the chat dock (inDock), where the room is kept; elsewhere it opens over the page. A branch's badge (icon and frequency) is a link of
 * its own; the rest of the title opens the tree.
 */
export function TopicSwitcher({ label = "All chats", branch, inDock = false }: { label?: string; branch?: TopicBranch; inDock?: boolean }) {
  const [open, setOpen] = useState(false);
  const openTree = () => { if (inDock) useChatDockStore.getState().openTree(); else setOpen(true); };
  return (
    <>
      <span className="topic-head">
        {branch && (
          <Link className="tether topic-branch" to={branch.href} draggable onDragStart={branch.onDragStart} title={`This room belongs to ${branch.name}`} aria-label={`Go to ${branch.name}`} data-testid="tether">
            {branch.icon}<i>{branch.freq}</i>
          </Link>
        )}
        <button type="button" className="btn topic-title" onClick={openTree} title="All chats: find a room" aria-label={`${label}: find another room`} aria-haspopup="dialog" data-testid="topic-switcher">
          {label}
        </button>
      </span>
      {open && createPortal(<TreeOverlay onClose={() => setOpen(false)} />, document.body)}
    </>
  );
}
