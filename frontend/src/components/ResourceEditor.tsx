import { useEffect, useRef, useState } from "react";
import { api } from "../lib/api";
import { playClip } from "../lib/clipPlayer";
import { formatTime, isVideoAddress, parseTime, type ResourceItem } from "../lib/resources";
import { ResourceMedia, ResourcePreview } from "./ResourceParts";

/** A track of the site, offered as a preview source. */
interface TrackHit { id: number; title: string; fileUrl: string; albumTitle: string; branchName: string }
type Msg = { kind: "ok" | "error"; text: string } | null;

/**
 * The author's (or an admin's) edit of a resource, from its card or its page: the words, the file, the cover, the pictures and videos,
 * and the preview. Replacing or removing a file deletes the old one from the server straight away (there is no undo), so those ask first.
 */
export function ResourceEditor({ item, onChanged }: { item: ResourceItem; onChanged: () => void }) {
  const [msg, setMsg] = useState<Msg>(null);
  const [busy, setBusy] = useState(false);

  async function run(action: () => Promise<unknown>, ok: string): Promise<void> {
    setBusy(true); setMsg(null);
    try {
      await action();
      setMsg({ kind: "ok", text: ok });
      onChanged();
    } catch (e) {
      setMsg({ kind: "error", text: e instanceof Error ? e.message : "Something went wrong." });
    } finally { setBusy(false); }
  }

  // ---- the words
  const [title, setTitle] = useState(item.title);
  const [description, setDescription] = useState(item.description ?? "");
  const [tags, setTags] = useState(item.tags.join(", "));
  const [donationware, setDonationware] = useState(!!item.donationware);
  const [paypalUrl, setPaypalUrl] = useState(item.paypalUrl ?? "");
  const saveWords = () => run(() => api(`/api/sample-bank/${item.id}`, { method: "PATCH", body: JSON.stringify({ title, description, tags, donationware, paypalUrl }) }), "Saved.");

  // ---- the file
  const fileRef = useRef<HTMLInputElement>(null);
  function replaceFile() {
    const f = fileRef.current?.files?.[0];
    if (!f) { setMsg({ kind: "error", text: "Choose the new file first." }); return; }
    if (!window.confirm(`Replace “${item.filename}” with “${f.name}”?\n\nThe old file is deleted from the server straight away. This cannot be undone.`)) return;
    const fd = new FormData();
    fd.append("file", f);
    void run(() => api(`/api/sample-bank/${item.id}/file`, { method: "POST", body: fd }), "The file is replaced. The old one is deleted.").then(() => { if (fileRef.current) fileRef.current.value = ""; });
  }

  // ---- the download link: a link (a releases page) is the download instead of the uploaded file
  const [dlLink, setDlLink] = useState("");
  function replaceWithLink() {
    const url = dlLink.trim();
    if (!item.linked && !window.confirm(`Replace “${item.filename}” with this link?

The uploaded file is deleted from the server straight away. This cannot be undone.

${url}`)) return;
    void run(() => api(`/api/sample-bank/${item.id}/link`, { method: "POST", body: JSON.stringify({ url }) }), "The download is now the link. The file is deleted.");
  }

  // ---- the cover
  const coverRef = useRef<HTMLInputElement>(null);
  function replaceCover() {
    const f = coverRef.current?.files?.[0];
    if (!f) { setMsg({ kind: "error", text: "Choose a picture first." }); return; }
    if (item.cover && !window.confirm("Replace the cover picture? The old one is deleted from the server straight away. This cannot be undone.")) return;
    const fd = new FormData();
    fd.append("cover", f);
    void run(() => api(`/api/sample-bank/${item.id}/cover`, { method: "POST", body: fd }), "The cover is replaced.").then(() => { if (coverRef.current) coverRef.current.value = ""; });
  }

  // ---- pictures and videos: the cover first, then the gallery. Each can be removed; links add no file.
  const pics = [item.cover, ...(item.gallery ?? [])].filter((u): u is string => !!u);
  const room = 4 - pics.length;
  const galleryRef = useRef<HTMLInputElement>(null);
  const [link, setLink] = useState("");
  function addPictures() {
    const files = Array.from(galleryRef.current?.files ?? []);
    const fd = new FormData();
    for (const f of files) fd.append("gallery", f);
    if (link.trim()) fd.append("link", link.trim());
    if (files.length === 0 && !link.trim()) { setMsg({ kind: "error", text: "Choose pictures, or paste a link to a picture or video file." }); return; }
    void run(() => api(`/api/sample-bank/${item.id}/gallery`, { method: "POST", body: fd }), "Added.").then(() => { setLink(""); if (galleryRef.current) galleryRef.current.value = ""; });
  }
  function removePicture(url: string, index: number) {
    const what = index === 0 ? "the cover picture" : "this picture";
    if (!window.confirm(`Remove ${what}?\n\nIf it was uploaded, its file is deleted from the server straight away. This cannot be undone.`)) return;
    void run(() => api(`/api/sample-bank/${item.id}/gallery?url=${encodeURIComponent(url)}`, { method: "DELETE" }), "Removed.");
  }

  // ---- the preview: a stretch of an Exomusica track (by its timestamps), or an audio file, or a link
  const [trackQ, setTrackQ] = useState("");
  const [hits, setHits] = useState<TrackHit[]>([]);
  const [picked, setPicked] = useState<TrackHit | null>(null);
  const [startText, setStartText] = useState("0:00");
  const [endText, setEndText] = useState("0:30");
  const [previewLink, setPreviewLink] = useState("");
  const previewRef = useRef<HTMLInputElement>(null);
  useEffect(() => { // searches as one types, after a short pause
    const q = trackQ.trim();
    if (q.length < 2) { setHits([]); return; }
    const t = window.setTimeout(() => {
      api<TrackHit[]>(`/api/sample-bank/search-tracks?q=${encodeURIComponent(q)}`).then(setHits).catch(() => setHits([]));
    }, 250);
    return () => window.clearTimeout(t);
  }, [trackQ]);
  function savePreviewTrack() {
    if (!picked) { setMsg({ kind: "error", text: "Search for a track and pick it first." }); return; }
    const start = parseTime(startText);
    const end = parseTime(endText);
    if (start === null || end === null) { setMsg({ kind: "error", text: "The times look like 1:23 or 83." }); return; }
    if (end <= start) { setMsg({ kind: "error", text: "The end must be after the start." }); return; }
    const fd = new FormData();
    fd.append("trackId", String(picked.id));
    fd.append("start", String(start));
    fd.append("end", String(end));
    void run(() => api(`/api/sample-bank/${item.id}/preview`, { method: "POST", body: fd }), "The preview is set.");
  }
  function savePreviewFile() {
    const f = previewRef.current?.files?.[0];
    const fd = new FormData();
    if (f) fd.append("preview", f); else if (previewLink.trim()) fd.append("link", previewLink.trim()); else { setMsg({ kind: "error", text: "Choose an audio file or paste a link." }); return; }
    void run(() => api(`/api/sample-bank/${item.id}/preview`, { method: "POST", body: fd }), "The preview is set.").then(() => { setPreviewLink(""); if (previewRef.current) previewRef.current.value = ""; });
  }
  const removePreview = () => run(() => api(`/api/sample-bank/${item.id}/preview`, { method: "DELETE" }), "The preview is removed.");
  function listenToPick() {
    const start = parseTime(startText);
    const end = parseTime(endText);
    if (!picked || start === null || end === null || end <= start) { setMsg({ kind: "error", text: "Pick a track and give a start and an end first." }); return; }
    playClip({ url: picked.fileUrl, start, end });
  }

  return (
    <div className="xl-form res-edit" data-testid="resource-editor">
      <section>
        <h3>The words</h3>
        <label>Title <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} aria-label="Title" /></label>
        <label>Description <textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={3} maxLength={2000} aria-label="Description" /></label>
        <label>Tags, comma separated <input value={tags} onChange={(e) => setTags(e.target.value)} aria-label="Tags" /></label>
        <label><input type="checkbox" checked={donationware} onChange={(e) => setDonationware(e.target.checked)} /> Donationware: free to use, with a donate button</label>
        <label>Donate link (optional; blank = the site's donate link) <input value={paypalUrl} onChange={(e) => setPaypalUrl(e.target.value)} placeholder="https://..." aria-label="Donate link" /></label>
        <div><button type="button" className="btn btn-primary" disabled={busy || !title.trim()} onClick={() => void saveWords()}>Save the words</button></div>
      </section>

      <section>
        <h3>The file</h3>
        <span className="home-dim">Current: {item.linked ? "the download link below" : item.filename}</span>
        <input ref={fileRef} type="file" aria-label="New file" />
        <div><button type="button" className="btn" disabled={busy} onClick={replaceFile}>Replace the file</button></div>
      </section>

      <section>
        <h3>…or a download link</h3>
        <span className="home-dim">{item.linked ? "Downloads open this link now. Pasting another one replaces it." : "A link (for example a GitHub releases page) replaces the uploaded file: the file is deleted from the server straight away."}</span>
        <label>Link to the download <input value={dlLink} onChange={(e) => setDlLink(e.target.value)} placeholder="https://github.com/…/releases" aria-label="Download link" /></label>
        <div><button type="button" className="btn" disabled={busy || !dlLink.trim()} onClick={replaceWithLink} data-testid="resource-link-save">Use this link for the download</button></div>
      </section>

      <section>
        <h3>The cover and the pictures</h3>
        {pics.length > 0 && (
          <ul className="res-pics">
            {pics.map((u, i) => (
              <li key={u}>
                <ResourceMedia url={u} className="" />
                <small>{i === 0 ? "cover" : isVideoAddress(u) ? "video" : "picture"}</small>
                <button type="button" className="btn" disabled={busy} onClick={() => removePicture(u, i)} aria-label={`Remove ${i === 0 ? "the cover" : "this picture"}`}>Remove</button>
              </li>
            ))}
          </ul>
        )}
        <label>Cover picture <input ref={coverRef} type="file" accept="image/*" aria-label="New cover picture" /></label>
        <div><button type="button" className="btn" disabled={busy} onClick={replaceCover}>Replace the cover</button></div>
        <label>Pictures (uploads) <input ref={galleryRef} type="file" accept="image/*" multiple aria-label="Pictures to add" /></label>
        <label>…or a link to a picture or video file (https://…/file.mp4) <input value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://…" aria-label="Link to a picture or video" /></label>
        <div className="home-dim">{room > 0 ? `Room for ${room} more (a cover and three more).` : "No room left: remove one first."}</div>
        <div><button type="button" className="btn" disabled={busy || room <= 0} onClick={addPictures}>Add</button></div>
      </section>

      <section>
        <h3>The preview</h3>
        <ResourcePreview item={item} />
        <label>Search an Exomusica track <input value={trackQ} onChange={(e) => setTrackQ(e.target.value)} placeholder="Track title" aria-label="Search tracks" /></label>
        {hits.length > 0 && (
          <ul className="res-pics" style={{ display: "grid", gap: "0.3rem", width: "100%" }}>
            {hits.map((h) => (
              <li key={h.id} className={`res-track-hit${picked?.id === h.id ? " on" : ""}`} style={{ width: "100%" }}>
                <span>{h.title} <small className="home-dim">· {h.albumTitle} · {h.branchName}</small></span>
                <button type="button" className="btn" onClick={() => setPicked(h)} aria-pressed={picked?.id === h.id}>{picked?.id === h.id ? "Picked" : "Use"}</button>
              </li>
            ))}
          </ul>
        )}
        {picked && (
          <div className="res-times">
            <span>From</span>
            <input value={startText} onChange={(e) => setStartText(e.target.value)} aria-label="Preview start" />
            <span>to</span>
            <input value={endText} onChange={(e) => setEndText(e.target.value)} aria-label="Preview end" />
            <span className="home-dim">{formatTime(parseTime(startText) ?? 0)}–{formatTime(parseTime(endText) ?? 0)}</span>
            <button type="button" className="btn" onClick={listenToPick}>Listen</button>
            <button type="button" className="btn btn-primary" disabled={busy} onClick={savePreviewTrack}>Use this stretch as the preview</button>
          </div>
        )}
        <label>…or an audio file <input ref={previewRef} type="file" accept="audio/*" aria-label="Preview audio file" /></label>
        <label>…or a link to one (https://…) <input value={previewLink} onChange={(e) => setPreviewLink(e.target.value)} aria-label="Preview link" /></label>
        <div className="xl-form-row">
          <button type="button" className="btn" disabled={busy} onClick={savePreviewFile}>Save that preview</button>
          {(item.previewClip || item.previewUrl) && <button type="button" className="btn" disabled={busy} onClick={() => void removePreview()}>Remove the preview</button>}
        </div>
      </section>

      {msg && <p role={msg.kind === "error" ? "alert" : "status"} className={msg.kind === "error" ? "an-err" : "home-dim"}>{msg.text}</p>}
    </div>
  );
}
