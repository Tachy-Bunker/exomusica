import { useAudioStore } from "../lib/audioStore";
import type { PlayableTrackDTO } from "../lib/types";

const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

/** A track posted in chat (the chat's version of the @audio line): cover, title, album, a bar that fills as it plays, and the site's own player. Only the playing card re-renders as the time moves. */
export function ChatTrackCard({ track }: { track: PlayableTrackDTO }) {
  const isCurrent = useAudioStore((s) => s.currentTrack?.id === track.id);
  const isPlaying = useAudioStore((s) => s.isPlaying && s.currentTrack?.id === track.id);
  const progress = useAudioStore((s) => (s.currentTrack?.id === track.id && s.duration > 0 ? s.currentTime / s.duration : 0));
  const play = useAudioStore((s) => s.play);
  const toggle = useAudioStore((s) => s.toggle);
  const pct = Math.min(100, Math.max(0, progress * 100));
  return (
    <div className="track-card" data-testid="track-card">
      <button
        type="button"
        className="track-card-play"
        aria-label={isPlaying ? `Pause ${track.title}` : `Play ${track.title}`}
        onClick={() => (isCurrent ? toggle() : play(track))}
      >
        {isPlaying ? "❚❚" : "▶"}
      </button>
      {track.coverArtUrl ? (
        <img className="track-card-cover" src={track.coverArtUrl} alt="" loading="lazy" decoding="async" />
      ) : (
        <span className="track-card-cover track-card-cover-empty" aria-hidden="true" />
      )}
      <span className="track-card-meta">
        <b>{track.title}</b>
        <span className="home-dim">{track.albumTitle}{track.composer ? ` · ${track.composer}` : ""}</span>
        <span className="track-card-bar" role="progressbar" aria-label={`${track.title} progress`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pct)}>
          <i style={{ width: `${pct}%` }} />
        </span>
      </span>
      {track.durationSeconds ? <time className="mono home-dim">{mmss(track.durationSeconds)}</time> : null}
    </div>
  );
}
