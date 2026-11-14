import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "../lib/api";
import { forgetHubs } from "../lib/hubs";
import { renderArticle } from "./ArticleView";
import { ArticleEditor } from "./ArticleEditor";
import { ArticleCredits, CreditsEditor, draftsFrom, saveCredits, type CreditDraft, type CreditEntry } from "./ArticleCredits";

export interface ReleasePage { id: number; slug: string; title: string; contentMarkdown: string; credits?: CreditEntry[] }

/** The Album Release: a wiki-style article under the album's tracks and collaborators. Readers see the text; an admin writes it in the wiki editor. */
export function AlbumRelease({ albumId, page, isAdmin, onChanged }: { albumId: number; page: ReleasePage | null; isAdmin: boolean; onChanged: () => void }) {
  const navigate = useNavigate();
  const [editing, setEditing] = useState(false);
  const [pageId, setPageId] = useState<number | null>(null);
  const [body, setBody] = useState("");
  const [credits, setCredits] = useState<CreditDraft[]>([]);
  const [msg, setMsg] = useState("");

  const hasText = !!page && page.contentMarkdown.trim().length > 0;
  if (!hasText && !isAdmin && !(page?.credits?.length)) return null;

  async function startEdit() {
    setMsg("");
    let current: ReleasePage | null = page;
    if (!current) {
      try {
        current = await api<ReleasePage>(`/api/admin/albums/${albumId}/release`, { method: "POST" });
      } catch {
        setMsg("Could not start the release page.");
        return;
      }
    }
    setPageId(current.id);
    setBody(current.contentMarkdown);
    setCredits(draftsFrom(current.credits));
    setEditing(true);
    onChanged();
  }

  async function save() {
    if (pageId == null) return;
    setMsg("Saving…");
    try {
      await api(`/api/admin/wiki/${pageId}`, { method: "PATCH", body: JSON.stringify({ contentMarkdown: body }) });
      await saveCredits(`/api/admin/wiki/${pageId}/credits`, credits);
      forgetHubs();
      setEditing(false);
      setMsg("");
      onChanged();
    } catch {
      setMsg("Could not save the release.");
    }
  }

  return (
    <section className="album-release" data-testid="album-release" aria-label="Album Release">
      <h2 style={{ fontSize: "1rem", marginTop: "1.5rem" }}>Album Release</h2>
      {editing ? (
        <div className="album-release-edit">
          <ArticleEditor body={body} onBodyChange={setBody} onNavigate={(p) => navigate(p)} />
          <h3 style={{ fontSize: "0.9rem" }}>Credits</h3>
          <CreditsEditor value={credits} onChange={setCredits} />
          <p>
            <button className="btn btn-primary" type="button" onClick={save}>Save release</button>{" "}
            <button className="btn" type="button" onClick={() => setEditing(false)}>Close</button>{" "}
            <span className="home-dim" role="status">{msg}</span>
          </p>
        </div>
      ) : (
        <>
          {hasText ? renderArticle(page!.contentMarkdown, (p) => navigate(p)) : <p className="home-dim">No release text yet.</p>}
          <ArticleCredits credits={page?.credits} />
          {isAdmin && (
            <p>
              <button className="btn" type="button" onClick={startEdit} data-testid="album-release-edit">{page ? "Edit the release" : "Write the Album Release"}</button>{" "}
              <span className="home-dim" role="status">{msg}</span>
            </p>
          )}
        </>
      )}
    </section>
  );
}
