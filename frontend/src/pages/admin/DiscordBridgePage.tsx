import { useEffect, useState } from "react";
import { api } from "../../lib/api";

export function DiscordBridgePage() {
  const [tokenSet, setTokenSet] = useState(false);
  const [status, setStatus] = useState<string>("disconnected");
  const [lastError, setLastError] = useState<string | null>(null);
  const [newToken, setNewToken] = useState("");
  const [saved, setSaved] = useState(false);
  const [announceChannelId, setAnnounceChannelId] = useState("");
  const [presenceChannelId, setPresenceChannelId] = useState("");
  const [presenceSaved, setPresenceSaved] = useState(false);
  const [announceEvents, setAnnounceEvents] = useState<string[]>([]);
  const [announceSaved, setAnnounceSaved] = useState(false);

  const EVENT_OPTIONS: { key: string; label: string }[] = [
    { key: "join_applied", label: '"{username} applied!" - someone submits a join request' },
    { key: "join_approved", label: '"{username} approved for Exomusical experiments!" - a request is approved' },
    { key: "news_published", label: "A News post is announced to subscribers" },
    { key: "calls_for_artists", label: "A Call for Artists is broadcast" },
    { key: "calls_for_ideas", label: "A Call for Ideas is broadcast" },
  ];

  function loadStatus() {
    api<{
      discordBotTokenSet: boolean;
      status: string;
      lastError: string | null;
      discordAnnounceChannelId: string | null;
      discordAnnounceEvents: string[];
      discordPresenceChannelId: string | null;
    }>("/api/admin/discord-bridge/status").then((s) => {
      setTokenSet(s.discordBotTokenSet);
      setStatus(s.status);
      setLastError(s.lastError);
      setAnnounceChannelId(s.discordAnnounceChannelId ?? "");
      setAnnounceEvents(s.discordAnnounceEvents ?? []);
      setPresenceChannelId(s.discordPresenceChannelId ?? "");
    });
  }

  useEffect(() => {
    loadStatus();
    const interval = setInterval(loadStatus, 4000);
    return () => clearInterval(interval);
  }, []);

  async function saveToken() {
    await api("/api/admin/site-settings", { method: "PATCH", body: JSON.stringify({ discordBotToken: newToken || null }) });
    setNewToken("");
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
    setTimeout(loadStatus, 1500); // give the reconnect attempt a moment to resolve
  }

  function toggleEvent(key: string) {
    setAnnounceEvents((prev) => (prev.includes(key) ? prev.filter((e) => e !== key) : [...prev, key]));
  }

  async function saveAnnounceConfig() {
    await api("/api/admin/site-settings", {
      method: "PATCH",
      body: JSON.stringify({ discordAnnounceChannelId: announceChannelId || null, discordAnnounceEvents: announceEvents }),
    });
    setAnnounceSaved(true);
    setTimeout(() => setAnnounceSaved(false), 2000);
  }

  async function savePresenceChannel() {
    await api("/api/admin/site-settings", { method: "PATCH", body: JSON.stringify({ discordPresenceChannelId: presenceChannelId || null }) });
    setPresenceSaved(true);
    setTimeout(() => setPresenceSaved(false), 2000);
  }

  const statusColor = status === "connected" ? "var(--accent-audio)" : status === "connecting" ? "var(--text-dim)" : "var(--accent-danger)";
  const statusLabel =
    status === "connected" ? "Connected" : status === "connecting" ? "Connecting…" : status === "error" ? "Error" : "Disconnected";

  return (
    <div style={{ maxWidth: 560 }}>
      <h1>Discord bridge</h1>

      <GhostProfiles />

      <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", marginBottom: "1rem" }}>
        <span style={{ width: 10, height: 10, borderRadius: "50%", background: statusColor, display: "inline-block" }} />
        <strong>{statusLabel}</strong>
      </div>
      {lastError && (
        <p style={{ color: "var(--accent-danger)", fontSize: "0.85rem", maxWidth: 560, wordBreak: "break-word" }}>
          Last error: {lastError}
        </p>
      )}
      <p style={{ color: "var(--text-dim)", fontSize: "0.9rem" }}>
        Bridges a forum topic to a Discord channel, both ways. Website messages post to Discord as a webhook message
        named "{"{username}"} | Exo-API" (if you set a webhook below for that topic) or a plain bot message prefixed
        with "{"{username}"}: " otherwise. Discord messages import back as a ghost account - link one to a real
        account from Users, same as a CSV import.
      </p>

      <div className="field">
        <label>Bot token</label>
        <p style={{ fontSize: "0.8rem", color: "var(--text-dim)" }}>
          Currently {tokenSet ? "configured" : "not set - the bridge is inactive"}. Create a bot at{" "}
          <a href="https://discord.com/developers/applications" target="_blank" rel="noreferrer">
            discord.com/developers/applications
          </a>
          , enable the "Message Content" privileged intent, invite it to your server, and paste its token here.
        </p>
        <div style={{ display: "flex", gap: "0.5rem" }}>
          <input
            type="password"
            placeholder={tokenSet ? "•••••••• (enter a new token to replace it)" : "Paste bot token"}
            value={newToken}
            onChange={(e) => setNewToken(e.target.value)}
            style={{ flex: 1 }}
          />
          <button className="btn btn-primary" onClick={saveToken} disabled={!newToken}>
            Save
          </button>
        </div>
        {saved && <span style={{ fontSize: "0.85rem", color: "var(--accent-audio)" }}>Saved ✓ - reconnecting…</span>}
      </div>

      <p style={{ fontSize: "0.85rem", color: "var(--text-dim)", marginTop: "1.5rem" }}>
        Connect individual topics to Discord channels from the Forum topics page - each topic's edit form has
        "Discord channel ID" and an optional "Discord webhook URL" field. Forwarded messages borrow the sender's
        real Discord avatar automatically, if they've set a Discord username in their account.
      </p>
      <p style={{ fontSize: "0.8rem", color: "var(--text-dim)" }}>
        DMs and avatar lookups also need the "Server Members Intent" enabled on the same Bot page as Message
        Content - without it, username-based lookups (DMs, avatar borrowing) won't find anyone.
      </p>

      <h2 style={{ fontSize: "1rem", marginTop: "1.5rem" }}>Announcements</h2>
      <p style={{ fontSize: "0.85rem", color: "var(--text-dim)" }}>
        The bot posts as itself (not a webhook) to one channel whenever an event you've enabled below happens.
      </p>
      <div className="field" style={{ maxWidth: 420 }}>
        <label>Announcement channel ID</label>
        <input
          placeholder="Discord channel ID"
          value={announceChannelId}
          onChange={(e) => setAnnounceChannelId(e.target.value)}
        />
      </div>
      {EVENT_OPTIONS.map((opt) => (
        <div className="field" key={opt.key} style={{ marginBottom: "0.2rem" }}>
          <label style={{ fontSize: "0.9rem" }}>
            <input type="checkbox" checked={announceEvents.includes(opt.key)} onChange={() => toggleEvent(opt.key)} /> {opt.label}
          </label>
        </div>
      ))}
      <button className="btn btn-primary" onClick={saveAnnounceConfig} style={{ marginTop: "0.5rem" }}>
        Save announcement settings
      </button>
      {announceSaved && <span style={{ marginLeft: "0.6rem", fontSize: "0.85rem", color: "var(--accent-audio)" }}>Saved ✓</span>}

      <h2 style={{ fontSize: "1rem", marginTop: "1.5rem" }}>Online presence</h2>
      <p style={{ fontSize: "0.85rem", color: "var(--text-dim)" }}>
        Discord members who are online (not offline/invisible) count toward the website's own online-user count -
        blended into the total, never shown or labeled separately. Requires the "Presence Intent" enabled on the
        same Bot page as Message Content and Server Members. Leave the channel ID blank to count everyone online in
        the server; set it to only count members who can see that specific channel.
      </p>
      <div className="field" style={{ maxWidth: 420 }}>
        <label>Presence channel ID (optional)</label>
        <input placeholder="Discord channel ID - leave blank for the whole server" value={presenceChannelId} onChange={(e) => setPresenceChannelId(e.target.value)} />
      </div>
      <button className="btn btn-primary" onClick={savePresenceChannel} style={{ marginTop: "0.5rem" }}>
        Save presence settings
      </button>
      {presenceSaved && <span style={{ marginLeft: "0.6rem", fontSize: "0.85rem", color: "var(--accent-audio)" }}>Saved ✓</span>}
    </div>
  );
}

/** Fills in the Discord name, picture and bio of every account that came from Discord (the ghosts). Runs in batches until all are done. */
function GhostProfiles() {
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  async function importAll() {
    setBusy(true);
    setNote("Starting…");
    let after = 0;
    let updated = 0;
    let skipped = 0;
    try {
      for (;;) {
        const r = await api<{ updated: number; skipped: number; nextAfterId: number; done: boolean }>("/api/admin/discord-bridge/import-profiles", { method: "POST", body: JSON.stringify({ afterId: after }) });
        updated += r.updated;
        skipped += r.skipped;
        after = r.nextAfterId;
        setNote(`${updated} imported so far${skipped ? `, ${skipped} skipped` : ""}…`);
        if (r.done) break;
      }
      setNote(`Done: ${updated} profile${updated === 1 ? "" : "s"} imported${skipped ? `, ${skipped} skipped (Discord no longer knows those accounts)` : ""}.`);
    } catch (e) {
      setNote(e instanceof Error ? e.message : "The import stopped.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <section style={{ margin: "1rem 0", maxWidth: 720 }} data-testid="ghost-profiles">
      <h2 style={{ fontSize: "1rem" }}>Discord profiles of imported accounts</h2>
      <p className="home-dim">
        For every account that came from Discord (the ghosts): its Discord name, its picture, and its bio when Discord shares one (most do not).
        The site username stays as it is, so mentions still work, and messages still link to the same account by its Discord id.
      </p>
      <button type="button" className="btn" onClick={importAll} disabled={busy} data-testid="ghost-profiles-import">{busy ? "Importing…" : "Import all Discord profiles"}</button>
      {note && <p role="status" className="home-dim">{note}</p>}
    </section>
  );
}
