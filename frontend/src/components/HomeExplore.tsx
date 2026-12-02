import { branchHref } from "../lib/branchLinks";
import { roomsFirst } from "../lib/roomFirst";
import { PlayGlow } from "./PlayGlow";
import { BranchStudies } from "./BranchStudies";
import { memo, startTransition, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../lib/api";
import { useAudioStore } from "../lib/audioStore";
import { useAuth } from "../lib/auth";
import { identityOf } from "../lib/branchIdentity";
import { cameraTarget, gridLayout, stepToward, TILE_H, TILE_W } from "../lib/branchGrid";
import { makeShuffler } from "../lib/exploreLayout";
import type { BranchPicture, HomeBranch } from "../lib/home";
import { timeAgo } from "../lib/relativeTime";
import type { Branch, PlayableTrackDTO } from "../lib/types";
import { AlbumIcon } from "./ActivityIcons";
import { BranchEmblem } from "./BranchEmblem";
import { ExpandIcon, PauseIcon, PlayIcon, ShuffleIcon } from "./Icons";
import { SpaceMap } from "./SpaceMap";
import { MAP_VIEW_ENABLED } from "../lib/features";

const CYCLE_MS = 7000;
/** The camera's travel is drawn at 24 frames a second: a grid sliding across a screen needs no more, and it costs a fraction of a 60 Hz or 120 Hz loop. */
const CAMERA_FRAME_MS = 1000 / 24;
const prefersReducedMotion = () => typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;


/** One branch on the grid. Memoised: choosing a branch re-renders the two tiles that changed, not all of them (this matters on a phone). */
const GridTile = memo(function GridTile({ b, x, y, on, onChoose }: { b: HomeBranch; x: number; y: number; on: boolean; onChoose: (slug: string) => void }) {
  const i = identityOf({ slug: b.slug, color: b.color, glyph: b.glyph, seed: b.seed });
  return (
    <button type="button" className={`gtile${on ? " on" : ""}${b.seed ? " seed" : ""}`} style={{ left: x, top: y, width: TILE_W, height: TILE_H, ["--emb" as string]: i.color }} data-slug={b.slug} aria-pressed={on} onClick={() => onChoose(b.slug)} onFocus={(e) => { if (e.currentTarget.matches(":focus-visible")) onChoose(b.slug); }}>
      {b.secondaryImage && <img className="gtile-bg" style={b.bgOpacity != null ? { ["--bgo" as string]: b.bgOpacity } : undefined} src={b.secondaryImage} alt="" loading="lazy" decoding="async" draggable={false} />}
      <BranchEmblem glyph={i.glyph} color={i.color} size={30} imageUrl={b.image} />
      <span className="gtile-name">{b.name}</span>
      <span className="gtile-meta">{b.tracks} track{b.tracks === 1 ? "" : "s"}</span>
    </button>
  );
});

/**
 * Every branch on a grid bigger than the window that shows it. Choosing a branch (or shuffling) sends the camera travelling to it, fast at first
 * and gentle on arrival, and a card tells you about it. The branch that is playing is followed automatically. The full interactive map opens
 * full screen from the button in the window's corner; nothing heavy loads until then.
 */
export function HomeExplore({ branches: allBranches, openFull = false, initialSlug = null }: { branches: HomeBranch[]; openFull?: boolean; initialSlug?: string | null }) {
  const branches = useMemo(() => allBranches.filter((b) => b.tracks > 0), [allBranches]); // a branch with no tracks has nothing to show here
  const trackedSlugs = useMemo(() => new Set(branches.map((b) => b.slug)), [branches]);
  const { user } = useAuth();
  const play = useAudioStore((s) => s.play);
  const addToQueue = useAudioStore((s) => s.addToQueue);
  const clearQueue = useAudioStore((s) => s.clearQueue);
  const nowSlug = useAudioStore((s) => s.currentTrack?.branchSlug ?? null);
  const isPlayingNow = useAudioStore((s) => s.isPlaying);
  const toggle = useAudioStore((s) => s.toggle);

  const slugKey = branches.map((b) => b.slug).join("|");
  // The branches with a primary picture. Only these are picked at random (on landing, by the cycle and by the shuffle button), so a branch with
  // no picture is never shown unasked; a person can still choose one on the grid. These also gather at the middle of the grid.
  const pictured = useMemo(() => new Set(branches.filter((b) => !!b.image).map((b) => b.slug)), [branches]);
  const pickSlugs = useMemo(() => branches.filter((b) => pictured.has(b.slug)).map((b) => b.slug), [branches, pictured]);
  const pickKey = pickSlugs.join("|");
  const shuffle = useMemo(() => makeShuffler(pickSlugs), [pickKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const startOn = initialSlug && branches.some((b) => b.slug === initialSlug) ? initialSlug : null;
  const [selected, setSelected] = useState<string | null>(() => startOn ?? shuffle(null));
  const [touched, setTouched] = useState(!!startOn); // once the person takes over, the map stops moving on by itself
  const [full, setFull] = useState<boolean>(openFull && MAP_VIEW_ENABLED);
  const [fullBranches, setFullBranches] = useState<Branch[] | null>(null);
  const [playing, setPlaying] = useState(false);
  // Off screen (scrolled past, or the tab hidden), nothing here moves: no travelling, no changing branch, no glowing play button.
  const sectionRef = useRef<HTMLElement>(null);
  const [inView, setInView] = useState(true);
  const empty = branches.length === 0;
  useEffect(() => {
    const el = sectionRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(([entry]) => setInView(entry.isIntersecting), { threshold: 0 });
    io.observe(el);
    return () => io.disconnect();
  }, [empty]);

  useEffect(() => { if (selected === null || !branches.some((b) => b.slug === selected)) setSelected(shuffle(null)); }, [slugKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const bySlug = useMemo(() => new Map(branches.map((b) => [b.slug, b])), [branches]);
  // When something starts playing, the grid travels to that branch (and stays: the person can shuffle on from there).
  const firstRun = useRef(true);
  useEffect(() => {
    const skip = firstRun.current && !!startOn;
    firstRun.current = false;
    if (skip || !nowSlug || !bySlug.has(nowSlug)) return;
    setTouched(true);
    setSelected(nowSlug);
  }, [nowSlug]); // eslint-disable-line react-hooks/exhaustive-deps

  // Introduce a new branch every few seconds until the person interacts. Never when they prefer reduced motion or the tab is hidden.
  useEffect(() => {
    if (touched || !inView || prefersReducedMotion() || pickSlugs.length < 2) return;
    const id = window.setInterval(() => { if (!document.hidden) setSelected((cur) => shuffle(cur)); }, CYCLE_MS);
    return () => window.clearInterval(id);
  }, [touched, inView, shuffle, pickSlugs.length]);

  // ---- the grid and its camera: the branches with a picture gather at the middle
  const grid = useMemo(() => gridLayout(branches.map((b) => b.slug), 1.7, pictured), [slugKey, pickKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const tileOf = useMemo(() => new Map(grid.tiles.map((t) => [t.slug, t])), [grid]);
  const winRef = useRef<HTMLDivElement>(null);
  const camRef = useRef<HTMLDivElement>(null);
  const [win, setWin] = useState({ w: 640, h: 300 });
  useEffect(() => {
    const el = winRef.current;
    if (!el) return;
    const measure = () => setWin({ w: el.clientWidth || 640, h: el.clientHeight || 300 });
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const target = useMemo(() => { const t = selected ? tileOf.get(selected) : undefined; return t ? cameraTarget(t, win, grid) : { x: 0, y: 0 }; }, [selected, tileOf, win.w, win.h, grid]); // eslint-disable-line react-hooks/exhaustive-deps
  const cam = useRef({ x: 0, y: 0, raf: 0, last: 0, target: { x: 0, y: 0 }, inited: false, sel: null as string | null, visible: true });
  useEffect(() => { cam.current.visible = inView; }, [inView]);
  useLayoutEffect(() => {
    const c = cam.current;
    const apply = () => { if (camRef.current) camRef.current.style.transform = `translate3d(${-c.x}px, ${-c.y}px, 0)`; };
    c.target = target;
    const justResized = c.sel === selected; // same branch, new window size: jump rather than travel
    c.sel = selected;
    if (!c.inited || justResized || prefersReducedMotion()) { c.x = target.x; c.y = target.y; c.inited = true; apply(); return; }
    if (c.raf) return; // already travelling: it picks up the new target on its next frame
    c.last = performance.now();
    const tick = (now: number) => {
      if (!c.visible) { c.raf = 0; c.x = c.target.x; c.y = c.target.y; apply(); return; } // off screen: arrive at once, no frames spent
      if (now - c.last < CAMERA_FRAME_MS) { c.raf = requestAnimationFrame(tick); return; } // 24 frames a second
      const dt = (now - c.last) / 1000;
      c.last = now;
      c.x = stepToward(c.x, c.target.x, dt);
      c.y = stepToward(c.y, c.target.y, dt);
      apply();
      c.raf = c.x !== c.target.x || c.y !== c.target.y ? requestAnimationFrame(tick) : 0;
    };
    c.raf = requestAnimationFrame(tick);
  }, [target.x, target.y]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { if (cam.current.raf) cancelAnimationFrame(cam.current.raf); }, []);

  const current = selected ? bySlug.get(selected) ?? null : null;
  const belowRef = useRef<{ pics: BranchPicture[]; studies: { slug: string; title: string; complete: boolean }[]; slug: string; name: string; open: boolean }>({ pics: [], studies: [], slug: "", name: "", open: false });

  // The chosen branch's pictures (its cover, its albums' covers and gallery images), fetched once per branch.
  const picCache = useRef(new Map<string, BranchPicture[]>());
  const [pictures, setPictures] = useState<BranchPicture[] | null>(null);
  useEffect(() => {
    if (!selected) { setPictures(null); return; }
    const cached = picCache.current.get(selected);
    if (cached) { setPictures(cached); return; }
    setPictures(null);
    let alive = true;
    api<BranchPicture[]>(`/api/branches/${selected}/images`).then((p) => { picCache.current.set(selected, p); if (alive) startTransition(() => setPictures(p)); }).catch(() => { if (alive) setPictures([]); });
    return () => { alive = false; };
  }, [selected]);
  const choose = useCallback((slug: string) => { setTouched(true); setSelected(slug); }, []);
  const shuffleNow = useCallback(() => { setTouched(true); setSelected((cur) => shuffle(cur)); }, [shuffle]);

  async function playBranch() {
    if (!current || playing) return;
    if (nowSlug === current.slug) { toggle(); return; } // this branch is already the one loaded: pause / resume it, don't start over
    setTouched(true);
    setPlaying(true);
    try {
      const tracks = await api<PlayableTrackDTO[]>(`/api/branches/${current.slug}/tracks/shuffle`);
      if (tracks.length === 0) return;
      clearQueue();
      const [first, ...rest] = tracks;
      play(first);
      addToQueue(rest);
    } finally {
      setPlaying(false);
    }
  }

  // ---- full screen: the real map, loaded only now
  useEffect(() => {
    if (!full || fullBranches) return;
    let alive = true;
    api<Branch[]>("/api/branches").then((b) => alive && setFullBranches(b)).catch(() => alive && setFullBranches([]));
    return () => { alive = false; };
  }, [full, fullBranches]);
  const enteredBrowserFullscreen = useRef(false);
  const openFullScreen = () => {
    setFull(true);
    setTouched(true);
    if (document.fullscreenEnabled && !document.fullscreenElement) {
      document.documentElement.requestFullscreen().then(() => { enteredBrowserFullscreen.current = true; }).catch(() => {}); // best effort: the page-sized view works without it
    }
  };
  const closeFullScreen = useCallback(() => {
    setFull(false);
    if (enteredBrowserFullscreen.current && document.fullscreenElement) document.exitFullscreen().catch(() => {});
    enteredBrowserFullscreen.current = false;
  }, []);
  useEffect(() => {
    if (!full) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") closeFullScreen(); };
    const onFs = () => { if (enteredBrowserFullscreen.current && !document.fullscreenElement) { enteredBrowserFullscreen.current = false; setFull(false); } };
    window.addEventListener("keydown", onKey);
    document.addEventListener("fullscreenchange", onFs);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { window.removeEventListener("keydown", onKey); document.removeEventListener("fullscreenchange", onFs); document.body.style.overflow = prev; };
  }, [full, closeFullScreen]);

  if (branches.length === 0) {
    return (
      <section className="home-section" aria-labelledby="home-explore-h">
        <h2 id="home-explore-h" className="home-h2">Explore the branches</h2>
        <p className="home-dim">The first branches are on their way.</p>
      </section>
    );
  }

  const branchOn = !!current && nowSlug === current.slug && isPlayingNow;
  const idn = current ? identityOf({ slug: current.slug, color: current.color, glyph: current.glyph, seed: current.seed }) : null;
  const bg = current?.secondaryImage ?? null;
  // Pictures that aren't already doing a job (the main image is the logo, the secondary is the background).
  const unused = (pictures ?? []).filter((p) => p.url !== current?.image && p.url !== current?.secondaryImage).slice(0, 9);
  // What is under the card. While a branch's pictures are still loading, the previous state stays (no flicker closed-then-open).
  const studiesNow = current?.studies ?? [];
  if (pictures !== null || !current) {
    if (current && (unused.length > 0 || studiesNow.length > 0)) belowRef.current = { pics: unused, studies: studiesNow, slug: current.slug, name: current.name, open: true };
    else belowRef.current = { ...belowRef.current, open: false };
  }
  const below = belowRef.current;
  return (
    <section ref={sectionRef} id="home-explore" className="home-section" aria-labelledby="home-explore-h" onPointerDown={() => setTouched(true)} onFocus={() => setTouched(true)}>
      <h2 id="home-explore-h" className="sr-only">Explore the branches</h2>
      <div className="explore-module" data-testid="explore-module" style={{ ["--emb" as string]: idn?.color }}>
        {bg && <img className="explore-bg" key={bg} style={current?.bgOpacity != null ? { ["--bgo" as string]: current.bgOpacity } : undefined} src={bg} alt="" decoding="async" draggable={false} data-testid="explore-bg" aria-hidden="true" />}
        <div className="explore">
          <div className="gridwin" ref={winRef} data-testid="explore-map" role="group" aria-label="The branches, laid out on a grid">
            <div className="gridcam" ref={camRef} style={{ width: grid.width, height: grid.height }}>
              {grid.tiles.map((t) => <GridTile key={t.slug} b={bySlug.get(t.slug)!} x={t.x} y={t.y} on={t.slug === selected} onChoose={choose} />)}
            </div>
            {MAP_VIEW_ENABLED && <button type="button" className="btn gridwin-full" onClick={openFullScreen} data-testid="explore-full"><ExpandIcon size={14} /> Full screen</button>}
          </div>
          {current && idn && (
            <article className="explore-card" data-testid="explore-card" aria-live="off">
              {current.seed && <Link className="explore-needs" to={`/xenolab?tab=contribute&branch=${current.slug}`} data-testid="explore-needs">needs contribution</Link>}
              <Link className="explore-head" to={branchHref(current.slug)} data-testid="explore-head" title={roomsFirst() ? `Walk into ${current.name}` : `Open ${current.name} in Soundbay`}>
                <BranchEmblem glyph={idn.glyph} color={idn.color} size={56} imageUrl={current.image} />
                <h3 className="explore-name">{current.name}</h3>
              </Link>
              <div className="explore-chips">
                {current.seed && <span className="home-chip">Growing seed</span>}
                {nowSlug === current.slug && <span className="home-chip home-chip-live" data-testid="explore-playing">Playing now</span>}
              </div>
              <p className="explore-blurb">{current.blurb || "No description yet."}</p>
              <p className="home-dim explore-meta">
                {current.albums} album{current.albums === 1 ? "" : "s"} · {current.tracks} track{current.tracks === 1 ? "" : "s"}
                {current.lastActiveAt ? ` · active ${timeAgo(current.lastActiveAt)}` : ""}
              </p>
              <div className="explore-actions">
                <button type="button" className="btn icon-btn" onClick={shuffleNow} aria-label="Pick another branch at random" title="Shuffle branches" data-testid="explore-shuffle"><ShuffleIcon size={18} /></button>
                <PlayGlow active={inView}><button type="button" className="btn btn-primary icon-btn" onClick={playBranch} disabled={playing} aria-label={branchOn ? `Pause ${current.name}` : `Play a shuffle of ${current.name}`} title={branchOn ? "Pause" : `Play a shuffle of ${current.name}`} data-testid="explore-play">{branchOn ? <PauseIcon size={18} /> : <PlayIcon size={18} />}</button></PlayGlow>
              </div>
            </article>
          )}
        </div>
        {/* The part under the card (pictures, studies) opens and closes smoothly, so changing branch doesn't jolt the whole page. It keeps the last content while closing. */}
        <div className={`explore-below${below.open ? " open" : ""}`} aria-hidden={below.open ? undefined : true}>
          <div className="explore-below-in">
            {below.pics.length > 0 && (
              <ul className="explore-pics" aria-label={`More pictures from ${below.name}`} data-testid="explore-pics">
                {below.pics.map((p) => (
                  <li key={p.url} data-kind={p.kind}>
                    <Link to={p.albumSlug ? `/album/${p.albumSlug}` : branchHref(below.slug)} title={p.label} aria-label={p.albumSlug ? `${p.label} (album)` : p.label} tabIndex={below.open ? undefined : -1}>
                      <img src={p.url} alt="" loading="lazy" decoding="async" />
                      {p.kind === "album-cover" && <span className="pic-album-icon" data-testid="pic-album-icon"><AlbumIcon size={15} /></span>}
                    </Link>
                  </li>
                ))}
              </ul>
            )}
            <BranchStudies studies={below.studies} />
          </div>
        </div>
      </div>

      {full && (
        <div className="explore-full" role="dialog" aria-modal="true" aria-label="Branch map" data-testid="explore-full-overlay">
          <button type="button" className="btn explore-full-close" onClick={closeFullScreen} data-testid="explore-full-close">Close map</button>
          {fullBranches ? (
            <div className="homepage-fill" style={{ height: "calc(100dvh / var(--page-zoom, 1))" }}>
              <SpaceMap branches={fullBranches.filter((b) => trackedSlugs.has(b.slug))} centerLabel={user ? "Log" : "Join"} centerHref={user ? "/wiki" : "/join"} />
            </div>
          ) : (
            <p className="home-dim" style={{ padding: "2rem" }}>Loading the map…</p>
          )}
        </div>
      )}
    </section>
  );
}
