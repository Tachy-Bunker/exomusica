import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { callLabel, callStatus, dateOfDeadline } from "../lib/openCalls";
import { Username } from "../components/Username";
import { SeoFieldsEditor } from "../components/SeoFieldsEditor";
import { Loading } from "../components/Loading";

interface ChallengeSummary { id: number; title: string; prompt: string; active: boolean; closesAt: string | null; submissionCount: number; ogTitle?: string | null; ogDescription?: string | null; ogImageUrl?: string | null }

/** The admin's SEO box of one open call: how a link to it looks. */
function CallSeo({ c, onSaved }: { c: ChallengeSummary; onSaved: () => void }) {
  const [v, setV] = useState({ ogTitle: c.ogTitle ?? "", ogDescription: c.ogDescription ?? "", ogImageUrl: c.ogImageUrl ?? "" });
  const [msg, setMsg] = useState<string | null>(null);
  async function save() {
    try {
      await api(`/api/admin/challenges/${c.id}`, { method: "PATCH", body: JSON.stringify({ ogTitle: v.ogTitle || null, ogDescription: v.ogDescription || null, ogImageUrl: v.ogImageUrl || null }) });
      setMsg("Saved."); onSaved();
    } catch (e) { setMsg(e instanceof Error ? e.message : "Couldn't save"); }
  }
  return (
    <details className="study-seo" data-testid="call-seo">
      <summary>Embed / SEO <span className="home-dim">(admin)</span></summary>
      <SeoFieldsEditor value={v} onChange={(p) => { setMsg(null); setV((cur) => ({ ...cur, ...Object.fromEntries(Object.entries(p).map(([k, val]) => [k, val ?? ""])) })); }} page={{ title: c.title, body: c.prompt, path: `/open-call/${c.id}` }} defaultNote="Blank = the call's title and the start of its prompt." />
      <p><button type="button" className="btn btn-primary" onClick={save}>Save</button> {msg && <span role="status" className="home-dim">{msg}</span>}</p>
    </details>
  );
}
interface Submission { id: number; username: string; trackTitle: string; albumTitle: string; albumSlug: string; coverArtUrl: string | null }
interface ChallengeDetail { id: number; title: string; prompt: string; active: boolean; closesAt: string | null; submissions: Submission[] }

/** A recurring constraint and a thread of what people made of it. Lives in XenoLab's Challenges tab. The newest open one starts open. */
export function ChallengesPanel({ focusId = null }: { focusId?: number | null } = {}) {
  const { user } = useAuth();
  const [challenges, setChallenges] = useState<ChallengeSummary[] | null>(null);
  const [openId, setOpenId] = useState<number | null>(null);
  const [detail, setDetail] = useState<ChallengeDetail | null>(null);
  const [myTracks, setMyTracks] = useState<{ id: number; title: string; albumTitle: string }[]>([]);
  const [chosenTrack, setChosenTrack] = useState<number | "">("");
  const [newTitle, setNewTitle] = useState("");
  const [newPrompt, setNewPrompt] = useState("");
  const [newCloses, setNewCloses] = useState("");
  const [closingOnly, setClosingOnly] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function loadChallenges(autoOpen = false) {
    api<ChallengeSummary[]>("/api/challenges").then((list) => {
      setChallenges(list);
      if (autoOpen) { const first = (focusId !== null ? list.find((c) => c.id === focusId) : undefined) ?? list.find((c) => callStatus(c) !== "closed") ?? list[0]; if (first) { openChallenge(first.id); if (focusId === first.id) window.setTimeout(() => document.getElementById(`call-${first.id}`)?.scrollIntoView({ block: "center" }), 150); } }
    }).catch(() => setChallenges([]));
  }
  useEffect(() => loadChallenges(true), []);

  async function openChallenge(id: number) {
    setOpenId(id);
    setDetail(await api<ChallengeDetail>(`/api/challenges/${id}`));
  }

  useEffect(() => {
    if (!user) return;
    api<{ slug: string }[]>("/api/community-albums?mine=true").then((albums) => {
      Promise.all(albums.map((a) => api<{ tracks: { id: number; title: string }[] }>(`/api/community-albums/${a.slug}`).then((d) => d.tracks.map((t) => ({ id: t.id, title: t.title, albumTitle: a.slug }))))).then((lists) => setMyTracks(lists.flat()));
    }).catch(() => {});
  }, [user]);

  async function submit() {
    if (!openId || !chosenTrack) return;
    setError(null);
    try {
      await api(`/api/challenges/${openId}/submit`, { method: "POST", body: JSON.stringify({ trackId: chosenTrack }) });
      setChosenTrack("");
      openChallenge(openId);
      loadChallenges();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to submit");
    }
  }
  async function withdraw(submissionId: number) {
    await api(`/api/challenge-submissions/${submissionId}`, { method: "DELETE" });
    if (openId) openChallenge(openId);
    loadChallenges();
  }
  async function createChallenge(e: React.FormEvent) {
    e.preventDefault();
    if (!newTitle.trim() || !newPrompt.trim()) return;
    await api("/api/admin/challenges", { method: "POST", body: JSON.stringify({ title: newTitle.trim(), prompt: newPrompt.trim(), closesAt: newCloses || null }) });
    setNewTitle(""); setNewPrompt(""); setNewCloses("");
    loadChallenges();
  }
  async function toggleActive(id: number, active: boolean) {
    await api(`/api/admin/challenges/${id}`, { method: "PATCH", body: JSON.stringify({ active }) });
    loadChallenges();
  }
  async function setDeadline(id: number, day: string) {
    await api(`/api/admin/challenges/${id}`, { method: "PATCH", body: JSON.stringify({ closesAt: day || null }) });
    loadChallenges();
  }

  const shown = challenges?.filter((c) => !closingOnly || callStatus(c) === "closing") ?? [];
  const takesSubmissions = !!detail && callStatus(detail) !== "closed";

  return (
    <div data-testid="challenges-panel">
      <p className="home-dim xl-bar-text">A constraint to make something from. Take one on, then submit a track you made for it.</p>

      {user?.isAdmin && (
        <form onSubmit={createChallenge} className="xl-form">
          <b>New challenge (admin)</b>
          <input placeholder="Title" value={newTitle} onChange={(e) => setNewTitle(e.target.value)} aria-label="Challenge title" />
          <textarea placeholder="The prompt / constraint" value={newPrompt} onChange={(e) => setNewPrompt(e.target.value)} rows={2} aria-label="Challenge prompt" />
          <label className="home-dim">Closes (optional, at the end of that day, UTC) <input type="date" value={newCloses} onChange={(e) => setNewCloses(e.target.value)} aria-label="Closing day of the new challenge" /></label>
          <button className="btn btn-primary" type="submit" style={{ alignSelf: "flex-start" }}>Create</button>
        </form>
      )}

      {challenges === null ? <Loading /> : challenges.length === 0 ? <p className="home-dim">No challenges yet.</p> : (
        <>
          <div className="xl-chips" role="group" aria-label="Show">
            <button className={`xl-chip${!closingOnly ? " on" : ""}`} aria-pressed={!closingOnly} onClick={() => setClosingOnly(false)}>All</button>
            <button className={`xl-chip${closingOnly ? " on" : ""}`} aria-pressed={closingOnly} onClick={() => setClosingOnly(true)}>Closing this week</button>
          </div>
          {shown.length === 0 ? <p className="home-dim">No open call closes this week.</p> : (
        <ul className="xl-cards">
          {shown.map((c) => {
            const status = callStatus(c);
            return (
            <li key={c.id} id={`call-${c.id}`} className={`xl-card${status === "closed" ? " xl-card-closed" : ""}${focusId === c.id ? " xl-card-focus" : ""}`}>
              <div className="xl-card-top">
                <b>{c.title}</b>
                <span className="home-dim">{callLabel(c)} · {c.submissionCount} submission{c.submissionCount !== 1 ? "s" : ""}</span>
              </div>
              {openId !== c.id && <p className="xl-card-text xl-clamp">{c.prompt}</p>}
              <div className="xl-card-actions">
                <button className="btn" aria-expanded={openId === c.id} onClick={() => (openId === c.id ? (setOpenId(null), setDetail(null)) : openChallenge(c.id))}>{openId === c.id ? "Hide" : status !== "closed" ? "Take it on" : "View"}</button>
                {user?.isAdmin && <button className="btn" onClick={() => toggleActive(c.id, !c.active)}>{c.active ? "Close" : "Reopen"}</button>}
                <button className="btn" onClick={() => { void navigator.clipboard?.writeText(`${window.location.origin}/open-call/${c.id}`).catch(() => {}); }} aria-label={`Copy a link to ${c.title}`}>Copy link</button>
              </div>
              {user?.isAdmin && (
                <label className="home-dim" style={{ display: "block", marginTop: "0.4rem", fontSize: "0.85rem" }}>
                  Closes on <input type="date" value={dateOfDeadline(c.closesAt)} onChange={(e) => setDeadline(c.id, e.target.value)} aria-label={`Closing day of ${c.title}`} /> {c.closesAt && <button type="button" className="btn" style={{ fontSize: "0.75rem" }} onClick={() => setDeadline(c.id, "")}>no deadline</button>}
                </label>
              )}
              {user?.isAdmin && <CallSeo c={c} onSaved={() => loadChallenges()} />}

              {openId === c.id && detail && (
                <div className="xl-card-open">
                  <p className="xl-card-text">{detail.prompt}</p>
                  {detail.submissions.length === 0 ? <p className="home-dim">No submissions yet. Be the first.</p> : (
                    <ul className="xl2-list">
                      {detail.submissions.map((s) => (
                        <li key={s.id} className="xl-sub">
                          <span><Link to={`/community-album/${s.albumSlug}`}>{s.trackTitle}</Link> <span className="home-dim"><Username name={s.username} dm /></span></span>
                          {user?.username === s.username && <button className="btn btn-danger" onClick={() => withdraw(s.id)}>withdraw</button>}
                        </li>
                      ))}
                    </ul>
                  )}
                  {!user && takesSubmissions && <p className="home-dim"><Link to="/login">Log in</Link> to submit a track.</p>}
                  {user && takesSubmissions && (
                    <div className="xl-form-row">
                      <select value={chosenTrack} onChange={(e) => setChosenTrack(e.target.value ? Number(e.target.value) : "")} aria-label="Your track to submit" style={{ flex: 1 }}>
                        <option value="">{myTracks.length ? "- pick one of your tracks -" : "- you have no tracks yet -"}</option>
                        {myTracks.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}
                      </select>
                      <button className="btn btn-primary" onClick={submit} disabled={!chosenTrack}>Submit</button>
                    </div>
                  )}
                  {user && takesSubmissions && myTracks.length === 0 && <p className="home-dim">Upload a track first in <Link to="/cult">Cult activities</Link>.</p>}
                  {!takesSubmissions && <p className="home-dim">This call is closed to new tracks.</p>}
                  {error && <p className="an-err" role="alert">{error}</p>}
                </div>
              )}
            </li>
            );
          })}
        </ul>
          )}
        </>
      )}
    </div>
  );
}
