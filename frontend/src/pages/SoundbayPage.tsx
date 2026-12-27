import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { CyclicStrip } from "../components/CyclicStrip";
import { BranchMapIcon } from "../components/BranchMapIcon";
import { BranchEmblem } from "../components/BranchEmblem";
import { GalleryLightbox } from "../components/GalleryLightbox";
import { ShareAutoplay } from "../components/ShareAutoplay";
import { renderArticle } from "../components/ArticleView";
import { ChatIcon } from "../components/ActivityIcons";
import { PauseIcon, PlayIcon } from "../components/Icons";
import { api } from "../lib/api";
import { useAudioStore } from "../lib/audioStore";
import { releaseLine } from "../lib/albumRelease";
import { identityOf } from "../lib/branchIdentity";
import { useChatDockStore } from "../lib/chatDockStore";
import { useHome, type HomeBranch } from "../lib/home";
import { loadStrip, type Strip } from "../lib/specStrip";
import { useHeaderTheme, useHeaderThemeStore } from "../lib/headerTheme";
import { SpecLayer } from "../components/SpecLayer";
import { openDonate } from "../lib/siteActions";
import { sortBranches } from "../lib/soundbay";
import { branchAutoplaySlug, parseAutoplay, parseOpenList } from "../lib/shareState";
import { useToastStore } from "../lib/toastStore";
import type { PlayableTrackDTO } from "../lib/types";
import { useDocumentTitle } from "../lib/useDocumentTitle";
import { useIsDesktop } from "../lib/useIsDesktop";
import { useUrlParams } from "../lib/useUrlParams";

/**
 * Soundbay. Branches run along the bottom as a sliding ring (on a phone, the top). A desktop fits the window: no page scrolling, only the tracklist
 * (when open) and the article scroll inside their own windows. The left column holds the album's title and "in", its cover with the main credits
 * and the album numbers beside it, and the tracklist. The right column's top is split 72/28: the branch's name, blurb, buttons, release line,
 * description and streaming links, and beside them the album's pictures in a 2x2 grid; the article is below, in its own window. A phone stacks the
 * same parts. Nothing is chosen until a branch is, and the ring opens centred on the branch the owner picked in the admin (or the first one).
 * Choosing a branch, an album or a track fades the old content out and the new one in. Chat is the dock on a desktop; on a phone, the grab bar on
 * the right edge opens the branch's chat. The previous page is kept at /soundbay-legacy.
 */

interface CreditRow { id: number; slug: string | null; name: string; role: string; pictureUrl: string | null; creditOverride?: string | null }
interface AlbumLite { slug: string; title: string; composer?: string | null; coverArtUrl: string | null; trackCount?: number; orderNo?: number | null; numberLabel?: string | null; releasedOn?: string | null }
interface AlbumDetail {
  slug: string;
  title: string;
  composer: string;
  coverArtUrl: string | null;
  description: string | null;
  releasedOn: string | null;
  numberLabel?: string | null;
  branch: { slug: string; name: string; chatSlug: string | null };
  tracks: PlayableTrackDTO[];
  gallery: { id: number; url: string }[];
  links: { id: number; label: string; url: string; iconUrl: string | null; linkIcon: { url: string } | null }[];
  collaborators: CreditRow[];
  releasePage?: { slug: string; title: string; contentMarkdown: string } | null;
}

const FADE_MS = 200;
/** The Contribute button is hidden for now. Set to true to show it again. */
const SHOW_CONTRIBUTE = false;
/** How many albums the number column shows at once; the buttons shrink to fit the cover's height. */
const NUMBER_COLUMN_SHOWN = 6;
/** How many pictures the desktop's 2x2 gallery shows; a fourth one is dimmed with "& more" when there are more. */
const DESKTOP_PICTURES = 4;
let queueToken = 0; // bumped whenever an album is started, so a slower earlier one never queues its tracks after a later choice

/** A main credit: the artist(s), or the composer (the album's default credit). Other jobs (mixing, vocals...) are not shown here. */
const isMainCredit = (role: string): boolean => /^(artists?|composers?)$/i.test(role.trim());

/** Holds the last value for a moment after the target changes, so the old content can fade out before the new one fades in. */
function useSwapped<T>(target: T): { value: T; fading: boolean } {
  const [value, setValue] = useState<T>(target);
  const [fading, setFading] = useState(false);
  useEffect(() => {
    if (Object.is(target, value)) { setFading(false); return; }
    setFading(true);
    const id = window.setTimeout(() => { setValue(() => target); setFading(false); }, FADE_MS);
    return () => window.clearTimeout(id);
  }, [target]); // eslint-disable-line react-hooks/exhaustive-deps
  return { value, fading };
}

/** The height of an element as it is laid out now (follows its size). */
function useHeightOf(el: HTMLElement | null): number {
  const [h, setH] = useState(0);
  useLayoutEffect(() => {
    if (!el) { setH(0); return; }
    setH(el.getBoundingClientRect().height);
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => setH(el.getBoundingClientRect().height));
    ro.observe(el);
    return () => ro.disconnect();
  }, [el]);
  return h;
}

const fmtDuration = (s: number | null): string => {
  if (s === null || !Number.isFinite(s)) return "";
  const m = Math.floor(s / 60);
  return `${m}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
};

export function SoundbayPage() {
  const location = useLocation();
  const [params] = useSearchParams();
  if (params.get("view") === "wall") return <Navigate to={`/soundbay-legacy${location.search}`} replace />; // the Spectral wall lives on the previous page
  return <SoundbayView />;
}

function SoundbayView() {
  useDocumentTitle("Soundbay");
  const { home, failed } = useHome();
  const isDesktop = useIsDesktop();
  const navigate = useNavigate();
  const [params, setParam] = useUrlParams();
  const play = useAudioStore((s) => s.play);
  const playAt = useAudioStore((s) => s.playAt);
  const addToQueue = useAudioStore((s) => s.addToQueue);
  const clearQueue = useAudioStore((s) => s.clearQueue);
  const setCurrentPlaylist = useAudioStore((s) => s.setCurrentPlaylist);
  const toggleAudio = useAudioStore((s) => s.toggle);
  const audioPlaying = useAudioStore((s) => s.isPlaying);
  const nowAlbum = useAudioStore((s) => s.currentTrack?.albumSlug ?? null);
  const nowTrackId = useAudioStore((s) => s.currentTrack?.id ?? null);
  const playingBranch = useAudioStore((s) => s.currentTrack?.branchSlug ?? null);
  const officialPlayback = useAudioStore((s) => s.currentTrack?.source === "official");
  const openChat = useChatDockStore((s) => s.openChat);
  // The description's width: the buttons, the release line and the links centre themselves on its middle (desktop).
  const [descEl, setDescEl] = useState<HTMLElement | null>(null);
  const descW = useWidthOf(descEl);
  const [shuffling, setShuffling] = useState(false);
  const shuffleRun = useRef(0);
  useEffect(() => () => { shuffleRun.current++; }, []);

  // The branch the owner chose to be centred when the page opens with nothing chosen (admin: Branches).
  const [openingSlug, setOpeningSlug] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    api<{ soundbayOpenBranchSlug: string | null }>("/api/site-settings").then((s) => alive && setOpeningSlug(s.soundbayOpenBranchSlug ?? null)).catch(() => {});
    return () => { alive = false; };
  }, []);

  // ---- the branch: the first one named in the address (open=...), if it exists. A branch with no tracks has nothing to play, so it is not shown.
  const everyBranch = useMemo<HomeBranch[]>(() => (home?.branches ?? []).filter((b) => b.tracks > 0), [home]);
  const openRaw = params.get("open");
  const selectedSlug = useMemo(() => parseOpenList(openRaw).find((s) => everyBranch.some((b) => b.slug === s)) ?? null, [openRaw, everyBranch]);
  const selected = everyBranch.find((b) => b.slug === selectedSlug) ?? null;
  const ring = useMemo(() => {
    const plain = sortBranches(everyBranch.filter((b) => !b.seed), "tracks"); // growing seeds are not in the ring
    return selected?.seed ? [...plain, selected] : plain;
  }, [everyBranch, selected]);
  const selectedIdx = selected ? ring.findIndex((b) => b.slug === selected.slug) : -1; // -1: nothing chosen
  const focusIdx = selectedIdx >= 0 ? selectedIdx : Math.max(0, ring.findIndex((b) => b.slug === openingSlug)); // the branch in the middle of the ring
  const branchColor = selected ? identityOf({ slug: selected.slug, color: selected.color, glyph: selected.glyph, seed: selected.seed }).color : undefined;
  // The header wears the colour of the branch being looked at, or else of the branch whose track is playing (as on an album page); the page's text takes it too.
  useHeaderTheme(selectedSlug ?? playingBranch);
  const ink = useHeaderThemeStore((s) => s.theme?.color ?? null);

  // ---- the branch's albums (fetched when a branch is chosen), in Soundbay's order
  const [albumState, setAlbumState] = useState<{ branch: string; list: AlbumLite[] } | null>(null);
  useEffect(() => {
    if (!selectedSlug) return;
    let alive = true;
    api<AlbumLite[]>(`/api/branches/${encodeURIComponent(selectedSlug)}/albums`)
      .then((l) => alive && setAlbumState({ branch: selectedSlug, list: l }))
      .catch(() => alive && setAlbumState({ branch: selectedSlug, list: [] }));
    return () => { alive = false; };
  }, [selectedSlug]);
  const albums = albumState && selectedSlug && albumState.branch === selectedSlug ? albumState.list : null; // null while loading
  const albumParam = params.get("album");
  const [albumIdx, setAlbumIdx] = useState(0);
  useEffect(() => { // a new branch starts at the album named in the address if it is one of its albums, else its first
    if (!albums) return;
    const at = albumParam ? albums.findIndex((a) => a.slug === albumParam) : -1;
    setAlbumIdx(at >= 0 ? at : 0);
  }, [albums]); // eslint-disable-line react-hooks/exhaustive-deps
  const albumSlug = albums && albums.length > 0 ? albums[Math.min(albumIdx, albums.length - 1)].slug : null;

  // ---- the album's full details (tracks, notes, links, credits, pictures, release article)
  const [detail, setDetail] = useState<AlbumDetail | null>(null);
  useEffect(() => {
    if (!albumSlug) return;
    let alive = true;
    api<AlbumDetail>(`/api/albums/${encodeURIComponent(albumSlug)}`).then((a) => alive && setDetail(a)).catch(() => {});
    return () => { alive = false; };
  }, [albumSlug]);
  const detailReady = detail && albumSlug && detail.slug === albumSlug ? detail : null;

  // An album link with no branch in the address: the page looks up the album's branch and chooses it.
  useEffect(() => {
    if (!albumParam || selectedSlug) return;
    let alive = true;
    api<AlbumDetail>(`/api/albums/${encodeURIComponent(albumParam)}`).then((a) => alive && setParam("open", a.branch.slug, "")).catch(() => {});
    return () => { alive = false; };
  }, [albumParam, selectedSlug]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---- what is on screen: the old content fades out, then the new one fades in
  const branchSwap = useSwapped<string | null>(selectedSlug);
  const albumsSwap = useSwapped<AlbumLite[] | null>(albums);
  const albumSwap = useSwapped<AlbumDetail | null>(detailReady);
  const idle = !selectedSlug; // nothing chosen: the album parts are blank

  // The tracklist's open state lives here, because an open tracklist makes the cover smaller.
  const [tracksOpen, setTracksOpen] = useState(false);
  useEffect(() => { setTracksOpen(false); }, [albumSlug]);

  // ---- choices
  const chooseBranch = (slug: string) => {
    setParam("album", "", "");
    setParam("open", slug, "");
  };
  const chooseAlbum = (i: number) => {
    if (!albums || !albums[i]) return;
    setAlbumIdx(i);
    setParam("album", albums[i].slug, "");
  };

  // ---- playing
  const playAlbum = async (a: AlbumDetail) => {
    if (nowAlbum === a.slug) { toggleAudio(); return; } // already the loaded album: pause or resume
    const [first, ...rest] = a.tracks;
    if (!first) return;
    queueToken++;
    clearQueue();
    play(first);
    addToQueue(rest);
    // The branch's other albums follow it: the ones after it first, then the ones before, so the music carries on in context.
    const list = albums ?? [];
    const at = list.findIndex((x) => x.slug === a.slug);
    const others = [...list.slice(at + 1), ...list.slice(0, Math.max(0, at))].filter((x) => (x.trackCount ?? 0) > 0);
    const token = queueToken;
    for (const o of others) {
      try {
        const d = await api<{ tracks: PlayableTrackDTO[] }>(`/api/albums/${encodeURIComponent(o.slug)}`);
        if (token !== queueToken) return; // something else was started meanwhile
        addToQueue(d.tracks);
      } catch { /* an album that can't be fetched is left out */ }
    }
  };
  const playTrack = (a: AlbumDetail, i: number) => {
    const [first, ...rest] = a.tracks.slice(i);
    if (!first) return;
    queueToken++;
    clearQueue();
    play(first);
    addToQueue(rest);
  };
  /** Starts the album from track i, at a moment of it (the spectrogram control's seek when its track is not playing yet). */
  const playTrackAt = (a: AlbumDetail, i: number, at: number) => {
    const [first, ...rest] = a.tracks.slice(i);
    if (!first) return;
    queueToken++;
    clearQueue();
    playAt(first, at);
    addToQueue(rest);
  };
  const shuffleBranch = async () => {
    if (shuffling || everyBranch.length === 0) return;
    setShuffling(true);
    const request = ++shuffleRun.current;
    const token = ++queueToken;
    const candidates = everyBranch.slice();
    try {
      while (candidates.length) {
        const [branch] = candidates.splice(Math.floor(Math.random() * candidates.length), 1);
        const list = await api<AlbumLite[]>(`/api/branches/${encodeURIComponent(branch.slug)}/albums`).catch(() => []);
        if (request !== shuffleRun.current || token !== queueToken) return;
        const album = list.find((a) => (a.trackCount ?? 0) > 0);
        if (!album) continue;
        const info = await api<AlbumDetail>(`/api/albums/${encodeURIComponent(album.slug)}`).catch(() => null);
        if (request !== shuffleRun.current || token !== queueToken) return;
        const [first, ...rest] = [...(info?.tracks ?? [])].sort((a, b) => a.position - b.position);
        if (!first) continue;
        clearQueue();
        play(first);
        addToQueue(rest);
        navigate(`/soundbay?${new URLSearchParams({ open: branch.slug, album: album.slug })}`, { replace: true });
        return;
      }
      useToastStore.getState().showToast("Couldn't find a playable album.");
    } finally {
      if (request === shuffleRun.current) setShuffling(false);
    }
  };
  function copyLink() {
    navigator.clipboard?.writeText(window.location.href).then(
      () => useToastStore.getState().showToast("Link copied ✓"),
      () => useToastStore.getState().showToast("Couldn't copy: copy the address from the address bar"),
    );
  }

  const discuss = () => {
    if (!selected?.chatSlug) return;
    openChat(selected.chatSlug, selected.name, selected.slug);
  };
  const mapBranch = officialPlayback && playingBranch ? playingBranch : selectedSlug;
  const mapAlbum = officialPlayback && playingBranch ? nowAlbum : albumSlug;
  const mapHref = mapBranch ? `/?${new URLSearchParams({ branch: mapBranch, ...(mapAlbum ? { album: mapAlbum } : {}) })}` : null;

  // ---- share links: album=...&play=1 and open=<branch>&play=1 start the music, as they always have
  const autoplayRequest = parseAutoplay(params);
  const [linkedAlbum, setLinkedAlbum] = useState<{ tracks: PlayableTrackDTO[] } | null>(null);
  useEffect(() => {
    if (!albumParam || !autoplayRequest.play) return;
    let alive = true;
    api<{ tracks: PlayableTrackDTO[] }>(`/api/albums/${encodeURIComponent(albumParam)}`).then((a) => alive && setLinkedAlbum(a)).catch(() => {});
    return () => { alive = false; };
  }, [albumParam, autoplayRequest.play]);
  const linkBranch = branchAutoplaySlug(params);
  const [linkedBranch, setLinkedBranch] = useState<PlayableTrackDTO[] | null>(null);
  useEffect(() => {
    if (!linkBranch) return;
    let alive = true;
    api<PlayableTrackDTO[]>(`/api/branches/${encodeURIComponent(linkBranch)}/tracks/shuffle`)
      .then((r) => alive && Array.isArray(r) && setLinkedBranch([...r].sort((x, y) => `${x.albumTitle}`.localeCompare(`${y.albumTitle}`) || x.position - y.position)))
      .catch(() => {});
    return () => { alive = false; };
  }, [linkBranch]);
  const startFrom = (tracks: PlayableTrackDTO[]) => (index: number, t: number | null) => {
    const [first, ...rest] = tracks.slice(index);
    if (!first) return;
    playAt(first, t);
    clearQueue();
    addToQueue(rest);
    setCurrentPlaylist(null);
  };

  // ---- the album's number column, beside the cover: as tall as the cover, its buttons sized to fit it. Shrinks with the cover.
  const [coverEl, setCoverEl] = useState<HTMLElement | null>(null);
  const coverH = useHeightOf(coverEl);
  const numberPitch = coverH > 0 ? Math.max(24, Math.min(46, coverH / NUMBER_COLUMN_SHOWN)) : 40;

  const [galleryAt, setGalleryAt] = useState<number | null>(null);
  const shownAlbum = albumSwap.value;
  const galleryImages = (shownAlbum?.gallery ?? []).filter((g) => !/\.(mp4|mov)$/i.test(g.url));
  // Shown: the main credits, and anyone the album gives a custom credit (an override set in the admin).
  const mainCredits = (shownAlbum?.collaborators ?? []).filter((c) => isMainCredit(c.role) || !!c.creditOverride);
  const article = shownAlbum?.releasePage?.contentMarkdown?.trim() ? shownAlbum.releasePage.contentMarkdown : null;
  // The second control of the audio: the playing track of this album, or else its first track. Seeking it seeks the playing track, or plays this one.
  const albumTracks = shownAlbum?.tracks ?? [];
  const nowHere = !!shownAlbum && nowAlbum === shownAlbum.slug && albumTracks.some((t) => t.id === nowTrackId);
  const specTrack = nowHere ? albumTracks.find((t) => t.id === nowTrackId) : albumTracks[0];
  const seekSpec = (at: number) => {
    if (!shownAlbum || !specTrack) return;
    if (nowHere) { useAudioStore.getState().seek(at); return; }
    playTrackAt(shownAlbum, albumTracks.indexOf(specTrack), at);
  };

  if (!home) return <div className="home-page space-page sbv2-page"><div className="home-placeholder" aria-busy={!failed}>{failed ? "Couldn't load the branches. Reload to try again." : "Loading…"}</div></div>;

  const albumsShown = albumsSwap.value ?? [];
  const shownNumber = shownAlbum ? albumsShown.findIndex((a) => a.slug === shownAlbum.slug) + 1 : 0; // the album's number in its branch's order
  const rootStyle = { ...(branchColor ? { ["--branch-accent" as string]: branchColor } : {}), ...(ink ? { ["--sbv2-ink" as string]: ink } : {}) } as CSSProperties;
  // On a desktop the buttons, release line and links are as wide as the description, so they centre on its middle (and stay left when it is short).
  const centreW = isDesktop && descW > 0 ? { width: descW } : undefined;

  /** The album's streaming and download links, then the copy-link icon at their end. Shown with or without an album. */
  const linksRow = (album: AlbumDetail | null) => (
    <div className="sbv2-links" data-testid="sbv2-links" style={centreW}>
      {album?.links.map((l) => {
        const iconUrl = l.linkIcon?.url ?? l.iconUrl;
        return iconUrl ? (
          <a key={l.id} className="album-link-icon" href={l.url} target="_blank" rel="noreferrer" title={l.label}><img src={iconUrl} alt={l.label} /></a>
        ) : (
          <a key={l.id} className="btn" href={l.url} target="_blank" rel="noreferrer">{l.label}</a>
        );
      })}
      <button type="button" className="sbv2-copy" onClick={copyLink} aria-label="Copy a link to this view" title="Copy a link to this view" data-testid="copy-link"><CopyLinkIcon size={isDesktop ? 20 : 23} /></button>
    </div>
  );

  return (
    <div className="home-page space-page sbv2-page" data-testid="soundbay-page" data-open={selected ? 1 : 0}>
      <h1 className="sr-only">Soundbay</h1>

      <div className={`sbv2${branchColor ? " branch-tint" : ""}`} data-idle={idle ? 1 : 0} style={rootStyle}>
        {/* The left column: on a desktop, the album's title and "in" over the cover, the album numbers beside it, and the tracklist below. */}
        <div className="sbv2-left">
          {isDesktop && (
            <>
              <div className={`sbv2-area sbv2-area-head-title${albumSwap.fading ? " is-fading" : ""}`}>{shownAlbum && <AlbumTitle album={shownAlbum} />}</div>
              <div className={`sbv2-area sbv2-area-head-in${albumSwap.fading ? " is-fading" : ""}`} aria-hidden="true">{shownAlbum && selected && <span className="sbv2-in">in</span>}</div>
            </>
          )}
          <div className={`sbv2-area sbv2-area-cover${albumSwap.fading ? " is-fading" : ""}`}>
            {shownAlbum && (
              <>
                <div className={`sbv2-cover${tracksOpen ? " shrunk" : ""}`} ref={setCoverEl}>
                  {shownAlbum.coverArtUrl ? <img src={shownAlbum.coverArtUrl} alt="" decoding="async" /> : <span className="sbv2-nocover" aria-hidden="true" />}
                  <button type="button" className="sbv2-cover-play" onClick={() => playAlbum(shownAlbum)} disabled={shownAlbum.tracks.length === 0} aria-label={audioPlaying && nowAlbum === shownAlbum.slug ? `Pause ${shownAlbum.title}` : `Play ${shownAlbum.title}`} data-testid="sbv2-album-play">
                    {audioPlaying && nowAlbum === shownAlbum.slug ? <PauseIcon size={isDesktop ? 36 : 27} /> : <PlayIcon size={isDesktop ? 36 : 27} />}
                  </button>
                </div>
                {isDesktop ? (
                  <Credits people={mainCredits} centred />
                ) : (
                  <div className="sbv2-meta">
                    <AlbumTitle album={shownAlbum} />
                    <Credits people={mainCredits} />
                  </div>
                )}
              </>
            )}
          </div>
          <div className={`sbv2-area sbv2-area-nums${albumsSwap.fading ? " is-fading" : ""}`} style={coverH > 0 ? { height: coverH } : undefined}>
            {albumsShown.length > 0 && (
              <CyclicStrip
                count={albumsShown.length}
                index={albumIdx}
                onIndex={chooseAlbum}
                pitch={numberPitch}
                visible={NUMBER_COLUMN_SHOWN}
                axis="y"
                label={(i) => `Album ${i + 1}: ${albumsShown[i].title}`}
                renderItem={(i) => <span className="sbv2-num">{i + 1}</span>}
                testId="sbv2-albums"
                className="sbv2-nums-v"
              />
            )}
          </div>
          {/* Tracks: the first album track's spectrogram, in the branch's colour, is the border above the list. The first three tracks show, faded at the foot; an arrow opens the rest in a window of its own (only with four or more tracks). */}
          <div className={`sbv2-area sbv2-area-tracks${albumSwap.fading ? " is-fading" : ""}`}>
            {shownAlbum && specTrack && <SoundSpec key={specTrack.id} track={specTrack} isNow={nowHere} color={branchColor ?? null} onSeek={seekSpec} />}
            {shownAlbum && <TrackList album={shownAlbum} nowId={nowTrackId} onPlay={(i) => playTrack(shownAlbum, i)} open={tracksOpen} onToggle={() => setTracksOpen((o) => !o)} />}
          </div>
        </div>

        {/* The right column: its top is split 72/28 (the notes, and the pictures beside them); the article is below, in a window of its own. */}
        <div className="sbv2-right">
          <div className="sbv2-top">
            <div className={`sbv2-area sbv2-area-main${branchSwap.fading ? " is-fading" : ""}`} data-testid="sbv2-notes">
              {idle ? null : (
                <>
                  {isDesktop && <h2 className="sbv2-branch-name">{selected?.name}</h2>}
                  <div className="sbv2-notes-head">
                    {selected?.blurb && <p className="sbv2-branch-blurb">{selected.blurb}</p>}
                    <div className="sbv2-branch-actions" style={centreW}>
                      {selected?.chatSlug && <button type="button" className="btn sbv2-discuss" onClick={discuss} data-testid="sbv2-discuss"><ChatIcon size={20} /> Discussion</button>}
                      {mapHref && <Link className="btn sbv2-discuss sbv2-find-map" to={mapHref} aria-label="Find in Map" title="Find in Map"><BranchMapIcon size={21} /></Link>}
                      {SHOW_CONTRIBUTE && <Link className="btn sbv2-discuss" to={`/xenolab?tab=contribute&branch=${encodeURIComponent(selected?.slug ?? "")}`} data-testid="sbv2-contribute">Contribute</Link>}
                      <button type="button" className="btn nav-donate sbv2-discuss" onClick={() => openDonate("Soundbay")} title="Donate" data-testid="sbv2-donate">
                        {isDesktop ? <>💛<span className="sbv2-donate-text"> Donate</span></> : <><span className="sbv2-donate-text">Donate </span>💛</>}
                      </button>
                    </div>
                  </div>
                  {shownAlbum ? (
                    <div className="sbv2-notes-body">
                      <p className="sbv2-release" style={centreW}>{releaseLine(shownAlbum.releasedOn, shownAlbum.numberLabel || (shownNumber > 0 ? shownNumber : null))}</p>
                      {shownAlbum.description ? <p className="sbv2-text" ref={setDescEl}>{shownAlbum.description}</p> : <p className="home-dim" ref={setDescEl}>No release notes yet.</p>}
                      {linksRow(shownAlbum)}
                    </div>
                  ) : (
                    <>
                      {albums && albums.length === 0 ? <p className="home-dim">No albums yet.</p> : <p className="home-dim" aria-hidden="true">&nbsp;</p>}
                      {linksRow(null)}
                    </>
                  )}
                </>
              )}
            </div>
            {!idle && galleryImages.length > 0 && (
              <div className={`sbv2-area sbv2-area-gallery-pane${albumSwap.fading ? " is-fading" : ""}`} data-testid="sbv2-gallery">
                <ul className="sbv2-gallery">
                  {(isDesktop ? galleryImages.slice(0, DESKTOP_PICTURES) : galleryImages).map((g, i) => {
                    const more = isDesktop && galleryImages.length > DESKTOP_PICTURES && i === DESKTOP_PICTURES - 1;
                    return (
                      <li key={g.id}>
                        <button type="button" className={more ? "is-more" : undefined} onClick={() => setGalleryAt(i)} aria-label={more ? `Show all ${galleryImages.length} pictures` : `Picture ${i + 1} of ${galleryImages.length}`}>
                          <img src={g.url} alt="" loading="lazy" decoding="async" />
                          {more && <span className="sbv2-pics-more">& more</span>}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
          </div>
          {article && (
            <div className={`sbv2-area sbv2-area-article${albumSwap.fading ? " is-fading" : ""}`}>
              <div className="sbv2-article" data-testid="sbv2-article">{renderArticle(article, (p) => navigate(p))}</div>
            </div>
          )}
        </div>

        {/* The dock: on a desktop it is pinned to the foot of the window (and, before a branch is chosen, sits big in the middle); a phone shows it in the flow. */}
        <div className="sbv2-dock">
          {/* Before any branch is chosen: a cue next to the branch row, pointing at it (above on a phone, just above the ring on a desktop). */}
          <div className="sbv2-area sbv2-area-cue">
            {idle && everyBranch.length > 0 && <button type="button" className="btn sbv2-shuffle" onClick={() => void shuffleBranch()}
              disabled={shuffling} aria-label="Play an album from a random branch" title="Shuffle branch" data-testid="shuffle-branch"><PlayIcon size={29} /></button>}
          </div>

          {/* Branches: the ring. Centred is the branch the ring opens on (always shown at full size); chosen is the one whose albums are shown. */}
          <div className="sbv2-area sbv2-area-branches" data-testid="sbv2-branches-area">
            {ring.length === 0 ? <p className="home-dim">No branches with tracks yet.</p> : (
              <CyclicStrip
                count={ring.length}
                index={focusIdx}
                chosen={selectedIdx}
                ring
                onIndex={(i) => chooseBranch(ring[i].slug)}
                pitch={isDesktop ? (idle ? 166 : 80) : 132}
                visible={isDesktop ? 9 : 3}
                label={(i) => ring[i].name}
                renderItem={(i, on) => <BranchCard b={ring[i]} on={on} small={isDesktop} />}
                testId="sbv2-branches"
                className="sbv2-branches"
              />
            )}
          </div>
        </div>
      </div>

      {galleryAt !== null && <GalleryLightbox images={galleryImages.map((g) => ({ url: g.url }))} index={galleryAt} onClose={() => setGalleryAt(null)} onNavigate={setGalleryAt} />}

      {linkedBranch && linkedBranch.length > 0 && (
        <ShareAutoplay ready tracks={linkedBranch.map((t) => ({ id: t.id, source: t.source, title: t.title, composer: t.composer }))} request={autoplayRequest} start={startFrom(linkedBranch)} />
      )}
      {linkedAlbum && (
        <ShareAutoplay ready tracks={linkedAlbum.tracks.map((t) => ({ id: t.id, source: t.source, title: t.title, composer: t.composer }))} request={autoplayRequest} start={startFrom(linkedAlbum.tracks)} />
      )}
    </div>
  );
}

/** The second control of the audio: a track's spectrogram in the branch's colour, with the player's own playbar (a dimmed part not yet heard, and a
 *  playhead). Seeking it seeks the playing track, or else plays this one from the point. Without a measured strip it is a plain bar. */
function SoundSpec({ track, isNow, color, onSeek }: { track: PlayableTrackDTO; isNow: boolean; color: string | null; onSeek: (at: number) => void }) {
  const [strip, setStrip] = useState<Strip | null>(null);
  const bar = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);
  const cur = useAudioStore((s) => (isNow ? s.currentTime : 0));
  const storeDur = useAudioStore((s) => (isNow ? s.duration : 0));
  const dur = isNow && storeDur > 0 ? storeDur : (track.durationSeconds ?? 0);
  const pct = dur > 0 ? Math.min(100, Math.max(0, (cur / dur) * 100)) : 0;
  useEffect(() => {
    let alive = true;
    loadStrip(track.id, track.source).then((s) => { if (alive) setStrip(s); });
    return () => { alive = false; };
  }, [track.id, track.source]);
  const atX = (clientX: number): number => {
    const el = bar.current;
    if (!el || dur <= 0) return 0;
    const r = el.getBoundingClientRect();
    return Math.min(1, Math.max(0, (clientX - r.left) / Math.max(1, r.width))) * dur;
  };
  return (
    <div
      ref={bar}
      className="sbv2-spec"
      role="slider"
      aria-label={`Seek through ${track.title}`}
      aria-valuemin={0}
      aria-valuemax={Math.round(dur)}
      aria-valuenow={Math.round(cur)}
      data-testid="sbv2-spec"
      onPointerDown={(e) => { if (dur <= 0) return; dragging.current = true; e.currentTarget.setPointerCapture(e.pointerId); onSeek(atX(e.clientX)); }}
      onPointerMove={(e) => { if (dragging.current) onSeek(atX(e.clientX)); }}
      onPointerUp={() => { dragging.current = false; }}
      onPointerCancel={() => { dragging.current = false; }}
    >
      {strip && strip !== "none"
        ? <SpecLayer strip={strip} color={color} pct={pct} comments={[]} duration={dur} />
        : <div className="player-seek-fill" style={{ width: `${pct}%` }} />}
    </div>
  );
}

/** The width of an element as it is laid out now (follows its size). */
function useWidthOf(el: HTMLElement | null): number {
  const [w, setW] = useState(0);
  useLayoutEffect(() => {
    if (!el) { setW(0); return; }
    setW(el.getBoundingClientRect().width);
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => setW(el.getBoundingClientRect().width));
    ro.observe(el);
    return () => ro.disconnect();
  }, [el]);
  return w;
}

/** The album's title, a link to the album. */
function AlbumTitle({ album }: { album: AlbumDetail }) {
  return <Link className="sbv2-album-title" to={`/album/${album.slug}`} title={album.title} data-testid="sbv2-album-title">{album.title}</Link>;
}

/** The main credits, in the album page's style (picture, name, role), with no heading. On one line: a mouse drags them sideways when they overflow. */
function Credits({ people, centred = false }: { people: CreditRow[]; centred?: boolean }) {
  const ref = useRef<HTMLUListElement>(null);
  const drag = useRef<{ x: number; left: number } | null>(null);
  const moved = useRef(false);
  if (people.length === 0) return null;
  return (
    <ul
      ref={ref}
      className={`sbv2-credits${centred ? " centred" : ""}${people.length === 1 ? " one" : ""}`}
      data-testid="sbv2-credits"
      onPointerDown={(e) => { const el = ref.current; if (!el || e.pointerType !== "mouse" || e.button !== 0) return; drag.current = { x: e.clientX, left: el.scrollLeft }; moved.current = false; }}
      onPointerMove={(e) => { const el = ref.current; const d = drag.current; if (!el || !d) return; const dx = e.clientX - d.x; if (Math.abs(dx) > 4) moved.current = true; el.scrollLeft = d.left - dx; }}
      onPointerUp={() => { drag.current = null; }}
      onPointerLeave={() => { drag.current = null; }}
      onClickCapture={(e) => { if (moved.current) { e.preventDefault(); e.stopPropagation(); moved.current = false; } }}
    >
      {people.map((c) => {
        const inner = (
          <>
            <span className="sbv2-credit-pic">{c.pictureUrl ? <img src={c.pictureUrl} alt="" loading="lazy" decoding="async" /> : null}</span>
            <span className="sbv2-credit-name">{c.name}</span>
            <span className="sbv2-credit-role">{c.role}</span>
          </>
        );
        return <li key={c.id}>{c.slug ? <Link to={`/collaborator/${c.slug}`} className="sbv2-credit">{inner}</Link> : <span className="sbv2-credit">{inner}</span>}</li>;
      })}
    </ul>
  );
}


/** The chain-link icon of the legacy Soundbay's copy-link button. */
function CopyLinkIcon({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M10 13a5 5 0 0 0 7.07 0l3-3a5 5 0 0 0-7.07-7.07l-1.7 1.7" />
      <path d="M14 11a5 5 0 0 0-7.07 0l-3 3a5 5 0 0 0 7.07 7.07l1.7-1.7" />
    </svg>
  );
}

function BranchCard({ b, on, small }: { b: HomeBranch; on: boolean; small: boolean }) {
  const idn = identityOf({ slug: b.slug, color: b.color, glyph: b.glyph, seed: b.seed });
  const picture = b.image ?? b.secondaryImage ?? b.coverArtUrl;
  const emblem = small ? (on ? 30 : 26) : on ? 64 : 44;
  return (
    <span className={`sbv2-card${small ? " small" : ""}`}>
      <span className="sbv2-card-pic">
        {picture ? <img src={picture} alt="" loading="lazy" decoding="async" draggable={false} /> : <BranchEmblem glyph={idn.glyph} color={idn.color} size={emblem} />}
      </span>
      <span className="sbv2-card-name">{b.name}</span>
    </span>
  );
}

const COLLAPSED_TRACKS = 3;

/** The tracklist: three rows, then an arrow to open all of them in a window (shown only when there are four or more). Tracks are numbered from 1. */
function TrackList({ album, nowId, onPlay, open, onToggle }: { album: AlbumDetail; nowId: number | null; onPlay: (i: number) => void; open: boolean; onToggle: () => void }) {
  const expandable = album.tracks.length > COLLAPSED_TRACKS;
  return (
    <div className={`sbv2-tracks${open ? " open" : ""}${expandable && !open ? " has-more" : ""}`}>
      {album.tracks.length === 0 ? <p className="home-dim">No tracks yet.</p> : (
        <ol className="sbv2-track-list" aria-label={`Tracks of ${album.title}`}>
          {album.tracks.map((t, i) => {
            const credit = t.composer || album.composer; // the whole title, and its collaborators, on hover
            return (
              <li key={t.id}>
                <button type="button" className={`sbv2-track${t.id === nowId ? " now" : ""}`} onClick={() => onPlay(i)} title={credit ? `${t.title} by ${credit}` : t.title} data-testid="sbv2-track">
                  <span className="sbv2-track-n">{i + 1}</span>
                  <span className="sbv2-track-d home-dim">{fmtDuration(t.durationSeconds)}</span>
                  <span className="sbv2-track-sep" aria-hidden="true" />
                  <span className="sbv2-track-t">{t.title}</span>
                  {t.composer && t.composer !== album.composer && <span className="sbv2-track-c home-dim">{t.composer}</span>}
                </button>
              </li>
            );
          })}
        </ol>
      )}
      {album.tracks.length >= 4 && (
        <button type="button" className={`sbv2-more${open ? " up" : ""}`} onClick={onToggle} aria-expanded={open} aria-label={open ? "Show fewer tracks" : `Show all ${album.tracks.length} tracks`} data-testid="sbv2-tracks-more">
          <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M2 4 L6 8 L10 4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></svg>
        </button>
      )}
    </div>
  );
}
