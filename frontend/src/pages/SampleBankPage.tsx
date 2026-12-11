import { Fragment, useEffect, useRef, useState } from "react";
import { api } from "../lib/api";
import { setPendingAnalysis } from "../lib/analyzerHandoff";
import { useAuth } from "../lib/auth";
import { Username } from "../components/Username";
import { Link } from "react-router-dom";
import { Loading } from "../components/Loading";
import { ResourceEditor } from "../components/ResourceEditor";
import { DonationLine, ResourceMedia, ResourcePreview, UnlockBox } from "../components/ResourceParts";
import { downloadAttrs, kindWord, type ResourceItem } from "../lib/resources";

/** Raw material to build with. Lives in XenoLab's Resources tab. A resource's card plays its listen, can be sent to the Analyzer, and (for its author or an admin) edited here or on its own page. */
export function SamplesPanel({ onAnalyze, focusId = null }: { onAnalyze: () => void; focusId?: number | null }) {
  const { user } = useAuth();
  const [items, setItems] = useState<ResourceItem[] | null>(null);
  const [allTags, setAllTags] = useState<string[]>([]);
  const [tagFilter, setTagFilter] = useState("");
  const [adding, setAdding] = useState(false);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [tags, setTags] = useState("");
  const [donationware, setDonationware] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const coverInputRef = useRef<HTMLInputElement>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [copied, setCopied] = useState<number | null>(null);
  const [balance, setBalance] = useState<number | null>(null);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [previewFile, setPreviewFile] = useState<string>("");
  const previewRef = useRef<HTMLInputElement>(null);
  const [previewLink, setPreviewLink] = useState("");
  useEffect(() => { // a linked resource (/resource/12) is brought into view
    if (focusId === null || !items) return;
    document.getElementById(`resource-${focusId}`)?.scrollIntoView({ block: "center" });
  }, [focusId, items === null]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { // contributor points are only fetched when something here can be bought with them
    if (!user || !(items ?? []).some((i) => i.locked && i.pointsReward)) return;
    api<{ balance: number }>("/api/account/points").then((r) => setBalance(r.balance)).catch(() => {});
  }, [user, items === null]); // eslint-disable-line react-hooks/exhaustive-deps
  const unlock = (id: number, fileUrl: string) => setItems((list) => (list ?? []).map((i) => (i.id === id ? { ...i, fileUrl, locked: false } : i)));
  async function copyLink(id: number) {
    try { await navigator.clipboard.writeText(`${window.location.origin}/resource/${id}`); setCopied(id); window.setTimeout(() => setCopied((c) => (c === id ? null : c)), 1800); } catch { /* the link is also the address of the card */ }
  }

  function load() {
    api<ResourceItem[]>(`/api/sample-bank${tagFilter ? `?tag=${encodeURIComponent(tagFilter)}` : ""}`).then((list) => {
      setItems(list);
      if (!tagFilter) setAllTags(topTags(list));
    }).catch(() => setItems([]));
  }
  useEffect(load, [tagFilter]);

  async function upload() {
    const file = fileInputRef.current?.files?.[0];
    if (!file) { setError("Choose a file first."); return; }
    if (!title.trim()) { setError("Give it a title."); return; }
    setError(null);
    const formData = new FormData();
    formData.append("title", title.trim());
    if (description.trim()) formData.append("description", description.trim());
    formData.append("tags", tags);
    formData.append("donationware", donationware ? "true" : "false");
    formData.append("file", file);
    const cover = coverInputRef.current?.files?.[0];
    if (cover) formData.append("cover", cover);
    for (const g of Array.from(galleryInputRef.current?.files ?? []).slice(0, 3)) formData.append("gallery", g);
    const prev = previewRef.current?.files?.[0];
    if (prev) formData.append("preview", prev); else if (previewLink.trim()) formData.append("previewLink", previewLink.trim());
    try {
      await api("/api/sample-bank", { method: "POST", body: formData });
      setTitle(""); setDescription(""); setTags(""); setDonationware(false);
      for (const r of [fileInputRef, coverInputRef, galleryInputRef, previewRef]) if (r.current) r.current.value = "";
      setPreviewLink(""); setPreviewFile("");
      setAdding(false);
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed");
    }
  }

  async function remove(id: number) {
    if (!window.confirm("Delete this resource? Its files are deleted from the server too. This cannot be undone.")) return;
    await api(`/api/sample-bank/${id}`, { method: "DELETE" });
    load();
  }

  async function analyze(item: ResourceItem) {
    if (!item.fileUrl || item.linked) return;
    setBusyId(item.id); setError(null);
    try {
      const res = await fetch(item.fileUrl);
      if (!res.ok) throw new Error();
      setPendingAnalysis({ blob: await res.blob(), name: item.filename });
      onAnalyze();
    } catch {
      setError("Could not load that sample to analyze it.");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div data-testid="samples-panel">
      {user && (
        <div className="xl-bar xl-bar-end">
          <button className="btn btn-primary" aria-expanded={adding} onClick={() => setAdding((v) => !v)}>{adding ? "Cancel" : "Add a resource"}</button>
        </div>
      )}

      {user && adding && (
        <div className="xl-form">
          <input placeholder="Title" value={title} onChange={(e) => setTitle(e.target.value)} aria-label="Sample title" />
          <input placeholder="Description (optional)" value={description} onChange={(e) => setDescription(e.target.value)} aria-label="Description" />
          <input placeholder="Tags, comma separated (field-recording, water, granular)" value={tags} onChange={(e) => setTags(e.target.value)} aria-label="Tags" />
          <label><input type="checkbox" checked={donationware} onChange={(e) => setDonationware(e.target.checked)} /> Donationware: free to use, and people are asked to donate</label>
          <label className="xl-file"><span className="home-dim">The file</span><input ref={fileInputRef} type="file" aria-label="Resource file" /></label>
          <label className="xl-file"><span className="home-dim">A short audio preview (optional; people hear it before they have the file). You can take one from an Exomusica track afterwards.</span><input ref={previewRef} type="file" accept="audio/*" aria-label="Preview audio" data-testid="resource-preview" onChange={(e) => setPreviewFile(e.target.files?.[0]?.name ?? "")} /></label>
          {!previewFile && <input placeholder="…or a link to a preview (https://…)" value={previewLink} onChange={(e) => setPreviewLink(e.target.value)} aria-label="Preview link" />}
          <label className="xl-file"><span className="home-dim">Cover image (optional)</span><input ref={coverInputRef} type="file" accept="image/*" aria-label="Cover image" data-testid="resource-cover" /></label>
          <label className="xl-file"><span className="home-dim">Gallery, up to 3 images (optional; videos and more can be linked after it is added)</span><input ref={galleryInputRef} type="file" accept="image/*" multiple aria-label="Gallery images" data-testid="resource-gallery" onChange={(e) => { if (e.target.files && e.target.files.length > 3) { setError("A gallery holds up to 3 images: only the first 3 will be added."); } }} /></label>
          <div className="xl-form-row"><button className="btn btn-primary" onClick={upload}>Upload</button></div>
        </div>
      )}
      {error && <p className="an-err" role="alert">{error}</p>}

      {allTags.length > 0 && (
        <div className="xl-chips" role="group" aria-label="Filter by tag">
          <button className={`xl-chip${tagFilter === "" ? " on" : ""}`} aria-pressed={tagFilter === ""} onClick={() => setTagFilter("")}>All</button>
          {allTags.map((t) => <button key={t} className={`xl-chip${tagFilter === t ? " on" : ""}`} aria-pressed={tagFilter === t} onClick={() => setTagFilter(tagFilter === t ? "" : t)}>{t}</button>)}
        </div>
      )}

      {items === null ? <Loading /> : items.length === 0 ? (
        <p className="home-dim">{tagFilter ? `Nothing tagged "${tagFilter}".` : "Nothing here yet. Add the first sound."}</p>
      ) : (
        <ul className="xl-cards">
          {items.map((item) => (
            <Fragment key={item.id}>
            <li id={`resource-${item.id}`} className={`xl-card${focusId === item.id ? " xl-card-focus" : ""}`}>
              {item.cover && <img className="xl-cover" src={item.cover} alt="" loading="lazy" />}
              <div className="xl-card-top">
                <b><Link to={`/resource/${item.id}`}>{item.title}</Link></b>
                <span className="home-dim"><Username name={item.owner} />{kindWord(item) && <> · {kindWord(item)}</>}{item.paid && <> · <span className={`res-badge${item.locked ? "" : " open"}`}>{item.locked ? (item.price ? `paid · ${item.price}` : "paid") : "unlocked"}</span></>}{item.donationware && <> · <span className="res-badge open">donationware</span></>}</span>
              </div>
              {item.description && <p className="xl-card-text">{item.description}</p>}
              {item.gallery && item.gallery.length > 0 && <div className="res-gallery">{item.gallery.map((g) => <ResourceMedia key={g} url={g} className="res-thumb" />)}</div>}
              {!(item.kind === "AUDIO" && item.fileUrl && !item.linked) && <ResourcePreview item={item} />}
              {item.kind === "AUDIO" && item.fileUrl && !item.linked && <audio controls preload="none" src={item.fileUrl} className="xl-audio" aria-label={`Preview ${item.title}`} />}
              {item.tags.length > 0 && <div className="xl-chips">{item.tags.map((t) => <button key={t} className="xl-chip" onClick={() => setTagFilter(t)}>{t}</button>)}</div>}
              <DonationLine item={item} />
              {item.locked && <UnlockBox item={item} balance={balance} signedIn={!!user} onUnlocked={(url) => unlock(item.id, url)} onSpent={setBalance} />}
              <div className="xl-card-actions">
                {item.fileUrl && <a className="btn" href={item.fileUrl} {...downloadAttrs(item)}>{item.linked ? "Open the download" : "Download"}</a>}
                {item.kind === "AUDIO" && item.fileUrl && !item.linked && <button className="btn" disabled={busyId === item.id} onClick={() => analyze(item)}>{busyId === item.id ? "Loading…" : "Analyze"}</button>}
                <button className="btn" onClick={() => void copyLink(item.id)} aria-label={`Copy a link to ${item.title}`}>{copied === item.id ? "Link copied" : "Copy link"}</button>
                <Link className="btn" to={`/resource/${item.id}`}>Open the page</Link>
                {item.canEdit && <button className="btn" aria-expanded={editingId === item.id} onClick={() => setEditingId(editingId === item.id ? null : item.id)}>{editingId === item.id ? "Close editing" : "Edit"}</button>}
                {item.canEdit && <button className="btn btn-danger" onClick={() => remove(item.id)}>Delete</button>}
              </div>
            </li>
            {item.canEdit && editingId === item.id && <li className="xl-edit-row"><ResourceEditor item={item} onChanged={load} /></li>}
            </Fragment>
          ))}
        </ul>
      )}
    </div>
  );
}

function topTags(list: ResourceItem[]): string[] {
  const count = new Map<string, number>();
  for (const i of list) for (const t of i.tags) count.set(t, (count.get(t) ?? 0) + 1);
  return [...count.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 12).map(([t]) => t);
}
