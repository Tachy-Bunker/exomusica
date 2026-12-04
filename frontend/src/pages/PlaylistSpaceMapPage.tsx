import { useWasdKeys } from "../lib/useWasd";
import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, Link, useSearchParams } from "react-router-dom";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { useAudioStore, shuffleArray } from "../lib/audioStore";
import { useIsDesktop } from "../lib/useIsDesktop";
import { isTypingTarget } from "../lib/isTypingTarget";
import { useSpacemapField, FX_DEFAULTS, type FxSettings } from "../lib/entoptic/useSpacemapField";
import { useMapQualityStore } from "../lib/mapQualityStore";
import { Joystick } from "../components/Joystick";
import type { PlayableTrackDTO } from "../lib/types";
import { spiralOrder, type TrackPoint } from "../lib/vennLayout";
import { layoutConstellationRegions, layoutStars, buildConnectionLines, settleNodes, type ConstellationTrack } from "../lib/constellationLayout";
import { ConstellationScanPanel } from "../components/ConstellationScanPanel";
import { VennCustomColorEditor } from "../components/VennCustomColorEditor";
import { usePlaylistSource } from "../lib/playlistSource";
import { ShareAutoplay } from "../components/ShareAutoplay";
import { ShareModal } from "../components/ShareModal";
import { genreStateFromShare, parseAutoplay, parseMapShare } from "../lib/shareState";

interface PlaylistAlbum {
  slug: string;
  title: string;
  coverArtUrl: string | null;
  source: "official" | "community";
}
interface PlaylistItem {
  id: number;
  source: "official" | "community";
  trackId: number;
  title: string;
  fileUrl: string;
  durationSeconds: number | null;
  albumTitle: string;
  albumSlug: string;
  coverArtUrl: string | null;
  composer: string | null;
  branchSlug: string | null;
  replayGainDb: number | null;
  genres: string[];
  lyrics: string | null;
  trackPosition: number;
}
interface PlaylistDetail {
  id: number;
  slug: string;
  title: string;
  ownerId: number;
  fxSettings: (Partial<FxSettings> & {
    coverSize?: number;
    spacing?: number;
    roamSpeed?: number;
    vennHueStart?: number;
    vennHueEnd?: number;
    vennBlobSize?: number;
    vennSpacing?: number;
    vennRepelFactor?: number;
    vennOrbDistance?: number;
    vennSaturation?: number;
    vennBrightness?: number;
    vennUseCustomColors?: boolean;
    vennCustomColors?: Record<string, string>;
  }) | null;
  albums: PlaylistAlbum[];
  items: PlaylistItem[];
}

interface AlbumNode extends PlaylistAlbum {
  id: number;
  homeX: number;
  homeY: number;
  x: number;
  y: number;
  wanderSeed: number;
}

interface StarNode {
  trackId: number;
  homeX: number;
  homeY: number;
  x: number;
  y: number;
  wanderSeed: number;
  regionX: number;
  regionY: number;
  regionTrackCount: number;
}

function seededRand(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 9301 + 49297) % 233280;
    return s / 233280;
  };
}
function hashOf(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return h;
}

function hexToHsl(hex: string): { h: number; s: number; l: number } | null {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return null;
  const r = parseInt(m[1].slice(0, 2), 16) / 255;
  const g = parseInt(m[1].slice(2, 4), 16) / 255;
  const b = parseInt(m[1].slice(4, 6), 16) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return { h: 0, s: 0, l: l * 100 };
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h: number;
  if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) * 60;
  else if (max === g) h = ((b - r) / d + 2) * 60;
  else h = ((r - g) / d + 4) * 60;
  return { h, s: s * 100, l: l * 100 };
}

function playlistItemToPlayable(item: PlaylistItem): PlayableTrackDTO {
  return {
    id: item.trackId,
    title: item.title,
    fileUrl: item.fileUrl,
    format: "MP3",
    durationSeconds: item.durationSeconds,
    position: 0,
    albumTitle: item.albumTitle,
    albumSlug: item.albumSlug,
    coverArtUrl: item.coverArtUrl,
    composer: item.composer ?? "",
    branchSlug: item.branchSlug,
    bookmarks: [],
    replayGainDb: item.replayGainDb,
    source: item.source,
    genres: item.genres,
  };
}

const DEFAULT_COVER_SIZE = 56;
const REPEL_RADIUS = 90;
const REPEL_STRENGTH = 2400;
const SPRING = 3.5;
const DAMPING = 4.5;
const CAMERA_ACCEL = 1800;
const CAMERA_FRICTION = 5;
const CAMERA_MAX_SPEED = 900;
const CROSSHAIR_LOOKAHEAD = 0.16;
const CROSSHAIR_MAX_OFFSET = 65;
const CROSSHAIR_CATCHUP_RATE = 2.2;
const LOCK_RADIUS = 58;
const LOCK_TIME = 0.9;

/** `embedded`: placed inside an article (no address changes, no link-driven playback, a height set by its box). `view`: the view it opens on. */
export function PlaylistSpaceMapPage({ embedded = false, view }: { embedded?: boolean; view?: "map" | "venn" } = {}) {
  const { slug, collab, dataUrl, mapPath, listPath } = usePlaylistSource();
  const navigate = useNavigate();
  const { user } = useAuth();
  const [searchParams] = useSearchParams();
  const hideControls = searchParams.get("hideControls") === "1";
  const isDesktop = useIsDesktop();
  const isDesktopRef = useRef(isDesktop);
  useWasdKeys();
  useEffect(() => {
    isDesktopRef.current = isDesktop;
  }, [isDesktop]);
  // The animated background art (two canvas renderers on their own rAF
  // loop) is the single heaviest thing on this page, so it defaults OFF
  // on phones and ON on desktop, and the choice sticks per device.
  const [backgroundArt, setBackgroundArt] = useState<boolean>(() => {
    const saved = localStorage.getItem("exomusica_bg_art");
    return saved !== null ? saved === "1" : isDesktop;
  });
  function toggleBackgroundArt() {
    setBackgroundArt((v) => {
      localStorage.setItem("exomusica_bg_art", v ? "0" : "1");
      return !v;
    });
  }
  const currentTrack = useAudioStore((s) => s.currentTrack);
  const play = useAudioStore((s) => s.play);
  const playAt = useAudioStore((s) => s.playAt);
  const addToQueue = useAudioStore((s) => s.addToQueue);
  const clearQueue = useAudioStore((s) => s.clearQueue);
  const setCurrentPlaylist = useAudioStore((s) => s.setCurrentPlaylist);
  const [playlist, setPlaylist] = useState<PlaylistDetail | null>(null);
  const [controls, setControls] = useState({
    coverSize: DEFAULT_COVER_SIZE,
    bgBright: 0.5,
    bgSat: 0.5,
    bgContrast: 0.5,
    rmsBrightnessAmount: 0.3,
    spacing: 1,
    roamSpeed: 1,
    vennHueStart: 260,
    vennHueEnd: 20,
    vennBlobSize: 1,
    vennSpacing: 1,
    vennRepelFactor: 1,
    vennOrbDistance: 1,
    vennSaturation: 1,
    vennBrightness: 1,
  });
  const [vennUseCustomColors, setVennUseCustomColors] = useState(false);
  const [vennCustomColors, setVennCustomColors] = useState<Record<string, string>>({});
  const [, forceRender] = useState(0);
  const [lockedId, setLockedId] = useState<number | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const mapQuality = useMapQualityStore((s) => s.quality);
  const setMapQuality = useMapQualityStore((s) => s.setQuality);
  const softwareRendererName = useMapQualityStore((s) => s.softwareRendererName);
  const [dismissedSwNotice, setDismissedSwNotice] = useState(false);
  const [viewMode, setViewMode] = useState<"map" | "venn">(() => view ?? parseMapShare(new URLSearchParams(window.location.search), window.location.hash).view); // from a link: ?view=venn, or the older #venn
  const [shareOpen, setShareOpen] = useState(false);
  const shareAppliedRef = useRef(embedded); // a placed view never takes its settings from the address bar
  /** A solo that came from a link must not start the music: only the link's own play=1 does (soloing by hand still plays that genre, as before). */
  const suppressSoloPlayRef = useRef(false);
  /** Changes the address to match the view without losing the rest of a link (the genre switches, the song, the time). */
  function showView(v: "map" | "venn") {
    setViewMode(v);
    if (embedded) return;
    const u = new URL(window.location.href);
    u.hash = "";
    if (v === "venn") u.searchParams.set("view", "venn"); else u.searchParams.delete("view");
    history.replaceState(null, "", u);
  }
  // Persists while playback keeps coming from this playlist - cleared
  // the moment the player switches away, per the explicit requirement
  // that colors survive a requeue from the same playlist but not a
  // switch to something else.
  const [litTrackIds, setLitTrackIds] = useState<Set<number>>(new Set());
  const vennOriginTrackIdRef = useRef<number | null>(null);

  const containerRef = useRef<HTMLDivElement>(null);
  const cameraRef = useRef({ x: 0, y: 0, vx: 0, vy: 0 });
  const keysRef = useRef<Set<string>>(new Set());
  const joystickVectorRef = useRef({ x: 0, y: 0 });
  const crosshairOffsetRef = useRef({ x: 0, y: 0 });
  const reticleRef = useRef<HTMLDivElement>(null);
  const reticleRingRef = useRef<HTMLDivElement>(null);
  const nodesRef = useRef<AlbumNode[]>([]);
  const lockedIdRef = useRef<number | null>(null);
  const lockProgressRef = useRef(0);
  const playlistRef = useRef<PlaylistDetail | null>(null);
  playlistRef.current = playlist;
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const controlsRef = useRef(controls);
  const touchDragRef = useRef<{ startClientX: number; startClientY: number; startCamX: number; startCamY: number } | null>(null);
  const pinchRef = useRef<{ startDist: number; startBlobSize: number; startSpacing: number } | null>(null);
  const viewModeRef = useRef(viewMode);
  viewModeRef.current = viewMode;
  controlsRef.current = controls;

  function reload() {
    if (!slug) return;
    api<PlaylistDetail>(dataUrl).then((p) => {
      setPlaylist(p);
      setControls({
        coverSize: p.fxSettings?.coverSize ?? DEFAULT_COVER_SIZE,
        bgBright: p.fxSettings?.bgBright ?? 0.5,
        bgSat: p.fxSettings?.bgSat ?? 0.5,
        bgContrast: p.fxSettings?.bgContrast ?? 0.5,
        rmsBrightnessAmount: p.fxSettings?.rmsBrightnessAmount ?? 0.3,
        spacing: p.fxSettings?.spacing ?? 1,
        roamSpeed: p.fxSettings?.roamSpeed ?? 1,
        vennHueStart: p.fxSettings?.vennHueStart ?? 260,
        vennHueEnd: p.fxSettings?.vennHueEnd ?? 20,
        vennBlobSize: p.fxSettings?.vennBlobSize ?? 1,
        vennSpacing: p.fxSettings?.vennSpacing ?? 1,
        vennRepelFactor: p.fxSettings?.vennRepelFactor ?? 1,
        vennOrbDistance: p.fxSettings?.vennOrbDistance ?? 1,
        vennSaturation: p.fxSettings?.vennSaturation ?? 1,
        vennBrightness: p.fxSettings?.vennBrightness ?? 1,
      });
      setVennUseCustomColors(p.fxSettings?.vennUseCustomColors ?? false);
      setVennCustomColors(p.fxSettings?.vennCustomColors ?? {});
      // A shared link may say which genres are soloed or off: applied once, when the playlist first arrives (never again on a reload after an edit)
      if (!shareAppliedRef.current) {
        shareAppliedRef.current = true;
        const fromLink = parseMapShare(new URLSearchParams(window.location.search), window.location.hash);
        if (fromLink.solo.length || fromLink.off.length) {
          const applied = genreStateFromShare(fromLink, p.items.flatMap((i) => i.genres));
          suppressSoloPlayRef.current = Object.values(applied).includes("highlight");
          setGenreState(applied);
        }
      }
    });
  }
  useEffect(reload, [slug]);

  // Updates the visible slider immediately, but debounces the actual save
  // - five sliders each firing a request per drag tick would otherwise
  // spam the API, unlike the single cover-size slider this replaced.
  function updateControl(patch: Partial<typeof controls>) {
    setControls((c) => ({ ...c, ...patch }));
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(() => {
      const p = playlistRef.current;
      if (!p) return;
      api(`/api/playlists/${p.id}/fx-settings`, {
        method: "PATCH",
        body: JSON.stringify({ ...controls, ...patch, vennUseCustomColors, vennCustomColors }),
      }).catch(() => {});
    }, 400);
  }

  function saveColorSettings(useCustom: boolean, customColors: Record<string, string>) {
    setVennUseCustomColors(useCustom);
    setVennCustomColors(customColors);
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(() => {
      const p = playlistRef.current;
      if (!p) return;
      api(`/api/playlists/${p.id}/fx-settings`, {
        method: "PATCH",
        body: JSON.stringify({ ...controls, vennUseCustomColors: useCustom, vennCustomColors: customColors }),
      }).catch(() => {});
    }, 400);
  }

  const fxSettings: FxSettings = useMemo(
    () => ({ ...FX_DEFAULTS, bgBright: controls.bgBright, bgSat: controls.bgSat, bgContrast: controls.bgContrast, rmsBrightnessAmount: controls.rmsBrightnessAmount }),
    [controls],
  );
  const { containerRef: fieldContainerRef, fieldCanvasRef, wardenCanvasRef } = useSpacemapField(fxSettings, backgroundArt);

  // Scattered home positions, deterministic per album so revisits land the
  // same place - actual x/y then wander around that point each frame.
  // Cartesian random points (rather than polar angle+radius, which tends
  // to look like uniform rings) pushed out to a guaranteed minimum
  // distance from the center Play-all button, both scaled by the
  // spacing control.
  useEffect(() => {
    if (!playlist) return;
    const minDist = 170 * controls.spacing;
    const spread = 420 * controls.spacing;
    nodesRef.current = playlist.albums.map((a) => {
      const seed = hashOf(`${a.source}:${a.slug}`);
      const rand = seededRand(seed);
      let homeX = (rand() - 0.5) * 2 * spread;
      let homeY = (rand() - 0.5) * 2 * spread;
      const dist = Math.hypot(homeX, homeY) || 0.001;
      if (dist < minDist) {
        homeX = (homeX / dist) * minDist;
        homeY = (homeY / dist) * minDist;
      }
      return { ...a, id: seed % 1000000, homeX, homeY, x: homeX, y: homeY, wanderSeed: rand() * 1000 };
    });
  }, [playlist, controls.spacing]);

  const constellationTracks: ConstellationTrack[] = useMemo(
    () => (playlist ? playlist.items.filter((i) => i.genres.length > 0).map((i) => ({ id: i.trackId, genres: i.genres })) : []),
    [playlist],
  );
  const rawRegions = useMemo(() => layoutConstellationRegions(constellationTracks), [constellationTracks]);
  const regions = useMemo(() => rawRegions.map((r) => ({ ...r, x: r.x * controls.vennSpacing, y: r.y * controls.vennSpacing })), [rawRegions, controls.vennSpacing]);
  const regionsRef = useRef(regions);
  useEffect(() => {
    regionsRef.current = regions;
  }, [regions]);
  const stars = useMemo(
    () => layoutStars(constellationTracks, regions, controls.vennOrbDistance, controls.vennBlobSize / 1.2 + 0.4),
    [constellationTracks, regions, controls.vennOrbDistance, controls.vennBlobSize],
  );
  const connectionLines = useMemo(() => buildConnectionLines(stars, regions), [stars, regions]);
  const allPlaylistGenres = useMemo(() => {
    const set = new Set<string>();
    for (const item of playlist?.items ?? []) for (const g of item.genres) set.add(g);
    return [...set].sort();
  }, [playlist]);
  const backgroundStars = useMemo(() => {
    // Purely decorative field-filler, not tied to any genre or track -
    // a real night sky is dense with faint background stars, which is
    // exactly what a pure constellation layout (deliberately sparse and
    // meaningful) can't provide on its own.
    const rand = seededRand(1);
    const list: { x: number; y: number; r: number; o: number }[] = [];
    for (let i = 0; i < 500; i++) {
      list.push({ x: (rand() - 0.5) * 3000, y: (rand() - 0.5) * 3000, r: 0.4 + rand() * rand() * 1.6, o: 0.15 + rand() * 0.5 });
    }
    return list;
  }, []);
  // The 500 <circle> elements never change, so build them once instead
  // of re-creating them on every render.
  const backgroundStarsLayer = useMemo(
    () => backgroundStars.map((s, i) => <circle key={i} cx={s.x} cy={s.y} r={s.r} fill="#fff" opacity={s.o} />),
    [backgroundStars],
  );
  const vennTracks: TrackPoint[] = stars;
  const starByTrackId = useMemo(() => new Map(stars.map((s) => [s.trackId, s])), [stars]);
  const genresByTrackId = useMemo(() => new Map(stars.map((s) => [s.trackId, s.genres])), [stars]);
  const [hoveredTrackId, setHoveredTrackId] = useState<number | null>(null);
  const [crosshairNearTrackId, setCrosshairNearTrackId] = useState<number | null>(null);
  const [hoveredGenre, setHoveredGenre] = useState<string | null>(null);
  const hoveredGenreRef = useRef<string | null>(null);
  useEffect(() => {
    hoveredGenreRef.current = hoveredGenre;
  }, [hoveredGenre]);
  const [crosshairNearGenre, setCrosshairNearGenre] = useState<string | null>(null);
  const crosshairNearGenreRef = useRef<string | null>(null);
  const crosshairNearTrackIdRef = useRef<number | null>(null);
  const [scanPanelItemId, setScanPanelItemId] = useState<number | null>(null);
  const [genreState, setGenreState] = useState<Record<string, "on" | "highlight" | "off">>({});
  function cycleGenreState(genre: string) {
    setGenreState((prev) => {
      const current = prev[genre] ?? "on";
      const next = current === "on" ? "highlight" : current === "highlight" ? "off" : "on";
      return { ...prev, [genre]: next };
    });
  }
  // Mirrors a mixing console: when any genre is highlighted (soloed),
  // only tracks touching a highlighted genre stay full - everything
  // else dims regardless of its own on/off state. Otherwise plain
  // on/off applies to the track's root genre alone.
  const anyGenreHighlighted = useMemo(() => Object.values(genreState).some((s) => s === "highlight"), [genreState]);
  const focusGenres = useMemo(() => {
    const set = new Set<string>(Object.entries(genreState).filter(([, s]) => s === "highlight").map(([g]) => g));
    const hoverG = hoveredGenre ?? crosshairNearGenre;
    if (hoverG) set.add(hoverG);
    return set;
  }, [genreState, hoveredGenre, crosshairNearGenre]);
  function trackDimmed(trackGenres: string[]): boolean {
    if (anyGenreHighlighted) return !trackGenres.some((g) => genreState[g] === "highlight");
    return genreState[trackGenres[0]] === "off";
  }

  const highlightedGenresKey = useMemo(
    () => Object.entries(genreState).filter(([, s]) => s === "highlight").map(([g]) => g).sort().join(","),
    [genreState],
  );
  useEffect(() => {
    if (!highlightedGenresKey || !playlist) return;
    if (suppressSoloPlayRef.current) { suppressSoloPlayRef.current = false; return; }
    const highlighted = new Set(highlightedGenresKey.split(","));
    const matchingItems = playlist.items.filter((i) => i.genres.some((g) => highlighted.has(g)));
    if (matchingItems.length === 0) return;
    const matchingTracks = matchingItems.map(playlistItemToPlayable);

    const audioState = useAudioStore.getState();
    const currentIsFromThisPlaylist = audioState.currentPlaylist?.slug === playlist.slug && !!audioState.currentTrack;
    const currentMatches = currentIsFromThisPlaylist && matchingItems.some((i) => i.trackId === audioState.currentTrack!.id);

    audioState.clearQueue();
    audioState.setRepeatMode("all");
    if (currentMatches) {
      audioState.addToQueue(matchingTracks.filter((t) => t.id !== audioState.currentTrack!.id));
    } else if (currentIsFromThisPlaylist) {
      // Something else from this playlist is playing - let it finish, queue the highlighted set to follow.
      audioState.addToQueue(matchingTracks);
    } else {
      const [first, ...rest] = matchingTracks;
      audioState.setCurrentPlaylist({ slug: playlist.slug, title: playlist.title });
      audioState.play(first);
      audioState.addToQueue(rest);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [highlightedGenresKey]);
  const vennTracksRef = useRef(vennTracks);
  useEffect(() => {
    vennTracksRef.current = vennTracks;
  }, [vennTracks]);
  const starNodesRef = useRef<Map<number, StarNode>>(new Map());
  const hoveredTrackIdRef = useRef<number | null>(null);
  hoveredTrackIdRef.current = hoveredTrackId;
  useEffect(() => {
    const regionByName = new Map(regions.map((r) => [r.name, r]));
    const next = new Map<number, StarNode>();
    const isNew = new Set<number>();
    for (const s of stars) {
      const existing = starNodesRef.current.get(s.trackId);
      if (!existing) isNew.add(s.trackId);
      const rand = seededRand(hashOf(`starwander:${s.trackId}`));
      const region = regionByName.get(s.rootGenre);
      next.set(s.trackId, {
        trackId: s.trackId,
        homeX: s.x,
        homeY: s.y,
        x: existing ? existing.x : s.x,
        y: existing ? existing.y : s.y,
        wanderSeed: rand() * 1000,
        regionX: region?.x ?? s.x,
        regionY: region?.y ?? s.y,
        regionTrackCount: region?.trackCount ?? 1,
      });
    }

    // Only a few orbs drift at a time now, so the de-cluttering that used
    // to happen continuously across ALL orbs has to happen once up front:
    // relax everything into its resting spot here (instantly, nothing to
    // watch) and use that as the home position the drift orbits around.
    // Orbs that already exist keep their current spot and simply glide
    // there, which is what makes the de-clutter slider feel live.
    const list = [...next.values()];
    const settled = list.map((n) => ({ x: n.x, y: n.y, homeX: n.homeX, homeY: n.homeY, regionX: n.regionX, regionY: n.regionY, regionTrackCount: n.regionTrackCount }));
    settleNodes(settled, {
      repelRadius: 34 * controls.vennRepelFactor,
      trackOrbBase: 9 * (controls.vennBlobSize / 1.2 + 0.4),
      repelStrength: REPEL_STRENGTH,
      spring: SPRING,
      damping: DAMPING,
    });
    list.forEach((n, i) => {
      n.homeX = settled[i].x;
      n.homeY = settled[i].y;
      if (isNew.has(n.trackId)) {
        n.x = n.homeX;
        n.y = n.homeY;
      }
    });

    starNodesRef.current = next;
    // keep crosshair lock-on in step with where the orbs really are, and
    // redraw once so the settled positions show immediately
    vennTracksRef.current = list.map((n) => ({ trackId: n.trackId, x: n.x, y: n.y, genres: [] }));
    forceRender((v) => (v + 1) % 1000000);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stars, regions, controls.vennRepelFactor, controls.vennBlobSize]);

  // Tracks are marked "lit" the moment they actually become the current
  // track while still playing from this playlist - covers a direct
  // click/F-key play, and also normal queue advancement once the whole
  // spiral-ordered queue is populated (see playVennTrack below), so
  // there's no need to separately intercept "track ended" events.
  // Only the currently-playing track is "lit" at any moment - not an
  // accumulated history of everything played this session. The scan
  // panel follows the same signal: it always reflects whatever's
  // currently playing from this playlist, not just the last thing
  // clicked, and clears when nothing here is playing.
  useEffect(() => {
    return useAudioStore.subscribe((state, prevState) => {
      if (!playlist) return;
      if (state.currentPlaylist?.slug !== playlist.slug || !state.currentTrack) {
        setLitTrackIds((prev) => (prev.size === 0 ? prev : new Set()));
        setScanPanelItemId(null);
        if (state.currentPlaylist?.slug !== playlist.slug) vennOriginTrackIdRef.current = null;
        return;
      }
      if (state.currentTrack.id !== prevState.currentTrack?.id) {
        setLitTrackIds(new Set([state.currentTrack.id]));
        const matchingItem = playlist.items.find((i) => i.trackId === state.currentTrack!.id);
        if (matchingItem) setScanPanelItemId(matchingItem.id);
      }
    });
  }, [playlist]);

  function playVennTrack(item: PlaylistItem) {
    const p = playlistRef.current;
    if (!p) return;
    play(playlistItemToPlayable(item));
    clearQueue();
    setCurrentPlaylist({ slug: p.slug, title: p.title });
    vennOriginTrackIdRef.current = item.trackId;
    // Queues every other track in the playlist (not just a handful),
    // ordered by spiral distance from wherever playback started - the
    // normal queue/ended() flow then walks through this in order, so no
    // separate reactive "pick the next one" logic is needed anymore.
    const order = spiralOrder(vennTracksRef.current, item.trackId);
    const rest = order
      .map((point) => p.items.find((i) => i.trackId === point.trackId))
      .filter((i): i is PlaylistItem => !!i)
      .filter((i) => !trackDimmed(i.genres))
      .map(playlistItemToPlayable);
    addToQueue(rest);
  }

  function playAlbum(node: AlbumNode) {
    const p = playlistRef.current;
    if (!p) return;
    const albumItems = p.items
      .filter((item) => item.source === node.source && item.albumSlug === node.slug) // the playlist's own order, as it plays everywhere else
      .map(playlistItemToPlayable);
    if (albumItems.length === 0) return;
    const [first, ...restOfAlbum] = albumItems;
    play(first);
    clearQueue();
    addToQueue(restOfAlbum);

    setCurrentPlaylist({ slug: p.slug, title: p.title });
    // Smart contextualization: once this album finishes, keep playing
    // through the rest of the playlist rather than just stopping -
    // shuffled, and with this album's own tracks excluded so nothing
    // repeats right after it just played.
    const restOfPlaylist = p.items.filter((item) => !(item.source === node.source && item.albumSlug === node.slug)).map(playlistItemToPlayable);
    addToQueue(shuffleArray(restOfPlaylist));
  }

  function playAllPlaylist() {
    const p = playlistRef.current;
    if (!p || p.items.length === 0) return;
    const all = shuffleArray(p.items.map(playlistItemToPlayable));
    const [first, ...rest] = all;
    play(first);
    clearQueue();
    addToQueue(rest);
    setCurrentPlaylist({ slug: p.slug, title: p.title });
  }

  function handleTouchStart(e: React.TouchEvent) {
    if ((e.target as HTMLElement).closest?.(".space-joystick-base")) return;
    if (e.touches.length === 2 && viewModeRef.current === "venn") {
      touchDragRef.current = null;
      const [a, b] = [e.touches[0], e.touches[1]];
      const d = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
      pinchRef.current = { startDist: d, startBlobSize: controlsRef.current.vennBlobSize, startSpacing: controlsRef.current.vennSpacing };
      return;
    }
    if (e.touches.length !== 1) return;
    const t = e.touches[0];
    touchDragRef.current = { startClientX: t.clientX, startClientY: t.clientY, startCamX: cameraRef.current.x, startCamY: cameraRef.current.y };
  }
  function handleTouchMove(e: React.TouchEvent) {
    if (e.touches.length === 2 && pinchRef.current) {
      e.preventDefault();
      const [a, b] = [e.touches[0], e.touches[1]];
      const d = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
      const ratio = d / pinchRef.current.startDist;
      updateControl({
        vennBlobSize: Math.min(6, Math.max(0.15, pinchRef.current.startBlobSize * ratio)),
        vennSpacing: Math.min(6, Math.max(0.15, pinchRef.current.startSpacing * ratio)),
      });
      return;
    }
    if (!touchDragRef.current || e.touches.length !== 1) return;
    e.preventDefault();
    const t = e.touches[0];
    const drag = touchDragRef.current;
    cameraRef.current.x = drag.startCamX + (t.clientX - drag.startClientX);
    cameraRef.current.y = drag.startCamY + (t.clientY - drag.startClientY);
    cameraRef.current.vx = 0;
    cameraRef.current.vy = 0;
  }
  function handleTouchEnd() {
    touchDragRef.current = null;
    pinchRef.current = null;
  }
  function handleMouseDown(e: React.MouseEvent) {
    if (e.button !== 0) return; // left button only
    if ((e.target as HTMLElement).closest?.(".space-joystick-base")) return;
    touchDragRef.current = { startClientX: e.clientX, startClientY: e.clientY, startCamX: cameraRef.current.x, startCamY: cameraRef.current.y };
  }
  function handleMouseMove(e: React.MouseEvent) {
    if (!touchDragRef.current) return;
    const drag = touchDragRef.current;
    cameraRef.current.x = drag.startCamX + (e.clientX - drag.startClientX);
    cameraRef.current.y = drag.startCamY + (e.clientY - drag.startClientY);
    cameraRef.current.vx = 0;
    cameraRef.current.vy = 0;
  }
  function handleMouseUp() {
    touchDragRef.current = null;
  }

  function playLocked() {
    const id = lockedIdRef.current;
    if (viewModeRef.current === "venn") {
      if (crosshairNearTrackIdRef.current === null && crosshairNearGenreRef.current !== null) {
        cycleGenreState(crosshairNearGenreRef.current);
        return;
      }
      if (id === null) return;
      const p = playlistRef.current;
      const item = p?.items.find((i) => i.trackId === id);
      if (item) {
        playVennTrack(item);
        setScanPanelItemId(item.id);
      }
      return;
    }
    if (id === null) return;
    if (id === -1) {
      playAllPlaylist();
      return;
    }
    const node = nodesRef.current.find((n) => n.id === id);
    if (node) void playAlbum(node);
  }

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (isTypingTarget(e.target)) return;
      if (["KeyW", "KeyA", "KeyS", "KeyD"].includes(e.code)) keysRef.current.add(e.code);
      if (e.code === "KeyF") playLocked();
    }
    function onKeyUp(e: KeyboardEvent) {
      keysRef.current.delete(e.code);
    }
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
    };
  }, []);

  function handleJoystickMove(x: number, y: number) {
    joystickVectorRef.current = { x, y };
  }
  function handleJoystickRelease() {
    joystickVectorRef.current = { x: 0, y: 0 };
  }

  useEffect(() => {
    let lastTime = performance.now();
    let lastMovingTime = performance.now();
    // Which 1-3 orbs are currently allowed to drift, and when to pick again.
    let activeIds = new Set<number>();
    let nextRotateAt = 0;
    // What was on screen at the last React render, so constellation mode
    // can skip re-rendering entirely on frames where nothing visibly changed.
    let lastRenderedCamX = Number.NaN;
    let lastRenderedCamY = Number.NaN;
    let lastRenderedW = -1;
    let lastRenderedH = -1;
    let lastRenderTs = 0;
    // The world moves with a single CSS transform written straight to
    // the DOM here, so panning never needs a React render.
    let lastAppliedCamX = Number.NaN;
    let lastAppliedCamY = Number.NaN;
    let lastRingProgress = -1;
    // A drifting orb is moved straight in the DOM (its element plus the
    // line endpoints attached to it) instead of re-rendering the whole
    // constellation to move three dots. React re-syncs occasionally.
    function applyStarDom(root: HTMLElement | null, n: { trackId: number; x: number; y: number }) {
      if (!root) return;
      const orb = root.querySelector<HTMLElement>(`[data-orb="${n.trackId}"]`);
      if (orb) {
        orb.style.left = `${n.x}px`;
        orb.style.top = `${n.y}px`;
      }
      for (const ln of root.querySelectorAll(`line[data-from="${n.trackId}"]`)) {
        ln.setAttribute("x1", String(n.x));
        ln.setAttribute("y1", String(n.y));
      }
      for (const ln of root.querySelectorAll(`line[data-to="${n.trackId}"]`)) {
        ln.setAttribute("x2", String(n.x));
        ln.setAttribute("y2", String(n.y));
      }
    }
    let frameId: number;
    function frame(now: number) {
      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;

      // --- camera: WASD/joystick acceleration + friction (inertia) ---
      const cam = cameraRef.current;
      const keys = keysRef.current;
      let ax = 0;
      let ay = 0;
      if (keys.has("KeyA")) ax += CAMERA_ACCEL;
      if (keys.has("KeyD")) ax -= CAMERA_ACCEL;
      if (keys.has("KeyW")) ay += CAMERA_ACCEL;
      if (keys.has("KeyS")) ay -= CAMERA_ACCEL;
      ax -= joystickVectorRef.current.x * CAMERA_ACCEL;
      ay -= joystickVectorRef.current.y * CAMERA_ACCEL;
      cam.vx += ax * dt;
      cam.vy += ay * dt;
      cam.vx *= 1 - Math.min(CAMERA_FRICTION * dt, 1);
      cam.vy *= 1 - Math.min(CAMERA_FRICTION * dt, 1);
      const speed = Math.hypot(cam.vx, cam.vy);
      if (speed > 2 || touchDragRef.current || pinchRef.current) lastMovingTime = now;
      if (speed > CAMERA_MAX_SPEED) {
        cam.vx = (cam.vx / speed) * CAMERA_MAX_SPEED;
        cam.vy = (cam.vy / speed) * CAMERA_MAX_SPEED;
      }
      cam.x += cam.vx * dt;
      cam.y += cam.vy * dt;
      if (cam.x !== lastAppliedCamX || cam.y !== lastAppliedCamY) {
        lastAppliedCamX = cam.x;
        lastAppliedCamY = cam.y;
        const worldTransform = `translate3d(${cam.x}px, ${cam.y}px, 0)`;
        const worldCont = containerRef.current;
        if (worldCont) for (const el of worldCont.querySelectorAll<HTMLElement>(".space-world")) el.style.transform = worldTransform;
      }

      // --- crosshair inertia ---
      {
        const targetX = Math.max(-CROSSHAIR_MAX_OFFSET, Math.min(CROSSHAIR_MAX_OFFSET, -cam.vx * CROSSHAIR_LOOKAHEAD));
        const targetY = Math.max(-CROSSHAIR_MAX_OFFSET, Math.min(CROSSHAIR_MAX_OFFSET, -cam.vy * CROSSHAIR_LOOKAHEAD));
        const co = crosshairOffsetRef.current;
        co.x += (targetX - co.x) * Math.min(CROSSHAIR_CATCHUP_RATE * dt, 1);
        co.y += (targetY - co.y) * Math.min(CROSSHAIR_CATCHUP_RATE * dt, 1);
        if (reticleRef.current) reticleRef.current.style.transform = `translate(-50%, -50%) translate(${co.x}px, ${co.y}px)`;
      }

      // --- crosshair lock-on: nearest node to screen center, including
      // the always-present center "Play all" pseudo-target (id -1) in
      // map mode; in Venn mode locks onto track dot positions instead,
      // with no Play all target since that button is hidden there. ---
      {
        let nearestId: number | null = null;
        let nearestDist = LOCK_RADIUS;
        if (viewModeRef.current === "venn") {
          for (const t of vennTracksRef.current) {
            const dist = Math.hypot(cam.x + t.x, cam.y + t.y);
            if (dist < nearestDist) {
              nearestId = t.trackId;
              nearestDist = dist;
            }
          }
          if (nearestId !== crosshairNearTrackIdRef.current) {
            crosshairNearTrackIdRef.current = nearestId;
            setCrosshairNearTrackId(nearestId);
          }
          let nearestGenre: string | null = null;
          let nearestGenreDist = LOCK_RADIUS;
          for (const r of regionsRef.current) {
            const dist = Math.hypot(cam.x + r.x, cam.y + r.y);
            if (dist < nearestGenreDist) {
              nearestGenre = r.name;
              nearestGenreDist = dist;
            }
          }
          if (nearestGenre !== crosshairNearGenreRef.current) {
            crosshairNearGenreRef.current = nearestGenre;
            setCrosshairNearGenre(nearestGenre);
          }
        } else {
          const centerDist = Math.hypot(cam.x, cam.y);
          if (centerDist < nearestDist) {
            nearestId = -1;
            nearestDist = centerDist;
          }
          for (const n of nodesRef.current) {
            const dist = Math.hypot(cam.x + n.x, cam.y + n.y);
            if (dist < nearestDist) {
              nearestId = n.id;
              nearestDist = dist;
            }
          }
        }
        if (nearestId !== lockedIdRef.current) {
          lockedIdRef.current = nearestId;
          lockProgressRef.current = 0;
          setLockedId(null);
        } else if (nearestId !== null && lockProgressRef.current < 1) {
          lockProgressRef.current = Math.min(1, lockProgressRef.current + dt / LOCK_TIME);
          if (lockProgressRef.current >= 1) setLockedId(nearestId);
        }
        if (reticleRingRef.current && lockProgressRef.current !== lastRingProgress) {
          lastRingProgress = lockProgressRef.current;
          reticleRingRef.current.style.background = `conic-gradient(var(--accent-audio) ${lastRingProgress * 360}deg, transparent 0deg)`;
        }
      }

      // --- album covers: wander around home + repel each other ---
      const t = (now / 1000) * controlsRef.current.roamSpeed;
      const nodes = nodesRef.current;
      const repelRadius = REPEL_RADIUS * controlsRef.current.spacing;
      // Albums aren't drawn in constellation mode, so don't simulate them
      // there. On mobile, after 3s with no camera/touch activity they
      // settle back to their home points and stop being simulated at
      // all (desktop keeps drifting forever, as before).
      let albumsMoved = false;
      const albumsIdle = !isDesktopRef.current && now - lastMovingTime > 3000;
      for (const n of viewModeRef.current === "map" ? nodes : []) {
        if (albumsIdle) {
          const dxh = n.homeX - n.x;
          const dyh = n.homeY - n.y;
          if (dxh * dxh + dyh * dyh < 0.25) continue;
          n.x += ((dxh * SPRING) / DAMPING) * dt;
          n.y += ((dyh * SPRING) / DAMPING) * dt;
          albumsMoved = true;
          continue;
        }
        albumsMoved = true;
        const wanderX = Math.sin(t * 0.3 + n.wanderSeed) * 18;
        const wanderY = Math.cos(t * 0.25 + n.wanderSeed) * 18;
        const targetX = n.homeX + wanderX;
        const targetY = n.homeY + wanderY;
        let fx = (targetX - n.x) * SPRING;
        let fy = (targetY - n.y) * SPRING;
        for (const other of nodes) {
          if (other === n) continue;
          const dx = n.x - other.x;
          const dy = n.y - other.y;
          const dist = Math.sqrt(dx * dx + dy * dy) || 0.001;
          if (dist < repelRadius) {
            const push = ((repelRadius - dist) / repelRadius) * REPEL_STRENGTH;
            fx += (dx / dist) * push;
            fy += (dy / dist) * push;
          }
        }
        n.x += (fx / DAMPING) * dt;
        n.y += (fy / DAMPING) * dt;
      }

      // --- constellation stars. Only 1-3 orbs drift at a time, chosen
      // from the ones actually on screen and rotated every few seconds;
      // everything else eases back to its home point and then costs
      // nothing at all. That keeps the motion gentle and readable, and
      // makes the per-frame work O(few x n) instead of O(n^2) - cheap
      // enough that nothing needs to freeze the whole field any more
      // (the orb you're hovering/aiming at is still held still). On
      // mobile, 3s with no camera/touch activity stops all drifting. ---
      let starsMoved = false;
      if (viewModeRef.current === "venn") {
        const starNodes = starNodesRef.current;
        const mobileIdle = !isDesktopRef.current && now - lastMovingTime > 3000;

        {
          if (mobileIdle) {
            activeIds.clear();
          } else if (now >= nextRotateAt) {
            const cont = containerRef.current;
            const w = cont?.clientWidth ?? 0;
            const h = cont?.clientHeight ?? 0;
            const cam = cameraRef.current;
            const onScreen: number[] = [];
            for (const n of starNodes.values()) {
              const sx = w / 2 + cam.x + n.x;
              const sy = h / 2 + cam.y + n.y;
              if (sx >= 0 && sx <= w && sy >= 0 && sy <= h) onScreen.push(n.trackId);
            }
            for (let i = onScreen.length - 1; i > 0; i--) {
              const j = Math.floor(Math.random() * (i + 1));
              [onScreen[i], onScreen[j]] = [onScreen[j], onScreen[i]];
            }
            activeIds = new Set(onScreen.slice(0, 1 + Math.floor(Math.random() * 3)));
            nextRotateAt = now + 2500 + Math.random() * 2500;
          }

          const frozenId = hoveredTrackIdRef.current ?? crosshairNearTrackIdRef.current;
          const starRepelRadius = 34 * controlsRef.current.vennRepelFactor;
          const trackOrbBase = 9 * (controlsRef.current.vennBlobSize / 1.2 + 0.4);
          for (const n of starNodes.values()) {
            if (n.trackId === frozenId) continue;

            if (!activeIds.has(n.trackId)) {
              // Not one of the drifters: ease back home if displaced,
              // otherwise skip it entirely.
              const dxh = n.homeX - n.x;
              const dyh = n.homeY - n.y;
              if (dxh * dxh + dyh * dyh < 0.25) continue;
              n.x += ((dxh * SPRING) / DAMPING) * dt;
              n.y += ((dyh * SPRING) / DAMPING) * dt;
              applyStarDom(containerRef.current, n);
              starsMoved = true;
              continue;
            }

            const wanderX = Math.sin(t * 0.4 + n.wanderSeed) * 34;
            const wanderY = Math.cos(t * 0.33 + n.wanderSeed) * 34;
            let fx = (n.homeX + wanderX - n.x) * SPRING;
            let fy = (n.homeY + wanderY - n.y) * SPRING;
            // Orbit, don't overlap: the region's own star can be quite
            // large (8x a track orb, growing with track count), so keep
            // every drifting orb clear of it.
            const regionStarRadius = (trackOrbBase * 8 * Math.pow(1.07, Math.max(0, n.regionTrackCount - 1))) / 2;
            const clearance = regionStarRadius + 14;
            const rdx = n.x - n.regionX;
            const rdy = n.y - n.regionY;
            const rdist = Math.sqrt(rdx * rdx + rdy * rdy) || 0.001;
            if (rdist < clearance) {
              const push = ((clearance - rdist) / clearance) * REPEL_STRENGTH * 0.6;
              fx += (rdx / rdist) * push;
              fy += (rdy / rdist) * push;
            }
            if (controlsRef.current.vennRepelFactor > 0) {
              for (const other of starNodes.values()) {
                if (other === n) continue;
                const dx = n.x - other.x;
                const dy = n.y - other.y;
                const dist = Math.sqrt(dx * dx + dy * dy) || 0.001;
                if (dist < starRepelRadius) {
                  const push = ((starRepelRadius - dist) / starRepelRadius) * REPEL_STRENGTH * 0.5;
                  fx += (dx / dist) * push;
                  fy += (dy / dist) * push;
                }
              }
            }
            n.x += (fx / DAMPING) * dt;
            n.y += (fy / DAMPING) * dt;
            applyStarDom(containerRef.current, n);
            starsMoved = true;
          }
          if (starsMoved) vennTracksRef.current = [...starNodes.values()].map((n) => ({ trackId: n.trackId, x: n.x, y: n.y, genres: [] }));
        }
      }

      // Only re-render when something visible actually changed. Camera
      // movement is handled by the world transform above and the lock
      // ring is written directly, so neither needs React. What's left:
      // a drifting album/star, a container resize, and the camera-
      // dependent off-screen arrows, which only need to refresh ~10x/s.
      let shouldRender = true;
      {
        const camNow = cameraRef.current;
        const contNow = containerRef.current;
        const cw = contNow?.clientWidth ?? 0;
        const ch = contNow?.clientHeight ?? 0;
        const camMoved = !(Math.abs(camNow.x - lastRenderedCamX) < 0.01 && Math.abs(camNow.y - lastRenderedCamY) < 0.01);
        shouldRender =
          (viewModeRef.current === "venn" ? starsMoved && now - lastRenderTs >= 250 : albumsMoved) ||
          (camMoved && now - lastRenderTs >= 100) ||
          cw !== lastRenderedW ||
          ch !== lastRenderedH;
        if (shouldRender) {
          lastRenderedCamX = camNow.x;
          lastRenderedCamY = camNow.y;
          lastRenderedW = cw;
          lastRenderedH = ch;
          lastRenderTs = now;
        }
      }
      if (shouldRender) forceRender((v) => (v + 1) % 1000000);
      frameId = requestAnimationFrame(frame);
    }
    frameId = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(frameId);
  }, []);

  // Off-screen compass arrows - same pattern as the main spacemap.
  // Everything that lives in world space sits inside a .space-world
  // wrapper anchored at the container's center and moved by ONE
  // transform. (Also rewritten straight onto the DOM every frame by the
  // rAF loop, so panning doesn't wait for a React render.)
  const worldStyle = {
    position: "absolute",
    left: "50%",
    top: "50%",
    width: 0,
    height: 0,
    transform: `translate3d(${cameraRef.current.x}px, ${cameraRef.current.y}px, 0)`,
    willChange: "transform",
  } as const;
  const container = containerRef.current;
  const compassPoints: { angle: number; label: string; playing: boolean }[] = [];
  if (container) {
    const w = container.clientWidth;
    const h = container.clientHeight;
    for (const n of nodesRef.current) {
      const screenX = w / 2 + cameraRef.current.x + n.x;
      const screenY = h / 2 + cameraRef.current.y + n.y;
      if (screenX < 0 || screenX > w || screenY < 0 || screenY > h) {
        const playing = currentTrack?.albumSlug === n.slug;
        compassPoints.push({ angle: Math.atan2(screenY - h / 2, screenX - w / 2), label: n.title, playing });
      }
    }
  }

  const vennCompassPoint = (() => {
    if (!container || viewModeRef.current !== "venn" || !currentTrack) return null;
    const live = starNodesRef.current.get(currentTrack.id);
    if (!live) return null;
    const w = container.clientWidth;
    const h = container.clientHeight;
    const screenX = w / 2 + cameraRef.current.x + live.x;
    const screenY = h / 2 + cameraRef.current.y + live.y;
    if (screenX < 0 || screenX > w || screenY < 0 || screenY > h) {
      return { angle: Math.atan2(screenY - h / 2, screenX - w / 2) };
    }
    return null;
  })();

  return (
    <div
      ref={containerRef}
      tabIndex={0}
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      onMouseDown={handleMouseDown}
      onMouseMove={handleMouseMove}
      onMouseUp={handleMouseUp}
      onMouseLeave={handleMouseUp}
      style={{
        position: "relative",
        height: embedded ? "100%" : "calc(calc(100dvh / var(--page-zoom, 1)) - var(--nav-height, 3.6rem) - 3rem - var(--player-height, 0px))",
        overflow: "hidden",
        borderRadius: "var(--radius)",
        border: "1px solid var(--border)",
        background: "var(--bg-inset)",
      }}
    >
      {backgroundArt && (
        <div ref={fieldContainerRef} className="space-map-entoptic-field">
          <canvas ref={fieldCanvasRef} />
          <canvas ref={wardenCanvasRef} />
        </div>
      )}

      {!playlist ? (
        <p style={{ position: "absolute", top: "50%", left: "50%", transform: "translate(-50%, -50%)", zIndex: 5 }}>Loading…</p>
      ) : (
        <>
          {!hideControls && (
          <div style={{ position: "absolute", top: 12, left: 12, right: 90, zIndex: 5, display: "flex", flexWrap: "wrap", gap: "0.4rem", alignItems: "center" }}>
            <button className="btn" title="View as list" onClick={() => navigate(listPath)}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                <path
                  d="M8 8H20M11 12H20M14 16H20M4 8H4.01M7 12H7.01M10 16H10.01"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </button>
            <button
              className="btn"
              title="View as spacemap"
              style={viewMode === "map" ? { outline: "1px solid var(--accent-forum)" } : undefined}
              onClick={() => showView("map")}
            >
              <svg width="18" height="18" viewBox="0 0 256 256" fill="currentColor" xmlns="http://www.w3.org/2000/svg">
                <path d="M128,116a48,48,0,1,1,48-48A48.05436,48.05436,0,0,1,128,116Zm60,8a48,48,0,1,0,48,48A48.05436,48.05436,0,0,0,188,124ZM68,124a48,48,0,1,0,48,48A48.05436,48.05436,0,0,0,68,124Z" />
              </svg>
            </button>
            <button
              className="btn"
              title="View as constellation"
              style={viewMode === "venn" ? { outline: "1px solid var(--accent-forum)" } : undefined}
              onClick={() => showView("venn")}
            >
              <svg width="18" height="18" viewBox="0 0 32 32" fill="currentColor" xmlns="http://www.w3.org/2000/svg">
                <path d="M27,5c-1.7,0-3,1.3-3,3c0,0.3,0,0.5,0.1,0.8l-5.4,3.8C18.2,12.2,17.6,12,17,12c-0.8,0-1.5,0.3-2.1,0.8L8,9.4 C8,9.2,8,9.1,8,9c0-1.7-1.3-3-3-3S2,7.3,2,9s1.3,3,3,3c0.8,0,1.5-0.3,2.1-0.8l7,3.5c0,0.1,0,0.2,0,0.4c0,0.9,0.4,1.7,1,2.2L12.2,24 c-0.1,0-0.1,0-0.2,0c-1.7,0-3,1.3-3,3s1.3,3,3,3s3-1.3,3-3c0-0.9-0.4-1.7-1-2.2l2.8-6.8c0.1,0,0.1,0,0.2,0c1.7,0,3-1.3,3-3 c0-0.3,0-0.5-0.1-0.8l5.4-3.8c0.5,0.4,1.1,0.6,1.7,0.6c1.7,0,3-1.3,3-3S28.7,5,27,5z" />
              </svg>
            </button>
            <button className="btn" title="Share this view, or embed it in another page" aria-label="Share or embed this view" onClick={() => setShareOpen(true)} data-testid="share-open-btn">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="18" cy="5" r="3" /><circle cx="6" cy="12" r="3" /><circle cx="18" cy="19" r="3" /><path d="M8.6 10.6l6.8-4.2M8.6 13.4l6.8 4.2" /></svg>
            </button>
            <button
              className="btn"
              title="Toggle the animated background art (turn off if the map feels laggy)"
              style={{ fontSize: "0.7rem", padding: "0.25rem 0.5rem", ...(backgroundArt ? { outline: "1px solid var(--accent-forum)" } : {}) }}
              onClick={toggleBackgroundArt}
            >
              ✦ Art {backgroundArt ? "on" : "off"}
            </button>
            <div style={{ display: "flex", alignItems: "center", gap: "0.3rem", background: "var(--bg-elevated)", padding: "0.2rem 0.5rem", borderRadius: "var(--radius)" }}>
              <label style={{ fontSize: "0.7rem", color: "var(--text-dim)" }} title="Lower this if the map feels laggy">
                Quality
              </label>
              <select value={mapQuality} onChange={(e) => setMapQuality(Number(e.target.value))} style={{ fontSize: "0.7rem", padding: "0.1rem" }}>
                <option value={0.2}>Potato</option>
                <option value={0.4}>Low</option>
                <option value={0.6}>Medium</option>
                <option value={1}>High</option>
                <option value={1.5}>Ultra</option>
              </select>
            </div>
          </div>
          )}
          {softwareRendererName && !dismissedSwNotice && (
            <div
              style={{
                position: "absolute",
                top: 52,
                left: 12,
                zIndex: 5,
                maxWidth: 280,
                background: "var(--bg-elevated)",
                border: "1px solid var(--accent-forum)",
                borderRadius: "var(--radius)",
                padding: "0.5rem 0.6rem",
                fontSize: "0.72rem",
                color: "var(--text-dim)",
              }}
            >
              <button
                onClick={() => setDismissedSwNotice(true)}
                style={{ float: "right", background: "none", border: "none", color: "var(--text-dim)", cursor: "pointer", fontSize: "0.8rem", lineHeight: 1 }}
                title="Dismiss"
              >
                ×
              </button>
              Your browser is rendering this without hardware acceleration, which is slow - quality's been dropped
              automatically. This is a browser/GPU setting, not something this site controls.
            </div>
          )}
          {isDesktop && !hideControls && (
            <p style={{ position: "absolute", bottom: 12, left: "50%", transform: "translateX(-50%)", zIndex: 5, fontSize: "0.75rem", color: "var(--text-dim)" }}>
              WASD to navigate
            </p>
          )}
          {user?.id === playlist.ownerId && !hideControls && (
            <div style={{ position: "absolute", bottom: 12, right: 12, zIndex: 5, display: "flex", flexDirection: "column-reverse", alignItems: "flex-end" }}>
              <button className="btn" onClick={() => setSettingsOpen((v) => !v)}>
                ⚙ {settingsOpen ? "Close" : "Settings"}
              </button>
              {settingsOpen && (
                <div
                  style={{
                    marginBottom: "0.4rem",
                    background: "var(--bg-elevated)",
                    border: "1px solid var(--border)",
                    padding: "0.6rem",
                    borderRadius: "var(--radius)",
                    display: "flex",
                    flexDirection: "column",
                    gap: "0.4rem",
                    minWidth: 200,
                    maxHeight: "calc(70vh / var(--page-zoom, 1))",
                    overflowY: "auto",
                  }}
                >
                  <div className="field">
                    <label style={{ fontSize: "0.75rem" }}>Cover size - {controls.coverSize}</label>
                    <input type="range" min={20} max={260} value={controls.coverSize} onChange={(e) => updateControl({ coverSize: Number(e.target.value) })} />
                  </div>
                  <div className="field">
                    <label style={{ fontSize: "0.75rem" }}>Background brightness</label>
                    <input type="range" min={0} max={1} step={0.01} value={controls.bgBright} onChange={(e) => updateControl({ bgBright: Number(e.target.value) })} />
                  </div>
                  <div className="field">
                    <label style={{ fontSize: "0.75rem" }}>Background saturation</label>
                    <input type="range" min={0} max={1} step={0.01} value={controls.bgSat} onChange={(e) => updateControl({ bgSat: Number(e.target.value) })} />
                  </div>
                  <div className="field">
                    <label style={{ fontSize: "0.75rem" }}>Background contrast</label>
                    <input type="range" min={0} max={1} step={0.01} value={controls.bgContrast} onChange={(e) => updateControl({ bgContrast: Number(e.target.value) })} />
                  </div>
                  <div className="field">
                    <label style={{ fontSize: "0.75rem" }}>Reacts to audio (RMS)</label>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.01}
                      value={controls.rmsBrightnessAmount}
                      onChange={(e) => updateControl({ rmsBrightnessAmount: Number(e.target.value) })}
                    />
                  </div>
                  <div className="field">
                    <label style={{ fontSize: "0.75rem" }}>Cover spacing</label>
                    <input type="range" min={0.3} max={6} step={0.05} value={controls.spacing} onChange={(e) => updateControl({ spacing: Number(e.target.value) })} />
                  </div>
                  <div className="field">
                    <label style={{ fontSize: "0.75rem" }}>Roaming speed</label>
                    <input type="range" min={0} max={6} step={0.05} value={controls.roamSpeed} onChange={(e) => updateControl({ roamSpeed: Number(e.target.value) })} />
                  </div>
                  <div className="field">
                    <label style={{ fontSize: "0.75rem" }}>Venn Views color start (hue)</label>
                    <input type="range" min={0} max={360} step={1} value={controls.vennHueStart} onChange={(e) => updateControl({ vennHueStart: Number(e.target.value) })} />
                  </div>
                  <div className="field">
                    <label style={{ fontSize: "0.75rem" }}>Venn Views color end (hue)</label>
                    <input type="range" min={0} max={360} step={1} value={controls.vennHueEnd} onChange={(e) => updateControl({ vennHueEnd: Number(e.target.value) })} />
                  </div>
                  <div className="field">
                    <label style={{ fontSize: "0.75rem" }}>Star/label size</label>
                    <input type="range" min={0.15} max={6} step={0.05} value={controls.vennBlobSize} onChange={(e) => updateControl({ vennBlobSize: Number(e.target.value) })} />
                  </div>
                  <div className="field">
                    <label style={{ fontSize: "0.75rem" }}>Constellation spacing</label>
                    <input type="range" min={0.15} max={6} step={0.05} value={controls.vennSpacing} onChange={(e) => updateControl({ vennSpacing: Number(e.target.value) })} />
                  </div>
                  <div className="field">
                    <label style={{ fontSize: "0.75rem" }} title="How strongly stars push each other apart to avoid clustering">
                      De-cluttering
                    </label>
                    <input type="range" min={0} max={6} step={0.05} value={controls.vennRepelFactor} onChange={(e) => updateControl({ vennRepelFactor: Number(e.target.value) })} />
                  </div>
                  <div className="field">
                    <label style={{ fontSize: "0.75rem" }} title="How far track orbs sit from their genre's star - they orbit it, never touch it">
                      Orb distance from star
                    </label>
                    <input type="range" min={0.2} max={5} step={0.05} value={controls.vennOrbDistance} onChange={(e) => updateControl({ vennOrbDistance: Number(e.target.value) })} />
                  </div>
                  <div className="field">
                    <label style={{ fontSize: "0.75rem" }}>Orb saturation</label>
                    <input type="range" min={0} max={2.5} step={0.05} value={controls.vennSaturation} onChange={(e) => updateControl({ vennSaturation: Number(e.target.value) })} />
                  </div>
                  <div className="field">
                    <label style={{ fontSize: "0.75rem" }}>Orb brightness</label>
                    <input type="range" min={0.2} max={2} step={0.05} value={controls.vennBrightness} onChange={(e) => updateControl({ vennBrightness: Number(e.target.value) })} />
                  </div>
                  <VennCustomColorEditor
                    genres={allPlaylistGenres}
                    useCustom={vennUseCustomColors}
                    customColors={vennCustomColors}
                    onSave={saveColorSettings}
                  />
                </div>
              )}
            </div>
          )}

          {viewMode === "map" && (
            <>
          <div className="space-world" style={{ ...worldStyle, zIndex: 3 }}>
          {nodesRef.current.map((a) => {
            const isPlayingAlbum = currentTrack?.albumSlug === a.slug;
            const size = isPlayingAlbum ? controls.coverSize * 1.3 : controls.coverSize;
            return (
              <Link
                key={a.id}
                to={a.source === "official" ? `/album/${a.slug}` : `/community-album/${a.slug}`}
                onClick={(e) => {
                  if (!isPlayingAlbum) {
                    e.preventDefault();
                    void playAlbum(a);
                  }
                }}
                style={{
                  position: "absolute",
                  left: a.x,
                  top: a.y,
                  transform: "translate(-50%, -50%)",
                  zIndex: 3,
                  textAlign: "center",
                  textDecoration: "none",
                  color: isPlayingAlbum ? "#fff" : "var(--text)",
                  width: controls.coverSize * 1.4,
                }}
              >
                <div
                  style={{
                    width: size,
                    height: size,
                    margin: "0 auto",
                    borderRadius: "var(--radius)",
                    border: "1px solid var(--border)",
                    background: a.coverArtUrl ? `url(${a.coverArtUrl}) center/cover` : "var(--bg-elevated)",
                    transition: "width 0.25s ease, height 0.25s ease",
                  }}
                />
                <div
                  style={{
                    fontSize: Math.max(9, controls.coverSize * 0.125),
                    marginTop: "0.2rem",
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                    textShadow: isPlayingAlbum ? "0 0 6px #fff" : undefined,
                  }}
                >
                  {a.title}
                </div>
              </Link>
            );
          })}
          </div>

          {compassPoints.map((c, i) => (
            <div
              key={i}
              title={c.label}
              style={{
                position: "absolute",
                left: `${50 + Math.cos(c.angle) * 46}%`,
                top: `${50 + Math.sin(c.angle) * 46}%`,
                transform: `translate(-50%, -50%) rotate(${c.angle}rad)`,
                fontSize: "1.1rem",
                pointerEvents: "none",
                zIndex: 4,
                color: c.playing ? "#fff" : "var(--accent-forum)",
                textShadow: c.playing ? "0 0 6px #fff" : "0 0 6px var(--accent-forum)",
              }}
            >
              ➤
            </div>
          ))}
            </>
          )}

          {viewMode === "venn" && (
            <>
              <div className="space-world" style={{ ...worldStyle, zIndex: 3 }}>
              <svg
                style={{ position: "absolute", left: 0, top: 0, overflow: "visible", zIndex: 0, pointerEvents: "none", width: 1, height: 1 }}
              >
                <g>{backgroundStarsLayer}</g>
              </svg>
              <svg
                style={{ position: "absolute", left: 0, top: 0, overflow: "visible", zIndex: 1, pointerEvents: "none", width: 1, height: 1 }}
              >
                <g>
                  <defs>
                    <filter id="starGlow" x="-200%" y="-200%" width="500%" height="500%">
                      <feGaussianBlur stdDeviation="3" result="blur" />
                      <feMerge>
                        <feMergeNode in="blur" />
                        <feMergeNode in="SourceGraphic" />
                      </feMerge>
                    </filter>
                  </defs>
                  {connectionLines.map((l, i) => {
                    const isCross = l.kind === "cross-genre";
                    const isRoot = l.kind === "root";
                    const lit = litTrackIds.has(l.trackId);
                    const hovered = hoveredTrackId === l.trackId || crosshairNearTrackId === l.trackId;
                    const dimmed = trackDimmed(genresByTrackId.get(l.trackId) ?? []) && !lit && !hovered;
                    let opacity: number;
                    if (dimmed) {
                      opacity = 0;
                    } else if (focusGenres.size > 0) {
                      // 1-kin focus mode: only this line if it's the
                      // one line actually reaching the focused
                      // genre(s), or anything belonging to the
                      // currently-playing track (never hidden).
                      if (lit) opacity = isCross ? 0.95 : isRoot ? 0.8 : 0.55;
                      else if ((isCross || isRoot) && focusGenres.has(l.toGenre)) opacity = isCross ? 0.75 : 0.85;
                      else opacity = 0.04;
                    } else if (isCross) {
                      opacity = lit ? 0.95 : hovered ? 0.55 : 0;
                    } else if (isRoot) {
                      opacity = lit || hovered ? 0.8 : 0.4;
                    } else {
                      opacity = lit || hovered ? 0.55 : 0.24;
                    }
                    if (opacity === 0) return null;
                    const fromLive = starNodesRef.current.get(l.trackId);
                    const toLive = l.toTrackId !== null ? starNodesRef.current.get(l.toTrackId) : null;
                    const lineCustomHex = vennUseCustomColors ? vennCustomColors[l.toGenre] : undefined;
                    const lineCustomHsl = lineCustomHex ? hexToHsl(lineCustomHex) : null;
                    const strokeColor = lineCustomHsl
                      ? `hsl(${lineCustomHsl.h}, ${isCross ? 65 : 50}%, ${isCross ? 62 : 68}%)`
                      : isCross
                        ? "#4fd4c4"
                        : isRoot
                          ? "#a9c8ff"
                          : "#8fb8ff";
                    return (
                      <line
                        key={i}
                        data-from={l.trackId}
                        data-to={l.toTrackId ?? ""}
                        x1={fromLive?.x ?? l.fromX}
                        y1={fromLive?.y ?? l.fromY}
                        x2={toLive?.x ?? l.toX}
                        y2={toLive?.y ?? l.toY}
                        stroke={strokeColor}
                        strokeWidth={isRoot ? 1.8 : isCross && lit ? 1.6 : 1}
                        opacity={opacity}
                        filter={isCross && lit ? "url(#starGlow)" : undefined}
                        style={{ transition: "opacity 0.25s" }}
                      />
                    );
                  })}
                </g>
              </svg>

              {regions.map((r) => {
                const trackOrbBase = 9 * (controls.vennBlobSize / 1.2 + 0.4);
                const starSize = trackOrbBase * 8 * Math.pow(1.07, Math.max(0, r.trackCount - 1));
                const rand = seededRand(hashOf(`starlook:${r.name}`));
                // Real starlight varies a lot in perceived brightness and
                // has a subtle color temperature - a field of uniformly
                // bright, uniformly white circles reads as artificial no
                // matter how organically they're placed.
                const brightness = 0.45 + rand() * 0.55;
                const warmth = rand(); // 0 = cool blue-white, 1 = warm white
                const customHex = vennUseCustomColors ? vennCustomColors[r.name] : undefined;
                const customHsl = customHex ? hexToHsl(customHex) : null;
                const core = customHsl ? `hsl(${customHsl.h}, 45%, 96%)` : warmth > 0.5 ? "#fff8ec" : "#eaf3ff";
                const mid = customHsl ? `hsl(${customHsl.h}, 75%, 78%)` : warmth > 0.5 ? "#ffe9c2" : "#cfe8ff";
                const hasSpikes = brightness > 0.75;
                const thisGenreState = genreState[r.name] ?? "on";
                const genreOff = thisGenreState === "off";
                const genreSuppressedBySolo = anyGenreHighlighted && thisGenreState !== "highlight";
                const effBrightness = genreOff || genreSuppressedBySolo ? brightness * 0.05 : thisGenreState === "highlight" ? Math.min(1, brightness * 1.3) : brightness;
                return (
                  <div key={r.name}>
                    {hasSpikes && (
                      <>
                        <div
                          style={{
                            position: "absolute",
                            left: r.x,
                            top: r.y,
                            transform: "translate(-50%, -50%)",
                            width: starSize * 4.2,
                            height: 1.5,
                            background: `linear-gradient(90deg, transparent, rgba(255,255,255,${brightness * 0.55}) 45%, rgba(255,255,255,${brightness * 0.85}) 50%, rgba(255,255,255,${brightness * 0.55}) 55%, transparent)`,
                            zIndex: 2,
                            pointerEvents: "none",
                          }}
                        />
                        <div
                          style={{
                            position: "absolute",
                            left: r.x,
                            top: r.y,
                            transform: "translate(-50%, -50%)",
                            width: 1.5,
                            height: starSize * 4.2,
                            background: `linear-gradient(180deg, transparent, rgba(255,255,255,${brightness * 0.55}) 45%, rgba(255,255,255,${brightness * 0.85}) 50%, rgba(255,255,255,${brightness * 0.55}) 55%, transparent)`,
                            zIndex: 2,
                            pointerEvents: "none",
                          }}
                        />
                      </>
                    )}
                    <div
                      title={`${r.name} - ${r.trackCount} track${r.trackCount === 1 ? "" : "s"} (click: on → highlight (solo) → off)`}
                      onClick={() => cycleGenreState(r.name)}
                      onMouseEnter={() => setHoveredGenre(r.name)}
                      onMouseLeave={() => setHoveredGenre((g) => (g === r.name ? null : g))}
                      style={{
                        position: "absolute",
                        left: r.x,
                        top: r.y,
                        transform: "translate(-50%, -50%)",
                        width: starSize,
                        height: starSize,
                        borderRadius: "50%",
                        cursor: "pointer",
                        opacity: effBrightness,
                        background: `radial-gradient(circle, ${core} 0%, ${mid} 35%, rgba(143, 184, 255, 0.15) 75%, transparent 100%)`,
                        boxShadow: `0 0 ${starSize * 0.9}px ${starSize * 0.25}px rgba(180, 210, 255, ${0.35 * effBrightness})`,
                        zIndex: 2,
                        pointerEvents: "auto",
                      }}
                    />
                    <div
                      onClick={() => cycleGenreState(r.name)}
                      style={{
                        position: "absolute",
                        left: r.x,
                        top: r.y + starSize * 0.65 + 10,
                        transform: "translate(-50%, -50%)",
                        fontSize: `${Math.max(0.6, Math.min(1.15, controls.vennBlobSize * (0.75 + Math.sqrt(r.trackCount) * 0.05)))}rem`,
                        fontWeight: 600,
                        letterSpacing: "0.04em",
                        color: "#eaf6ff",
                        opacity: genreOff || genreSuppressedBySolo ? 0.3 : 1,
                        textShadow: "0 0 4px rgba(0,0,0,0.9), 0 0 10px rgba(0,0,0,0.6)",
                        zIndex: 2,
                        cursor: "pointer",
                        pointerEvents: "auto",
                        whiteSpace: "nowrap",
                        textTransform: "uppercase",
                      }}
                    >
                      {r.name}
                    </div>
                  </div>
                );
              })}

              {playlist.items.map((item) => {
                const point = starNodesRef.current.get(item.trackId) ?? starByTrackId.get(item.trackId);
                if (!point) return null;
                const lit = litTrackIds.has(item.trackId);
                const hovered = hoveredTrackId === item.trackId || crosshairNearTrackId === item.trackId;
                const rootGenre = item.genres[0];
                const dimmed = trackDimmed(item.genres) && !lit && !hovered;
                const customHex = vennUseCustomColors ? vennCustomColors[rootGenre] : undefined;
                const customHsl = customHex ? hexToHsl(customHex) : null;
                const hue = customHsl ? customHsl.h : controls.vennHueStart + ((controls.vennHueEnd - controls.vennHueStart) * (hashOf(item.title) % 100)) / 100;
                const baseSat = customHsl ? customHsl.s : 55;
                const litSat = customHsl ? Math.min(100, customHsl.s + 30) : 85;
                const baseLight = customHsl ? customHsl.l : 65;
                const litLight = customHsl ? Math.min(95, customHsl.l + 17) : 82;
                const sat = Math.max(0, Math.min(100, baseSat * controls.vennSaturation));
                const litSatFinal = Math.max(0, Math.min(100, litSat * controls.vennSaturation));
                const light = Math.max(0, Math.min(95, baseLight * controls.vennBrightness));
                const litLightFinal = Math.max(0, Math.min(97, litLight * controls.vennBrightness));
                const trackBrightness = 0.55 + seededRand(hashOf(`tracklook:${item.trackId}`))() * 0.45;
                const size = (lit ? 14 : hovered ? 12 : 9) * (controls.vennBlobSize / 1.2 + 0.4);
                return (
                  <button
                    key={item.id}
                    data-orb={item.trackId}
                    title={item.title}
                    onMouseEnter={() => setHoveredTrackId(item.trackId)}
                    onMouseLeave={() => setHoveredTrackId((id) => (id === item.trackId ? null : id))}
                    onClick={() => {
                      playVennTrack(item);
                      setScanPanelItemId(item.id);
                    }}
                    style={{
                      position: "absolute",
                      left: point.x,
                      top: point.y,
                      transform: "translate(-50%, -50%)",
                      width: size,
                      height: size,
                      borderRadius: "50%",
                      border: "none",
                      cursor: "pointer",
                      zIndex: 3,
                      opacity: dimmed ? 0.06 : lit || hovered ? 1 : trackBrightness,
                      background: lit ? `hsl(${hue}, ${litSatFinal}%, ${litLightFinal}%)` : `hsl(${hue}, ${sat}%, ${light}%)`,
                      boxShadow: lit
                        ? `0 0 10px 3px hsla(${hue}, ${litSatFinal}%, ${Math.max(0, litLightFinal - 2)}%, 0.8)`
                        : hovered
                          ? `0 0 6px 1px hsla(${hue}, ${Math.min(100, sat + 15)}%, ${light}%, 0.6)`
                          : "none",
                      transition: "width 0.15s, height 0.15s, box-shadow 0.2s",
                    }}
                  />
                );
              })}
              </div>

              {scanPanelItemId &&
                (() => {
                  const item = playlist.items.find((i) => i.id === scanPanelItemId);
                  if (!item) return null;
                  return (
                    <ConstellationScanPanel
                      title={item.title}
                      composer={item.composer ?? ""}
                      rootGenre={item.genres[0] ?? ""}
                      genres={item.genres}
                      description={item.lyrics}
                      onClose={() => setScanPanelItemId(null)}
                    />
                  );
                })()}
              {vennCompassPoint && (
                <div
                  title="Now playing (off-screen)"
                  style={{
                    position: "absolute",
                    left: `${50 + Math.cos(vennCompassPoint.angle) * 46}%`,
                    top: `${50 + Math.sin(vennCompassPoint.angle) * 46}%`,
                    transform: `translate(-50%, -50%) rotate(${vennCompassPoint.angle}rad)`,
                    fontSize: "1.1rem",
                    pointerEvents: "none",
                    zIndex: 4,
                    color: "#fff",
                    textShadow: "0 0 6px #fff",
                  }}
                >
                  ➤
                </div>
              )}
            </>
          )}

          {/* Always-visible center "Play all" marker, anchored in world space at the origin like any album node - map mode only, since Venn mode has its own play entry points */}
          {viewMode === "map" && (
          <div className="space-world" style={{ ...worldStyle, zIndex: 2 }}>
          <div
            style={{
              position: "absolute",
              left: 0,
              top: 0,
              transform: "translate(-50%, -50%)",
              zIndex: 2,
              textAlign: "center",
              pointerEvents: "auto",
              cursor: "pointer",
              color: "var(--text)",
            }}
            onClick={playAllPlaylist}
          >
            <div
              style={{
                width: controls.coverSize * 0.9,
                height: controls.coverSize * 0.9,
                borderRadius: "50%",
                border: "2px solid var(--accent-audio)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                background: "var(--bg-elevated)",
                fontSize: controls.coverSize * 0.35,
              }}
            >
              ▶
            </div>
            <div style={{ fontSize: Math.max(9, controls.coverSize * 0.11), marginTop: "0.15rem" }}>Play all</div>
          </div>
          </div>
          )}
          <div className="space-reticle" ref={reticleRef}>
            <div
              ref={reticleRingRef}
              className="space-reticle-ring"
              style={{ background: `conic-gradient(var(--accent-audio) ${lockProgressRef.current * 360}deg, transparent 0deg)` }}
            />
            <div className="space-reticle-cross" />
          </div>

          {lockedId !== null && (
            <p
              onClick={!isDesktop ? playLocked : undefined}
              style={{
                position: "absolute",
                bottom: isDesktop ? 40 : 56,
                left: "50%",
                transform: "translateX(-50%)",
                zIndex: 5,
                fontSize: "0.85rem",
                color: "var(--accent-audio)",
                textShadow: "0 0 6px var(--accent-audio)",
                cursor: !isDesktop ? "pointer" : undefined,
              }}
            >
              {viewMode === "venn"
                ? playlist.items.find((i) => i.trackId === lockedId)?.title
                : lockedId === -1
                  ? "Play all"
                  : nodesRef.current.find((n) => n.id === lockedId)?.title}{" "}
              {isDesktop ? "(F)" : "- tap to play"}
            </p>
          )}

          {!isDesktop && (
            <div className="space-joystick-backdrop">
              <Joystick onMove={handleJoystickMove} onRelease={handleJoystickRelease} />
            </div>
          )}
        </>
      )}
      {playlist && (
        <ShareAutoplay
          ready
          tracks={playlist.items.map((i) => ({ id: i.trackId, source: i.source, title: i.title, composer: i.composer }))}
          request={parseAutoplay(searchParams)}
          start={(index, t) => {
            const item = playlist.items[index];
            if (!item) return;
            playAt(playlistItemToPlayable(item), t);
            clearQueue();
            setCurrentPlaylist({ slug: playlist.slug, title: playlist.title });
            vennOriginTrackIdRef.current = item.trackId;
            // With genres soloed in the link, the rest of those genres follows the song, as it would after soloing them by hand
            const soloed = Object.entries(genreState).filter(([, st]) => st === "highlight").map(([g]) => g);
            if (soloed.length) {
              useAudioStore.getState().setRepeatMode("all");
              addToQueue(playlist.items.filter((i) => !(i.trackId === item.trackId && i.source === item.source) && i.genres.some((g) => soloed.includes(g))).map(playlistItemToPlayable));
            }
          }}
        />
      )}
      {shareOpen && playlist && (
        <ShareModal
          title="Share or embed this view"
          pathname={mapPath}
          embedPath={collab ? undefined : `/embed/playlist/${playlist.slug}`}
          tracks={playlist.items.map((i) => ({ id: i.trackId, source: i.source, title: i.title, composer: i.composer }))}
          genreState={genreState}
          view={viewMode}
          onClose={() => setShareOpen(false)}
        />
      )}
    </div>
  );
}
