import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../lib/api";
import { releaseLabel } from "../lib/albumRelease";
import { useAudioStore } from "../lib/audioStore";
import type { PlayableTrackDTO } from "../lib/types";
import { PlayGlow } from "./PlayGlow";
import { PauseIcon, PlayIcon } from "./Icons";

interface CardTrack extends PlayableTrackDTO {
  composers: { id: number; name: string; slug: string | null; roles?: string[] }[];
}
interface CardAlbum {
  slug: string;
  title: string;
  composer: string;
  releasedOn?: string | null;
  coverArtUrl: string | null;
  collaborators: { id: number; slug: string | null; name: string }[];
  tracks: CardTrack[];
}

/**
 * An Album Release in the Log: the album's cover, title, play button and authors. The tracks are on the album page.
 * The cover and the title open the album page; play plays the whole album (queueing the rest) and never navigates.
 */
export function AlbumReleaseCard({ slug }: { slug: string }) {
  const [album, setAlbum] = useState<CardAlbum | null>(null);
  const [failed, setFailed] = useState(false);
  const play = useAudioStore((s) => s.play);
  const playAt = useAudioStore((s) => s.playAt);
  const addToQueue = useAudioStore((s) => s.addToQueue);
  const clearQueue = useAudioStore((s) => s.clearQueue);
  const setCurrentPlaylist = useAudioStore((s) => s.setCurrentPlaylist);
  const cur = useAudioStore((s) => s.currentTrack);
  const audioPlaying = useAudioStore((s) => s.isPlaying);
  const toggleAudio = useAudioStore((s) => s.toggle);

  useEffect(() => {
    let alive = true;
    setAlbum(null);
    setFailed(false);
    api<CardAlbum>(`/api/albums/${slug}`).then((a) => alive && setAlbum(a)).catch(() => alive && setFailed(true));
    return () => { alive = false; };
  }, [slug]);

  if (failed) return null;
  if (!album) return <p className="home-dim">Loading the album…</p>;

  const albumOn = !!cur && cur.albumSlug === album.slug && cur.source !== "community";
  const href = `/album/${album.slug}`;

  return (
    <section className="album-card" data-testid="album-release-card" aria-label={`Album Release: ${album.title}`}>
      <div className="album-card-head">
        <Link to={href} className="album-card-cover" aria-label={`Open ${album.title}`} style={{ backgroundImage: album.coverArtUrl ? `url(${album.coverArtUrl})` : undefined }} />
        <div className="album-card-meta">
          <Link to={href} className="album-card-title"><h2>{album.title}</h2></Link>
          <p className="home-dim">{album.composer}</p>
          <p className="home-dim" style={{ margin: 0, fontSize: "0.85rem" }} data-testid="album-card-release">{releaseLabel(album.releasedOn)}</p>
          <PlayGlow>
            <button
              className="btn btn-primary icon-btn"
              disabled={album.tracks.length === 0}
              onClick={() => { if (albumOn) { toggleAudio(); return; } const [first, ...rest] = album.tracks; if (!first) return; play(first); clearQueue(); addToQueue(rest); setCurrentPlaylist(null); }}
              aria-label={albumOn && audioPlaying ? "Pause" : "Play the album"}
              title={albumOn && audioPlaying ? "Pause" : "Play the album"}
              data-testid="album-card-play"
            >
              {albumOn && audioPlaying ? <PauseIcon size={16} /> : <PlayIcon size={16} />}
            </button>
          </PlayGlow>
        </div>
      </div>

      {album.collaborators.length > 0 && (
        <p className="album-card-by">
          <span className="home-dim">By </span>
          {album.collaborators.map((c, i) => (
            <span key={c.id}>{i > 0 && ", "}{c.slug ? <Link to={`/collaborator/${c.slug}`}>{c.name}</Link> : c.name}</span>
          ))}
        </p>
      )}
    </section>
  );
}
