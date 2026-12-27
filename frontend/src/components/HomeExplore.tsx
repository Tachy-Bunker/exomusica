import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../lib/api";
import { useAudioStore } from "../lib/audioStore";
import { identityOf } from "../lib/branchIdentity";
import { branchHref } from "../lib/branchLinks";
import { BRANCH_BIOMES, branchBiomeIndices, hasBranchMusic } from "../lib/branchBiomes";
import type { BranchPicture, HomeBranch } from "../lib/home";
import type { PlayableTrackDTO } from "../lib/types";
import { AlbumIcon } from "./ActivityIcons";
import { BranchEmblem } from "./BranchEmblem";
import { BranchStudies } from "./BranchStudies";
import { BranchTreeMap } from "./BranchTreeMap";
import { PauseIcon, PlayIcon } from "./Icons";

interface MapAlbum { slug: string; title: string; coverArtUrl: string | null }

export function HomeExplore({ branches, openFull = false, initialSlug = null, initialAlbum = null }: { branches: HomeBranch[]; openFull?: boolean; initialSlug?: string | null; initialAlbum?: string | null }) {
  const bySlug = useMemo(() => new Map(branches.map((b) => [b.slug, b])), [branches]);
  const sorted = useMemo(() => [...branches].sort((a, b) => a.name.localeCompare(b.name)), [branches]);
  const biomes = useMemo(() => branchBiomeIndices(branches), [branches]);
  const [selected, setSelected] = useState(initialSlug && bySlug.has(initialSlug) ? initialSlug : null);
  const current = selected ? bySlug.get(selected) : undefined;
  const inProgress = !!current && !hasBranchMusic(current);
  const biome = selected ? BRANCH_BIOMES[biomes.get(selected) ?? -1] : undefined;
  const [shake, setShake] = useState(initialSlug ? 1 : 0);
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

  const cache = useRef(new Map<string, { pictures: BranchPicture[]; albums: MapAlbum[] }>());
  const [gallery, setGallery] = useState<{ slug: string; pictures: BranchPicture[]; albums: MapAlbum[] }>();
  useEffect(() => {
    if (!selected || inProgress) return;
    const cached = cache.current.get(selected);
    if (cached) { setGallery({ slug: selected, ...cached }); return; }
    const controller = new AbortController();
    const url = `/api/branches/${encodeURIComponent(selected)}`;
    const options = { signal: controller.signal };
    void Promise.allSettled([api<BranchPicture[]>(`${url}/images`, options), api<MapAlbum[]>(`${url}/albums`, options)]).then(([images, albums]) => {
      if (controller.signal.aborted) return;
      const data = { pictures: images.status === "fulfilled" ? images.value : [], albums: albums.status === "fulfilled" ? albums.value : [] };
      if (images.status === "fulfilled" && albums.status === "fulfilled") cache.current.set(selected, data);
      setGallery({ slug: selected, ...data });
    });
    return () => controller.abort();
  }, [selected, inProgress]);

  useEffect(() => {
    if (initialSlug && bySlug.has(initialSlug)) setSelected(initialSlug);
    if (openFull) setFull(true);
  }, [initialSlug, openFull, bySlug]);

  useEffect(() => {
    const el = dialog.current;
    if (!full || !el) return;
    if (!el.open) el.showModal();
  }, [full]);

  function choose(slug: string) {
    setSelected(slug);
    if (!hasBranchMusic(bySlug.get(slug) ?? {})) setShake((n) => n + 1);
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
  const albums = gallery?.slug === current?.slug ? gallery?.albums ?? [] : [];
  const pictures = gallery && gallery.slug === current?.slug
    ? gallery.pictures.filter((p) => p.url !== current.image && p.url !== current.secondaryImage && !albums.some((a) => a.coverArtUrl === p.url)).slice(0, 9)
    : [];
  const branchOn = !!current && playingSlug === current.slug;
  const playLabel = branchOn ? `Pause ${current.name}` : `Play a shuffle of ${current?.name}`;
  const mapProps = { branches, selected, onSelect: choose, playing: playingSlug, focusRequest, quiet: true, shake };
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
    </>
  );

  const details = current && idn && (
    <div className="branch-tree-details" style={{ ["--biome" as string]: biome?.color, ["--emb" as string]: idn.color }}>
      <article className="branch-tree-branch" data-testid="explore-card">
        {inProgress ? <h3 className="explore-name">{current.name}</h3> : (
          <Link className="explore-head" to={branchHref(current.slug)} data-testid="explore-head">
            <BranchEmblem glyph={idn.glyph} color={idn.color} size={44} imageUrl={current.image} />
            <h3 className="explore-name">{current.name}</h3>
          </Link>
        )}
        {inProgress ? <p className="home-dim branch-tree-progress" key={shake} role="status">This is in progress.</p> : (
          <>
            <div className="branch-tree-branch-copy">
              {(current.details || current.blurb) && <p className="explore-blurb">{current.details || current.blurb}</p>}
              <p className="home-dim explore-meta">{current.albums} {current.albums === 1 ? "album" : "albums"} · {current.tracks} {current.tracks === 1 ? "track" : "tracks"}</p>
            </div>
            <div className="explore-actions">{actions}</div>
          </>
        )}
      </article>
      {!inProgress && <>
        {albums.length > 0 && <ul className="branch-map-albums" aria-label="Albums">{albums.map((a) => (
          <li key={a.slug} data-map-playing={initialAlbum === a.slug || undefined}>
            <Link to={`/soundbay?open=${encodeURIComponent(current.slug)}&album=${encodeURIComponent(a.slug)}`}>
              {a.coverArtUrl && <img src={a.coverArtUrl} alt="" loading="lazy" decoding="async" />}
              <span>{a.title}</span>
            </Link>
          </li>
        ))}</ul>}
        {pictures.length > 0 && (
          <ul className="explore-pics" aria-label={`More pictures from ${current.name}`} data-testid="explore-pics">
            {pictures.map((p) => <li key={p.url} data-kind={p.kind}>
              <Link to={p.albumSlug ? `/album/${p.albumSlug}` : branchHref(current.slug)} title={p.label} aria-label={p.label}>
                <img src={p.url} alt="" loading="lazy" decoding="async" />
                {p.kind === "album-cover" && <span className="pic-album-icon"><AlbumIcon size={15} /></span>}
              </Link>
            </li>)}
          </ul>
        )}
        <BranchStudies studies={current.studies} />
      </>}
    </div>
  );
  return (
    <section id="home-explore" className="home-section branch-tree-window" aria-labelledby="home-explore-h">
      <h2 id="home-explore-h" className="sr-only">Explore the branches</h2>
      {branches.length === 0 ? <p className="home-dim">The first branches are on their way.</p> : (
        <div className="explore-module" data-testid="explore-module">
          <div data-testid="explore-map">
            <BranchTreeMap {...mapProps} paused={full} focusRequest={full ? undefined : focusRequest} initialSlug={initialSlug} onExpand={() => setFull(true)} />
          </div>
          {!full && details}
          {!full && playError && <p role="status">{playError}</p>}
          {full && (
            <dialog ref={dialog} className="branch-tree-dialog" onClose={() => setFull(false)} aria-label="Expanded branch map" data-testid="explore-full-overlay">
              <div className="branch-tree-dialog-bar">
                {branchSelect}
                <button type="button" className="btn" onClick={() => dialog.current?.close()} data-testid="explore-full-close" autoFocus>Close map</button>
              </div>
              <BranchTreeMap {...mapProps} initialSlug={selected} />
              {details}
              {playError && <p role="status">{playError}</p>}
            </dialog>
          )}
        </div>
      )}
    </section>
  );
}
