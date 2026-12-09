import { Link } from "react-router-dom";
import { api } from "../lib/api";
import { useToastStore } from "../lib/toastStore";

export interface Discussed {
  id: number;
  messageId: number;
  channelSlug: string;
  channelName: string;
  day: string;
  unixTimestamp: number;
  authorUsername: string;
  excerpt: string;
}

/** The album's page: the chat messages an admin pinned to it. Each one opens in its room, on its day. */
export function DiscussedIn({ items, isAdmin, onChanged }: { items: Discussed[]; isAdmin: boolean; onChanged: () => void }) {
  async function unpin(id: number) {
    try {
      await api(`/api/admin/anchors/${id}`, { method: "DELETE" });
      onChanged();
    } catch {
      useToastStore.getState().showToast("Couldn't remove that pin");
    }
  }
  return (
    <section className="discussed" aria-label="Discussed in" data-testid="discussed-in">
      <h2 className="discussed-h">Discussed in</h2>
      <ul className="discussed-list">
        {items.map((d) => (
          <li key={d.id} className="discussed-item">
            <Link to={`/topic/${d.channelSlug}?day=${d.day}#m-${d.messageId}`}>
              <b>{d.channelName}</b>
              <span className="home-dim mono"> · {new Date(d.unixTimestamp * 1000).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })}</span>
            </Link>
            <span className="discussed-excerpt">{d.authorUsername}: {d.excerpt}</span>
            {isAdmin && (
              <button type="button" className="btn" onClick={() => void unpin(d.id)} aria-label={`Remove the pin from ${d.channelName}`}>×</button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
