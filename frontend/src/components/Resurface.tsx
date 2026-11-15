import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../lib/api";
import { loadMilestones } from "../lib/milestones";
import { left, stormWorthAsking, type StormNow } from "../lib/storm";

interface Echo { text: string; by: string; channelName: string; at: number; href: string }
interface EchoResponse { locked: boolean; echo: Echo | null; pool: Echo[] }
let echoOnce: Promise<EchoResponse | null> | null = null;
const ECHO_TURN_MS = 15_000;

/** Echo (a community milestone): the messages the admin chose, one at a time, turning every 15 seconds and held while the pointer or focus is on it. With none chosen, one old message from a public chat, the same for everyone all day. Renders nothing until the milestone is reached. */
export function EchoCard() {
  const [data, setData] = useState<EchoResponse | null>(null);
  const [turn, setTurn] = useState(0);
  const [held, setHeld] = useState(false);
  useEffect(() => {
    let on = true;
    echoOnce ??= api<EchoResponse>("/api/echo").catch(() => { echoOnce = null; return null; });
    void echoOnce.then((r) => on && setData(r));
    return () => { on = false; };
  }, []);
  const pool = data?.pool?.length ? data.pool : data?.echo ? [data.echo] : [];
  const n = pool.length;
  useEffect(() => {
    if (n < 2 || held) return;
    const t = window.setInterval(() => { if (!document.hidden) setTurn((k) => (k + 1) % n); }, ECHO_TURN_MS);
    return () => window.clearInterval(t);
  }, [n, held]);
  if (n === 0) return null;
  const i = turn % n;
  const cur = pool[i];
  return (
    <section className="home-section echo-card" aria-labelledby="echo-h" data-testid="echo"
      onMouseEnter={() => setHeld(true)} onMouseLeave={() => setHeld(false)}
      onFocus={() => setHeld(true)} onBlur={() => setHeld(false)}>
      <h2 id="echo-h" className="home-h2">Echo</h2>
      <blockquote><Link to={cur.href} data-testid="echo-link">{cur.text}</Link></blockquote>
      <p className="home-dim" style={{ fontSize: "0.85rem" }}>{cur.by} in {cur.channelName}, {new Date(cur.at).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" })}</p>
      {n > 1 && (
        <div className="echo-dots" role="group" aria-label="Choose an echo">
          {pool.map((_, k) => (
            <button key={k} type="button" className="echo-dot" aria-label={`Echo ${k + 1} of ${n}`} aria-pressed={k === i} onClick={() => setTurn(k)} />
          ))}
        </div>
      )}
    </section>
  );
}

/** Signal storm banner (a community milestone): while the storm runs, and for a week after, one line on the homepage. Nothing is asked of the server before the milestone or long after it. */
export function StormBanner() {
  const [s, setS] = useState<StormNow | null>(null);
  useEffect(() => {
    let on = true;
    void loadMilestones().then(async (l) => {
      const m = l.find((x) => x.key === "m-storm");
      if (!on || !m?.reached || !stormWorthAsking(m.reachedAt, Date.now())) return;
      const r = await api<StormNow>("/api/storm"); if (on && r && !r.locked) setS(r);
    }).catch(() => undefined);
    return () => { on = false; };
  }, []);
  if (!s) return null;
  const pct = s.goal ? Math.min(100, Math.floor(((s.count ?? 0) / s.goal) * 100)) : 0;
  return (
    <section className="home-section" aria-label="Signal storm" data-testid="storm-banner">
      <Link to="/storm" className="home-h2" style={{ textDecoration: "none" }}>
        {s.state === "active" ? <>Signal storm · {pct}% · ends in {left((s.endsAt ?? 0) - (s.serverNow ?? 0))}</> : s.full ? <>Signal storm · the Artifact is open</> : <>Signal storm · over, the meter reached {pct}%</>}
      </Link>
    </section>
  );
}

interface Fragment { text: string; title: string; href: string }

/** Index (a community milestone): a passage from a random wiki page, and a button for another. The button appears only once the milestone is reached. */
export function RandomFragment() {
  const [open, setOpen] = useState(false);
  const [frag, setFrag] = useState<Fragment | null>(null);
  const [none, setNone] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => { let on = true; void loadMilestones().then((ms) => on && setOpen(ms.some((m) => m.key === "m-index" && m.reached))).catch(() => undefined); return () => { on = false; }; }, []);
  async function another() {
    setBusy(true); setNone(false);
    try { const r = await api<{ fragment: Fragment | null }>("/api/log/fragment"); setFrag(r?.fragment ?? null); setNone(!r?.fragment); }
    catch { setNone(true); } finally { setBusy(false); }
  }
  if (!open) return null;
  return (
    <section style={{ margin: "1rem 0" }} data-testid="fragment-box">
      <button type="button" className="btn" onClick={() => void another()} disabled={busy} data-testid="fragment-btn">{frag ? "Another fragment" : "Random fragment"}</button>
      {none && <p className="home-dim" role="status">Nothing to show yet.</p>}
      {frag && (
        <blockquote className="fragment" data-testid="fragment">
          <p>{frag.text}</p>
          <p className="home-dim" style={{ fontSize: "0.85rem" }}>from <Link to={frag.href} data-testid="fragment-link">{frag.title}</Link></p>
        </blockquote>
      )}
    </section>
  );
}
