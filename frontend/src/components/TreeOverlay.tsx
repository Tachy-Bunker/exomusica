import { useEffect, useState } from "react";
import { loadConversations, useLoaded } from "../lib/hubs";
import { normalizeConversations, type ConversationsData } from "../lib/spaceHubs";
import { TreeView } from "./TreeView";

/** The tree of every chat, over the page: opened from the chat dock's tree icon. Choosing a chat opens it and closes the tree. */
export function TreeOverlay({ onClose }: { onClose: () => void }) {
  const { data: first, failed } = useLoaded(loadConversations);
  const [data, setData] = useState<ConversationsData | null>(null);
  useEffect(() => { if (first) setData(normalizeConversations(first)); }, [first]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [onClose]);
  return (
    <div className="tree-overlay" role="dialog" aria-modal="true" aria-label="All chats" data-testid="tree-overlay">
      <div className="tree-overlay-head">
        <h2>All chats</h2>
        <button type="button" className="btn" onClick={onClose} aria-label="Close the tree">×</button>
      </div>
      {data ? <TreeView conversations={data.conversations} onPicked={onClose} /> : <p className="home-dim">{failed ? "Couldn't load the chats." : "Loading…"}</p>}
    </div>
  );
}
