import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../lib/api";
import { releaseLine } from "../lib/albumRelease";
import { useAudioStore } from "../lib/audioStore";
import { byMonth, FORMAT_FILTERS, filterReleases, type FormatFilter, type ReleaseAlbum, type ReleaseGroup } from "../lib/releasesList";
import type { PlayableTrackDTO } from "../lib/types";
import { useDocumentTitle } from "../lib/useDocumentTitle";

/**
 * Every official release, grouped by branch and then by the month each came out in (only months that have one). Words and dates by
 * default; covers load only when asked for. Filter by format, or search titles and composers.
 */

/** Plays a whole release (queueing the rest), or pauses it if it is the one playing. Loads the tracks only when pressed. */
function PlayRelease({ album }: { album: ReleaseAlbum }) {
  const play = useAudioStore((s) => s.play);
  const addToQueue = useAudioStore((s) => s.addToQueue);
  const clearQueue = useAudioStore((s) => s.clearQueue);
  const setCurrentPlaylist = useAudioStore((s) => s.setCurrentPlaylist);
  const cur = useAudioStore((s) => s.currentTrack);
  const audioPlaying = useAudioStore((s) => s.isPlaying);
  const toggleAudio = useAudioStore((s) => s.toggle);
  const [loading, setLoading] = useState(false);
  const on = !!cur && cur.albumSlug === album.slug && cur.source !== "community";
  async function go() {
    if (on) { toggleAudio(); return; }
    setLoading(true);
    try {
      const full = await api<{ tracks: PlayableTrackDTO[] }>(`/api/albums/${album.slug}`);
      const [first, ...rest] = full.tracks;
      if (!first) return;
      play(first);
      clearQueue();
      addToQueue(rest);
      setCurrentPlaylist(null);
    } catch {
      // the album would not load: nothing starts
    } finally {
      setLoading(false);
    }
  }
  const label = on && audioPlaying ? `Pause ${album.title}` : `Play ${album.title}`;
  return (
    <button type="button" className="btn rel-play" onClick={go} disabled={loading} aria-label={label} title={label} data-testid="release-play">
      {loading ? "…" : on && audioPlaying ? "❚❚" : "▶"}
    </button>
  );
}

export function ReleasesPage() {
  useDocumentTitle("Releases");
  const [groups, setGroups] = useState<ReleaseGroup[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [format, setFormat] = useState<FormatFilter>("all");
  const [query, setQuery] = useState("");
  const [covers, setCovers] = useState(false);
  useEffect(() => {
    let alive = true;
    api<{ groups: ReleaseGroup[] }>("/api/releases")
      .then((r) => alive && setGroups(r.groups))
      .catch(() => alive && setFailed(true));
    return () => { alive = false; };
  }, []);

  const everything = groups?.reduce((n, g) => n + g.albums.length, 0) ?? 0;
  const shown = groups ? filterReleases(groups, format, query) : [];
  const total = shown.reduce((n, g) => n + g.albums.length, 0);
  const filtering = format !== "all" || query.trim() !== "";
  return (
    <div className="home-page space-page releases-page" data-testid="releases-page">
      <header className="releases-head">
        <h1>Releases</h1>
        {groups && (
          <p className="home-dim">
            {filtering ? `${total} of ${everything} release${everything === 1 ? "" : "s"} match.` : `${everything} release${everything === 1 ? "" : "s"}, by branch and month. Each one is in its branch's order, with its number.`}
          </p>
        )}
      </header>
      <div className="rel-bar">
        <div className="xl-chips" role="group" aria-label="Format">
          {FORMAT_FILTERS.map(([id, label]) => <button key={id} className={`xl-chip${format === id ? " on" : ""}`} aria-pressed={format === id} onClick={() => setFormat(id)}>{label}</button>)}
        </div>
        <input type="search" className="rel-search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search titles or composers" aria-label="Search releases" />
        <button type="button" className={`xl-chip${covers ? " on" : ""}`} aria-pressed={covers} onClick={() => setCovers((v) => !v)}>{covers ? "Hide covers" : "Show covers"}</button>
      </div>
      {failed ? <p className="home-dim">Couldn't load the releases. Reload to try again.</p> : !groups ? <p className="home-dim" aria-busy="true">Loading…</p> : (
        shown.length === 0 ? <p className="home-dim">{groups.length === 0 ? "No releases yet." : "No release matches."}</p> : (
          shown.map((g) => (
            <section className="rel-group" key={g.branch.slug} aria-labelledby={`rel-${g.branch.slug}`}>
              <h2 id={`rel-${g.branch.slug}`} className="rel-branch"><Link to={`/soundbay?open=${encodeURIComponent(g.branch.slug)}`}>{g.branch.name}</Link> <span className="home-dim">{g.albums.length}</span></h2>
              {byMonth(g.albums).map((m) => (
                <div className="rel-month" key={m.key}>
                  <h3 className="rel-month-h">{m.title}</h3>
                  <ul className="rel-list">
                    {m.albums.map((a) => (
                      <li key={a.slug} className="rel-item">
                        {covers && <img className="rel-cover" src={a.coverArtUrl} alt="" loading="lazy" decoding="async" width={40} height={40} />}
                        <div className="rel-main">
                          <Link className="rel-title" to={`/album/${a.slug}`}>{a.title}</Link>
                          {a.hasArticle && <span className="rel-note" title="This release has an article">article</span>}
                        </div>
                        <div className="rel-meta">
                          <span className="home-dim rel-composer">{a.composer}</span>
                          <span className="rel-line">{releaseLine(a.releasedOn, a.numberLabel || a.number)}</span>
                          <span className="home-dim rel-tracks">{a.format} · {a.tracks} track{a.tracks === 1 ? "" : "s"}</span>
                        </div>
                        <PlayRelease album={a} />
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </section>
          ))
        )
      )}
    </div>
  );
}
