import { useClassicMode } from "../lib/classicMode";
import { asDoorStyle, useDoorStyle } from "../lib/doorStyle";
import { ERAS, useEra } from "../lib/era";
import { loadCollective, useJingles, type CollectiveSeed } from "../lib/jingles";
import { loadMilestones } from "../lib/milestones";
import { asSkin, SKINS, useSkin } from "../lib/skin";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { useNavigate, Link } from "react-router-dom";
import { api, ApiError } from "../lib/api";
import { useAuth } from "../lib/auth";
import { useNotificationWidgetVisibility } from "../lib/notificationWidgetVisibility";
import { setShortcutsOn, shortcutsOn } from "../lib/shortcutsPref";
import { useProfileStore } from "../lib/profileStore";
import { Avatar } from "../components/Avatar";
import { useVolumeMixerStore } from "../lib/volumeMixerStore";
import { useSiteEffectsStore } from "../lib/siteEffectsStore";
import { compressImageToMaxSize } from "../lib/compressImage";
import { useSavedFeedback } from "../lib/useSavedFeedback";

interface FollowedChannel {
  slug: string;
  name: string;
  notifyOnReply: boolean;
}

interface Me {
  username: string;
  email: string;
  avatarUrl: string | null;
  bio: string | null;
  signature: string | null;
  links: { label: string; url: string }[] | null;
  collaboratorSlug: string | null;
  caEnabled: boolean;
  exclusiveMediaPlayback: boolean;
  moireEnabled: boolean;
  notifyWeeklySummary: boolean;
  notifyDailySummary: boolean;
  notifyFollowedReplies: boolean;
  notifyPrivateMessage: boolean;
  discordUsername: string | null;
  discordUserId: string | null;
  notifyDiscordWeeklySummary: boolean;
  notifyDiscordDailySummary: boolean;
  notifyDiscordFollowedReplies: boolean;
  notifyDiscordPrivateMessage: boolean;
  notifyNews: boolean;
  notifyCallsForIdeas: boolean;
  notifyCallsForArtists: boolean;
  followedChannels: FollowedChannel[];
}

type NotifyKey = Exclude<keyof Me, "username" | "email" | "followedChannels" | "discordUsername" | "discordUserId">;

interface SoundPref {
  eventId: number;
  key: string;
  label: string;
  hasOverride: boolean;
  soundId: number | null;
  soundUrl: string | null;
}

interface Sound {
  id: number;
  name: string;
  fileUrl: string;
}

export function AccountSettingsPage() {
  const { logout } = useAuth();
  const [letterShortcuts, setLetterShortcuts] = useState(shortcutsOn);
  const classic = useClassicMode((s) => s.classic);
  const setClassic = useClassicMode((s) => s.set);
  const eraState = useEra();
  const doorStyle = useDoorStyle((s) => s.style);
  const setDoorStyle = useDoorStyle((s) => s.set);
  const [jOpen, setJOpen] = useState(false); // Collective jingle reached
  useEffect(() => { let alive = true; loadMilestones().then((l) => alive && setJOpen(!!l.find((m) => m.key === "m-jingle")?.reached)).catch(() => undefined); return () => { alive = false; }; }, []);
  const [jSeed, setJSeed] = useState<CollectiveSeed | null>(null);
  const jOn0 = useJingles((s) => s.on);
  useEffect(() => { if (jOpen && jOn0) void loadCollective().then(setJSeed); }, [jOpen, jOn0]);
  const jOn = useJingles((s) => s.on), setJOn = useJingles((s) => s.setOn), jHas = useJingles((s) => Object.keys(s.urls).length > 0), jForget = useJingles((s) => s.forget);
  const skin = useSkin((s) => s.skin), setSkin = useSkin((s) => s.setSkin), hud = useSkin((s) => s.hud), setHud = useSkin((s) => s.setHud);
  const navigate = useNavigate();
  const [me, setMe] = useState<Me | null>(null);
  const [passwords, setPasswords] = useState({ current: "", next: "" });
  const [passwordMsg, setPasswordMsg] = useState<string | null>(null);
  const [soundPrefs, setSoundPrefs] = useState<SoundPref[]>([]);
  const [sounds, setSounds] = useState<Sound[]>([]);
  const widgetHidden = useNotificationWidgetVisibility((s) => s.hidden);
  const setWidgetHidden = useNotificationWidgetVisibility((s) => s.setHidden);
  const setProfileAvatarUrl = useProfileStore((s) => s.setAvatarUrl);
  const avatarInputRef = useRef<HTMLInputElement>(null);
  const [avatarError, setAvatarError] = useState<string | null>(null);
  const [profileSaved, setProfileSaved] = useState(false);
  const mixer = useVolumeMixerStore();
  const [mixerSaved, setMixerSaved] = useState(false);
  const discordFeedback = useSavedFeedback();

  async function saveMixer() {
    await mixer.save();
    setMixerSaved(true);
    setTimeout(() => setMixerSaved(false), 2000);
  }

  function updateMeField(patch: Partial<Me>) {
    setMe((prev) => (prev ? { ...prev, ...patch } : prev));
  }

  function updateLink(index: number, patch: Partial<{ label: string; url: string }>) {
    if (!me) return;
    const links = [...(me.links ?? [])];
    links[index] = { ...links[index], ...patch };
    updateMeField({ links });
  }

  function addLink() {
    updateMeField({ links: [...(me?.links ?? []), { label: "", url: "" }] });
  }

  function removeLink(index: number) {
    updateMeField({ links: (me?.links ?? []).filter((_, i) => i !== index) });
  }

  async function toggleVisualEffect(key: "caEnabled" | "moireEnabled" | "exclusiveMediaPlayback", value: boolean) {
    if (!me) return;
    setMe({ ...me, [key]: value });
    await api("/api/account/visual-effects", { method: "PATCH", body: JSON.stringify({ [key]: value }) });
    const storeKey = key === "caEnabled" ? "userCaEnabled" : key === "moireEnabled" ? "userMoireEnabled" : "exclusiveMediaPlayback";
    useSiteEffectsStore.getState().setEffects({ [storeKey]: value });
  }

  async function saveProfile() {
    if (!me) return;
    await api("/api/account/profile", {
      method: "PATCH",
      body: JSON.stringify({ bio: me.bio, signature: (me.signature ?? "").trim() || null, links: (me.links ?? []).filter((l) => l.label.trim() && l.url.trim()) }),
    });
    setProfileSaved(true);
    setTimeout(() => setProfileSaved(false), 2000);
  }

  async function uploadAvatar() {
    let file = avatarInputRef.current?.files?.[0];
    if (!file) return;
    const MAX_BYTES = 1024 * 1024;
    if (file.size > MAX_BYTES) {
      file = await compressImageToMaxSize(file, MAX_BYTES);
      if (file.size > MAX_BYTES) {
        setAvatarError("Image must be 1MB or smaller - couldn't compress it enough automatically.");
        return;
      }
    }
    setAvatarError(null);
    const formData = new FormData();
    formData.append("file", file);
    try {
      const result = await api<{ avatarUrl: string }>("/api/account/avatar", { method: "POST", body: formData });
      setMe((prev) => (prev ? { ...prev, avatarUrl: result.avatarUrl } : prev));
      setProfileAvatarUrl(result.avatarUrl);
      if (avatarInputRef.current) avatarInputRef.current.value = "";
    } catch (err) {
      setAvatarError(err instanceof ApiError ? err.message : "Upload failed");
    }
  }

  const [loadError, setLoadError] = useState<{ message: string; expired: boolean } | null>(null);

  function loadAll() {
    setLoadError(null);
    api<Me>("/api/account/me")
      .then(setMe)
      .catch((err) => {
        const expired = err instanceof ApiError && err.status === 401;
        setLoadError({
          expired,
          message: expired ? "Your session has expired - please log in again." : err instanceof Error ? err.message : "Couldn't load your account.",
        });
      });
    // Secondary data - the page works without it, so a failure here
    // shouldn't block the whole page or surface as an unhandled rejection.
    api<SoundPref[]>("/api/account/sound-prefs").then(setSoundPrefs).catch(() => {});
    api<Sound[]>("/api/notification-sounds").then(setSounds).catch(() => {});
  }

  useEffect(loadAll, []);

  async function changeSoundPref(eventId: number, soundIdStr: string) {
    if (soundIdStr === "__default__") {
      await api(`/api/account/sound-prefs/${eventId}`, { method: "DELETE" });
    } else {
      await api(`/api/account/sound-prefs/${eventId}`, {
        method: "PUT",
        body: JSON.stringify({ soundId: soundIdStr ? Number(soundIdStr) : null }),
      });
    }
    api<SoundPref[]>("/api/account/sound-prefs").then(setSoundPrefs);
  }

  function previewSound(url: string | null) {
    if (url) new Audio(url).play().catch(() => {});
  }


  async function toggleNotification(key: NotifyKey) {
    if (!me) return;
    const next = { ...me, [key]: !me[key] };
    setMe(next);
    await api("/api/account/notifications", { method: "PATCH", body: JSON.stringify({ [key]: next[key] }) });
  }

  async function toggleTopicReply(slug: string, current: boolean) {
    if (!me) return;
    setMe({
      ...me,
      followedChannels: me.followedChannels.map((c) => (c.slug === slug ? { ...c, notifyOnReply: !current } : c)),
    });
    await api(`/api/channels/${slug}/follow/notifications`, {
      method: "PATCH",
      body: JSON.stringify({ notifyOnReply: !current }),
    });
  }

  async function handlePasswordChange(e: FormEvent) {
    e.preventDefault();
    setPasswordMsg(null);
    try {
      await api("/api/account/password", {
        method: "PATCH",
        body: JSON.stringify({ currentPassword: passwords.current, newPassword: passwords.next }),
      });
      setPasswords({ current: "", next: "" });
      setPasswordMsg("Password updated.");
    } catch (err) {
      setPasswordMsg(err instanceof ApiError ? err.message : "Something went wrong");
    }
  }

  async function handleDeleteAccount() {
    if (!confirm("Delete your account? Your messages stay attributed, but you'll be logged out and can't log back in.")) return;
    await api("/api/account", { method: "DELETE" });
    logout();
    navigate("/");
  }

  if (!me) {
    if (loadError) {
      return (
        <div style={{ maxWidth: 480 }}>
          <p>{loadError.message}</p>
          {loadError.expired ? (
            <Link className="btn btn-primary" to="/login">
              Log in
            </Link>
          ) : (
            <button className="btn btn-primary" onClick={loadAll}>
              Retry
            </button>
          )}
        </div>
      );
    }
    return <p>Loading…</p>;
  }

  const checkbox = (key: NotifyKey, label: string) => (
    <div className="field">
      <label>
        <input type="checkbox" checked={me[key] as boolean} onChange={() => toggleNotification(key)} /> {label}
      </label>
    </div>
  );

  return (
    <div style={{ maxWidth: 420 }}>
      <h1>Account</h1>
      {me.collaboratorSlug && (
        <p>
          <Link to={`/collaborator/${me.collaboratorSlug}`}>Their exomusical contributions →</Link>
        </p>
      )}
      <p style={{ color: "var(--text-dim)", fontSize: "0.9rem" }}>
        {me.username} - {me.email}
      </p>

      <div style={{ display: "flex", alignItems: "center", gap: "0.8rem", marginBottom: "1rem" }}>
        <Avatar url={me.avatarUrl} size={56} />
        <div>
          <input ref={avatarInputRef} type="file" accept="image/jpeg,image/png,image/webp" style={{ fontSize: "0.75rem" }} />
          <button className="btn" style={{ display: "block", marginTop: "0.3rem" }} onClick={uploadAvatar}>
            Change picture
          </button>
          <p style={{ fontSize: "0.7rem", color: "var(--text-dim)", margin: "0.2rem 0 0" }}>JPG, PNG, or WEBP, 1MB max.</p>
          {avatarError && <p style={{ fontSize: "0.75rem", color: "var(--accent-danger)" }}>{avatarError}</p>}
        </div>
      </div>

      <h2 style={{ fontSize: "1rem" }}>Visual effects</h2>
      <label style={{ display: "block", fontSize: "0.9rem", marginBottom: "0.3rem" }}>
        <input type="checkbox" checked={me.caEnabled} onChange={(e) => toggleVisualEffect("caEnabled", e.target.checked)} /> Chromatic
        aberration bursts
      </label>
      <label style={{ display: "block", fontSize: "0.9rem", marginBottom: "0.8rem" }}>
        <input type="checkbox" checked={me.moireEnabled} onChange={(e) => toggleVisualEffect("moireEnabled", e.target.checked)} /> Moiré
        effect
      </label>
      <label style={{ display: "block", fontSize: "0.9rem", marginBottom: "0.8rem" }}>
        <input
          type="checkbox"
          checked={me.exclusiveMediaPlayback}
          onChange={(e) => toggleVisualEffect("exclusiveMediaPlayback", e.target.checked)}
        />{" "}
        Only one audio/video plays at a time (starting one pauses any other, including the main player)
      </label>

      <label style={{ display: "block", fontSize: "0.9rem", marginBottom: "0.8rem" }}>
        <input type="checkbox" checked={classic} onChange={(e) => setClassic(e.target.checked)} data-testid="classic-toggle" /> Classic mode: no Probe mode, wipes, overlays or extra sounds (starts on by itself if your device asks for less motion or is low on memory)
      </label>

      {eraState.unlocked && eraState.era !== null && (
        <label style={{ display: "block", fontSize: "0.9rem", marginBottom: "0.8rem" }}>
          <input type="checkbox" checked={eraState.hum} onChange={(e) => eraState.setHum(e.target.checked)} data-testid="hum-toggle" /> Ambient hum: a very quiet drone for the current era ({ERAS[eraState.era]}, day {eraState.days}); pauses while music plays, off in classic mode
        </label>
      )}
      <label style={{ display: "block", fontSize: "0.9rem", marginBottom: "0.5rem" }}>
        Door between sections{" "}
        <select value={doorStyle} onChange={(e) => setDoorStyle(asDoorStyle(e.target.value))} data-testid="door-select" aria-label="Door style">
          <option value="stronghold">Stronghold: nine spikes, octagon frame</option>
          <option value="hex">Hexagon: six panels</option>
        </select>
      </label>
      <label style={{ display: "block", fontSize: "0.9rem", marginBottom: "0.5rem" }}>
        Colours{" "}
        <select value={skin} onChange={(e) => setSkin(asSkin(e.target.value))} data-testid="skin-select" aria-label="Colour scheme">
          <option value="">Default</option>
          {Object.entries(SKINS).map(([id, k]) => <option key={id} value={id}>{k.label} — {k.blurb}</option>)}
        </select>
      </label>
      <label style={{ display: "block", fontSize: "0.9rem", marginBottom: "0.8rem" }}>
        <input type="checkbox" checked={hud} onChange={(e) => setHud(e.target.checked)} data-testid="hud-toggle" /> Visor frame: angled panels, faint scanlines and a curved vignette (off in classic mode)
      </label>

      {(jHas || jOpen) && (
        <label style={{ display: "block", fontSize: "0.9rem", marginBottom: "0.8rem" }}>
          <input type="checkbox" checked={jOn} onChange={(e) => setJOn(e.target.checked)} data-testid="jingle-toggle" /> Pickup sounds: a short recording the first time you scan, hear a track to the end, reply, or finish a Field Log section (off unless you choose; never in classic mode){" "}
          <button type="button" className="btn" onClick={jForget} data-testid="jingle-forget">Let me hear them again</button>
          {jOpen && <span className="home-dim" data-testid="jingle-collective" style={{ display: "block", marginTop: "0.2rem" }}>Moments without a recording get the collective jingle{jSeed && jSeed.credits.length > 0 ? `, read from tracks by ${jSeed.credits.map((c) => c.by).join(", ")} this month` : ""}.</span>}
        </label>
      )}

      <p style={{ fontSize: "0.9rem", marginBottom: "0.5rem" }}><Link to="/?tour=1" data-testid="tour-redo">Take the tour again</Link> <span className="home-dim">— about 30 seconds</span></p>

      <p style={{ fontSize: "0.9rem", marginBottom: "0.8rem" }}><Link to="/field-log" data-testid="settings-field-log">Your Field Log</Link> <span className="home-dim">— what you have probed so far</span></p>

      <h2 style={{ fontSize: "1rem" }}>Bio & links</h2>
      <div className="field">
        <label>Bio</label>
        <textarea rows={3} value={me.bio ?? ""} onChange={(e) => updateMeField({ bio: e.target.value })} />
      </div>
      <div className="field">
        <label htmlFor="account-signature">Signature</label>
        <input id="account-signature" maxLength={120} value={me.signature ?? ""} onChange={(e) => updateMeField({ signature: e.target.value })} placeholder="One line under your posts in chat" />
        <span className="home-dim" style={{ fontSize: "0.8rem" }}>{(me.signature ?? "").length}/120 · shows under each of your posts</span>
      </div>
      <div className="field">
        <label>Links</label>
        {(me.links ?? []).map((l, i) => (
          <div key={i} style={{ display: "flex", gap: "0.3rem", marginBottom: "0.2rem" }}>
            <input placeholder="label" value={l.label} onChange={(e) => updateLink(i, { label: e.target.value })} style={{ width: "35%" }} />
            <input placeholder="https://…" value={l.url} onChange={(e) => updateLink(i, { url: e.target.value })} style={{ flex: 1 }} />
            <button className="btn" onClick={() => removeLink(i)}>
              ×
            </button>
          </div>
        ))}
        <button className="btn" onClick={addLink}>
          Add link
        </button>
      </div>
      <button className="btn btn-primary" onClick={saveProfile}>
        Save bio & links
      </button>
      {profileSaved && <span style={{ marginLeft: "0.6rem", fontSize: "0.85rem", color: "var(--accent-audio)" }}>Saved ✓</span>}

      <h2 style={{ fontSize: "1rem", marginTop: "1.5rem" }}>Sound mixer</h2>
      <p style={{ fontSize: "0.75rem", color: "var(--text-dim)", marginTop: 0 }}>
        Independent volume for notification pings, UI sound effects (like the spacemap scan), and music (tracks and
        the idle ambience loop).
      </p>
      <div className="field">
        <label>Notifications - {Math.round(mixer.notifications * 100)}%</label>
        <input
          type="range"
          min={0}
          max={1}
          step={0.05}
          value={mixer.notifications}
          onChange={(e) => mixer.setVolume("notifications", Number(e.target.value))}
        />
      </div>
      <div className="field">
        <label>Sound effects (when nothing's playing) - {Math.round(mixer.sfxIdle * 100)}%</label>
        <input type="range" min={0} max={1} step={0.05} value={mixer.sfxIdle} onChange={(e) => mixer.setVolume("sfxIdle", Number(e.target.value))} />
      </div>
      <div className="field">
        <label>Sound effects (while music plays) - {Math.round(mixer.sfxPlaying * 100)}%</label>
        <input
          type="range"
          min={0}
          max={1}
          step={0.05}
          value={mixer.sfxPlaying}
          onChange={(e) => mixer.setVolume("sfxPlaying", Number(e.target.value))}
        />
      </div>
      <div className="field">
        <label>Music - {Math.round(mixer.music * 100)}%</label>
        <input
          type="range"
          min={0}
          max={1}
          step={0.05}
          value={mixer.music}
          onChange={(e) => mixer.setVolume("music", Number(e.target.value))}
        />
      </div>
      <button className="btn btn-primary" onClick={saveMixer}>
        Save mixer
      </button>
      {mixerSaved && <span style={{ marginLeft: "0.6rem", fontSize: "0.85rem", color: "var(--accent-audio)" }}>Saved ✓</span>}

      <h2 style={{ fontSize: "1rem" }}>Email notifications</h2>
      {checkbox("notifyWeeklySummary", "Weekly activity summary")}
      {checkbox("notifyDailySummary", "Daily activity summary")}
      {checkbox("notifyFollowedReplies", "New activity in topics I follow (daily at 9:00 a.m. Paris time)")}
      {me.notifyFollowedReplies && me.followedChannels.length > 0 && (
        <div style={{ marginLeft: "1.2rem", marginBottom: "0.5rem" }}>
          {me.followedChannels.map((c) => (
            <div key={c.slug} className="field" style={{ marginBottom: "0.2rem" }}>
              <label style={{ fontSize: "0.85rem" }}>
                <input
                  type="checkbox"
                  checked={c.notifyOnReply}
                  onChange={() => toggleTopicReply(c.slug, c.notifyOnReply)}
                />{" "}
                {c.name}
              </label>
            </div>
          ))}
        </div>
      )}
      {checkbox("notifyPrivateMessage", "New private messages")}
      {checkbox("notifyNews", "Exomusica News")}
      {checkbox("notifyCallsForIdeas", "Calls for ideas")}
      {checkbox("notifyCallsForArtists", "Calls for artists")}

      <h2 style={{ fontSize: "1rem" }}>Discord notifications</h2>
      <div className="field">
        <label>Your Discord user ID (preferred - more reliable)</label>
        <input
          placeholder="e.g. 259653581316161536"
          value={me.discordUserId ?? ""}
          onChange={(e) => setMe({ ...me, discordUserId: e.target.value })}
          onBlur={async () => {
            await api("/api/account/notifications", { method: "PATCH", body: JSON.stringify({ discordUserId: me.discordUserId || null }) });
            discordFeedback.flash();
          }}
        />
        {discordFeedback.saved && <span style={{ fontSize: "0.8rem", color: "var(--accent-audio)" }}>Saved ✓</span>}
        <p style={{ fontSize: "0.75rem", color: "var(--text-dim)", marginTop: "0.2rem" }}>
          In Discord: User Settings → Advanced → enable Developer Mode, then right-click your own name → Copy User
          ID.
        </p>
      </div>
      <div className="field">
        <label>Your Discord username (fallback if no ID set)</label>
        <input
          placeholder="e.g. tachy_bunker"
          value={me.discordUsername ?? ""}
          onChange={(e) => setMe({ ...me, discordUsername: e.target.value })}
          onBlur={async () => {
            await api("/api/account/notifications", { method: "PATCH", body: JSON.stringify({ discordUsername: me.discordUsername || null }) });
            discordFeedback.flash();
          }}
        />
        {discordFeedback.saved && <span style={{ fontSize: "0.8rem", color: "var(--accent-audio)" }}>Saved ✓</span>}
        <p style={{ fontSize: "0.75rem", color: "var(--text-dim)", marginTop: "0.2rem" }}>
          Only used if no ID is set above - requires being in a Discord server the bot is also in.
        </p>
      </div>
      {checkbox("notifyDiscordWeeklySummary", "Weekly activity summary")}
      {checkbox("notifyDiscordDailySummary", "Daily activity summary")}
      {checkbox("notifyDiscordFollowedReplies", "Replies on topics I follow")}
      {checkbox("notifyDiscordPrivateMessage", "New private messages")}
      <p style={{ fontSize: "0.8rem", color: "var(--text-dim)" }}>
        These toggles save correctly. Whether email actually arrives depends on SMTP being configured and working -
        ask an admin if you're not receiving anything you expect to.
      </p>

      <h2 style={{ fontSize: "1rem", marginTop: "1.5rem" }}>Notification sounds</h2>
      {soundPrefs.map((p) => (
        <div key={p.eventId} className="field" style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
          <label style={{ flex: 1, fontSize: "0.85rem" }}>{p.label}</label>
          <select
            value={p.hasOverride ? (p.soundId ?? "") : "__default__"}
            onChange={(e) => changeSoundPref(p.eventId, e.target.value)}
            style={{ fontSize: "0.8rem" }}
          >
            <option value="__default__">Site default</option>
            <option value="">Off</option>
            {sounds.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
          <button className="btn" style={{ padding: "0.1rem 0.5rem" }} onClick={() => previewSound(p.soundUrl)} disabled={!p.soundUrl}>
            ▶
          </button>
        </div>
      ))}
      <div className="field">
        <label>
          <input type="checkbox" checked={!widgetHidden} onChange={(e) => setWidgetHidden(!e.target.checked)} /> Show the
          notification widget
        </label>
      </div>

      <h2 style={{ fontSize: "1rem", marginTop: "1.5rem" }}>Keyboard</h2>
      <label>
        <input
          type="checkbox"
          checked={letterShortcuts}
          onChange={(e) => { setShortcutsOn(e.target.checked); setLetterShortcuts(e.target.checked); }}
        /> Letter shortcuts on desktop (C, B, X, M, G, E). Turn them off if you type those letters into other apps.
      </label>

      <h2 style={{ fontSize: "1rem", marginTop: "1.5rem" }}>Change password</h2>
      <form onSubmit={handlePasswordChange}>
        <div className="field">
          <label htmlFor="current">Current password</label>
          <input
            id="current"
            type="password"
            value={passwords.current}
            onChange={(e) => setPasswords((p) => ({ ...p, current: e.target.value }))}
          />
        </div>
        <div className="field">
          <label htmlFor="next">New password</label>
          <input
            id="next"
            type="password"
            value={passwords.next}
            onChange={(e) => setPasswords((p) => ({ ...p, next: e.target.value }))}
          />
        </div>
        {passwordMsg && <p style={{ fontSize: "0.85rem" }}>{passwordMsg}</p>}
        <button className="btn btn-primary" type="submit">
          Update password
        </button>
      </form>

      <h2 style={{ fontSize: "1rem", marginTop: "1.5rem" }}>Session</h2>
      <button
        className="btn"
        onClick={() => {
          logout();
          navigate("/");
        }}
      >
        Log out
      </button>

      <h2 style={{ fontSize: "1rem", marginTop: "1.5rem" }}>Danger zone</h2>
      <button className="btn btn-danger" onClick={handleDeleteAccount}>
        Delete my account
      </button>
    </div>
  );
}
