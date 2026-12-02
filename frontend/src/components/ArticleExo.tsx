import { useEffect, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { api } from "../lib/api";
import { branchHref } from "../lib/branchLinks";
import { useAudioStore } from "../lib/audioStore";
import type { Branch, PlayableTrackDTO } from "../lib/types";
import type { CollaboratorDetail } from "./CollaboratorBody";
import { PlayIcon } from "./Icons";
import "./article-blocks.css";

/*
 * @exomusica(kind:name) in an article: a live piece of Exomusica. None of these has a player of its own. Their play buttons use the site's
 * player, so what plays in an article is the same playback as everywhere else (it is never a second, nested player).
 * Built: album, branch, collaborator, discography, playlist (the list view), map. Not built yet: the constellation and spacemap views.
 */

interface AlbumDetail { slug: string; title: string; coverArtUrl: string | null; branch: { slug: string; name: string }; tracks: PlayableTrackDTO[] }
interface PlaylistDetail { name?: string; title?: string; items: { trackId: number; title: string; fileUrl: string; durationSeconds: number | null; albumTitle: string; albumSlug: string; coverArtUrl: string | null; composer: string; branchSlug: string | null; replayGainDb: number | null; genres: string[]; trackPosition: number }[] }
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

function PlaylistBlock({ slug }: { slug: string }) {
  const p = useLoad<PlaylistDetail>(`/api/collaborators/${encodeURIComponent(slug)}/playlist`);
  if (p.error) return <Notice>There is no playlist for “{slug}”.</Notice>;
  if (!p.data) return <Notice>Loading the playlist…</Notice>;
  const tracks: PlayableTrackDTO[] = p.data.items.map((t) => ({
    id: t.trackId, title: t.title, fileUrl: t.fileUrl, format: "MP3", durationSeconds: t.durationSeconds, position: t.trackPosition,
    albumTitle: t.albumTitle, albumSlug: t.albumSlug, coverArtUrl: t.coverArtUrl, composer: t.composer, branchSlug: t.branchSlug,
    bookmarks: [], replayGainDb: t.replayGainDb, source: "official", genres: t.genres, origin: null,
  } as PlayableTrackDTO));
  return (
    <article className="exo-card" data-exo="playlist">
      <div className="exo-head"><div><b>{p.data.name ?? p.data.title ?? slug}</b><small>{tracks.length} tracks</small></div></div>
      <ol className="exo-list">
        {tracks.map((t, i) => (
          <li key={`${t.id}-${i}`}><PlayButton label={t.title} onPress={() => playFrom(tracks, i)} /><span>{t.title}</span></li>
        ))}
      </ol>
    </article>
  );
}

export function ArticleExo({ kind, name }: { kind: string; name: string | undefined }) {
  if (kind === "map") return <Link className="exo-card exo-link" to="/?map=full" data-exo="map"><b>The map of branches</b><small>Open it full screen</small></Link>;
  if (!name) return <Notice>@exomusica({kind}) needs a name, for example @exomusica({kind}:name).</Notice>;
  switch (kind) {
    case "album": return <AlbumBlock slug={name} />;
    case "branch": return <BranchBlock slug={name} />;
    case "collaborator": return <CollaboratorBlock slug={name} />;
    case "discography": return <DiscographyBlock slug={name} />;
    case "playlist": return <PlaylistBlock slug={name} />;
    default: return <Notice>@exomusica({kind}) isn’t one of the objects an article can hold yet.</Notice>;
  }
}
