import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../lib/api";
import { releaseLine } from "../lib/albumRelease";
import { useDocumentTitle } from "../lib/useDocumentTitle";

/** Every official release, grouped by branch, each group newest release first. Words and dates only: no pictures are loaded here. */
interface ReleaseAlbum { slug: string; title: string; composer: string; releasedOn: string | null; number: number; numberLabel: string | null; tracks: number }
interface ReleaseGroup { branch: { slug: string; name: string }; albums: ReleaseAlbum[] }

export function ReleasesPage() {
  useDocumentTitle("Releases");
  const [groups, setGroups] = useState<ReleaseGroup[] | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let alive = true;
    api<{ groups: ReleaseGroup[] }>("/api/releases")
      .then((r) => alive && setGroups(r.groups))
      .catch(() => alive && setFailed(true));
    return () => { alive = false; };
  }, []);

  const total = groups?.reduce((n, g) => n + g.albums.length, 0) ?? 0;
  return (
    <div className="home-page space-page releases-page" data-testid="releases-page">
      <header className="releases-head">
        <h1>Releases</h1>
        {groups && <p className="home-dim">{total} release{total === 1 ? "" : "s"}, by branch. Each one is in its branch's order, with its number.</p>}
      </header>
      {failed ? <p className="home-dim">Couldn't load the releases. Reload to try again.</p> : !groups ? <p className="home-dim" aria-busy="true">Loading…</p> : (
        groups.length === 0 ? <p className="home-dim">No releases yet.</p> : (
          groups.map((g) => (
            <section className="rel-group" key={g.branch.slug} aria-labelledby={`rel-${g.branch.slug}`}>
              <h2 id={`rel-${g.branch.slug}`} className="rel-branch"><Link to={`/soundbay?open=${encodeURIComponent(g.branch.slug)}`}>{g.branch.name}</Link> <span className="home-dim">{g.albums.length}</span></h2>
              <ul className="rel-list">
                {g.albums.map((a) => (
                  <li key={a.slug} className="rel-item">
                    <Link className="rel-title" to={`/album/${a.slug}`}>{a.title}</Link>
                    <span className="home-dim rel-composer">{a.composer}</span>
                    <span className="rel-line">{releaseLine(a.releasedOn, a.numberLabel || a.number)}</span>
                    <span className="home-dim rel-tracks">{a.tracks} track{a.tracks === 1 ? "" : "s"}</span>
                  </li>
                ))}
              </ul>
            </section>
          ))
        )
      )}
    </div>
  );
}
