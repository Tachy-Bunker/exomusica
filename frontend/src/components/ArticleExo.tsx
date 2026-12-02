import { lazy, Suspense, useEffect, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { branchHref } from "../lib/branchLinks";
import { useAudioStore } from "../lib/audioStore";
import { PlaylistSourceContext, type PlaylistSource } from "../lib/playlistSource";
import type { Branch, PlayableTrackDTO } from "../lib/types";
import type { CollaboratorDetail } from "./CollaboratorBody";
import { PlayIcon } from "./Icons";
import "./article-blocks.css";

/*
 * @exomusica(kind:name){view=…} in an article: a live piece of Exomusica, drawn in place. None of these has a player of its own:
 * their play buttons (and the playlist and map views) use the site's player, so what plays here is the same playback as everywhere else.
 *   @exomusica(album:slug)  @exomusica(branch:slug)  @exomusica(collaborator:slug)  @exomusica(discography:slug)
 *   @exomusica(playlist:slug){view=spacemap|constellation|list}   @exomusica(collaborator:slug){view=…}   @exomusica(map)
 */

// The playlist views and the map are the site's own pages, drawn inside the article only when someone reads this part.
const PlaylistSpaceMapPage = lazy(() => import("../pages/PlaylistSpaceMapPage").then((m) => ({ default: m.PlaylistSpaceMapPage })));
const SpaceMap = lazy(() => import("./SpaceMap").then((m) => ({ default: m.SpaceMap })));

interface AlbumDetail { slug: string; title: string; coverArtUrl: string | null; branch: { slug: string; name: string }; tracks: PlayableTrackDTO[] }
interface PlaylistItemLite { trackId: number; title: string; fileUrl: string; durationSeconds: number | null; albumTitle: string; albumSlug: string; coverArtUrl: string | null; composer: string | null; branchSlug: string | null; replayGainDb: number | null; genres: string[]; trackPosition: number }
interface PlaylistDetail { title?: string; name?: string; items: PlaylistItemLite[] }
interface Loaded<T> { data: T | null; error: boolean }

/** Loads one address once; a changed address starts again empty (no old data is shown for a new one). */
function useLoad<T>(path: string | null): Loaded<T> {
  const [state, setState] = useState<{ path: string | null; data: T | null; error: boolean }>({ path: null, data: null, error: false });
  useEffect(() => {
    if (!path) return;
    let alive = true;
    api<T>(path)
      .then((d) => { if (alive) setState({ path, data: d, error: false }); })
      .catch(() => { if (alive) setState({ path, data: null, error: true }); });
    return () => { alive = false; };
  }, [path]);
  return state.path === path ? state : { data: null, error: false };
}

/** Plays a list from one of its tracks on, through the site's own player: the tracks after it are queued. */
function playFrom(tracks: PlayableTrackDTO[], index: number): void {
  const s = useAudioStore.getState();
  s.clearQueue();
  s.setCurrentPlaylist(null);
  s.play(tracks[index]);
  s.addToQueue(tracks.slice(index + 1));
}

/** One track of an album, found by its id (the album decides what the queue holds). */
async function playAlbumTrack(albumSlug: string, trackId: number): Promise<void> {
  const album = await api<AlbumDetail>(`/api/albums/${encodeURIComponent(albumSlug)}`);
  const i = album.tracks.findIndex((t) => t.id === trackId);
  if (i >= 0) playFrom(album.tracks, i);
}

/** The view named in the block's {…}: view=spacemap, constellation (or venn), or list. */
function viewOf(attrs: string | undefined, fallback: "spacemap" | "constellation" | "list"): "spacemap" | "constellation" | "list" {
  const v = attrs?.match(/view\s*[=:]\s*([a-z]+)/i)?.[1].toLowerCase();
  if (v === "constellation" || v === "venn") return "constellation";
  if (v === "list") return "list";
  if (v === "spacemap" || v === "map") return "spacemap";
  return fallback;
}

const Notice = ({ children }: { children: ReactNode }) => <p className="home-dim exo-notice">{children}</p>;

function Cover({ src }: { src: string | null }) {
  return src ? <img src={src} alt="" loading="lazy" decoding="async" /> : null;
}

function PlayButton({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <button type="button" className="exo-play" onClick={onPress} aria-label={`Play ${label}`} title={`Play ${label}`}>
      <PlayIcon size={12} />
    </button>
  );
}

function AlbumBlock({ slug }: { slug: string }) {
  const a = useLoad<AlbumDetail>(`/api/albums/${encodeURIComponent(slug)}`);
  if (a.error) return <Notice>There is no album called “{slug}”.</Notice>;
  if (!a.data) return <Notice>Loading the album…</Notice>;
  const album = a.data;
  return (
    <article className="exo-card" data-exo="album">
      <div className="exo-head">
        <Cover src={album.coverArtUrl} />
        <div><Link to={`/album/${album.slug}`}><b>{album.title}</b></Link><small>{album.branch.name}</small></div>
      </div>
      <ol className="exo-list">
        {album.tracks.map((t, i) => (
          <li key={t.id}><PlayButton label={t.title} onPress={() => playFrom(album.tracks, i)} /><span>{t.title}</span></li>
        ))}
      </ol>
    </article>
  );
}

function BranchBlock({ slug }: { slug: string }) {
  const b = useLoad<Branch>(`/api/branches/${encodeURIComponent(slug)}`);
  const [busy, setBusy] = useState(false);
  if (b.error) return <Notice>There is no branch called “{slug}”.</Notice>;
  if (!b.data) return <Notice>Loading the branch…</Notice>;
  const br = b.data;
  async function shuffle() {
    setBusy(true);
    try {
      const tracks = await api<PlayableTrackDTO[]>(`/api/branches/${encodeURIComponent(slug)}/tracks/shuffle`);
      if (tracks.length) playFrom(tracks, 0);
    } finally { setBusy(false); }
  }
  return (
    <article className="exo-card" data-exo="branch">
      <div className="exo-head">
        <Cover src={br.coverArtUrl} />
        <div><Link to={branchHref(br.slug)}><b>{br.name}</b></Link>{br.description && <small className="exo-clamp">{br.description}</small>}</div>
      </div>
      <div><button type="button" className="btn" onClick={() => void shuffle()} disabled={busy}>{busy ? "Loading…" : `Play a shuffle of ${br.name}`}</button></div>
    </article>
  );
}

function CollaboratorBlock({ slug }: { slug: string }) {
  const c = useLoad<CollaboratorDetail>(`/api/collaborators/${encodeURIComponent(slug)}`);
  if (c.error) return <Notice>There is no collaborator called “{slug}”.</Notice>;
  if (!c.data) return <Notice>Loading…</Notice>;
  const person = c.data;
  return (
    <article className="exo-card" data-exo="collaborator">
      <div className="exo-head">
        <Cover src={person.pictureUrl} />
        <div><Link to={`/collaborator/${person.slug}`}><b>{person.name}</b></Link><small>{person.role}</small></div>
      </div>
    </article>
  );
}

function DiscographyBlock({ slug }: { slug: string }) {
  const c = useLoad<CollaboratorDetail>(`/api/collaborators/${encodeURIComponent(slug)}`);
  if (c.error) return <Notice>There is no collaborator called “{slug}”.</Notice>;
  if (!c.data) return <Notice>Loading the discography…</Notice>;
  const person = c.data;
  return (
    <article className="exo-card" data-exo="discography">
      <div className="exo-head"><div><b>{person.name}: discography</b></div></div>
      {person.discography.length === 0 && <Notice>No releases yet.</Notice>}
      {person.discography.map((al) => (
        <div key={al.slug} className="exo-album">
          <Link to={`/album/${al.slug}`} className="exo-dim">{al.title}</Link>
          <ol className="exo-list">
            {al.tracks.map((t) => (
              <li key={t.id}><PlayButton label={t.title} onPress={() => void playAlbumTrack(al.slug, t.id)} /><span>{t.title}</span></li>
            ))}
          </ol>
        </div>
      ))}
    </article>
  );
}

/** A playlist (or a collaborator's discography) as a plain list, in its own order, with play buttons. */
function PlaylistList({ dataUrl }: { dataUrl: string }) {
  const p = useLoad<PlaylistDetail>(dataUrl);
  if (p.error) return <Notice>There is no playlist here.</Notice>;
  if (!p.data) return <Notice>Loading the playlist…</Notice>;
  const tracks: PlayableTrackDTO[] = p.data.items.map((t) => ({
    id: t.trackId, title: t.title, fileUrl: t.fileUrl, format: "MP3", durationSeconds: t.durationSeconds, position: t.trackPosition,
    albumTitle: t.albumTitle, albumSlug: t.albumSlug, coverArtUrl: t.coverArtUrl, composer: t.composer ?? "", branchSlug: t.branchSlug,
    bookmarks: [], replayGainDb: t.replayGainDb, source: "official", genres: t.genres, origin: null,
  } as PlayableTrackDTO));
  return (
    <article className="exo-card" data-exo="playlist-list">
      <div className="exo-head"><div><b>{p.data.title ?? p.data.name ?? "Playlist"}</b><small>{tracks.length} tracks</small></div></div>
      <ol className="exo-list">
        {tracks.map((t, i) => (
          <li key={`${t.id}-${i}`}><PlayButton label={t.title} onPress={() => playFrom(tracks, i)} /><span>{t.title}</span></li>
        ))}
      </ol>
    </article>
  );
}

/** A playlist's spacemap or constellation, drawn in place: the site's own view, sharing the site's player. */
function PlacedPlaylist({ source, view }: { source: PlaylistSource; view: "spacemap" | "constellation" | "list" }) {
  if (view === "list") return <PlaylistList dataUrl={source.dataUrl} />;
  return (
    <PlaylistSourceContext.Provider value={source}>
      <div className="exo-stage" data-exo={`playlist-${view}`}>
        <Suspense fallback={<Notice>Loading the view…</Notice>}>
          <PlaylistSpaceMapPage embedded view={view === "constellation" ? "venn" : "map"} />
        </Suspense>
      </div>
    </PlaylistSourceContext.Provider>
  );
}

/** The site's map of the branches, drawn in place (the same map the homepage opens full screen). */
function MapBlock() {
  const { user } = useAuth();
  const b = useLoad<Branch[]>("/api/branches");
  if (b.error) return <Notice>The map isn’t available right now.</Notice>;
  if (!b.data) return <Notice>Loading the map…</Notice>;
  return (
    <div className="exo-stage" data-exo="map">
      <Suspense fallback={<Notice>Loading the map…</Notice>}>
        <SpaceMap branches={b.data} centerLabel={user ? "Log" : "Join"} centerHref={user ? "/wiki" : "/join"} />
      </Suspense>
    </div>
  );
}

export function ArticleExo({ kind, name, attrs }: { kind: string; name: string | undefined; attrs?: string | undefined }) {
  if (kind === "map") return <MapBlock />;
  if (!name) return <Notice>@exomusica({kind}) needs a name, for example @exomusica({kind}:name).</Notice>;
  const playlist: PlaylistSource = { slug: name, collab: false, dataUrl: `/api/playlists/${encodeURIComponent(name)}`, mapPath: `/playlist/${name}`, listPath: `/playlist/${name}/list`, backPath: null };
  const collaborator: PlaylistSource = { slug: name, collab: true, dataUrl: `/api/collaborators/${encodeURIComponent(name)}/playlist`, mapPath: `/collaborator/${name}/spacemap`, listPath: `/collaborator/${name}/list`, backPath: `/collaborator/${name}` };
  switch (kind) {
    case "album": return <AlbumBlock slug={name} />;
    case "branch": return <BranchBlock slug={name} />;
    case "collaborator":
      return attrs && /view\s*[=:]/.test(attrs) ? <PlacedPlaylist source={collaborator} view={viewOf(attrs, "spacemap")} /> : <CollaboratorBlock slug={name} />;
    case "discography": return <DiscographyBlock slug={name} />;
    case "playlist": return <PlacedPlaylist source={playlist} view={viewOf(attrs, "spacemap")} />;
    default: return <Notice>@exomusica({kind}) isn’t one of the objects an article can hold.</Notice>;
  }
}
