import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../lib/api";

// Credits on an article: the collaborators involved in this one piece, in order, each with a role written for this article only.
// Leaving the role blank shows the collaborator's usual role.

export interface CreditEntry {
  role: string;
  collaborator: { id: number; slug: string | null; name: string; role: string; pictureUrl: string | null };
}

export interface CreditDraft {
  collaboratorId: number;
  name: string;
  role: string;
  defaultRole: string;
}

interface CollabOption { id: number; name: string; role: string }

export const draftsFrom = (credits: CreditEntry[] | undefined): CreditDraft[] =>
  (credits ?? []).map((c) => ({ collaboratorId: c.collaborator.id, name: c.collaborator.name, role: c.role, defaultRole: c.collaborator.role }));

export async function saveCredits(path: string, value: CreditDraft[]): Promise<void> {
  await api(path, { method: "PUT", body: JSON.stringify({ credits: value.map((v) => ({ collaboratorId: v.collaboratorId, role: v.role.trim() })) }) });
}

/** Shown to readers under the text, in the same chip as the album collaborators: picture, name, role. Renders nothing when nobody is credited. */
export function ArticleCredits({ credits }: { credits?: CreditEntry[] }) {
  if (!credits || credits.length === 0) return null;
  return (
    <section className="article-credits" aria-label="Credits" data-testid="article-credits">
      <h2 className="article-credits-title">Credits</h2>
      <div className="credit-chips">
        {credits.map((c) => {
          const role = c.role || c.collaborator.role;
          const card = (
            <>
              <span className="credit-avatar" style={{ background: c.collaborator.pictureUrl ? `url(${c.collaborator.pictureUrl}) center/cover` : "var(--bg-elevated)" }} aria-hidden="true" />
              <span className="credit-name">{c.collaborator.name}</span>
              {role && <span className="credit-role">{role}</span>}
            </>
          );
          return c.collaborator.slug ? (
            <Link key={c.collaborator.id} to={`/collaborator/${c.collaborator.slug}`} className="credit-chip">
              {card}
            </Link>
          ) : (
            <span key={c.collaborator.id} className="credit-chip">
              {card}
            </span>
          );
        })}
      </div>
    </section>
  );
}

/** Writing side: pick collaborators, order them, and give each a role for this article. */
export function CreditsEditor({ value, onChange }: { value: CreditDraft[]; onChange: (next: CreditDraft[]) => void }) {
  const [all, setAll] = useState<CollabOption[]>([]);
  const [pick, setPick] = useState("");
  useEffect(() => {
    api<CollabOption[]>("/api/collaborators").then(setAll).catch(() => setAll([]));
  }, []);

  const taken = new Set(value.map((v) => v.collaboratorId));
  const free = all.filter((c) => !taken.has(c.id));

  function move(i: number, d: number) {
    const j = i + d;
    if (j < 0 || j >= value.length) return;
    const next = [...value];
    [next[i], next[j]] = [next[j], next[i]];
    onChange(next);
  }
  function add() {
    const c = all.find((x) => String(x.id) === pick);
    if (!c) return;
    onChange([...value, { collaboratorId: c.id, name: c.name, role: "", defaultRole: c.role }]);
    setPick("");
  }

  return (
    <div className="credits-editor" data-testid="credits-editor">
      {value.length === 0 && <p className="home-dim">No one credited yet.</p>}
      <ol className="credits-rows">
        {value.map((v, i) => (
          <li key={v.collaboratorId}>
            <span className="credits-name">{v.name}</span>
            <input
              aria-label={`Role of ${v.name} in this piece`}
              placeholder={v.defaultRole || "role"}
              value={v.role}
              maxLength={120}
              onChange={(e) => onChange(value.map((x, k) => (k === i ? { ...x, role: e.target.value } : x)))}
            />
            <button type="button" className="btn" onClick={() => move(i, -1)} disabled={i === 0} aria-label={`Move ${v.name} up`}>↑</button>
            <button type="button" className="btn" onClick={() => move(i, 1)} disabled={i === value.length - 1} aria-label={`Move ${v.name} down`}>↓</button>
            <button type="button" className="btn btn-danger" onClick={() => onChange(value.filter((_, k) => k !== i))} aria-label={`Remove ${v.name}`}>×</button>
          </li>
        ))}
      </ol>
      <div className="credits-add">
        <select value={pick} onChange={(e) => setPick(e.target.value)} aria-label="Add a collaborator">
          <option value="">- add a collaborator -</option>
          {free.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <button type="button" className="btn" onClick={add} disabled={!pick}>Add</button>
      </div>
    </div>
  );
}

/** A study's credits: everyone reads them; its owner edits them here and saves on its own button. */
export function StudyCredits({ studySlug, credits, canEdit, onChange }: { studySlug: string; credits?: CreditEntry[]; canEdit: boolean; onChange: () => void }) {
  const [draft, setDraft] = useState<CreditDraft[]>(() => draftsFrom(credits));
  const [dirty, setDirty] = useState(false);
  const [msg, setMsg] = useState("");
  useEffect(() => {
    if (!dirty) setDraft(draftsFrom(credits));
  }, [credits, dirty]);

  if (!canEdit) return <ArticleCredits credits={credits} />;

  async function save() {
    setMsg("Saving…");
    try {
      await saveCredits(`/api/studies/${studySlug}/credits`, draft);
      setDirty(false);
      setMsg("Saved.");
      onChange();
    } catch {
      setMsg("Could not save the credits.");
    }
  }

  return (
    <section className="article-credits-edit" aria-label="Credits">
      <h3 style={{ fontSize: "0.95rem" }}>Credits</h3>
      <CreditsEditor value={draft} onChange={(next) => { setDraft(next); setDirty(true); }} />
      <p>
        <button className="btn" type="button" onClick={save} disabled={!dirty}>Save credits</button>{" "}
        <span className="home-dim" role="status">{msg}</span>
      </p>
    </section>
  );
}
