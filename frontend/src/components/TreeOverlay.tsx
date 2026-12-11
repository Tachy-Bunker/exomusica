import { useEffect, useState } from "react";
import { loadConversations, useLoaded } from "../lib/hubs";
import { normalizeConversations, type ConversationsData } from "../lib/spaceHubs";
import { TreeReel } from "./TreeReel";

/** Every chat as a reel, loaded once the tree opens (over the page on a phone, in the chat dock on a desktop). */
function useChats() {
  const { data: first, failed } = useLoaded(loadConversations);
  const [data, setData] = useState<ConversationsData | null>(null);
  useEffect(() => { if (first) setData(normalizeConversations(first)); }, [first]);
  return { data, failed };
}

/** Every chat as a reel, over the page: opened from a room's title on a phone. Choosing a chat opens it and closes the reel. */
export function TreeOverlay({ onClose }: { onClose: () => void }) {
  const { data, failed } = useChats();
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [onClose]);
  return (
    <div className="tree-overlay" role="dialog" aria-modal="true" aria-label="All chats" data-testid="tree-overlay">
      <div className="tree-overlay-head">
        <h2>All chats</h2>
        <button type="button" className="btn" onClick={onClose} aria-label="Close">×</button>
      </div>
      {data ? <TreeReel conversations={data.conversations} onPicked={onClose} variant="overlay" /> : <p className="home-dim">{failed ? "Couldn't load the chats." : "Loading…"}</p>}
    </div>
  );
}

/** The same reel, inside the chat dock on a desktop. The back arrow (or the cross) returns to the room; choosing a chat opens it. */
export function DockTree({ onBack }: { onBack: () => void }) {
  const { data, failed } = useChats();
  return (
    <div className="dock-tree" data-testid="dock-tree">
      <div className="dock-tree-head">
        <button type="button" className="btn chat-back" onClick={onBack} aria-label="Back to the room" title="Back to the room" data-testid="dock-tree-back">←</button>
        <span className="dock-tree-title">All chats</span>
        <button type="button" className="btn" onClick={onBack} aria-label="Close and go back to the room" title="Back to the room">×</button>
      </div>
      {data ? <TreeReel conversations={data.conversations} onPicked={onBack} variant="dock" /> : <p className="home-dim">{failed ? "Couldn't load the chats." : "Loading…"}</p>}
    </div>
  );
}
