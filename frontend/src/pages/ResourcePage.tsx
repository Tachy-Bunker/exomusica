import { lazy, Suspense, useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { renderArticle } from "../components/ArticleView";
import { Loading } from "../components/Loading";
import { ResourceEditor } from "../components/ResourceEditor";
import { DonationLine, ResourceMedia, ResourcePreview, UnlockBox } from "../components/ResourceParts";
import { Username } from "../components/Username";
import { downloadAttrs, kindWord, type ResourceItem } from "../lib/resources";

// The article editor is heavy: it loads only when someone who may edit this resource opens it.
const ArticleEditor = lazy(() => import("../components/ArticleEditor").then((m) => ({ default: m.ArticleEditor })));

/** A resource's own page: its words, its pictures and videos, its listen, its donate line, its unlock, and its article (written here by its author). */
export function ResourcePage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const [item, setItem] = useState<ResourceItem | null>(null);
  const [missing, setMissing] = useState(false);
  const [editing, setEditing] = useState(false);
  const [writing, setWriting] = useState(false);
  const [article, setArticle] = useState("");
  const [saved, setSaved] = useState<string | null>(null);
  const [balance, setBalance] = useState<number | null>(null);

  const load = useCallback(() => {
    api<ResourceItem>(`/api/sample-bank/${id}`)
      .then((r) => { setItem(r); setArticle((cur) => (writing ? cur : r.article ?? "")); })
      .catch(() => setMissing(true));
  }, [id, writing]);
  useEffect(() => { load(); }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { // contributor points are only fetched for a paid resource a points reward can open
    if (!user || !item?.locked || !item.pointsReward) return;
    api<{ balance: number }>("/api/account/points").then((r) => setBalance(r.balance)).catch(() => {});
  }, [user, item?.locked, item?.pointsReward]); // eslint-disable-line react-hooks/exhaustive-deps

  if (missing) {
    return (
      <div className="res-page">
        <h1>That resource isn’t here.</h1>
        <Link to="/xenolab?tab=resources">Back to the resources</Link>
      </div>
    );
  }
  if (!item) return <Loading />;

  const mayEdit = !!item.canEdit;
  const listensAsFile = item.kind === "AUDIO" && !!item.fileUrl && !item.linked;
  const gallery = item.gallery ?? [];

  async function saveArticle() {
    setSaved(null);
    try {
      await api(`/api/sample-bank/${item!.id}`, { method: "PATCH", body: JSON.stringify({ article }) });
      setSaved("Saved.");
      load();
    } catch (e) {
      setSaved(e instanceof Error ? e.message : "Couldn't save the article.");
    }
  }

  return (
    <div className="res-page" data-testid="resource-page">
      <Link className="home-dim" to="/xenolab?tab=resources">← Resources</Link>
      <header className="res-head">
        {item.cover && <ResourceMedia url={item.cover} alt="" className="res-cover" />}
        <div>
          <h1>{item.title}</h1>
          <span className="home-dim"><Username name={item.owner} />{kindWord(item) && <> · {kindWord(item)}</>}{item.paid && <> · <span className={`res-badge${item.locked ? "" : " open"}`}>{item.locked ? (item.price ? `paid · ${item.price}` : "paid") : "unlocked"}</span></>}{item.donationware && <> · <span className="res-badge open">donationware</span></>}</span>
          {item.tags.length > 0 && <div className="xl-chips">{item.tags.map((t) => <span key={t} className="xl-chip">{t}</span>)}</div>}
        </div>
      </header>
      {item.description && <p className="res-desc">{item.description}</p>}
      {gallery.length > 0 && <div className="res-gallery">{gallery.map((g) => <ResourceMedia key={g} url={g} />)}</div>}
      {!listensAsFile && <ResourcePreview item={item} />}
      {listensAsFile && <audio controls preload="none" src={item.fileUrl!} className="xl-audio" aria-label={`Listen to ${item.title}`} />}
      <DonationLine item={item} />
      <div className="xl-card-actions">
        {item.fileUrl && <a className="btn btn-primary" href={item.fileUrl} {...downloadAttrs(item)}>{item.linked ? "Open the download" : "Download"}</a>}
        {mayEdit && <button type="button" className="btn" aria-expanded={editing} onClick={() => setEditing((v) => !v)}>{editing ? "Close the editing" : "Edit this resource"}</button>}
        {mayEdit && <button type="button" className="btn" aria-expanded={writing} onClick={() => setWriting((v) => !v)}>{writing ? "Close the article" : "Write the article"}</button>}
      </div>
      {item.locked && <UnlockBox item={item} balance={balance} signedIn={!!user} onUnlocked={(url) => setItem((cur) => (cur ? { ...cur, fileUrl: url, locked: false } : cur))} onSpent={setBalance} />}
      {mayEdit && editing && <ResourceEditor item={item} onChanged={load} />}
      {item.article && !writing && <section className="res-article" data-testid="res-article">{renderArticle(item.article, (p) => navigate(p))}</section>}
      {mayEdit && writing && (
        <section className="res-writer" data-testid="res-writer">
          <Suspense fallback={<Loading />}>
            <ArticleEditor body={article} onBodyChange={setArticle} onNavigate={(p) => navigate(p)} ownFiles />
          </Suspense>
          <div className="xl-form-row">
            <button type="button" className="btn btn-primary" onClick={() => void saveArticle()} data-testid="res-article-save">Save the article</button>
            {saved && <span className="home-dim" role="status">{saved}</span>}
          </div>
        </section>
      )}
    </div>
  );
}
