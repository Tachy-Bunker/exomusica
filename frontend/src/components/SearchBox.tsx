import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { api } from "../lib/api";
import { useChatDockStore } from "../lib/chatDockStore";
import { loadConversations, useLoaded } from "../lib/hubs";
import { normalizeConversations } from "../lib/spaceHubs";

const HAS_OPTIONS = ["sound", "image", "video", "link"];

interface Suggestion {
  type: "from" | "has";
  filter: string;
  start: number;
}
interface RoomHit { slug: string; name: string; branchSlug?: string; previous?: boolean }

/** Search in this room's messages; the same box also finds rooms (the one you came from first). Enter searches the messages. */
export function SearchBox({ channelSlug, onSearch, previousRoom }: { channelSlug: string; onSearch: (query: string) => void; previousRoom?: { slug: string; name: string; branchSlug?: string } | null }) {
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState("");
  const [participants, setParticipants] = useState<string[]>([]);
  const [suggestion, setSuggestion] = useState<Suggestion | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const { data: convFeed } = useLoaded(loadConversations);
  const rooms = useMemo(() => (convFeed ? normalizeConversations(convFeed).conversations : []), [convFeed]);

  useEffect(() => {
    api<string[]>(`/api/channels/${channelSlug}/participants`).then(setParticipants);
  }, [channelSlug]);

  function handleChange(e: ChangeEvent<HTMLInputElement>) {
    const val = e.target.value;
    setValue(val);
    const cursor = e.target.selectionStart ?? val.length;
    const upto = val.slice(0, cursor);
    const fromMatch = upto.match(/from:(\S*)$/i);
    const hasMatch = upto.match(/has:(\S*)$/i);
    if (fromMatch) setSuggestion({ type: "from", filter: fromMatch[1].toLowerCase(), start: cursor - fromMatch[0].length });
    else if (hasMatch) setSuggestion({ type: "has", filter: hasMatch[1].toLowerCase(), start: cursor - hasMatch[0].length });
    else setSuggestion(null);
  }

  function applySuggestion(word: string) {
    if (!suggestion) return;
    const el = inputRef.current;
    const cursor = el?.selectionStart ?? value.length;
    const prefix = suggestion.type === "from" ? "from:" : "has:";
    const next = `${value.slice(0, suggestion.start)}${prefix}${word} ${value.slice(cursor)}`;
    setValue(next);
    setSuggestion(null);
    requestAnimationFrame(() => el?.focus());
  }

  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSuggestion(null);
    onSearch(value);
  }

  if (!open) {
    return (
      <button type="button" className="btn" onClick={() => setOpen(true)} title="Search this room, or find another room">
        🔎
      </button>
    );
  }

  const options =
    suggestion?.type === "from"
      ? participants.filter((p) => p.toLowerCase().includes(suggestion.filter))
      : suggestion?.type === "has"
        ? HAS_OPTIONS.filter((h) => h.startsWith(suggestion.filter))
        : [];

  // Rooms: the one you came from first, then the rooms whose names match what is typed (no filter words, no room of this one).
  const q = value.trim().toLowerCase();
  const roomHits: RoomHit[] = [];
  if (!suggestion && !/[a-z]+:/i.test(value)) {
    if (previousRoom && previousRoom.slug !== channelSlug && (!q || previousRoom.name.toLowerCase().includes(q))) roomHits.push({ ...previousRoom, previous: true });
    for (const r of rooms) {
      if (roomHits.length >= 6) break;
      if (r.slug === channelSlug || roomHits.some((h) => h.slug === r.slug)) continue;
      if (q && r.name.toLowerCase().includes(q)) roomHits.push({ slug: r.slug, name: r.name, branchSlug: r.branch?.slug });
    }
  }

  function goTo(r: RoomHit) {
    setOpen(false);
    setValue("");
    useChatDockStore.getState().openChat(r.slug, r.name, r.branchSlug);
  }

  return (
    <form onSubmit={handleSubmit} style={{ position: "relative", display: "flex", gap: "0.4rem" }}>
      {(options.length > 0 || roomHits.length > 0) && (
        <div
          style={{
            position: "absolute",
            bottom: "100%",
            left: 0,
            marginBottom: "0.3rem",
            background: "var(--bg-elevated)",
            border: "1px solid var(--border)",
            borderRadius: "var(--radius)",
            padding: "0.3rem",
            minWidth: 180,
            zIndex: 20,
            boxShadow: "0 8px 20px rgba(0,0,0,0.4)",
          }}
        >
          {options.slice(0, 10).map((o) => (
            <button
              key={o}
              type="button"
              className="btn"
              style={{ display: "block", width: "100%", textAlign: "left", marginBottom: "0.15rem" }}
              onClick={() => applySuggestion(o)}
            >
              {suggestion?.type === "from" ? `from:${o}` : `has:${o}`}
            </button>
          ))}
          {options.length === 0 && roomHits.map((r) => (
            <button key={r.slug} type="button" className="btn" style={{ display: "block", width: "100%", textAlign: "left", marginBottom: "0.15rem" }} onClick={() => goTo(r)} data-testid="search-room">
              {r.previous ? "← " : "Room: "}{r.name}
            </button>
          ))}
        </div>
      )}
      <input
        ref={inputRef}
        placeholder="Search… or a room name"
        value={value}
        onChange={handleChange}
        aria-label="Search this room, or find another room"
      />
      <button className="btn" type="submit">
        Search
      </button>
      <button type="button" className="btn" onClick={() => setOpen(false)} title="Close search">
        ×
      </button>
    </form>
  );
}
