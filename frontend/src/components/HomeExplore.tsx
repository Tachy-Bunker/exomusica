import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../lib/api";
import { useAudioStore } from "../lib/audioStore";
import { identityOf } from "../lib/branchIdentity";
import { branchHref } from "../lib/branchLinks";
import { makeShuffler } from "../lib/exploreLayout";
import type { BranchPicture, HomeBranch } from "../lib/home";
import { timeAgo } from "../lib/relativeTime";
import type { PlayableTrackDTO } from "../lib/types";
import { AlbumIcon } from "./ActivityIcons";
import { BranchEmblem } from "./BranchEmblem";
import { BranchStudies } from "./BranchStudies";
import { BranchTreeMap } from "./BranchTreeMap";
import { PauseIcon, PlayIcon, ShuffleIcon } from "./Icons";

export function HomeExplore({ branches, openFull = false, initialSlug = null }: { branches: HomeBranch[]; openFull?: boolean; initialSlug?: string | null }) {
  const bySlug = useMemo(() => new Map(branches.map((b) => [b.slug, b])), [branches]);
  const sorted = useMemo(() => [...branches].sort((a, b) => a.name.localeCompare(b.name)), [branches]);
  const shuffle = useMemo(() => makeShuffler(branches.map((b) => b.slug)), [branches]);
  const [selected, setSelected] = useState(initialSlug && bySlug.has(initialSlug) ? initialSlug : null);
  const current = selected ? bySlug.get(selected) : undefined;
  const [focusRequest, setFocusRequest] = useState<{ slug: string | null }>();
  const [full, setFull] = useState(openFull);
  const dialog = useRef<HTMLDialogElement>(null);
  const [loadingTracks, setLoadingTracks] = useState(false);
  const [playError, setPlayError] = useState<string | null>(null);

  const nowSlug = useAudioStore((s) => s.currentTrack?.branchSlug ?? null);
  const isPlaying = useAudioStore((s) => s.isPlaying);
  const playingSlug = isPlaying ? nowSlug : null;
  const play = useAudioStore((s) => s.play);
  const addToQueue = useAudioStore((s) => s.addToQueue);
  const clearQueue = useAudioStore((s) => s.clearQueue);
  const toggle = useAudioStore((s) => s.toggle);

  const imageCache = useRef(new Map<string, BranchPicture[]>());
  const [gallery, setGallery] = useState<{ slug: string; pictures: BranchPicture[] }>();
  useEffect(() => {
    if (!selected) return;
    const cached = imageCache.current.get(selected);
    if (cached) { setGallery({ slug: selected, pictures: cached }); return; }
    const controller = new AbortController();
    api<BranchPicture[]>(`/api/branches/${encodeURIComponent(selected)}/images`, { signal: controller.signal }).then((pictures) => {
      imageCache.current.set(selected, pictures);
      setGallery({ slug: selected, pictures });
    }).catch(() => undefined);
    return () => controller.abort();
  }, [selected]);

  useEffect(() => {
    const el = dialog.current;
    if (!full || !el) return;
    if (!el.open) el.showModal();
  }, [full]);

  function choose(slug: string) {
    setSelected(slug);
    setPlayError(null);
  }

  function navigateTo(slug: string) {
    choose(slug);
    setFocusRequest({ slug });
  }

  async function playBranch() {
    if (!current?.tracks || loadingTracks) return;
    if (nowSlug === current.slug) { toggle(); return; }
    setLoadingTracks(true);
    setPlayError(null);
    try {
      const tracks = await api<PlayableTrackDTO[]>(`/api/branches/${encodeURIComponent(current.slug)}/tracks/shuffle`);
      if (!tracks.length) return;
      const [first, ...rest] = tracks;
      clearQueue();
      play(first);
      addToQueue(rest);
    } catch {
      setPlayError("Couldn't play this branch. Try again.");
    } finally {
      setLoadingTracks(false);
    }
  }

  const idn = current && identityOf(current);
  const pictures = gallery && gallery.slug === current?.slug
    ? gallery.pictures.filter((p) => p.url !== current.image && p.url !== current.secondaryImage).slice(0, 9)
    : [];
  const branchOn = !!current && playingSlug === current.slug;
  const playLabel = branchOn ? `Pause ${current.name}` : `Play a shuffle of ${current?.name}`;
  const mapProps = { branches, selected, onSelect: choose, playing: playingSlug, focusRequest };
  const branchSelect = (
    <select aria-label="Find a branch" value={current?.slug ?? ""} onChange={(e) => navigateTo(e.target.value)}>
      <option value="" disabled>Find a branch</option>
      {sorted.map((b) => <option key={b.slug} value={b.slug}>{b.name}</option>)}
    </select>
  );
  const actions = current && (
    <>
      {current.tracks > 0 && <button type="button" className="btn btn-primary icon-btn" onClick={playBranch} disabled={loadingTracks}
        aria-label={playLabel} title={playLabel} data-testid="explore-play">{branchOn ? <PauseIcon size={18} /> : <PlayIcon size={18} />}</button>}
      <Link to={branchHref(current.slug)} className="btn">Open branch</Link>
    </>
  );

  return (
    <section id="home-explore" className="home-section branch-tree-window" aria-labelledby="home-explore-h">
      <h2 id="home-explore-h" className="sr-only">Explore the branches</h2>
      {branches.length === 0 ? <p className="home-dim">The first branches are on their way.</p> : (
        <div className="explore-module" data-testid="explore-module">
          <div data-testid="explore-map">
            <BranchTreeMap {...mapProps} paused={full} focusRequest={full ? undefined : focusRequest} initialSlug={initialSlug} onExpand={() => setFull(true)} />
          </div>
          <div className="branch-tree-summary" style={idn ? { ["--emb" as string]: idn.color } : undefined}>
            {current && idn ? (
              <article className="branch-tree-branch" data-testid="explore-card">
                <Link className="explore-head" to={branchHref(current.slug)} data-testid="explore-head">
                  <BranchEmblem glyph={idn.glyph} color={idn.color} size={44} imageUrl={current.image} />
                  <h3 className="explore-name">{current.name}</h3>
                </Link>
                <div className="branch-tree-branch-copy">
                  {current.blurb && <p className="explore-blurb">{current.blurb}</p>}
                  <p className="home-dim explore-meta">
                    {current.albums} {current.albums === 1 ? "album" : "albums"} · {current.tracks} {current.tracks === 1 ? "track" : "tracks"}
                    {current.lastActiveAt ? ` · active ${timeAgo(current.lastActiveAt)}` : ""}
                  </p>
                  {current.seed && <Link to={`/xenolab?tab=contribute&branch=${current.slug}`}>Contribute to this branch</Link>}
                </div>
                <div className="explore-actions">{actions}</div>
              </article>
            ) : <p className="home-dim branch-tree-hint">Drag to explore. Select a bulb to see its branch.</p>}
            <div className="branch-tree-picker">
              {branchSelect}
              <button type="button" className="btn icon-btn" onClick={() => { const slug = shuffle(selected); if (slug) navigateTo(slug); }}
                aria-label="Pick another branch at random" title="Shuffle branches" data-testid="explore-shuffle"><ShuffleIcon size={16} /></button>
            </div>
            {!full && playError && <p role="status">{playError}</p>}
          </div>
          {current && pictures.length > 0 && (
            <ul className="explore-pics" aria-label={`More pictures from ${current.name}`} data-testid="explore-pics">
              {pictures.map((p) => <li key={p.url} data-kind={p.kind}>
                <Link to={p.albumSlug ? `/album/${p.albumSlug}` : branchHref(current.slug)} title={p.label} aria-label={p.label}>
                  <img src={p.url} alt="" loading="lazy" decoding="async" />
                  {p.kind === "album-cover" && <span className="pic-album-icon"><AlbumIcon size={15} /></span>}
                </Link>
              </li>)}
            </ul>
          )}
          {current && <BranchStudies studies={current.studies} />}
          {full && (
            <dialog ref={dialog} className="branch-tree-dialog" onClose={() => setFull(false)} aria-label="Expanded branch map" data-testid="explore-full-overlay">
              <div className="branch-tree-dialog-bar">
                {branchSelect}
                <button type="button" className="btn" onClick={() => dialog.current?.close()} data-testid="explore-full-close" autoFocus>Close map</button>
              </div>
              <BranchTreeMap {...mapProps} initialSlug={selected} />
              {current && <div className="branch-tree-dialog-current"><strong>{current.name}</strong><div className="explore-actions">{actions}</div></div>}
              {playError && <p role="status">{playError}</p>}
            </dialog>
          )}
        </div>
      )}
    </section>
  );
}
