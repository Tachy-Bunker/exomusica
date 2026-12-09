import { useEffect, useState } from "react";
import { useParams, Link, useNavigate } from "react-router-dom";
import { isTypingTarget } from "../lib/isTypingTarget";
import { GAME_RELEASED } from "../lib/roomFirst";
import { useIsDesktop } from "../lib/useIsDesktop";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { MailIcon } from "../components/Icons";
import { CollaboratorBody, type CollaboratorDetail } from "../components/CollaboratorBody";

interface Profile {
  id: number;
  username: string;
  avatarUrl: string | null;
  frame?: string | null;
  bio: string | null;
  links: { label: string; url: string }[] | null;
  isGhost: boolean;
  createdAt: string;
  collaboratorProfile?: { slug: string; name: string; role: string; pictureUrl: string | null } | null;
}

interface Stats {
  signals: number;
  trace: number[];
  studies: { slug: string; title: string; status: string }[];
  footprint?: { posts: number; rooms: number; since: string | null };
}

type RoomFind = { state: "in"; room: { slug: string; name: string } } | { state: "out" } | { state: "hidden" };
/** Find in room: where this member is right now. Shown on every profile, unless the member has switched their room to Hidden: then nothing is shown to anyone. */
function FindInRoom({ username }: { username: string }) {
  const [now, setNow] = useState<RoomFind | null>(null);
  const [shown, setShown] = useState(false);
  const [busy, setBusy] = useState(false);
  const path = `/api/users/${encodeURIComponent(username)}/room`;
  useEffect(() => {
    if (!GAME_RELEASED) return;
    let alive = true;
    setNow(null); setShown(false);
    api<RoomFind>(path).then((r) => { if (alive) setNow(r); }).catch(() => { if (alive) setNow({ state: "out" }); });
    return () => { alive = false; };
  }, [path]);
  if (!GAME_RELEASED || !now || now.state === "hidden") return null;
  const find = () => {
    setBusy(true);
    api<RoomFind>(path).then((r) => setNow(r)).catch(() => setNow({ state: "out" })).finally(() => { setBusy(false); setShown(true); });
  };
  return (
    <div className="pf-find" data-testid="profile-find">
      {!shown
        ? <button type="button" className="btn" data-testid="profile-find-btn" onClick={find} disabled={busy}>Find in room</button>
        : now.state === "in"
          ? <p className="pf-find-result" data-testid="profile-find-result">Right now in <Link to={`/branch/${now.room.slug}/room`}>{now.room.name}</Link></p>
          : <p className="pf-find-result home-dim" data-testid="profile-find-result">Not in a room right now.</p>}
    </div>
  );
}

/** 14 days of messages as a thin bar trace. Pure SVG, no state. */
function Trace({ trace }: { trace: number[] }) {
  const max = Math.max(1, ...trace);
  const w = 280, h = 44, gap = 3, bw = (w - gap * (trace.length - 1)) / trace.length;
  return (
    <svg className="profile-trace" viewBox={`0 0 ${w} ${h}`} role="img" aria-label={`Signals per day, last ${trace.length} days`}>
      {trace.map((n, i) => {
        const bh = n === 0 ? 1.5 : Math.max(3, (n / max) * (h - 2));
        return <rect key={i} x={i * (bw + gap)} y={h - bh} width={bw} height={bh} rx={1} className={n === 0 ? "pt-zero" : "pt-on"}><title>{n} signal{n === 1 ? "" : "s"}</title></rect>;
      })}
    </svg>
  );
}

export function ProfilePage() {
  const navigate = useNavigate();
  const isDesktop = useIsDesktop();
  const [stats, setStats] = useState<Stats | null>(null);
  const { username } = useParams<{ username: string }>();
  const { user } = useAuth();
  const [profile, setProfile] = useState<Profile | null>(null);

  useEffect(() => {
    if (!username) return;
    api<Profile>(`/api/users/${username}`).then(setProfile);
  }, [username]);

  // A member linked to a collaborator shows that collaborator's whole page above their own info.
  const [collab, setCollab] = useState<CollaboratorDetail | null>(null);
  const collabSlug = profile?.collaboratorProfile?.slug ?? null;
  useEffect(() => {
    setCollab(null);
    if (!collabSlug) return;
    let alive = true;
    api<CollaboratorDetail>(`/api/collaborators/${encodeURIComponent(collabSlug)}`).then((c) => { if (alive) setCollab(c); }).catch(() => undefined);
    return () => { alive = false; };
  }, [collabSlug]);

  useEffect(() => {
    if (!username) return;
    setStats(null);
    api<Stats>(`/api/users/${encodeURIComponent(username)}/stats`).then(setStats).catch(() => setStats(null)); // ghosts have none
  }, [username]);

  useEffect(() => {
    if (!isDesktop) return;
    const onKey = (e: KeyboardEvent) => {
      if (isTypingTarget(e.target) || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.code === "KeyR") navigate("/members");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isDesktop, navigate]);

  if (!profile) return <p>Loading…</p>;

  return (
    <div className="page-column" style={{ maxWidth: collab ? 720 : 480 }}>
      <Link to="/members" className="profile-back" data-testid="profile-back">← Members{isDesktop && <kbd>R</kbd>}</Link>
      {collab && (
        <section className="profile-collab" data-testid="profile-collab" aria-label="Collaborator page">
          <CollaboratorBody collaborator={collab} />
          <hr className="profile-divider" />
        </section>
      )}
      <div
        className={profile.frame ? `avatar-${profile.frame}` : undefined}
        data-testid="profile-avatar"
        style={{
          width: 64,
          height: 64,
          borderRadius: "50%",
          background: profile.avatarUrl ? `url(${profile.avatarUrl}) center/cover` : "var(--bg-elevated)",
        }}
      />
      <h1 style={{ display: "flex", alignItems: "center", gap: "0.6rem" }}>
        {profile.username}
        {user && user.username !== profile.username && !profile.isGhost && (
          <Link to={`/pms/${profile.username}`} title="Send a message" style={{ color: "var(--accent-forum)", display: "inline-flex" }}>
            <MailIcon size={18} />
          </Link>
        )}
      </h1>
      {profile.isGhost && <p style={{ color: "var(--text-dim)" }}>This account is no longer active.</p>}
      {profile.bio && <p>{profile.bio}</p>}
      {profile.links && profile.links.length > 0 && (
        <ul>
          {profile.links.map((l) => (
            <li key={l.url}>
              <a href={l.url} target="_blank" rel="noreferrer">
                {l.label}
              </a>
            </li>
          ))}
        </ul>
      )}
      {stats && (
        <section className="profile-stats" data-testid="profile-stats" aria-label="Activity">
          <div className="ps-row">
            <div><b>{stats.signals.toLocaleString()}</b><span>Signals</span></div>
            <div><b>{stats.studies.length}</b><span>{stats.studies.length === 1 ? "Study" : "Studies"}</span></div>
          </div>
          {stats.footprint && stats.footprint.posts > 0 && (
            <div className="ps-row" data-testid="profile-footprint">
              <div><b>{stats.footprint.posts.toLocaleString()}</b><span>{stats.footprint.posts === 1 ? "Post" : "Posts"}</span></div>
              <div><b>{stats.footprint.rooms}</b><span>{stats.footprint.rooms === 1 ? "Room" : "Rooms"}</span></div>
              <div><b>{stats.footprint.since ? new Date(stats.footprint.since).toLocaleDateString("en-GB", { month: "short", year: "numeric", timeZone: "UTC" }) : "–"}</b><span>Here since</span></div>
            </div>
          )}
          <Trace trace={stats.trace} />
          <span className="ps-cap">Signals · last 14 days</span>
          {stats.studies.length > 0 && (
            <ul className="ps-studies">
              {stats.studies.map((s) => <li key={s.slug}><Link to={`/study/${s.slug}`}>{s.title}</Link></li>)}
            </ul>
          )}
        </section>
      )}
      <FindInRoom username={profile.username} />
      {user && user.username !== profile.username && !profile.isGhost && (
        <Link className="btn" to={`/pms/${profile.username}`}>
          Message
        </Link>
      )}
    </div>
  );
}
