import { PlayGlow } from "../components/PlayGlow";
import { PauseIcon, PlayIcon, ShareIcon } from "../components/Icons";
import { Username } from "../components/Username";
import { useEffect, useState } from "react";
import { useParams, Link, useSearchParams } from "react-router-dom";
import { api } from "../lib/api";
import { useAudioStore } from "../lib/audioStore";
import { useDocumentTitle } from "../lib/useDocumentTitle";
import { AddToPlaylistControl } from "../components/AddToPlaylistControl";
import { ShareAutoplay } from "../components/ShareAutoplay";
import { ShareModal } from "../components/ShareModal";
import { parseAutoplay } from "../lib/shareState";
import type { PlayableTrackDTO } from "../lib/types";

interface CommunityTrackPlayable extends PlayableTrackDTO {
  permission: "LISTEN_ONLY" | "CREDIT_REQUIRED" | "FREE_REMIX";
  likeCount: number;
  likedByMe: boolean;
  remixOf: { title: string; albumSlug: string } | null;
  lyrics: string | null;
}

interface CommunityAlbumDetail {
  id: number;
  slug: string;
  title: string;
  composer: string;
  coverArtUrl: string | null;
  description: string | null;
  owner: { username: string };
  submissionStatus?: "PENDING" | "APPROVED" | "REJECTED" | null;
  tracks: CommunityTrackPlayable[];
}

export function CommunityAlbumPage() {
  const { slug } = useParams<{ slug: string }>();
  const [album, setAlbum] = useState<CommunityAlbumDetail | null>(null);
  const [expandedLyrics, setExpandedLyrics] = useState<Set<number>>(new Set());
  const play = useAudioStore((s) => s.play);
  const playAt = useAudioStore((s) => s.playAt);
  const [searchParams] = useSearchParams();
  const [shareOpen, setShareOpen] = useState(false);
  const addToQueue = useAudioStore((s) => s.addToQueue);
  const clearQueue = useAudioStore((s) => s.clearQueue);
  const setCurrentPlaylist = useAudioStore((s) => s.setCurrentPlaylist);
  const cur = useAudioStore((s) => s.currentTrack);
  const audioPlaying = useAudioStore((s) => s.isPlaying);
  const toggleAudio = useAudioStore((s) => s.toggle);
  const isCur = (id: number) => cur?.source === "community" && cur.id === id;
  const albumOn = !!album && cur?.source === "community" && album.tracks.some((t) => t.id === cur.id);

  function playTrack(track: CommunityTrackPlayable) {
    if (!album) return;
    const index = album.tracks.findIndex((t) => t.id === track.id);
    if (index === -1) return;
    const [first, ...rest] = album.tracks.slice(index);
    play(first);
    clearQueue();
    addToQueue(rest);
    setCurrentPlaylist(null);
  }

  useEffect(() => {
    if (!slug) return;
    api<CommunityAlbumDetail>(`/api/community-albums/${slug}`).then(setAlbum);
  }, [slug]);

  useDocumentTitle(album?.title ?? "");

  async function toggleLike(trackId: number) {
    await api(`/api/community-tracks/${trackId}/like`, { method: "POST" });
    if (slug) api<CommunityAlbumDetail>(`/api/community-albums/${slug}`).then(setAlbum);
  }

  const PERMISSION_LABEL: Record<string, string> = {
    LISTEN_ONLY: "Listening only",
    CREDIT_REQUIRED: "Remix OK with credit",
    FREE_REMIX: "Free to remix",
  };

  if (!album) return <p>Loading…</p>;

  return (
    <div className="page-column" style={{ maxWidth: 720 }}>
      <div
        style={{
          background: "var(--bg-elevated)",
          border: "1px solid var(--border)",
          borderRadius: "var(--radius)",
          padding: "0.6rem 0.8rem",
          marginBottom: "1rem",
          fontSize: "0.8rem",
          color: "var(--text-dim)",
        }}
      >
        <strong style={{ color: "var(--text)" }}>User-generated content.</strong> Exomusica is not responsible for
        user-generated content. If you'd like it taken down,{" "}
        <Link to="/wiki">contact us directly</Link>.
      </div>

      <div style={{ display: "flex", gap: "1.2rem" }}>
        <div
          style={{
            width: 160,
            height: 160,
            flexShrink: 0,
            borderRadius: "var(--radius)",
            border: "1px solid var(--border)",
            background: album.coverArtUrl ? `url(${album.coverArtUrl}) center/cover` : "var(--bg-elevated)",
          }}
        />
        <div style={{ minWidth: 0, flex: 1 }}>
          <h1 style={{ marginBottom: "0.1rem", overflowWrap: "break-word" }}>{album.title}</h1>
          {album.submissionStatus === "PENDING" && <p className="home-dim" data-probe="mod" data-probe-label="Awaiting review" data-probe-note="A submission waiting for the team. Review it in Admin, Submissions." style={{ fontSize: "0.8rem", display: "inline-block" }}>Awaiting review</p>}
          <p style={{ color: "var(--text-dim)", marginTop: 0 }}>{album.composer}</p>
          <p style={{ fontSize: "0.8rem", color: "var(--text-dim)" }}>Uploaded by <Username name={album.owner.username} dm /></p>
        </div>
      </div>

      {album.description && <p style={{ marginTop: "1.2rem" }}>{album.description}</p>}

      <div style={{ display: "flex", alignItems: "center", gap: "0.6rem", marginTop: "1.5rem" }}>
        <h2 style={{ fontSize: "1rem", margin: 0 }}>Tracks</h2>
        {album.tracks.length > 0 && (
          <PlayGlow>
            <button className="btn btn-primary icon-btn" onClick={() => (albumOn ? toggleAudio() : playTrack(album.tracks[0]))} aria-label={albumOn && audioPlaying ? "Pause" : "Play the album"} title={albumOn && audioPlaying ? "Pause" : "Play the album"} data-testid="album-play-all">{albumOn && audioPlaying ? <PauseIcon size={16} /> : <PlayIcon size={16} />}</button>
          </PlayGlow>
        )}
        {album.tracks.length > 0 && (
          <button className="btn" onClick={() => addToQueue(album.tracks)} aria-label="Add all to queue" title="Add all to queue">+</button>
        )}
        <button className="btn" onClick={() => setShareOpen(true)} data-testid="share-open-btn" aria-label="Share this album" title="Share a link to this album, or to a song in it and a moment of that song"><ShareIcon size={16} /></button>
      </div>
      <ShareAutoplay
        ready
        tracks={album.tracks.map((t) => ({ id: t.id, source: t.source, title: t.title, composer: t.composer }))}
        request={parseAutoplay(searchParams)}
        start={(index, t) => {
          const [first, ...rest] = album.tracks.slice(index);
          if (!first) return;
          playAt(first, t);
          clearQueue();
          addToQueue(rest);
          setCurrentPlaylist(null);
        }}
      />
      {shareOpen && (
        <ShareModal
          title="Share this album"
          pathname={`/community-album/${slug}`}
          tracks={album.tracks.map((t) => ({ id: t.id, source: t.source, title: t.title, composer: t.composer }))}
          onClose={() => setShareOpen(false)}
        />
      )}

      <div style={{ display: "flex", flexDirection: "column", gap: "0.4rem" }}>
        {album.tracks.length === 0 ? (
          <p style={{ color: "var(--text-dim)" }}>No tracks yet.</p>
        ) : (
          album.tracks.map((t, i) => (
            <div key={t.id} className="track-hl-host" style={{ border: "1px solid var(--border)", borderRadius: "var(--radius)" }}>
              <div style={{ display: "flex", alignItems: "center", gap: "0.6rem", padding: "0.4rem 0.6rem" }}>
                <PlayGlow when="hover" hostSelector=".track-hl-host">
                  <button className="btn" onClick={() => (isCur(t.id) ? toggleAudio() : playTrack(t))} aria-label={isCur(t.id) && audioPlaying ? `Pause ${t.title}` : `Play ${t.title}`}>
                    {isCur(t.id) && audioPlaying ? <PauseIcon size={13} /> : "▶"}
                  </button>
                </PlayGlow>
                <button className="btn" onClick={() => addToQueue([t])} title="Add to queue">
                  +
                </button>
                <span className="mono" style={{ color: "var(--text-dim)", fontSize: "0.8rem" }}>
                  {i + 1}
                </span>
                <span style={{ flex: 1 }}>
                  {t.title}
                  <span style={{ display: "block", fontSize: "0.7rem", color: "var(--text-dim)" }}>
                    {PERMISSION_LABEL[t.permission]}
                    {t.remixOf && (
                      <>
                        {" · a remix of "}
                        <Link to={`/community-album/${t.remixOf.albumSlug}`}>{t.remixOf.title}</Link>
                      </>
                    )}
                  </span>
                </span>
                {t.lyrics && (
                  <button
                    className="btn"
                    style={{ fontSize: "0.75rem" }}
                    onClick={() =>
                      setExpandedLyrics((prev) => {
                        const next = new Set(prev);
                        if (next.has(t.id)) next.delete(t.id);
                        else next.add(t.id);
                        return next;
                      })
                    }
                  >
                    {expandedLyrics.has(t.id) ? "hide lyrics" : "lyrics"}
                  </button>
                )}
                <AddToPlaylistControl communityTrackId={t.id} />
                <button
                  className="btn"
                  onClick={() => toggleLike(t.id)}
                  title="Resonate"
                  style={{ color: t.likedByMe ? "var(--accent-forum)" : undefined }}
                >
                  ◈ {t.likeCount}
                </button>
              </div>
              {t.lyrics && expandedLyrics.has(t.id) && (
                <div style={{ padding: "0 0.6rem 0.6rem", fontSize: "0.85rem", whiteSpace: "pre-wrap", color: "var(--text-dim)", borderTop: "1px solid var(--border)" }}>
                  {t.lyrics}
                </div>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
}
