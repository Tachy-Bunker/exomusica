import { useEffect, useMemo, useState, type FormEvent } from "react";
import { api, ApiError } from "../../lib/api";

// The homepage's two admin-chosen lists: which releases the Releases block shows (in order), and the messages Echo cycles through.

type ReleaseKind = "album" | "member" | "playlist";
const KINDS: ReleaseKind[] = ["album", "member", "playlist"];
const KIND_LABEL: Record<ReleaseKind, string> = { album: "Album", member: "Member release", playlist: "Community playlist" };
const KIND_TAB: Record<ReleaseKind, string> = { album: "Albums (branches too)", member: "Member releases", playlist: "Playlists" };
const MAX_PINNED = 24;
const keyOf = (kind: string, id: number) => `${kind}:${id}`;

interface Picked { kind: ReleaseKind; refId: number; title: string; sub: string; image: string | null; missing: boolean }
interface Candidate { id: number; slug: string; title: string; sub: string; image: string | null; tracks: number }
interface ReleasesResponse { selected: Picked[]; candidates: Record<ReleaseKind, Candidate[]> }
interface EchoRow { id: number; messageId: number | null; text: string; author: string; channelName: string; href: string }

function Thumb({ src }: { src: string | null }) {
  return src
    ? <img className="hp-thumb" src={src} alt="" width={40} height={40} loading="lazy" decoding="async" />
    : <span className="hp-thumb hp-thumb-empty" aria-hidden="true" />;
}

function ReleasePicker() {
  const [data, setData] = useState<ReleasesResponse | null>(null);
  const [picked, setPicked] = useState<Picked[]>([]);
  const [tab, setTab] = useState<ReleaseKind>("album");
  const [filter, setFilter] = useState("");
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const load = () => api<ReleasesResponse>("/api/admin/home/releases")
    .then((r) => { setData(r); setPicked(r.selected); setDirty(false); })
    .catch(() => setMsg("Couldn't load the releases"));
  useEffect(() => { void load(); }, []);

  const pickedKeys = useMemo(() => new Set(picked.map((p) => keyOf(p.kind, p.refId))), [picked]);
  const shown = useMemo(() => {
    if (!data) return [];
    const q = filter.trim().toLowerCase();
    return data.candidates[tab].filter((c) => !q || c.title.toLowerCase().includes(q) || c.sub.toLowerCase().includes(q)).slice(0, 200);
  }, [data, tab, filter]);

  function move(i: number, d: -1 | 1) {
    const j = i + d;
    if (j < 0 || j >= picked.length) return;
    const next = [...picked];
    [next[i], next[j]] = [next[j], next[i]];
    setPicked(next);
    setDirty(true);
  }
  function remove(i: number) {
    setPicked(picked.filter((_, k) => k !== i));
    setDirty(true);
  }
  function add(c: Candidate, kind: ReleaseKind) {
    if (picked.length >= MAX_PINNED || pickedKeys.has(keyOf(kind, c.id))) return;
    setPicked([...picked, { kind, refId: c.id, title: c.title, sub: c.sub, image: c.image, missing: false }]);
    setDirty(true);
  }
  async function save() {
    setBusy(true);
    setMsg(null);
    try {
      const items = picked.filter((p) => !p.missing).map((p) => ({ kind: p.kind, refId: p.refId }));
      await api("/api/admin/home/releases", { method: "PUT", body: JSON.stringify({ items }) });
      setMsg(items.length ? "Saved." : "Saved. With nothing picked, the homepage shows the newest releases again.");
      await load();
    } catch (err) {
      setMsg(err instanceof ApiError ? err.message : "Couldn't save");
    } finally {
      setBusy(false);
    }
  }

  if (!data) return <section className="hp-panel"><p className="home-dim">{msg ?? "Loading…"}</p></section>;
  return (
    <section className="hp-panel" aria-labelledby="hp-rel-h" data-testid="hp-releases">
      <h2 id="hp-rel-h" className="hp-h2">Releases on the homepage</h2>
      <p className="home-dim">The order here is the order on the homepage. With nothing picked, the newest albums and mixes show automatically.</p>
      <div className="hp-two">
        <div>
          <h3 className="hp-h3">Shown ({picked.length}/{MAX_PINNED})</h3>
          {picked.length === 0 && <p className="home-dim">Automatic.</p>}
          <ol className="hp-list">
            {picked.map((p, i) => (
              <li key={keyOf(p.kind, p.refId)} className="hp-item" data-testid="hp-picked">
                <Thumb src={p.image} />
                <span className="hp-item-text">
                  <b>{p.title}</b> <span className="home-dim">{KIND_LABEL[p.kind]}{p.sub ? ` · ${p.sub}` : ""}{p.missing ? " · no longer there" : ""}</span>
                </span>
                <span className="hp-tools">
                  <button type="button" className="btn" onClick={() => move(i, -1)} disabled={i === 0} aria-label={`Move ${p.title} up`}>↑</button>
                  <button type="button" className="btn" onClick={() => move(i, 1)} disabled={i === picked.length - 1} aria-label={`Move ${p.title} down`}>↓</button>
                  <button type="button" className="btn btn-danger" onClick={() => remove(i)} aria-label={`Remove ${p.title}`}>Remove</button>
                </span>
              </li>
            ))}
          </ol>
          <div className="hp-row">
            <button type="button" className="btn btn-primary" onClick={() => void save()} disabled={!dirty || busy}>Save releases</button>
            <button type="button" className="btn" onClick={() => { setPicked([]); setDirty(true); }} disabled={picked.length === 0 || busy}>Clear (automatic)</button>
            {dirty && <span className="home-dim">Not saved yet</span>}
          </div>
        </div>
        <div>
          <h3 className="hp-h3">Add</h3>
          <div className="hp-tabs">
            {KINDS.map((k) => (
              <button key={k} type="button" className="btn" aria-pressed={tab === k} onClick={() => setTab(k)}>
                {KIND_TAB[k]} ({data.candidates[k].length})
              </button>
            ))}
          </div>
          <input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Filter by title or branch / member" aria-label="Filter releases" />
          <ul className="hp-list hp-cands">
            {shown.map((c) => {
              const has = pickedKeys.has(keyOf(tab, c.id));
              return (
                <li key={c.id} className="hp-item">
                  <Thumb src={c.image} />
                  <span className="hp-item-text">
                    <b>{c.title}</b> <span className="home-dim">{c.sub}{c.tracks ? ` · ${c.tracks} tracks` : ""}</span>
                  </span>
                  <button type="button" className="btn" onClick={() => add(c, tab)} disabled={has || picked.length >= MAX_PINNED}>{has ? "Added" : "Add"}</button>
                </li>
              );
            })}
          </ul>
        </div>
      </div>
      {msg && <p className="home-dim" role="status">{msg}</p>}
    </section>
  );
}

/** One Echo message. Text, who said it and the link save when the field loses focus. */
function EchoLine({ r, first, last, onMove, onChanged, onRemove }: { r: EchoRow; first: boolean; last: boolean; onMove: (d: -1 | 1) => void; onChanged: () => void; onRemove: () => void }) {
  const [text, setText] = useState(r.text);
  const [author, setAuthor] = useState(r.author);
  const [href, setHref] = useState(r.href);
  const [err, setErr] = useState<string | null>(null);
  async function save(patch: Record<string, string>) {
    setErr(null);
    try {
      await api(`/api/admin/echo/${r.id}`, { method: "PATCH", body: JSON.stringify(patch) });
      onChanged();
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : "Couldn't save");
    }
  }
  return (
    <li className="hp-echo-item" data-testid="hp-echo-item">
      <div className="hp-tools">
        <button type="button" className="btn" onClick={() => onMove(-1)} disabled={first} aria-label="Move up">↑</button>
        <button type="button" className="btn" onClick={() => onMove(1)} disabled={last} aria-label="Move down">↓</button>
        <span className="home-dim">{r.messageId ? `From ${r.channelName}` : "Written here"}</span>
        <button type="button" className="btn btn-danger" onClick={onRemove}>Remove</button>
      </div>
      <textarea rows={2} maxLength={600} value={text} onChange={(e) => setText(e.target.value)} onBlur={() => { if (text !== r.text) void save({ text }); }} aria-label="Echo text" />
      <div className="hp-row">
        <input value={author} onChange={(e) => setAuthor(e.target.value)} onBlur={() => { if (author !== r.author) void save({ author }); }} aria-label="Who said it" />
        <input value={href} onChange={(e) => setHref(e.target.value)} onBlur={() => { if (href !== r.href) void save({ href }); }} aria-label="Link to the message" />
      </div>
      {err && <p className="an-err" role="alert">{err}</p>}
    </li>
  );
}

function EchoManager() {
  const [rows, setRows] = useState<EchoRow[] | null>(null);
  const [text, setText] = useState("");
  const [author, setAuthor] = useState("");
  const [link, setLink] = useState("");
  const [msg, setMsg] = useState<string | null>(null);

  const load = () => api<EchoRow[]>("/api/admin/echo").then(setRows).catch(() => setRows([]));
  useEffect(() => { void load(); }, []);

  async function move(i: number, d: -1 | 1) {
    if (!rows) return;
    const j = i + d;
    if (j < 0 || j >= rows.length) return;
    const next = [...rows];
    [next[i], next[j]] = [next[j], next[i]];
    setRows(next);
    try {
      await api("/api/admin/echo/order", { method: "PUT", body: JSON.stringify({ ids: next.map((r) => r.id) }) });
    } catch {
      setMsg("Couldn't change the order");
      await load();
    }
  }
  async function remove(id: number) {
    await api(`/api/admin/echo/${id}`, { method: "DELETE" });
    await load();
  }
  async function add(e: FormEvent) {
    e.preventDefault();
    setMsg(null);
    try {
      await api("/api/admin/echo", { method: "POST", body: JSON.stringify({ text, author, href: link || undefined }) });
      setText("");
      setAuthor("");
      setLink("");
      await load();
    } catch (err) {
      setMsg(err instanceof ApiError ? err.message : "Couldn't add");
    }
  }

  return (
    <section className="hp-panel" aria-labelledby="hp-echo-h" data-testid="hp-echo">
      <h2 id="hp-echo-h" className="hp-h2">Echo</h2>
      <p className="home-dim">The homepage cycles through these, one every 15 seconds, in this order. With none here, it shows the old message of the day. To add a chat message, open its ⋮ menu in the chat and choose Add to Echo.</p>
      {rows === null ? <p className="home-dim">Loading…</p> : rows.length === 0 ? <p className="home-dim">Nothing chosen yet.</p> : (
        <ul className="hp-echo-list">
          {rows.map((r, i) => (
            <EchoLine key={r.id} r={r} first={i === 0} last={i === rows.length - 1} onMove={(d) => void move(i, d)} onChanged={() => void load()} onRemove={() => void remove(r.id)} />
          ))}
        </ul>
      )}
      <form className="hp-echo-add" onSubmit={(e) => void add(e)}>
        <h3 className="hp-h3">Write one here</h3>
        <textarea rows={2} maxLength={600} value={text} onChange={(e) => setText(e.target.value)} placeholder="The words (at least 10 characters)" aria-label="Words" required />
        <div className="hp-row">
          <input value={author} onChange={(e) => setAuthor(e.target.value)} placeholder="Who said it" aria-label="Who said it" required />
          <input value={link} onChange={(e) => setLink(e.target.value)} placeholder="Link (optional, starts with / or https://)" aria-label="Link" />
          <button type="submit" className="btn btn-primary">Add to Echo</button>
        </div>
      </form>
      {msg && <p className="an-err" role="alert">{msg}</p>}
    </section>
  );
}

/** The homepage: the releases block (what is shown, and in what order) and Echo (the messages it cycles through). */
export function HomepageAdminPage() {
  return (
    <div className="hp-admin">
      <h1>Homepage</h1>
      <ReleasePicker />
      <EchoManager />
    </div>
  );
}
