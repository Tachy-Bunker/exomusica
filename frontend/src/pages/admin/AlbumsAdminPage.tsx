import { CREDIT_ROLES, CUSTOM_TAG_RE } from "../../lib/creditRoles";
import { TrackSource } from "../../components/admin/TrackSource";
import { useEffect, useRef, useState, type FormEvent, type ChangeEvent } from "react";
import { api, ApiError } from "../../lib/api";
import type { Branch } from "../../lib/types";
import { snippetFor } from "../../lib/markdownSnippet";
import { SeoFieldsEditor } from "../../components/SeoFieldsEditor";
import { GenreTextInput } from "../../components/GenreTextInput";
import { VennGenrePicker } from "../../components/VennGenrePicker";

interface AlbumSummary {
  id: number;
  slug: string;
  title: string;
  composer: string;
}

interface CollaboratorSummary {
  id: number;
  name: string;
  role: string;
}

interface AlbumDetail {
  id: number;
  slug: string;
  title: string;
  composer: string;
  description: string | null;
  contentMarkdown: string | null;
  transition?: string;
  crossfadeMs?: number;
  releasedOn?: string | null;
  orderNo?: number | null;
  numberLabel?: string | null;
  branch?: { id: number; slug: string; name: string };
  coverArtUrl: string | null;
  ogTitle?: string | null;
  ogDescription?: string | null;
  ogImageUrl?: string | null;
  links: { id: number; label: string; url: string; iconUrl: string | null; linkIconId: number | null; linkIcon: { id: number; name: string; url: string } | null }[];
  gallery: { id: number; url: string }[];
  collaborators: { id: number; name: string; role?: string; defaultRole?: string; creditOverride?: string | null }[];
  tracks: { id: number; title: string; fileUrl: string; format: string; position: number; genres: string[]; lyrics: string | null; fromStudySlug?: string | null; fromSketchId?: number | null; composers: { id: number; roles?: string[] }[] }[];
}

export function AlbumsAdminPage() {
  const [branches, setBranches] = useState<Branch[]>([]);
  const [communityAlbums, setCommunityAlbums] = useState<{ id: number; title: string; owner: string }[]>([]);
  const [duplicateSourceId, setDuplicateSourceId] = useState<number | "">("");
  const [duplicating, setDuplicating] = useState(false);
  const [selectedBranchId, setSelectedBranchId] = useState<number | null>(null);
  const [albums, setAlbums] = useState<AlbumSummary[]>([]);
  const [collaborators, setCollaborators] = useState<CollaboratorSummary[]>([]);
  const [albumForm, setAlbumForm] = useState({ slug: "", title: "", composer: "", description: "" });
  const [trackForm, setTrackForm] = useState<{ albumId: number | null; title: string; fileUrl: string; format: string }>({
    albumId: null,
    title: "",
    fileUrl: "",
    format: "MP3",
  });
  const [collabMode, setCollabMode] = useState<"existing" | "new">("existing");
  const [collabForm, setCollabForm] = useState({ albumId: 0, existingId: 0, name: "", role: "" });
  const [error, setError] = useState<string | null>(null);

  const [managingSlug, setManagingSlug] = useState<string | null>(null);
  const [detail, setDetail] = useState<AlbumDetail | null>(null);
  const [linkForm, setLinkForm] = useState({ label: "", url: "" });
  const [editingTrackId, setEditingTrackId] = useState<number | null>(null);
  const [trackEditForm, setTrackEditForm] = useState({ title: "", fileUrl: "", format: "MP3", genres: "", lyrics: "", fromStudySlug: "", fromSketchId: "" });
  const [studyChoices, setStudyChoices] = useState<{ slug: string; title: string }[]>([]);
  const [sketchChoices, setSketchChoices] = useState<{ id: number; attachment: { filename: string } }[]>([]);
  const [editingAlbumInfo, setEditingAlbumInfo] = useState(false);
  const [albumEditForm, setAlbumEditForm] = useState({ title: "", composer: "", description: "", contentMarkdown: "", ogTitle: "", ogDescription: "", ogImageUrl: "", transition: "none", crossfadeSec: 3, releasedOn: "", orderNo: "", numberLabel: "" });
  const contentTextareaRef = useRef<HTMLTextAreaElement>(null);

  async function handleContentMediaUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const formData = new FormData();
    formData.append("file", file);
    const result = await api<{ url: string; mimeType: string; filename: string }>("/api/admin/media", { method: "POST", body: formData });
    const snippet = snippetFor(result.mimeType, result.url, result.filename);
    const el = contentTextareaRef.current;
    const pos = el?.selectionStart ?? albumEditForm.contentMarkdown.length;
    setAlbumEditForm((f) => ({
      ...f,
      contentMarkdown: `${f.contentMarkdown.slice(0, pos)}\n${snippet}\n${f.contentMarkdown.slice(pos)}`,
    }));
    e.target.value = "";
  }
  const coverInput = useRef<HTMLInputElement>(null);
  const galleryInput = useRef<HTMLInputElement>(null);
  const [linkIcons, setLinkIcons] = useState<{ id: number; name: string; url: string }[]>([]);
  useEffect(() => {
    api<{ id: number; name: string; url: string }[]>("/api/link-icons").then(setLinkIcons);
  }, []);

  function loadCollaborators() {
    api<CollaboratorSummary[]>("/api/collaborators").then(setCollaborators);
  }

  useEffect(() => {
    api<Branch[]>("/api/branches").then((b) => {
      setBranches(b);
      if (b[0]) setSelectedBranchId(b[0].id);
    });
    loadCollaborators();
    api<{ id: number; title: string; owner: { username: string } }[]>("/api/community-albums").then((list) =>
      setCommunityAlbums(list.map((a) => ({ id: a.id, title: a.title, owner: a.owner.username }))),
    );
  }, []);

  async function duplicateToBranch() {
    if (!duplicateSourceId || !selectedBranchId) return;
    setDuplicating(true);
    try {
      await api(`/api/admin/community-albums/${duplicateSourceId}/duplicate-to-branch`, {
        method: "POST",
        body: JSON.stringify({ branchId: selectedBranchId }),
      });
      setDuplicateSourceId("");
      loadAlbums();
    } finally {
      setDuplicating(false);
    }
  }

  function loadAlbums() {
    const branch = branches.find((b) => b.id === selectedBranchId);
    if (!branch) return;
    api<AlbumSummary[]>(`/api/branches/${branch.slug}/albums`).then(setAlbums);
  }

  useEffect(loadAlbums, [selectedBranchId, branches]);

  function loadDetail(slug: string) {
    api<AlbumDetail>(`/api/albums/${slug}`).then(setDetail);
  }

  useEffect(() => {
    if (managingSlug) loadDetail(managingSlug);
    else setDetail(null);
  }, [managingSlug]);

  function startEditAlbumInfo() {
    if (!detail) return;
    setAlbumEditForm({
      title: detail.title,
      composer: detail.composer,
      description: detail.description ?? "",
      contentMarkdown: detail.contentMarkdown ?? "",
      ogTitle: detail.ogTitle ?? "",
      ogDescription: detail.ogDescription ?? "",
      ogImageUrl: detail.ogImageUrl ?? "",
      transition: detail.transition ?? "none",
      crossfadeSec: Math.round((detail.crossfadeMs ?? 3000) / 100) / 10,
      releasedOn: detail.releasedOn ? detail.releasedOn.slice(0, 10) : "",
      orderNo: detail.orderNo ? String(detail.orderNo) : "",
      numberLabel: detail.numberLabel ?? "",
    });
    setEditingAlbumInfo(true);
  }

  async function saveAlbumInfo() {
    if (!detail) return;
    await api(`/api/admin/albums/${detail.id}`, { method: "PATCH", body: JSON.stringify({ ...albumEditForm, crossfadeSec: undefined, crossfadeMs: Math.round(albumEditForm.crossfadeSec * 1000), orderNo: albumEditForm.orderNo.trim() ? Number(albumEditForm.orderNo) : null, numberLabel: albumEditForm.numberLabel.trim() || null }) });
    setEditingAlbumInfo(false);
    loadDetail(detail.slug);
    loadAlbums();
  }

  async function handleCreateAlbum(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!selectedBranchId) return;
    try {
      await api("/api/admin/albums", {
        method: "POST",
        body: JSON.stringify({ branchId: selectedBranchId, ...albumForm }),
      });
      setAlbumForm({ slug: "", title: "", composer: "", description: "" });
      loadAlbums();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Something went wrong");
    }
  }

  async function handleAddTrack(e: FormEvent) {
    e.preventDefault();
    if (!trackForm.albumId) return;
    await api(`/api/admin/albums/${trackForm.albumId}/tracks`, {
      method: "POST",
      body: JSON.stringify({ title: trackForm.title, fileUrl: trackForm.fileUrl, format: trackForm.format }),
    });
    setTrackForm({ albumId: trackForm.albumId, title: "", fileUrl: "", format: "MP3" });
    if (managingSlug) loadDetail(managingSlug);
  }

  function startEditTrack(t: { id: number; title: string; fileUrl: string; format: string; genres: string[]; lyrics: string | null; fromStudySlug?: string | null; fromSketchId?: number | null }) {
    setEditingTrackId(t.id);
    setTrackEditForm({ title: t.title, fileUrl: t.fileUrl, format: t.format, genres: t.genres.join(", "), lyrics: t.lyrics ?? "", fromStudySlug: t.fromStudySlug ?? "", fromSketchId: t.fromSketchId ? String(t.fromSketchId) : "" });
    api<{ slug: string; title: string }[]>("/api/studies").then((r) => setStudyChoices(Array.isArray(r) ? r : [])).catch(() => {});
    if (detail?.branch) api<{ id: number; attachment: { filename: string } }[]>(`/api/admin/branches/${detail.branch.id}/sketches`).then((r) => setSketchChoices(Array.isArray(r) ? r : [])).catch(() => {});
  }

  async function saveTrackEdit(id: number) {
    await api(`/api/admin/tracks/${id}`, {
      method: "PATCH",
      body: JSON.stringify({
        ...trackEditForm,
        genres: trackEditForm.genres.split(",").map((g) => g.trim()).filter(Boolean),
        lyrics: trackEditForm.lyrics.trim() || null,
        fromStudySlug: trackEditForm.fromStudySlug || null,
        fromSketchId: trackEditForm.fromSketchId ? Number(trackEditForm.fromSketchId) : null,
      }),
    });
    setEditingTrackId(null);
    if (managingSlug) loadDetail(managingSlug);
  }

  async function moveTrack(index: number, direction: -1 | 1) {
    if (!detail) return;
    const other = detail.tracks[index + direction];
    if (!other) return;
    await api("/api/admin/tracks/swap", {
      method: "POST",
      body: JSON.stringify({ idA: detail.tracks[index].id, idB: other.id }),
    });
    loadDetail(detail.slug);
  }

  async function deleteTrack(id: number) {
    if (!confirm("Delete this track?")) return;
    await api(`/api/admin/tracks/${id}`, { method: "DELETE" });
    if (managingSlug) loadDetail(managingSlug);
  }

  async function handleAddCollaborator(e: FormEvent) {
    e.preventDefault();
    if (!collabForm.albumId) return;
    let collaboratorId = collabForm.existingId;
    if (collabMode === "new") {
      const created = await api<{ id: number }>("/api/admin/collaborators", {
        method: "POST",
        body: JSON.stringify({ name: collabForm.name, role: collabForm.role }),
      });
      collaboratorId = created.id;
      loadCollaborators();
    }
    if (!collaboratorId) return;
    await api(`/api/admin/albums/${collabForm.albumId}/collaborators`, {
      method: "POST",
      body: JSON.stringify({ collaboratorId }),
    });
    setCollabForm({ albumId: collabForm.albumId, existingId: 0, name: "", role: "" });
    if (managingSlug) loadDetail(managingSlug);
  }

  async function handleCoverUpload() {
    const file = coverInput.current?.files?.[0];
    if (!file || !detail) return;
    const formData = new FormData();
    formData.append("file", file);
    await api(`/api/admin/albums/${detail.id}/cover`, { method: "POST", body: formData });
    loadDetail(detail.slug);
  }

  async function handleGalleryUpload() {
    const files = galleryInput.current?.files;
    if (!files || files.length === 0 || !detail) return;
    const formData = new FormData();
    for (const f of files) formData.append("files", f);
    await api(`/api/admin/albums/${detail.id}/gallery`, { method: "POST", body: formData });
    if (galleryInput.current) galleryInput.current.value = "";
    loadDetail(detail.slug);
  }

  async function handleDeleteGalleryImage(id: number) {
    if (!detail) return;
    await api(`/api/admin/gallery-images/${id}`, { method: "DELETE" });
    loadDetail(detail.slug);
  }

  async function handleAddLink(e: FormEvent) {
    e.preventDefault();
    if (!detail) return;
    await api(`/api/admin/albums/${detail.id}/links`, { method: "POST", body: JSON.stringify(linkForm) });
    setLinkForm({ label: "", url: "" });
    loadDetail(detail.slug);
  }

  async function handleDeleteLink(id: number) {
    if (!detail) return;
    await api(`/api/admin/album-links/${id}`, { method: "DELETE" });
    loadDetail(detail.slug);
  }

  async function setLinkIcon(linkId: number, linkIconId: number | null) {
    if (!detail) return;
    await api(`/api/admin/album-links/${linkId}/icon-choice`, { method: "PATCH", body: JSON.stringify({ linkIconId }) });
    loadDetail(detail.slug);
  }

  async function handleToggleComposer(trackId: number, collaboratorId: number, current: { id: number; roles?: string[] }[]) {
    if (!detail) return;
    const ids = current.map((c) => c.id);
    const next = ids.includes(collaboratorId) ? ids.filter((id) => id !== collaboratorId) : [...ids, collaboratorId];
    await saveCredits(trackId, next, current);
  }
  async function toggleRole(trackId: number, collaboratorId: number, role: string, current: { id: number; roles?: string[] }[]) {
    const roles = Object.fromEntries(current.map((c) => [String(c.id), c.id === collaboratorId ? ((c.roles ?? []).includes(role) ? (c.roles ?? []).filter((r) => r !== role) : [...(c.roles ?? []), role]) : (c.roles ?? [])]));
    await saveCredits(trackId, current.map((c) => c.id), current, roles);
  }
  async function saveCredits(trackId: number, ids: number[], current: { id: number; roles?: string[] }[], roles?: Record<string, string[]>) {
    if (!detail) return;
    const keep = roles ?? Object.fromEntries(current.map((c) => [String(c.id), c.roles ?? []])); // changing who is credited keeps everyone's roles
    await api(`/api/admin/tracks/${trackId}/composers`, { method: "PUT", body: JSON.stringify({ collaboratorIds: ids, roles: keep }) });
    loadDetail(detail.slug);
  }

  async function clearTrackComposers(trackId: number) {
    if (!detail) return;
    await api(`/api/admin/tracks/${trackId}/composers`, { method: "PUT", body: JSON.stringify({ collaboratorIds: [] }) });
    loadDetail(detail.slug);
  }

  // The order here is the order on the album page and the order a multi-collaborator track names its authors in the player.
  async function moveAlbumCollaborator(index: number, dir: number) {
    if (!detail) return;
    const ids = detail.collaborators.map((c) => c.id);
    const j = index + dir;
    if (j < 0 || j >= ids.length) return;
    [ids[index], ids[j]] = [ids[j], ids[index]];
    await api(`/api/admin/albums/${detail.id}/collaborators/order`, { method: "PUT", body: JSON.stringify({ collaboratorIds: ids }) });
    loadDetail(detail.slug);
  }

  async function removeAlbumCollaborator(collaboratorId: number) {
    if (!detail) return;
    if (!confirm("Remove this collaborator from the album entirely? This also clears any per-track composer credits for them.")) return;
    await api(`/api/admin/albums/${detail.id}/collaborators/${collaboratorId}`, { method: "DELETE" });
    loadDetail(detail.slug);
  }

  return (
    <div>
      <h1>Albums</h1>

      <div className="field">
        <label htmlFor="branch">Branch</label>
        <select id="branch" value={selectedBranchId ?? ""} onChange={(e) => setSelectedBranchId(Number(e.target.value))}>
          {branches.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
        </select>
      </div>

      <div style={{ border: "1px dashed var(--border)", borderRadius: "var(--radius)", padding: "0.6rem", marginBottom: "1.5rem", maxWidth: 480 }}>
        <h3 style={{ fontSize: "0.9rem", marginTop: 0 }}>Duplicate a community album to this branch</h3>
        <p style={{ fontSize: "0.75rem", color: "var(--text-dim)" }}>
          Copies the album's title, composer, description, cover, and every track into a new official album on the
          currently selected branch above. Add collaborators, links, etc. afterward via the normal edit form.
        </p>
        <div style={{ display: "flex", gap: "0.5rem" }}>
          <select value={duplicateSourceId} onChange={(e) => setDuplicateSourceId(e.target.value ? Number(e.target.value) : "")} style={{ flex: 1 }}>
            <option value="">- select a community album -</option>
            {communityAlbums.map((a) => (
              <option key={a.id} value={a.id}>
                {a.title} - {a.owner}
              </option>
            ))}
          </select>
          <button className="btn btn-primary" onClick={duplicateToBranch} disabled={!duplicateSourceId || duplicating}>
            {duplicating ? "Duplicating…" : "Duplicate"}
          </button>
        </div>
      </div>

      <form onSubmit={handleCreateAlbum} style={{ maxWidth: 380, marginBottom: "1.5rem" }}>
        <h3 style={{ fontSize: "0.9rem" }}>New album</h3>
        <div className="field">
          <input placeholder="slug" required value={albumForm.slug} onChange={(e) => setAlbumForm((f) => ({ ...f, slug: e.target.value }))} />
        </div>
        <div className="field">
          <input placeholder="title" required value={albumForm.title} onChange={(e) => setAlbumForm((f) => ({ ...f, title: e.target.value }))} />
        </div>
        <div className="field">
          <input placeholder="composer" required value={albumForm.composer} onChange={(e) => setAlbumForm((f) => ({ ...f, composer: e.target.value }))} />
        </div>
        <div className="field">
          <textarea placeholder="description" rows={2} value={albumForm.description} onChange={(e) => setAlbumForm((f) => ({ ...f, description: e.target.value }))} />
        </div>
        {error && <p style={{ color: "var(--accent-danger)" }}>{error}</p>}
        <button className="btn btn-primary" type="submit">
          Create album
        </button>
      </form>

      <table style={{ marginBottom: "1.5rem" }}>
        <thead>
          <tr>
            <th>Title</th>
            <th>Composer</th>
            <th>Slug</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {albums.map((a) => (
            <tr key={a.id}>
              <td>{a.title}</td>
              <td>{a.composer}</td>
              <td className="mono">{a.slug}</td>
              <td>
                <button className="btn" onClick={() => setManagingSlug(managingSlug === a.slug ? null : a.slug)}>
                  {managingSlug === a.slug ? "Close" : "Manage"}
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      {detail && (
        <div style={{ border: "1px solid var(--border)", borderRadius: "var(--radius)", padding: "1rem", marginBottom: "1.5rem" }}>
          <h2 style={{ fontSize: "1rem" }}>Managing: {detail.title}</h2>

          {editingAlbumInfo ? (
            <div style={{ maxWidth: 420, marginBottom: "1rem" }}>
              <div className="field">
                <input value={albumEditForm.title} onChange={(e) => setAlbumEditForm((f) => ({ ...f, title: e.target.value }))} placeholder="title" />
              </div>
              <div className="field">
                <input value={albumEditForm.composer} onChange={(e) => setAlbumEditForm((f) => ({ ...f, composer: e.target.value }))} placeholder="composer" />
              </div>
              <div className="field" style={{ display: "flex", gap: "0.5rem", alignItems: "center", flexWrap: "wrap" }} data-testid="album-order">
                <label>Number in its branch{" "}
                  <input type="number" min={1} max={999} value={albumEditForm.orderNo} onChange={(e) => setAlbumEditForm((f) => ({ ...f, orderNo: e.target.value }))} style={{ width: "5rem" }} />
                </label>
                <label>Shown instead of the number{" "}
                  <input value={albumEditForm.numberLabel} onChange={(e) => setAlbumEditForm((f) => ({ ...f, numberLabel: e.target.value }))} placeholder="e.g. V1 or Findings" maxLength={40} style={{ width: "11rem" }} />
                </label>
                <span className="home-dim">Soundbay shows the albums in this order. Leave the number blank to put it after the numbered ones. The label, if set, is what the release line shows, e.g. "V1 - 9 September 2026".</span>
              </div>
              <div className="field" style={{ display: "flex", gap: "0.5rem", alignItems: "center", flexWrap: "wrap" }} data-testid="album-release-date">
                <label>Release date{" "}
                  <input type="date" value={albumEditForm.releasedOn} onChange={(e) => setAlbumEditForm((f) => ({ ...f, releasedOn: e.target.value }))} />
                </label>
                {albumEditForm.releasedOn
                  ? <button type="button" className="btn" onClick={() => setAlbumEditForm((f) => ({ ...f, releasedOn: "" }))}>Make it WIP</button>
                  : <span className="home-dim">WIP (no release date yet)</span>}
              </div>
              <div className="field" style={{ display: "flex", gap: "0.5rem", alignItems: "center", flexWrap: "wrap" }} data-testid="album-transition">
                <label>Between tracks{" "}
                  <select value={albumEditForm.transition} onChange={(e) => setAlbumEditForm((f) => ({ ...f, transition: e.target.value }))}>
                    <option value="none">plain (a short pause)</option>
                    <option value="gapless">gapless</option>
                    <option value="crossfade">crossfade</option>
                  </select>
                </label>
                {albumEditForm.transition === "crossfade" && (
                  <label>overlap <input type="number" min={0.5} max={12} step={0.5} style={{ width: "4.5rem" }} value={albumEditForm.crossfadeSec} onChange={(e) => setAlbumEditForm((f) => ({ ...f, crossfadeSec: Number(e.target.value) || 3 }))} /> s</label>
                )}
                <span style={{ fontSize: "0.72rem", color: "var(--text-dim)" }}>Applies when one track of this album follows another.</span>
              </div>
              <div className="field">
                <textarea
                  rows={2}
                  value={albumEditForm.description}
                  onChange={(e) => setAlbumEditForm((f) => ({ ...f, description: e.target.value }))}
                  placeholder="description"
                />
              </div>
              <div className="field">
                <label>Page content (markdown - text, images, embeds)</label>
                <textarea
                  ref={contentTextareaRef}
                  rows={6}
                  style={{ width: "100%" }}
                  value={albumEditForm.contentMarkdown}
                  onChange={(e) => setAlbumEditForm((f) => ({ ...f, contentMarkdown: e.target.value }))}
                  placeholder="Optional - shown on the album's public page"
                />
                <input type="file" accept="image/*,audio/*,video/*" onChange={handleContentMediaUpload} style={{ fontSize: "0.75rem" }} />
              </div>
              <SeoFieldsEditor
                value={{ ogTitle: albumEditForm.ogTitle, ogDescription: albumEditForm.ogDescription, ogImageUrl: albumEditForm.ogImageUrl }}
                onChange={(patch) => setAlbumEditForm((f) => ({ ...f, ...Object.fromEntries(Object.entries(patch).map(([k, v]) => [k, v ?? ""])) }))}
              />
              <button className="btn btn-primary" onClick={saveAlbumInfo}>
                Save
              </button>{" "}
              <button className="btn" onClick={() => setEditingAlbumInfo(false)}>
                Cancel
              </button>
            </div>
          ) : (
            <div style={{ marginBottom: "1rem" }}>
              <p style={{ fontSize: "0.85rem", color: "var(--text-dim)", marginBottom: "0.3rem" }}>
                {detail.composer}
                {detail.description ? ` - ${detail.description}` : ""}
              </p>
              <button className="btn" onClick={startEditAlbumInfo}>
                Edit title / composer / description
              </button>
            </div>
          )}

          <h3 style={{ fontSize: "0.9rem" }}>Cover art</h3>
          {detail.coverArtUrl && <img src={detail.coverArtUrl} alt="" style={{ width: 100, height: 100, objectFit: "cover", borderRadius: "var(--radius)" }} />}
          <div style={{ display: "flex", gap: "0.5rem", marginTop: "0.4rem" }}>
            <input ref={coverInput} type="file" accept="image/png,image/jpeg,image/webp,image/gif,image/bmp" />
            <button className="btn" onClick={handleCoverUpload}>
              Upload cover
            </button>
          </div>

          <h3 style={{ fontSize: "0.9rem", marginTop: "1rem" }}>Gallery</h3>
          <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap", marginBottom: "0.4rem" }}>
            {detail.gallery.map((g) => (
              <div key={g.id} style={{ position: "relative" }}>
                {/\.(mp4|mov)$/i.test(g.url) ? (
                  <video src={g.url} muted style={{ width: 70, height: 70, objectFit: "cover", borderRadius: "var(--radius)" }} />
                ) : (
                  <img src={g.url} alt="" style={{ width: 70, height: 70, objectFit: "cover", borderRadius: "var(--radius)" }} />
                )}
                <button
                  className="btn btn-danger"
                  style={{ position: "absolute", top: 2, right: 2, padding: "0 0.3rem", fontSize: "0.7rem" }}
                  onClick={() => handleDeleteGalleryImage(g.id)}
                >
                  ×
                </button>
              </div>
            ))}
          </div>
          <div style={{ display: "flex", gap: "0.5rem" }}>
            <input
              ref={galleryInput}
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif,image/bmp,video/mp4,video/quicktime"
              multiple
            />
            <button className="btn" onClick={handleGalleryUpload}>
              Upload to gallery
            </button>
          </div>

          <h3 style={{ fontSize: "0.9rem", marginTop: "1rem" }}>Streaming/download links</h3>
          {detail.links.map((l) => {
            const currentIconUrl = l.linkIcon?.url ?? l.iconUrl;
            return (
              <div key={l.id} style={{ display: "flex", gap: "0.5rem", alignItems: "center", marginBottom: "0.4rem" }}>
                {currentIconUrl && <img src={currentIconUrl} alt="" style={{ width: 20, height: 20, objectFit: "contain" }} />}
                <span style={{ fontSize: "0.85rem" }}>
                  {l.label} - <span style={{ color: "var(--text-dim)" }}>{l.url}</span>
                </span>
                <select
                  value={l.linkIconId ?? ""}
                  onChange={(e) => setLinkIcon(l.id, e.target.value ? Number(e.target.value) : null)}
                  style={{ fontSize: "0.75rem" }}
                >
                  <option value="">No image</option>
                  {linkIcons.map((icon) => (
                    <option key={icon.id} value={icon.id}>
                      {icon.name}
                    </option>
                  ))}
                </select>
                <button className="btn btn-danger" style={{ fontSize: "0.7rem", padding: "0.1rem 0.4rem" }} onClick={() => handleDeleteLink(l.id)}>
                  remove
                </button>
              </div>
            );
          })}
          <form onSubmit={handleAddLink} style={{ display: "flex", gap: "0.5rem", marginTop: "0.4rem" }}>
            <input placeholder="Label (e.g. Bandcamp)" required value={linkForm.label} onChange={(e) => setLinkForm((f) => ({ ...f, label: e.target.value }))} />
            <input placeholder="URL" required value={linkForm.url} onChange={(e) => setLinkForm((f) => ({ ...f, url: e.target.value }))} style={{ flex: 1 }} />
            <button className="btn" type="submit">
              Add link
            </button>
          </form>

          <h3 style={{ fontSize: "0.9rem", marginTop: "1rem" }}>Tracks</h3>
          {detail.tracks.length === 0 && <p style={{ fontSize: "0.85rem", color: "var(--text-dim)" }}>No tracks yet.</p>}
          {detail.tracks.map((t, i) => (
            <div key={t.id} style={{ display: "flex", alignItems: "center", gap: "0.5rem", marginBottom: "0.3rem" }}>
              <div style={{ display: "flex", flexDirection: "column" }}>
                <button className="btn" style={{ padding: "0 0.3rem" }} onClick={() => moveTrack(i, -1)} disabled={i === 0}>
                  ↑
                </button>
                <button
                  className="btn"
                  style={{ padding: "0 0.3rem" }}
                  onClick={() => moveTrack(i, 1)}
                  disabled={i === detail.tracks.length - 1}
                >
                  ↓
                </button>
              </div>
              {editingTrackId === t.id ? (
                <div style={{ display: "flex", flexDirection: "column", gap: "0.3rem", flex: 1 }}>
                  <div style={{ display: "flex", gap: "0.4rem", alignItems: "center", flexWrap: "wrap" }}>
                    <input
                      value={trackEditForm.title}
                      onChange={(e) => setTrackEditForm((f) => ({ ...f, title: e.target.value }))}
                      style={{ flex: 1 }}
                    />
                    <input
                      value={trackEditForm.fileUrl}
                      onChange={(e) => setTrackEditForm((f) => ({ ...f, fileUrl: e.target.value }))}
                      style={{ flex: 2 }}
                    />
                    <select value={trackEditForm.format} onChange={(e) => setTrackEditForm((f) => ({ ...f, format: e.target.value }))}>
                      {["OPUS", "MP3", "FLAC", "WAV", "OGG", "M4A", "AAC"].map((f) => (
                        <option key={f} value={f}>
                          {f}
                        </option>
                      ))}
                    </select>
                    <div style={{ flex: "1 1 100%" }} data-testid="track-replace-audio">
                      <div className="home-dim" style={{ fontSize: "0.8rem" }}>Replace the audio: upload a new file or pick one already on the server. Comments, bookmarks and credits stay with the track.</div>
                      <TrackSource after="Press Save to swap it in." onPick={(p) => setTrackEditForm((f) => ({ ...f, fileUrl: p.fileUrl, format: p.format }))} />
                    </div>
                    <GenreTextInput
                      value={trackEditForm.genres}
                      onChange={(v) => setTrackEditForm((f) => ({ ...f, genres: v }))}
                      placeholder="Genres, comma-separated (for Venn Views)"
                    />
                    <textarea
                      value={trackEditForm.lyrics}
                      onChange={(e) => setTrackEditForm((f) => ({ ...f, lyrics: e.target.value }))}
                      placeholder="Logbook description (shown in the constellation scan panel)"
                      rows={2}
                      style={{ flex: "1 1 100%", fontSize: "0.8rem" }}
                    />
                    <label style={{ flex: "1 1 45%", fontSize: "0.8rem" }}>Came out of study{" "}
                      <select value={trackEditForm.fromStudySlug} onChange={(e) => setTrackEditForm((f) => ({ ...f, fromStudySlug: e.target.value }))} data-testid="track-from-study">
                        <option value="">(none)</option>
                        {studyChoices.map((st) => <option key={st.slug} value={st.slug}>{st.title}</option>)}
                      </select>
                    </label>
                    <label style={{ flex: "1 1 45%", fontSize: "0.8rem" }}>Grew from sketch{" "}
                      <select value={trackEditForm.fromSketchId} onChange={(e) => setTrackEditForm((f) => ({ ...f, fromSketchId: e.target.value }))} data-testid="track-from-sketch">
                        <option value="">(none)</option>
                        {sketchChoices.map((sk) => <option key={sk.id} value={sk.id}>{sk.attachment.filename}</option>)}
                      </select>
                    </label>
                    <button className="btn btn-primary" onClick={() => saveTrackEdit(t.id)}>
                      Save
                    </button>
                    <button className="btn" onClick={() => setEditingTrackId(null)}>
                      Cancel
                    </button>
                  </div>
                  {detail && (
                    <VennGenrePicker
                      contextTracks={detail.tracks.map((dt) => ({ id: dt.id, genres: dt.genres }))}
                      selectedGenres={trackEditForm.genres.split(",").map((g) => g.trim()).filter(Boolean)}
                      onToggleGenres={(genres) => {
                        const currentList = trackEditForm.genres.split(",").map((g) => g.trim()).filter(Boolean);
                        const currentLower = new Set(currentList.map((g) => g.toLowerCase()));
                        const allSelected = genres.every((g) => currentLower.has(g.toLowerCase()));
                        const next = allSelected
                          ? currentList.filter((g) => !genres.map((x) => x.toLowerCase()).includes(g.toLowerCase()))
                          : [...currentList, ...genres.filter((g) => !currentLower.has(g.toLowerCase()))];
                        setTrackEditForm((f) => ({ ...f, genres: next.join(", ") }));
                      }}
                    />
                  )}
                </div>
              ) : (
                <>
                  <span style={{ flex: 1, fontSize: "0.85rem" }}>{t.title}</span>
                  <span className="mono" style={{ fontSize: "0.75rem", color: "var(--text-dim)", flex: 2, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {t.fileUrl}
                  </span>
                  <button className="btn" onClick={() => startEditTrack(t)}>
                    Edit
                  </button>
                  <button className="btn btn-danger" onClick={() => deleteTrack(t.id)}>
                    Delete
                  </button>
                </>
              )}
            </div>
          ))}

          {detail.collaborators.length > 0 && (
            <>
              <h3 style={{ fontSize: "0.9rem", marginTop: "1rem" }}>Album collaborators</h3>
              <div style={{ display: "flex", gap: "0.6rem", flexWrap: "wrap", marginBottom: "0.6rem" }}>
                {detail.collaborators.map((c, i, all) => (
                  <div
                    key={c.id}
                    style={{ display: "flex", alignItems: "center", gap: "0.4rem", border: "1px solid var(--border)", borderRadius: "var(--radius)", padding: "0.2rem 0.5rem" }}
                  >
                    <button className="btn" style={{ fontSize: "0.7rem", padding: "0 0.4rem" }} disabled={i === 0} onClick={() => moveAlbumCollaborator(i, -1)} aria-label={`Move ${c.name} up`}>↑</button>
                    <button className="btn" style={{ fontSize: "0.7rem", padding: "0 0.4rem" }} disabled={i === all.length - 1} onClick={() => moveAlbumCollaborator(i, 1)} aria-label={`Move ${c.name} down`}>↓</button>
                    <span style={{ fontSize: "0.85rem" }}>{c.name}</span>
                    <CreditOverride key={`${c.id}-${c.creditOverride ?? ""}`} albumId={detail.id} collaboratorId={c.id} name={c.name} defaultRole={c.defaultRole ?? ""} value={c.creditOverride ?? null} onSaved={() => loadDetail(detail.slug)} />
                    <button className="btn btn-danger" style={{ fontSize: "0.7rem", padding: "0 0.4rem" }} onClick={() => removeAlbumCollaborator(c.id)}>
                      Remove
                    </button>
                  </div>
                ))}
              </div>

              <h3 style={{ fontSize: "0.9rem", marginTop: "1rem" }}>Per-track composer</h3>
              {detail.tracks.map((t) => (
                <div key={t.id} style={{ marginBottom: "0.4rem" }}>
                  <div style={{ fontSize: "0.85rem", marginBottom: "0.1rem", display: "flex", alignItems: "center", gap: "0.5rem" }}>
                    {t.title}
                    {t.composers.length > 0 && (
                      <button className="btn" style={{ fontSize: "0.7rem", padding: "0 0.4rem" }} onClick={() => clearTrackComposers(t.id)}>
                        Clear composer
                      </button>
                    )}
                  </div>
                  <div style={{ display: "flex", gap: "0.8rem", flexWrap: "wrap" }}>
                    {detail.collaborators.map((c) => (
                      <label key={c.id} style={{ fontSize: "0.8rem" }}>
                        <input
                          type="checkbox"
                          checked={t.composers.some((tc) => tc.id === c.id)}
                          onChange={() =>
                            handleToggleComposer(
                              t.id,
                              c.id,
                              t.composers,
                            )
                          }
                        />{" "}
                        {c.name}
                      </label>
                    ))}
                  </div>
                  {t.composers.map((tc) => (
                    <div key={tc.id} style={{ display: "flex", gap: "0.3rem", flexWrap: "wrap", alignItems: "center", marginTop: "0.25rem", fontSize: "0.72rem" }} data-testid="credit-roles">
                      <span className="home-dim">{detail.collaborators.find((c) => c.id === tc.id)?.name} did:</span>
                      {CREDIT_ROLES.map((r) => (
                        <button key={r} type="button" className={`btn${(tc.roles ?? []).includes(r) ? " btn-primary" : ""}`} style={{ fontSize: "0.7rem", padding: "0 0.4rem" }} aria-pressed={(tc.roles ?? []).includes(r)} onClick={() => toggleRole(t.id, tc.id, r, t.composers)}>{r}</button>
                      ))}
                      {(tc.roles ?? []).filter((r) => !(CREDIT_ROLES as readonly string[]).includes(r)).map((r) => (
                        <button key={`custom-${r}`} type="button" className="btn btn-primary" style={{ fontSize: "0.7rem", padding: "0 0.4rem" }} aria-pressed title="Remove this tag" onClick={() => toggleRole(t.id, tc.id, r, t.composers)}>{r} ×</button>
                      ))}
                      <CustomTagField onAdd={(tag) => { if (!(tc.roles ?? []).includes(tag)) toggleRole(t.id, tc.id, tag, t.composers); }} />
                    </div>
                  ))}
                </div>
              ))}
            </>
          )}
        </div>
      )}

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "2rem" }}>
        <form onSubmit={handleAddTrack}>
          <h3 style={{ fontSize: "0.9rem" }}>Add track</h3>
          <div className="field">
            <select
              value={trackForm.albumId ?? ""}
              onChange={(e) => setTrackForm((f) => ({ ...f, albumId: Number(e.target.value) }))}
            >
              <option value="" disabled>
                Choose album…
              </option>
              {albums.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.title}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <input placeholder="track title" required value={trackForm.title} onChange={(e) => setTrackForm((f) => ({ ...f, title: e.target.value }))} />
          </div>
          <TrackSource onPick={(t) => setTrackForm((f) => ({ ...f, title: f.title || t.title, fileUrl: t.fileUrl, format: t.format }))} />
          <div className="field">
            <input placeholder="file URL" required value={trackForm.fileUrl} onChange={(e) => setTrackForm((f) => ({ ...f, fileUrl: e.target.value }))} />
          </div>
          <div className="field">
            <select value={trackForm.format} onChange={(e) => setTrackForm((f) => ({ ...f, format: e.target.value }))}>
              {["OPUS", "MP3", "FLAC", "WAV", "OGG", "M4A", "AAC"].map((f) => (
                <option key={f} value={f}>
                  {f}
                </option>
              ))}
            </select>
          </div>
          <button className="btn btn-primary" type="submit">
            Add track
          </button>
        </form>

        <form onSubmit={handleAddCollaborator}>
          <h3 style={{ fontSize: "0.9rem" }}>Add collaborator to album</h3>
          <div className="field">
            <select
              value={collabForm.albumId || ""}
              onChange={(e) => setCollabForm((f) => ({ ...f, albumId: Number(e.target.value) }))}
            >
              <option value="" disabled>
                Choose album…
              </option>
              {albums.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.title}
                </option>
              ))}
            </select>
          </div>
          <div style={{ display: "flex", gap: "1rem", marginBottom: "0.5rem", fontSize: "0.85rem" }}>
            <label>
              <input type="radio" checked={collabMode === "existing"} onChange={() => setCollabMode("existing")} /> Existing
            </label>
            <label>
              <input type="radio" checked={collabMode === "new"} onChange={() => setCollabMode("new")} /> New
            </label>
          </div>
          {collabMode === "existing" ? (
            <div className="field">
              <select
                value={collabForm.existingId || ""}
                onChange={(e) => setCollabForm((f) => ({ ...f, existingId: Number(e.target.value) }))}
              >
                <option value="" disabled>
                  Choose collaborator…
                </option>
                {collaborators.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} - {c.role}
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <>
              <div className="field">
                <input placeholder="name" required value={collabForm.name} onChange={(e) => setCollabForm((f) => ({ ...f, name: e.target.value }))} />
              </div>
              <div className="field">
                <input placeholder="role" required value={collabForm.role} onChange={(e) => setCollabForm((f) => ({ ...f, role: e.target.value }))} />
              </div>
            </>
          )}
          <button className="btn btn-primary" type="submit">
            Add & link
          </button>
        </form>
      </div>
    </div>
  );
}

/** A free-text tag for one person on one track: lower-cased, spaces collapsed, validated before it is sent. */
/** This album's own credit for a collaborator (e.g. Artist here, whatever their default role is). Blank = the default role. Saved when the field is left. */
function CreditOverride({ albumId, collaboratorId, name, defaultRole, value, onSaved }: { albumId: number; collaboratorId: number; name: string; defaultRole: string; value: string | null; onSaved: () => void }) {
  const [text, setText] = useState(value ?? "");
  async function save() {
    const next = text.trim();
    if (next === (value ?? "")) return;
    try {
      await api(`/api/admin/albums/${albumId}/collaborators/${collaboratorId}`, { method: "PATCH", body: JSON.stringify({ role: next || null }) });
      onSaved();
    } catch (err) {
      window.alert(err instanceof ApiError ? err.message : "Could not save the credit.");
      setText(value ?? "");
    }
  }
  return (
    <label style={{ display: "flex", alignItems: "center", gap: "0.3rem", fontSize: "0.75rem", color: "var(--text-dim)" }}>
      Credit here
      <input
        value={text}
        placeholder={defaultRole || "default role"}
        maxLength={80}
        onChange={(e) => setText(e.target.value)}
        onBlur={() => void save()}
        onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }}
        style={{ width: "9rem", fontSize: "0.8rem" }}
        aria-label={`Credit on this album for ${name}`}
      />
    </label>
  );
}

function CustomTagField({ onAdd }: { onAdd: (tag: string) => void }) {
  const [draft, setDraft] = useState("");
  const tag = draft.trim().replace(/\s+/g, " ").toLowerCase();
  const ok = CUSTOM_TAG_RE.test(tag);
  return (
    <form style={{ display: "inline-flex", gap: "0.3rem", alignItems: "center" }} onSubmit={(e) => { e.preventDefault(); if (!ok) return; onAdd(tag); setDraft(""); }}>
      <input value={draft} onChange={(e) => setDraft(e.target.value)} maxLength={24} placeholder="custom tag" aria-label="Custom tag" style={{ fontSize: "0.72rem", width: 120 }} />
      <button type="submit" className="btn" disabled={!ok} style={{ fontSize: "0.7rem", padding: "0 0.4rem" }}>+ tag</button>
    </form>
  );
}
