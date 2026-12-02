import { WelcomeCard } from "../components/WelcomeCard";
import { DigestCard } from "../components/DigestCard";
import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ACTIVITY_ICON } from "../components/ActivityIcons";
import { HomeExplore } from "../components/HomeExplore";
import { FeaturedArticles } from "../components/FeaturedArticles";
import { openDonate } from "../lib/siteActions";
import { EchoCard, StormBanner } from "../components/Resurface";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { useHome, type HomeActivity, type HomeBranch, type HomeCrew, type HomeEvent } from "../lib/home";
import { useProfileStore } from "../lib/profileStore";
import { Username } from "../components/Username";
import { timeAgo } from "../lib/relativeTime";
import { TourGuide } from "../components/TourGuide";
import { useDocumentTitle } from "../lib/useDocumentTitle";
import { GAME_RELEASED } from "../lib/roomFirst";

interface MyStudy { slug: string; title: string; status: string; updatedAt: string; owner: string }
interface DonateInfo { donateNote: string | null; donateGoalLabel: string | null; donateGoalTarget: number | null; donateGoalRaised: number | null; donateGoalUnit: string | null }

function ActivityRow({ a }: { a: HomeActivity }) {
  const Icon = ACTIVITY_ICON[a.kind];
  const voice = a.text.startsWith("sent ") || a.text.startsWith("shared ");
  return (
    <li className="hb-item" data-kind={a.kind}>
      <span className="home-card-head">
        <Icon size={16} />
        <span className="sr-only">{a.label}: </span>
        <Link className="home-card-link home-card-title" to={a.href}>{a.title}</Link>
      </span>
      {a.kind === "chat" && a.by && <span className="home-card-preview">{voice ? <><Username name={a.by} /> {a.text}</> : <><Username name={a.by} />: {a.text}</>}</span>}
      {a.kind === "study" && a.by && <span className="home-card-preview">by <Username name={a.by} /></span>}
      {a.detail && <span className="home-card-preview">{a.detail}</span>}
      <span className="home-dim home-card-meta">{timeAgo(a.at)}</span>
    </li>
  );
}

/** Members as a crew strip: round portraits, a note for performers and a dial for organisers. Name and role appear on tap. */
function CrewStrip({ crew }: { crew: HomeCrew[] }) {
  const [open, setOpen] = useState<string | null>(null);
  if (crew.length === 0) return <p className="home-dim">Everyone aboard, and how to reach them.</p>;
  return (
    <ul className="crew-strip" aria-label="The crew">
      {crew.map((m) => {
        const role = m.organiser && m.performer ? "Organiser and performer" : m.organiser ? "Organiser" : m.performer ? "Performer" : "Member";
        const shown = open === m.username;
        return (
          <li key={m.username} className="crew-item">
            <button type="button" className="crew-face" aria-expanded={shown} aria-label={`${m.username}, ${role}`} onClick={() => setOpen(shown ? null : m.username)}>
              <span className="crew-portrait" style={m.avatarUrl ? { backgroundImage: `url(${m.avatarUrl})` } : undefined} aria-hidden="true">{m.avatarUrl ? "" : m.username.slice(0, 1)}</span>
              {m.performer && <span className="crew-glyph" aria-hidden="true">♪</span>}
              {m.organiser && (
                <span className="crew-glyph crew-dial" aria-hidden="true">
                  <svg viewBox="0 0 12 12"><circle cx="6" cy="6" r="4.2" fill="none" stroke="currentColor" strokeWidth="1.4" /><path d="M6 6 L6 3.2" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" /></svg>
                </span>
              )}
            </button>
            {shown && (
              <div className="crew-card">
                <Username name={m.username} />
                <span className="home-dim">{role}</span>
                <Link to={`/u/${encodeURIComponent(m.username)}`}>Profile</Link>
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** When an event is: "Tonight", "Tomorrow" or "in N days", and the day and month for its stub. An open call has no date: its stub says so. */
function whenOf(e: HomeEvent) {
  if (e.open) return { tag: "Open call", day: "OPEN", mon: "CALL", time: "" };
  const start = new Date(e.at);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const day0 = new Date(start);
  day0.setHours(0, 0, 0, 0);
  const days = Math.round((day0.getTime() - today.getTime()) / 86_400_000);
  const tag = days <= 0 ? "Tonight" : days === 1 ? "Tomorrow" : `in ${days} days`;
  return {
    tag,
    day: String(start.getDate()),
    mon: start.toLocaleDateString(undefined, { month: "short" }).toUpperCase(),
    time: e.allDay ? "All day" : start.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" }),
  };
}

/** Exo-Events as ticket stubs in a row that scrolls sideways: the date sits on a perforated stub. */
function TicketStubs({ events }: { events: HomeEvent[] }) {
  if (events.length === 0) return <p className="home-dim">No events on the calendars yet.</p>;
  return (
    <ul className="ticket-row" aria-label="Upcoming events">
      {events.map((e) => {
        const w = whenOf(e);
        return (
          <li key={`${e.href}-${e.at}-${e.title}`} className="ticket">
            <Link to={e.href} className="ticket-main">
              <span className="ticket-tag">{w.tag}</span>
              <span className="ticket-title">{e.title}</span>
              {e.place && <span className="ticket-place">{e.place}</span>}
              {!e.open && <span className="ticket-cal">{e.calendar}</span>}
            </Link>
            <span className="ticket-stub" aria-hidden="true">
              <span className="ticket-day">{w.day}</span>
              <span className="ticket-mon">{w.mon}</span>
              {w.time && <span className="ticket-time">{w.time}</span>}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

/** A cover with no picture still gets a colour of its own, from its title. */
/** The community at a glance: conversations, members, Exo-Events and Releases. Playlists and members' own music are Releases. */
function HappeningNow({ activity, releases, members, events, crew }: { activity: HomeActivity[]; releases: HomeActivity[]; members: number; events: HomeEvent[]; crew: HomeCrew[] }) {
  const chats = activity.filter((a) => a.kind === "chat").slice(0, 4);
  const other = activity.filter((a) => !["chat", "member", "album", "mix"].includes(a.kind)).slice(0, 6);
  const rows = releases.slice(0, 3); // the three latest releases; all of them are on the Releases page
  return (
    // Two columns on a desktop: Telemetry over Exo-Events on the left, Members over Releases on the right, so each block sits under the one before it with the same gap.
    <div className="hb-grid" data-testid="activity">
      <div className="hb-col">
        <section className="hb hb--conv" aria-labelledby="hb-conv" data-testid="hb-conversations">
          <h3 id="hb-conv" className="hb-title"><Link to="/telemetry">Telemetry</Link></h3>
          {chats.length ? <ul className="hb-list">{chats.map((a, i) => <ActivityRow key={`${a.href}-${i}`} a={a} />)}</ul> : <p className="home-dim">It's quiet right now. Be the first to start something.</p>}
        </section>
        <section className="hb hb--events" aria-labelledby="hb-cult" data-testid="hb-cult">
          <h3 id="hb-cult" className="hb-title"><span className="hb-glyph" aria-hidden="true">✦</span><Link to="/cult">Exo-Events</Link></h3>
          <TicketStubs events={events} />
        </section>
      </div>
      <div className="hb-col">
        <section className="hb hb--members" aria-labelledby="hb-mem" data-testid="hb-members">
          <h3 id="hb-mem" className="hb-title"><span className="hb-glyph" aria-hidden="true">◉</span><Link to="/members">Members</Link> <span className="home-dim hb-count">{members.toLocaleString()}</span></h3>
          <p className="home-dim hb-sub">Who is aboard. Tap a face.</p>
          <CrewStrip crew={crew} />
        </section>
        <section className="hb hb--releases" aria-labelledby="hb-other" data-testid="hb-other">
          <h3 id="hb-other" className="hb-title"><span className="hb-glyph" aria-hidden="true">◆</span><Link to="/releases">Releases</Link></h3>
          {/* Releases are written out like the other kinds of news: title, who, and when. No cover art here. */}
          {rows.length ? <ul className="hb-list">{rows.map((a, i) => <ActivityRow key={`${a.kind}-${a.href}-${i}`} a={a} />)}</ul> : <p className="home-dim">Nothing new released yet.</p>}
        </section>
      </div>
    </div>
  );
}

/** Presence as weather: how many people are in the rooms right now. A total only, no names and no rooms. No line at zero or when it can't be read; it asks once a minute, and not while the tab is hidden. */
function RoomsWeather() {
  const [n, setN] = useState<number | null>(null);
  useEffect(() => {
    if (!GAME_RELEASED) return;
    let alive = true;
    const pull = () => {
      if (document.hidden) return;
      api<{ total: number }>("/api/rooms/online").then((r) => { if (alive) setN(r && typeof r.total === "number" ? r.total : null); }).catch(() => { if (alive) setN(null); });
    };
    pull();
    const timer = window.setInterval(pull, 60_000);
    const onVis = () => { if (!document.hidden) pull(); };
    document.addEventListener("visibilitychange", onVis);
    return () => { alive = false; window.clearInterval(timer); document.removeEventListener("visibilitychange", onVis); };
  }, []);
  if (!n) return null;
  return <p className="home-rooms-live" data-testid="rooms-live">{n === 1 ? "1 person" : `${n.toLocaleString()} people`} in the rooms right now</p>;
}

/** Hidden for now. Set to true to show the "Enter the game" block again. */
const SHOW_CORE_CARD = GAME_RELEASED;

/** The Core room as a picture: the way into the game from the front page. The picture is a static file (public/img/core-room.jpg). The card is left out when the Core is not on the map. */
function CoreRoomCard({ branches }: { branches: HomeBranch[] }) {
  const core = branches.find((b) => b.slug === "core") ?? branches.find((b) => b.parentSlug === null && !b.anchor);
  if (!core) return null;
  return (
    <section className="home-section home-core" aria-labelledby="home-core-h" data-testid="home-core">
      <h2 id="home-core-h" className="sr-only">Enter the game</h2>
      <Link className="home-core-card" to={`/branch/${core.slug}/room`} data-testid="home-core-enter">
        <img className="home-core-img" src="/img/core-room.jpg" width={960} height={540} loading="lazy" decoding="async" alt="" />
        <span className="home-core-text">
          <span className="home-card-tag">Enter the game</span>
          <span className="home-card-title">Walk into the {core.name} room</span>
          <span className="home-dim">Look around, scan what is there, and step through the doors.</span>
        </span>
      </Link>
    </section>
  );
}

export function HomePage() {
  useDocumentTitle("");
  const { user } = useAuth();
  const { home, failed } = useHome();
  const [params] = useSearchParams();
  const hasUnreadPms = useProfileStore((s) => s.hasUnreadPms);
  const [myStudies, setMyStudies] = useState<MyStudy[] | null>(null);

  const [donate, setDonate] = useState<DonateInfo | null>(null);
  useEffect(() => { api<DonateInfo>("/api/site-settings").then(setDonate).catch(() => {}); }, []);

  // Only members' own work needs another request, and only after the page has appeared.
  useEffect(() => {
    if (!user) { setMyStudies(null); return; }
    let alive = true;
    api<MyStudy[]>("/api/studies").then((all) => alive && setMyStudies(all.filter((s) => s.owner === user.username).slice(0, 3))).catch(() => alive && setMyStudies([]));
    return () => { alive = false; };
  }, [user]);

  useEffect(() => { if (home && params.get("branch")) document.getElementById("home-explore")?.scrollIntoView({ block: "start" }); }, [home]); // eslint-disable-line react-hooks/exhaustive-deps

  const stats = home?.stats;
  const goalPct = donate?.donateGoalTarget ? Math.min(100, Math.round(((donate.donateGoalRaised ?? 0) * 100) / donate.donateGoalTarget)) : 0;
  return (
    <div className="home-page" data-testid="home-page">
      <TourGuide />
      {user ? (
        <header className="home-hero" data-testid="home-member-hero" data-tour="hero">
          <h1>Welcome back, {user.username}</h1>
          <DigestCard />
          <WelcomeCard />
          {hasUnreadPms && (
            <div className="home-chips">
              <Link className="home-chip home-chip-alert" to="/pms">New message</Link>
            </div>
          )}
        </header>
      ) : (
        <header className="home-hero home-hero-guest" data-testid="home-visitor-hero">
          <div className="hero-main" data-tour="hero">
            <h1>Alien sonic worlds</h1>
            <p className="home-lede">Expand the horizons of music with us.<br />Chat / Listen / Research / Contribute as an Exomusical community.</p>
          </div>
          <div className="hero-side">
            <Link className="btn btn-primary hero-join" to="/join" data-testid="hero-join">Join</Link>
            <p className="home-stats" data-testid="home-stats" data-tour="stats">
              {stats ? (
                <>
                  <Link to="/members">{stats.members.toLocaleString()} members</Link>
                  <Link to="/soundbay">{stats.tracks.toLocaleString()} tracks</Link>
                  <Link to="/xenolab">{stats.studies.toLocaleString()} studies</Link>
                  <Link to="/soundbay">{stats.branches.toLocaleString()} branches</Link>
                </>
              ) : "\u00a0"}
            </p>
          </div>
        </header>
      )}

      {SHOW_CORE_CARD && home && <CoreRoomCard branches={home.branches} />}

      <div data-tour="branches">{home ? (
        <HomeExplore branches={home.branches} openFull={params.get("map") === "full"} initialSlug={params.get("branch")} />
      ) : (
        <section className="home-section"><h2 className="sr-only">Explore the branches</h2><div className="home-placeholder" aria-busy={!failed}>{failed ? "Couldn't load the branches. Reload to try again." : "Loading…"}</div></section>
      )}

      </div>

      <div className="home-support" data-testid="home-support">
        <button type="button" className="btn nav-donate home-support-btn" onClick={() => openDonate("Homepage")}>💛 Donate</button>
        <Link className="btn home-support-btn" to="/merch">Merch 👚</Link>
      </div>
      {donate && (donate.donateNote || (donate.donateGoalLabel && donate.donateGoalTarget)) ? (
        <div className="home-support-info" data-testid="home-support-info">
          {donate.donateNote && <p className="home-support-note">{donate.donateNote}</p>}
          {donate.donateGoalLabel && donate.donateGoalTarget ? (
            <div className="home-goal">
              <div className="home-goal-bar" role="progressbar" aria-label={donate.donateGoalLabel} aria-valuemin={0} aria-valuemax={donate.donateGoalTarget} aria-valuenow={Math.min(donate.donateGoalRaised ?? 0, donate.donateGoalTarget)}><i style={{ width: `${goalPct}%` }} /></div>
              <p className="home-dim home-goal-text">{donate.donateGoalLabel}: {(donate.donateGoalRaised ?? 0).toLocaleString()} of {donate.donateGoalTarget.toLocaleString()}{donate.donateGoalUnit ? ` ${donate.donateGoalUnit}` : ""} ({goalPct}%)</p>
            </div>
          ) : null}
        </div>
      ) : null}

      {home && <FeaturedArticles />}

      <section className="home-section" aria-labelledby="home-now-h" data-tour="now">
        <h2 id="home-now-h" className="sr-only">Happening now</h2>
        <RoomsWeather />
        {home ? <HappeningNow activity={home.activity} releases={home.releases} members={home.stats.members} events={home.events} crew={home.crew} /> :<div className="home-placeholder" aria-busy={!failed}>{failed ? "Couldn't load the latest activity." : "Loading…"}</div>}
      </section>

      {home && <StormBanner />}
      {home && <EchoCard />}

      {user ? (
        myStudies && myStudies.length > 0 && (
          <section className="home-section" aria-labelledby="home-work-h" data-testid="home-your-work">
            <div className="home-h2-row"><h2 id="home-work-h" className="home-h2">Your work</h2><Link to="/xenolab" className="home-dim">All studies</Link></div>
            <div className="home-grid">
              {myStudies.map((s) => (
                <Link key={s.slug} className="home-card" to={`/study/${s.slug}`}>
                  <span className="home-card-tag">{s.status === "COMPLETE" ? "Complete" : "In progress"}</span>
                  <span className="home-card-title">{s.title}</span>
                  <span className="home-dim home-card-meta">{timeAgo(new Date(s.updatedAt).getTime())}</span>
                </Link>
              ))}
            </div>
          </section>
        )
      ) : (
        <section className="home-join" data-testid="home-join-band" aria-label="Join" data-tour="join">
          <p className="home-dim home-join-text">To chat, create studies, share music, and participate in our cause of musical innovation!</p>
          <Link className="btn btn-primary" to="/join" data-testid="join-us">Join us</Link>
        </section>
      )}

      {user && myStudies && myStudies[0] && (
        <section className="home-section" aria-label="Continue your latest study" data-testid="home-continue-section">
          <Link className="home-card home-continue" to={`/study/${myStudies[0].slug}`} data-testid="home-continue">
            <span className="home-card-tag">Continue your latest study</span>
            <span className="home-card-title">{myStudies[0].title}</span>
            <span className="home-dim">{timeAgo(new Date(myStudies[0].updatedAt).getTime())}</span>
          </Link>
        </section>
      )}
    </div>
  );
}
