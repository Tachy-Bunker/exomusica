import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { useDocumentTitle } from "../lib/useDocumentTitle";
import { useToastStore } from "../lib/toastStore";
import { GenreTextInput } from "../components/GenreTextInput";
import { VennGenrePicker } from "../components/VennGenrePicker";

interface MyAlbum {
  id: number;
  slug: string;
  title: string;
  composer: string;
  coverArtUrl: string | null;
}
interface AlbumDetailTrack {
  id: number;
  title: string;
  fileUrl: string;
  durationSeconds: number | null;
  composer: string | null;
  lyrics: string | null;
  genres: string[];
}
interface MyPlaylist {
  id: number;
  slug: string;
  title: string;
  description: string | null;
}
interface PlaylistDetailItem {
  id: number;
  source: "official" | "community";
  title: string;
  albumTitle: string;
}
interface TrackSearchResult {
  id: number;
  title: string;
  albumTitle: string;
}

export function MyMusicPage() {
  useDocumentTitle("My Music");
  const { user } = useAuth();

  const [albums, setAlbums] = useState<MyAlbum[]>([]);
  const [albumTitle, setAlbumTitle] = useState("");
  const [albumComposer, setAlbumComposer] = useState(user?.username ?? "");
  const [managingAlbumId, setManagingAlbumId] = useState<number | null>(null);
  const [albumTracks, setAlbumTracks] = useState<AlbumDetailTrack[]>([]);
  const [newTrackTitle, setNewTrackTitle] = useState("");
  const [newTrackUrl, setNewTrackUrl] = useState("");
  const [newTrackPermission, setNewTrackPermission] = useState<"LISTEN_ONLY" | "CREDIT_REQUIRED" | "FREE_REMIX">("LISTEN_ONLY");
  const [remixQuery, setRemixQuery] = useState("");
  const [remixResults, setRemixResults] = useState<{ id: number; title: string; albumTitle: string }[]>([]);
  const [remixOfId, setRemixOfId] = useState<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const [playlists, setPlaylists] = useState<MyPlaylist[]>([]);
  const [playlistTitle, setPlaylistTitle] = useState("");
  const [managingPlaylistId, setManagingPlaylistId] = useState<number | null>(null);
  const [managingPlaylistSlug, setManagingPlaylistSlug] = useState<string | null>(null);
  const [playlistItems, setPlaylistItems] = useState<PlaylistDetailItem[]>([]);
  const [trackQuery, setTrackQuery] = useState("");
  const [trackResults, setTrackResults] = useState<TrackSearchResult[]>([]);
  const [communityTrackChoice, setCommunityTrackChoice] = useState<number | "">("");

  function loadAlbums() {
    api<MyAlbum[]>("/api/community-albums?mine=true").then(setAlbums);
  }
  function loadPlaylists() {
    api<MyPlaylist[]>("/api/playlists?mine=true").then(setPlaylists);
  }
  useEffect(() => {
    loadAlbums();
    loadPlaylists();
  }, []);

  async function createAlbum(e: React.FormEvent) {
    e.preventDefault();
    if (!albumTitle.trim() || !albumComposer.trim()) return;
    await api("/api/community-albums", { method: "POST", body: JSON.stringify({ title: albumTitle.trim(), composer: albumComposer.trim() }) });
    setAlbumTitle("");
    loadAlbums();
  }

  async function deleteAlbum(id: number) {
    if (!confirm("Delete this album and all its tracks?")) return;
    await api(`/api/community-albums/${id}`, { method: "DELETE" });
    if (managingAlbumId === id) setManagingAlbumId(null);
    loadAlbums();
  }

  async function openAlbumManage(album: MyAlbum) {
    setManagingAlbumId(album.id);
    const detail = await api<{ tracks: AlbumDetailTrack[] }>(`/api/community-albums/${album.slug}`);
    setAlbumTracks(detail.tracks);
  }

  async function searchRemixSource() {
    if (!remixQuery.trim()) return;
    const results = await api<{ id: number; title: string; albumTitle: string }[]>(`/api/community-tracks/search?q=${encodeURIComponent(remixQuery.trim())}`);
    setRemixResults(results);
  }

  async function addTrackByUrl(albumId: number) {
    if (!newTrackTitle.trim() || !newTrackUrl.trim()) return;
    await api(`/api/community-albums/${albumId}/tracks`, {
      method: "POST",
      body: JSON.stringify({ title: newTrackTitle.trim(), url: newTrackUrl.trim(), permission: newTrackPermission, remixOfId }),
    });
    setNewTrackTitle("");
    setNewTrackUrl("");
    setRemixOfId(null);
    const album = albums.find((a) => a.id === albumId);
    if (album) openAlbumManage(album);
  }

  async function uploadTrack(albumId: number) {
    const files = [...(fileInputRef.current?.files ?? [])].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
    if (files.length === 0) return;
    setUploadError(null);
    try {
      for (const file of files) { // blank title: from the file's own tags, then its name
        const formData = new FormData();
        if (files.length === 1 && newTrackTitle.trim()) formData.append("title", newTrackTitle.trim());
        formData.append("permission", newTrackPermission);
        if (remixOfId) formData.append("remixOfId", String(remixOfId));
        formData.append("file", file);
        await api(`/api/community-albums/${albumId}/tracks`, { method: "POST", body: formData });
      }
      setNewTrackTitle("");
      setRemixOfId(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
      const album = albums.find((a) => a.id === albumId);
      if (album) openAlbumManage(album);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : "Upload failed");
    }
  }

  async function deleteTrack(id: number, albumId: number) {
    await api(`/api/community-tracks/${id}`, { method: "DELETE" });
    const album = albums.find((a) => a.id === albumId);
    if (album) openAlbumManage(album);
  }

  const [editingTrackId, setEditingTrackId] = useState<number | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editComposer, setEditComposer] = useState("");
  const [editLyrics, setEditLyrics] = useState("");
  const [editGenres, setEditGenres] = useState("");
  const replaceFileInputRef = useRef<HTMLInputElement>(null);
  const [replacingTrackId, setReplacingTrackId] = useState<number | null>(null);

  function startEditTrack(t: AlbumDetailTrack) {
    setEditingTrackId(t.id);
    setEditTitle(t.title);
    setEditComposer(t.composer ?? "");
    setEditLyrics(t.lyrics ?? "");
    setEditGenres(t.genres.join(", "));
  }

  async function saveTrackEdit(albumId: number) {
    if (!editingTrackId) return;
    await api(`/api/community-tracks/${editingTrackId}`, {
      method: "PATCH",
      body: JSON.stringify({
        title: editTitle.trim(),
        composer: editComposer.trim() || null,
        lyrics: editLyrics.trim() || null,
        genres: editGenres.split(",").map((g) => g.trim()).filter(Boolean),
      }),
    });
    setEditingTrackId(null);
    useToastStore.getState().showToast("Saved ✓");
    const album = albums.find((a) => a.id === albumId);
    if (album) openAlbumManage(album);
  }

  async function moveTrack(albumId: number, trackId: number, direction: -1 | 1) {
    const index = albumTracks.findIndex((t) => t.id === trackId);
    const swapWith = index + direction;
    if (index === -1 || swapWith < 0 || swapWith >= albumTracks.length) return;
    const reordered = [...albumTracks];
    [reordered[index], reordered[swapWith]] = [reordered[swapWith], reordered[index]];
    await api(`/api/community-albums/${albumId}/tracks/reorder`, {
      method: "POST",
      body: JSON.stringify({ trackIds: reordered.map((t) => t.id) }),
    });
    const album = albums.find((a) => a.id === albumId);
    if (album) openAlbumManage(album);
  }

  async function replaceTrackFile(albumId: number) {
    const trackId = replacingTrackId;
    const file = replaceFileInputRef.current?.files?.[0];
    if (!trackId || !file) return;
    const formData = new FormData();
    formData.append("file", file);
    await api(`/api/community-tracks/${trackId}/replace-file`, { method: "POST", body: formData });
    setReplacingTrackId(null);
    if (replaceFileInputRef.current) replaceFileInputRef.current.value = "";
    useToastStore.getState().showToast("File replaced ✓");
    const album = albums.find((a) => a.id === albumId);
    if (album) openAlbumManage(album);
  }

  async function replaceTrackLink(albumId: number, trackId: number) {
    const url = prompt("New link (URL) for this track:");
    if (!url) return;
    await api(`/api/community-tracks/${trackId}/replace-file`, { method: "POST", body: JSON.stringify({ url }) });
    useToastStore.getState().showToast("Link replaced ✓");
    const album = albums.find((a) => a.id === albumId);
    if (album) openAlbumManage(album);
  }

  const coverInputRefs = useRef<Map<number, HTMLInputElement>>(new Map());
  const [coverUploadingAlbumId, setCoverUploadingAlbumId] = useState<number | null>(null);

  async function uploadCover(albumId: number, fileOverride?: File) {
    const inputEl = coverInputRefs.current.get(albumId);
    const file = fileOverride ?? inputEl?.files?.[0];
    if (!file) return;
    const formData = new FormData();
    formData.append("file", file);
    setCoverUploadingAlbumId(albumId);
    try {
      await api(`/api/community-albums/${albumId}/cover`, { method: "POST", body: formData });
      if (inputEl) inputEl.value = "";
      useToastStore.getState().showToast("Cover saved ✓");
      loadAlbums();
    } catch (err) {
      useToastStore.getState().showToast(err instanceof Error ? err.message : "Cover upload failed");
    } finally {
      setCoverUploadingAlbumId(null);
    }
  }

  // A cover from a link: paste the address of an image that is already on the web. Blank removes the cover.
  const [coverLinks, setCoverLinks] = useState<Record<number, string>>({});
  async function saveCoverLink(albumId: number) {
    const url = (coverLinks[albumId] ?? "").trim();
    setCoverUploadingAlbumId(albumId);
    try {
      await api(`/api/community-albums/${albumId}/cover-link`, { method: "PUT", body: JSON.stringify({ url }) });
      setCoverLinks((m) => { const n = { ...m }; delete n[albumId]; return n; });
      useToastStore.getState().showToast(url ? "Cover saved ✓" : "Cover removed");
      loadAlbums();
    } catch (err) {
      useToastStore.getState().showToast(err instanceof Error ? err.message : "Could not use that link");
    } finally {
      setCoverUploadingAlbumId(null);
    }
  }

  function handleCoverPaste(e: React.ClipboardEvent, albumId: number) {
    const item = [...e.clipboardData.items].find((i) => i.type.startsWith("image/"));
    if (!item) return;
    const file = item.getAsFile();
    if (!file) return;
    e.preventDefault();
    uploadCover(albumId, file);
  }

  async function createPlaylist(e: React.FormEvent) {
    e.preventDefault();
    if (!playlistTitle.trim()) return;
    await api("/api/playlists", { method: "POST", body: JSON.stringify({ title: playlistTitle.trim() }) });
    setPlaylistTitle("");
    loadPlaylists();
  }

  async function deletePlaylist(id: number) {
    if (!confirm("Delete this playlist?")) return;
    await api(`/api/playlists/${id}`, { method: "DELETE" });
    if (managingPlaylistId === id) setManagingPlaylistId(null);
    loadPlaylists();
  }

  async function openPlaylistManage(playlist: MyPlaylist) {
    setManagingPlaylistId(playlist.id);
    setManagingPlaylistSlug(playlist.slug);
    const detail = await api<{ items: PlaylistDetailItem[] }>(`/api/playlists/${playlist.slug}`);
    setPlaylistItems(detail.items);
  }

  async function searchTracks() {
    if (!trackQuery.trim()) return;
    const results = await api<TrackSearchResult[]>(`/api/tracks/search?q=${encodeURIComponent(trackQuery.trim())}`);
    setTrackResults(results);
  }

  async function addOfficialTrackToPlaylist(trackId: number) {
    if (!managingPlaylistId) return;
    await api(`/api/playlists/${managingPlaylistId}/items`, { method: "POST", body: JSON.stringify({ trackId }) });
    const playlist = playlists.find((p) => p.id === managingPlaylistId);
    if (playlist) openPlaylistManage(playlist);
  }

  async function addCommunityTrackToPlaylist() {
    if (!managingPlaylistId || !communityTrackChoice) return;
    await api(`/api/playlists/${managingPlaylistId}/items`, { method: "POST", body: JSON.stringify({ communityTrackId: communityTrackChoice }) });
    setCommunityTrackChoice("");
    const playlist = playlists.find((p) => p.id === managingPlaylistId);
    if (playlist) openPlaylistManage(playlist);
  }

  async function removePlaylistItem(itemId: number) {
    await api(`/api/playlist-items/${itemId}`, { method: "DELETE" });
    const playlist = playlists.find((p) => p.id === managingPlaylistId);
    if (playlist) openPlaylistManage(playlist);
  }

  // Swaps an item with its neighbour and saves the whole order; the playlist plays in this order.
  async function movePlaylistItem(index: number, dir: -1 | 1) {
    const to = index + dir;
    if (!managingPlaylistId || to < 0 || to >= playlistItems.length) return;
    const next = [...playlistItems];
    [next[index], next[to]] = [next[to], next[index]];
    setPlaylistItems(next);
    try {
      await api(`/api/playlists/${managingPlaylistId}/items/reorder`, { method: "POST", body: JSON.stringify({ itemIds: next.map((i) => i.id) }) });
    } catch (err) {
      alert(err instanceof Error ? err.message : "Could not change the order");
    }
    const playlist = playlists.find((p) => p.id === managingPlaylistId);
    if (playlist) openPlaylistManage(playlist); // show what the server kept
  }

  // Every community track across all of the user's own albums, for the
  // "add from my own uploads" dropdown when managing a playlist.
  const [myCommunityTracks, setMyCommunityTracks] = useState<{ id: number; title: string; albumTitle: string }[]>([]);
  useEffect(() => {
    if (albums.length === 0) {
      setMyCommunityTracks([]);
      return;
    }
    Promise.all(
      albums.map((a) =>
        api<{ tracks: { id: number; title: string }[] }>(`/api/community-albums/${a.slug}`).then((d) =>
          d.tracks.map((t) => ({ id: t.id, title: t.title, albumTitle: a.title })),
        ),
      ),
    ).then((lists) => setMyCommunityTracks(lists.flat()));
  }, [albums]);

  return (
    <div style={{ maxWidth: 720 }}>
      {!user ? (
        <>
          <h1>My Music</h1>
          <p>
            <Link to="/login">Log in</Link> to upload your own music and build playlists.
          </p>
        </>
      ) : (
        <>
      <h1>My Music</h1>
      <p style={{ color: "var(--text-dim)" }}>
        Upload your own tracks, organize them into albums, and build playlists mixing your uploads with anything from
        Exomusica's own catalog. Your playlists show up for everyone in <Link to="/cult">Cult Activities</Link>.
      </p>

      <h2 style={{ fontSize: "1.1rem", marginTop: "1.5rem" }}>My Albums</h2>
      <form onSubmit={createAlbum} style={{ display: "flex", gap: "0.5rem", marginBottom: "1rem", flexWrap: "wrap" }}>
        <input placeholder="Album title" value={albumTitle} onChange={(e) => setAlbumTitle(e.target.value)} />
        <input placeholder="Composer / artist name" value={albumComposer} onChange={(e) => setAlbumComposer(e.target.value)} />
        <button className="btn btn-primary" type="submit">
          Create album
        </button>
      </form>

      {albums.map((a) => (
        <div key={a.id} style={{ border: "1px solid var(--border)", borderRadius: "var(--radius)", padding: "0.6rem", marginBottom: "0.6rem" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <Link to={`/community-album/${a.slug}`}>{a.title}</Link>
            <div
              tabIndex={0}
              onPaste={(e) => handleCoverPaste(e, a.id)}
              title="Click here, then Ctrl+V / Cmd+V to paste an image directly"
              style={{ display: "flex", gap: "0.4rem", alignItems: "center", outline: "none", border: "1px dashed var(--border)", borderRadius: "var(--radius)", padding: "0.2rem 0.4rem" }}
            >
              <input
                ref={(el) => {
                  if (el) coverInputRefs.current.set(a.id, el);
                  else coverInputRefs.current.delete(a.id);
                }}
                type="file"
                accept="image/*"
                style={{ fontSize: "0.7rem", width: 90 }}
              />
              <button className="btn" onClick={() => uploadCover(a.id)} disabled={coverUploadingAlbumId === a.id}>
                {coverUploadingAlbumId === a.id ? "Uploading…" : "Set cover"}
              </button>
              <span style={{ fontSize: "0.65rem", color: "var(--text-dim)" }}>or click here + paste</span>
            </div>
            <div style={{ display: "flex", gap: "0.4rem", alignItems: "center", marginTop: "0.3rem", flexWrap: "wrap" }}>
              <input className="input" type="url" inputMode="url" placeholder="…or paste a link to an image (https://…)" aria-label={`Cover image link for ${a.title}`} value={coverLinks[a.id] ?? ""} onChange={(e) => setCoverLinks((m) => ({ ...m, [a.id]: e.target.value }))}
                onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void saveCoverLink(a.id); } }} data-testid={`cover-link-${a.id}`} style={{ flex: "1 1 14rem", minWidth: 0 }} />
              <button className="btn" onClick={() => void saveCoverLink(a.id)} disabled={coverUploadingAlbumId === a.id || (coverLinks[a.id] ?? "").trim() === ""} data-testid={`cover-link-save-${a.id}`}>Use link</button>
              {a.coverArtUrl && <button className="btn" onClick={() => { setCoverLinks((m) => ({ ...m, [a.id]: "" })); void api(`/api/community-albums/${a.id}/cover-link`, { method: "PUT", body: JSON.stringify({ url: "" }) }).then(() => { useToastStore.getState().showToast("Cover removed"); loadAlbums(); }); }} data-testid={`cover-remove-${a.id}`}>Remove cover</button>}
            </div>
            <div style={{ display: "flex", gap: "0.4rem", alignItems: "center", marginTop: "0.3rem" }}>
              <button className="btn" onClick={() => openAlbumManage(a)}>
                Manage tracks
              </button>
              <button className="btn btn-danger" onClick={() => deleteAlbum(a.id)}>
                Delete
              </button>
            </div>
          </div>

          {managingAlbumId === a.id && (
            <div style={{ marginTop: "0.6rem", paddingTop: "0.6rem", borderTop: "1px solid var(--border)" }}>
              {albumTracks.map((t) => (
                <div key={t.id} style={{ fontSize: "0.9rem", marginBottom: "0.3rem" }}>
                  {editingTrackId === t.id ? (
                    <div style={{ display: "flex", flexDirection: "column", gap: "0.3rem" }}>
                      <div style={{ display: "flex", gap: "0.3rem", alignItems: "center", flexWrap: "wrap" }}>
                        <input value={editTitle} onChange={(e) => setEditTitle(e.target.value)} placeholder="Title" style={{ fontSize: "0.85rem" }} />
                        <input value={editComposer} onChange={(e) => setEditComposer(e.target.value)} placeholder="Composer (optional)" style={{ fontSize: "0.85rem" }} />
                        <GenreTextInput value={editGenres} onChange={setEditGenres} placeholder="Genres, comma-separated (for Venn Views)" />
                      </div>
                      <VennGenrePicker
                        contextTracks={albumTracks.map((track) => ({ id: track.id, genres: track.genres }))}
                        selectedGenres={editGenres.split(",").map((g) => g.trim()).filter(Boolean)}
                        onToggleGenres={(genres) => {
                          const currentList = editGenres.split(",").map((g) => g.trim()).filter(Boolean);
                          const currentLower = new Set(currentList.map((g) => g.toLowerCase()));
                          const allSelected = genres.every((g) => currentLower.has(g.toLowerCase()));
                          let next = currentList;
                          if (allSelected) {
                            const toRemove = new Set(genres.map((g) => g.toLowerCase()));
                            next = currentList.filter((g) => !toRemove.has(g.toLowerCase()));
                          } else {
                            const toAdd = genres.filter((g) => !currentLower.has(g.toLowerCase()));
                            next = [...currentList, ...toAdd];
                          }
                          setEditGenres(next.join(", "));
                        }}
                      />
                      <textarea
                        value={editLyrics}
                        onChange={(e) => setEditLyrics(e.target.value)}
                        placeholder="Lyrics / description (optional) - shown expandable on the album page and playlist list view"
                        rows={4}
                        style={{ fontSize: "0.8rem", width: "100%", resize: "vertical" }}
                      />
                      <div>
                        <button className="btn btn-primary" style={{ fontSize: "0.75rem" }} onClick={() => saveTrackEdit(a.id)}>
                          save
                        </button>{" "}
                        <button className="btn" style={{ fontSize: "0.75rem" }} onClick={() => setEditingTrackId(null)}>
                          cancel
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                      <span>
                        {t.title}
                        {t.composer && <span style={{ color: "var(--text-dim)" }}> - {t.composer}</span>}
                      </span>
                      <div style={{ display: "flex", gap: "0.4rem", alignItems: "center" }}>
                        <button className="btn" style={{ fontSize: "0.7rem", padding: "0.1rem 0.4rem" }} onClick={() => moveTrack(a.id, t.id, -1)} title="Move up">
                          ↑
                        </button>
                        <button className="btn" style={{ fontSize: "0.7rem", padding: "0.1rem 0.4rem" }} onClick={() => moveTrack(a.id, t.id, 1)} title="Move down">
                          ↓
                        </button>
                        <button className="btn" style={{ fontSize: "0.75rem" }} onClick={() => startEditTrack(t)}>
                          edit
                        </button>
                        {replacingTrackId === t.id ? (
                          <>
                            <input ref={replaceFileInputRef} type="file" accept="audio/*" style={{ fontSize: "0.7rem", maxWidth: 140 }} />
                            <button className="btn btn-primary" style={{ fontSize: "0.7rem" }} onClick={() => replaceTrackFile(a.id)}>
                              upload
                            </button>
                            <button className="btn" style={{ fontSize: "0.7rem" }} onClick={() => replaceTrackLink(a.id, t.id)}>
                              or link
                            </button>
                            <button className="btn" style={{ fontSize: "0.7rem" }} onClick={() => setReplacingTrackId(null)}>
                              cancel
                            </button>
                          </>
                        ) : (
                          <button className="btn" style={{ fontSize: "0.75rem" }} onClick={() => setReplacingTrackId(t.id)}>
                            replace file
                          </button>
                        )}
                        <button className="btn btn-danger" style={{ fontSize: "0.75rem" }} onClick={() => deleteTrack(t.id, a.id)}>
                          remove
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ))}
              <div style={{ marginTop: "0.5rem", display: "flex", flexDirection: "column", gap: "0.4rem" }}>
                <input placeholder="Track title" value={newTrackTitle} onChange={(e) => setNewTrackTitle(e.target.value)} />
                <div>
                  <label style={{ fontSize: "0.75rem" }}>How others may use this track</label>
                  <select value={newTrackPermission} onChange={(e) => setNewTrackPermission(e.target.value as typeof newTrackPermission)}>
                    <option value="LISTEN_ONLY">Listening only</option>
                    <option value="CREDIT_REQUIRED">Remix OK with credit</option>
                    <option value="FREE_REMIX">Free to remix</option>
                  </select>
                </div>
                <div>
                  <label style={{ fontSize: "0.75rem" }}>Is this a remix of another community track? (optional)</label>
                  <div style={{ display: "flex", gap: "0.4rem" }}>
                    <input placeholder="Search…" value={remixQuery} onChange={(e) => setRemixQuery(e.target.value)} style={{ flex: 1 }} />
                    <button className="btn" onClick={searchRemixSource} type="button">
                      Search
                    </button>
                  </div>
                  {remixOfId && <div style={{ fontSize: "0.75rem", color: "var(--accent-forum)" }}>Selected - clear by picking another or reloading.</div>}
                  {remixResults.map((r) => (
                    <div key={r.id} style={{ display: "flex", justifyContent: "space-between", fontSize: "0.8rem", marginTop: "0.2rem" }}>
                      <span>
                        {r.title} - {r.albumTitle}
                      </span>
                      <button className="btn" style={{ fontSize: "0.7rem" }} type="button" onClick={() => setRemixOfId(r.id)}>
                        select
                      </button>
                    </div>
                  ))}
                </div>
                <div style={{ display: "flex", gap: "0.4rem", alignItems: "center", flexWrap: "wrap" }}>
                  <input
                    placeholder="or paste a URL (e.g. archive.org)"
                    value={newTrackUrl}
                    onChange={(e) => setNewTrackUrl(e.target.value)}
                    style={{ flex: 1, minWidth: 160 }}
                  />
                  <button className="btn" onClick={() => addTrackByUrl(a.id)} disabled={!newTrackUrl.trim()}>
                    Add by URL
                  </button>
                </div>
                <div style={{ display: "flex", gap: "0.4rem", alignItems: "center" }}>
                  <input ref={fileInputRef} type="file" accept="audio/*" multiple style={{ fontSize: "0.8rem" }} />
                  <button className="btn" onClick={() => uploadTrack(a.id)}>
                    Upload file
                  </button>
                </div>
                {uploadError && <p style={{ color: "var(--accent-forum)", fontSize: "0.8rem" }}>{uploadError}</p>}
              </div>
            </div>
          )}
        </div>
      ))}

      <h2 style={{ fontSize: "1.1rem", marginTop: "2rem" }}>My Playlists</h2>
      <form onSubmit={createPlaylist} style={{ display: "flex", gap: "0.5rem", marginBottom: "1rem" }}>
        <input placeholder="Playlist title" value={playlistTitle} onChange={(e) => setPlaylistTitle(e.target.value)} />
        <button className="btn btn-primary" type="submit">
          Create playlist
        </button>
      </form>

      {playlists.map((p) => (
        <div key={p.id} style={{ border: "1px solid var(--border)", borderRadius: "var(--radius)", padding: "0.6rem", marginBottom: "0.6rem" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <Link to={`/playlist/${p.slug}`}>{p.title}</Link>
            <div style={{ display: "flex", gap: "0.4rem" }}>
              <button className="btn" onClick={() => openPlaylistManage(p)}>
                Manage tracks
              </button>
              <button className="btn btn-danger" onClick={() => deletePlaylist(p.id)}>
                Delete
              </button>
            </div>
          </div>

          {managingPlaylistId === p.id && (
            <div style={{ marginTop: "0.6rem", paddingTop: "0.6rem", borderTop: "1px solid var(--border)" }}>
              {playlistItems.map((item, index) => (
                <div key={item.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "0.4rem", fontSize: "0.9rem", marginBottom: "0.3rem" }}>
                  <span style={{ minWidth: 0 }}>
                    <span style={{ color: "var(--text-dim)", marginRight: "0.4rem" }}>{index + 1}.</span>
                    {item.title} <span style={{ color: "var(--text-dim)" }}>- {item.albumTitle}</span>
                  </span>
                  <span style={{ display: "flex", gap: "0.3rem", flexShrink: 0 }}>
                    <button className="btn" style={{ fontSize: "0.75rem" }} disabled={index === 0} onClick={() => movePlaylistItem(index, -1)} aria-label={`Move ${item.title} up`} title="Move up">
                      ↑
                    </button>
                    <button className="btn" style={{ fontSize: "0.75rem" }} disabled={index === playlistItems.length - 1} onClick={() => movePlaylistItem(index, 1)} aria-label={`Move ${item.title} down`} title="Move down">
                      ↓
                    </button>
                    <button className="btn btn-danger" style={{ fontSize: "0.75rem" }} onClick={() => removePlaylistItem(item.id)}>
                      remove
                    </button>
                  </span>
                </div>
              ))}

              <div style={{ marginTop: "0.6rem" }}>
                <label style={{ fontSize: "0.8rem" }}>Add one of your own tracks</label>
                <div style={{ display: "flex", gap: "0.4rem" }}>
                  <select
                    value={communityTrackChoice}
                    onChange={(e) => setCommunityTrackChoice(e.target.value ? Number(e.target.value) : "")}
                    style={{ flex: 1 }}
                  >
                    <option value="">- select -</option>
                    {myCommunityTracks.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.title} - {t.albumTitle}
                      </option>
                    ))}
                  </select>
                  <button className="btn" onClick={addCommunityTrackToPlaylist}>
                    Add
                  </button>
                </div>
              </div>

              <div style={{ marginTop: "0.6rem" }}>
                <label style={{ fontSize: "0.8rem" }}>Add an Exomusica track</label>
                <div style={{ display: "flex", gap: "0.4rem" }}>
                  <input placeholder="Search title or album…" value={trackQuery} onChange={(e) => setTrackQuery(e.target.value)} style={{ flex: 1 }} />
                  <button className="btn" onClick={searchTracks}>
                    Search
                  </button>
                </div>
                {trackResults.map((t) => (
                  <div key={t.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: "0.85rem", marginTop: "0.3rem" }}>
                    <span>
                      {t.title} <span style={{ color: "var(--text-dim)" }}>- {t.albumTitle}</span>
                    </span>
                    <button className="btn" style={{ fontSize: "0.75rem" }} onClick={() => addOfficialTrackToPlaylist(t.id)}>
                      add
                    </button>
                  </div>
                ))}
              </div>

              <div style={{ marginTop: "0.8rem", display: "flex", gap: "0.5rem" }}>
                <Link className="btn" to={`/playlist/${managingPlaylistSlug}`}>
                  View as spacemap
                </Link>
              </div>
            </div>
          )}
        </div>
      ))}
        </>
      )}
    </div>
  );
}
