import { useState } from "react";
import { api } from "../lib/api";
import { useIndex } from "../lib/useAtlas";
import { useToastStore } from "../lib/toastStore";

/** Admins only, from a message's menu: pin the message to an album, so the album's page lists it under "Discussed in". */
export function AnchorPicker({ messageId, onDone }: { messageId: number; onDone: () => void }) {
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const index = useIndex(true);
  const needle = query.trim().toLowerCase();
  const hits = needle ? index.filter((e) => e.type === "album" && e.title.toLowerCase().includes(needle)).slice(0, 6) : [];

  async function pin(slug: string, title: string) {
    setBusy(true);
    setErr(null);
    try {
      await api("/api/admin/anchors", { method: "POST", body: JSON.stringify({ messageId, albumSlug: slug }) });
      useToastStore.getState().showToast(`Pinned under ${title}`);
      onDone();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Couldn't pin it");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="anchor-picker" onClick={(e) => e.stopPropagation()} data-testid="anchor-picker">
      <label className="home-dim" htmlFor={`anchor-find-${messageId}`}>Pin this message to an album</label>
      <input id={`anchor-find-${messageId}`} type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Album title" autoFocus />
      {hits.length > 0 && (
        <ul className="anchor-hits">
          {hits.map((e) => (
            <li key={e.id}>
              <button type="button" className="btn" disabled={busy} onClick={() => void pin(e.id, e.title)}>{e.title}</button>
            </li>
          ))}
        </ul>
      )}
      {needle && hits.length === 0 && <p className="home-dim">No album by that name.</p>}
      {err && <p className="an-err" role="alert">{err}</p>}
    </div>
  );
}
