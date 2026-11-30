import { useEffect, useLayoutEffect, useMemo, useState, type CSSProperties } from "react";
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { CyclicStrip } from "../components/CyclicStrip";
import { BranchChatEdge, BranchChatSheet } from "../components/BranchChatSheet";
import { BranchEmblem } from "../components/BranchEmblem";
import { GalleryLightbox } from "../components/GalleryLightbox";
import { ShareAutoplay } from "../components/ShareAutoplay";
import { renderArticle } from "../components/ArticleView";
import { PauseIcon, PlayIcon } from "../components/Icons";
import { api } from "../lib/api";
import { useAudioStore } from "../lib/audioStore";
import { releaseLine } from "../lib/albumRelease";
import { identityOf } from "../lib/branchIdentity";
import { useChatDockStore } from "../lib/chatDockStore";
import { useHome, type HomeBranch } from "../lib/home";
import { sortBranches } from "../lib/soundbay";
import { branchAutoplaySlug, parseAutoplay, parseOpenList } from "../lib/shareState";
import { useToastStore } from "../lib/toastStore";
import type { PlayableTrackDTO } from "../lib/types";
import { useDocumentTitle } from "../lib/useDocumentTitle";
import { useIsDesktop } from "../lib/useIsDesktop";
import { useUrlParams } from "../lib/useUrlParams";

/**
 * Soundbay. Branches run along the bottom (on a phone, the top) as a sliding ring. The chosen branch's albums are the numbers beside
 * the cover (a column on a phone, a row above the cover on a desktop); the tracks, the release notes and the pictures are the chosen album's.
 * Nothing is chosen until a branch is, so the page opens with a cue pointing at the branches. Choosing a branch, an album or a track fades
 * the old content out and the new one in. Chat is the dock on a desktop; on a phone, the grab bar on the right edge opens the branch's chat.
 * The previous page is kept at /soundbay-legacy.
 */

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
  releasePage?: { slug: string; title: string; contentMarkdown: string } | null;
}

const FADE_MS = 200;
/** The shuffle-everything button is hidden for now. Set to true to show it again. */
const SHOW_SHUFFLE = false;
/** How many albums the phone's number column shows at once; the buttons shrink to fit the cover's height. */
const NUMBER_COLUMN_SHOWN = 6;
let queueToken = 0; // bumped whenever an album is started, so a slower earlier one never queues its tracks after a later choice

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
  const openChat = useChatDockStore((s) => s.openChat);
  const [chatOpen, setChatOpen] = useState(false);
  const closeChat = () => setChatOpen(false);

  // ---- the branch: the first one named in the address (open=...), if it exists. A branch with no tracks has nothing to play, so it is not shown.
  const everyBranch = useMemo<HomeBranch[]>(() => (home?.branches ?? []).filter((b) => b.tracks > 0), [home]);
  const openRaw = params.get("open");
  const selectedSlug = useMemo(() => parseOpenList(openRaw).find((s) => everyBranch.some((b) => b.slug === s)) ?? null, [openRaw, everyBranch]);
  const selected = everyBranch.find((b) => b.slug === selectedSlug) ?? null;
  const ring = useMemo(() => {
    const plain = sortBranches(everyBranch.filter((b) => !b.seed), "tracks"); // growing seeds are not in the ring
    return selected?.seed ? [...plain, selected] : plain;
  }, [everyBranch, selected]);
  const selectedIdx = selected ? ring.findIndex((b) => b.slug === selected.slug) : -1;
  const branchColor = selected ? identityOf({ slug: selected.slug, color: selected.color, glyph: selected.glyph, seed: selected.seed }).color : undefined;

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

  // ---- the album's full details (tracks, notes, pictures, release article)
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
  const idle = !selectedSlug; // nothing chosen: the album parts stay dimmed and blank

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
  const shuffleAll = async () => {
    const tracks = await api<PlayableTrackDTO[]>("/api/tracks/shuffle").catch(() => []);
    const [first, ...rest] = tracks;
    if (!first) return;
    play(first);
    addToQueue(rest);
  };
  function copyLink() {
    navigator.clipboard?.writeText(window.location.href).then(
      () => useToastStore.getState().showToast("Link copied ✓"),
      () => useToastStore.getState().showToast("Couldn't copy: copy the address from the address bar"),
    );
  }

  // ---- chat: the dock on a desktop, the sheet on a phone
  const discuss = () => {
    if (!selected?.chatSlug) return;
    if (isDesktop) openChat(selected.chatSlug, selected.name, selected.slug);
    else setChatOpen(true);
  };
  const chatSlugNow = selected?.chatSlug ?? null;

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

  // ---- the album's number column, beside the cover on a phone: as tall as the cover, its buttons sized to fit it
  const [coverEl, setCoverEl] = useState<HTMLElement | null>(null);
  const coverH = useHeightOf(coverEl);
  const numberPitch = isDesktop ? 46 : coverH > 0 ? Math.max(24, Math.min(46, coverH / NUMBER_COLUMN_SHOWN)) : 40;

  const [galleryAt, setGalleryAt] = useState<number | null>(null);
  const shownAlbum = albumSwap.value;
  const galleryImages = (shownAlbum?.gallery ?? []).filter((g) => !/\.(mp4|mov)$/i.test(g.url));

  if (!home) return <div className="home-page space-page sbv2-page"><div className="home-placeholder" aria-busy={!failed}>{failed ? "Couldn't load the branches. Reload to try again." : "Loading…"}</div></div>;

  const albumsShown = albumsSwap.value ?? [];
  const shownNumber = shownAlbum ? albumsShown.findIndex((a) => a.slug === shownAlbum.slug) + 1 : 0; // the album's number in its branch's order
  const rootStyle = branchColor ? ({ ["--branch-accent" as string]: branchColor } as CSSProperties) : undefined;

  return (
    <div className="home-page space-page sbv2-page" data-testid="soundbay-page" data-open={selected ? 1 : 0}>
      <h1 className="sr-only">Soundbay</h1>
      {SHOW_SHUFFLE && (
        <div className="sbv2-head">
          <button type="button" className="btn btn-primary icon-btn title-btn" onClick={shuffleAll} aria-label="Shuffle everything" title="Shuffle everything" data-testid="shuffle-all"><PlayIcon size={18} /></button>
        </div>
      )}

      <div className={`sbv2${branchColor ? " branch-tint" : ""}`} data-idle={idle ? 1 : 0} style={rootStyle}>
        {/* Before any branch is chosen: a cue next to the branch row, pointing at it (above on a phone, below on a desktop). */}
        <div className="sbv2-area sbv2-area-cue" aria-hidden={!idle}>
          {idle && (
            <p className={`sbv2-cue${isDesktop ? " below" : ""}`} data-testid="sbv2-cue">
              {isDesktop ? <><span className="sbv2-cue-text">Tap a branch below</span><CueArrow up={false} /></> : <><CueArrow up /><span className="sbv2-cue-text">Tap a branch above</span></>}
            </p>
          )}
        </div>

        {/* Branches: the ring. Chosen is larger, with its name on its picture. */}
        <div className="sbv2-area sbv2-area-branches" data-testid="sbv2-branches-area">
          {ring.length === 0 ? <p className="home-dim">No branches with tracks yet.</p> : (
            <CyclicStrip
              count={ring.length}
              index={selectedIdx}
              onIndex={(i) => chooseBranch(ring[i].slug)}
              pitch={isDesktop ? 176 : 132}
              visible={isDesktop ? 6 : 3}
              label={(i) => ring[i].name}
              renderItem={(i, on) => <BranchCard b={ring[i]} on={on} />}
              testId="sbv2-branches"
              className="sbv2-branches"
            />
          )}
        </div>

        {/* Album numbers: a row above the cover on a desktop; a column beside the cover on a phone. A short column sits still; a long one slides round. */}
        <div className={`sbv2-area sbv2-area-nums${albumsSwap.fading ? " is-fading" : ""}${idle ? " is-idle" : ""}`} style={!isDesktop && coverH > 0 ? { height: coverH } : undefined}>
          {albumsShown.length > 0 && (
            <CyclicStrip
              count={albumsShown.length}
              index={albumIdx}
              onIndex={chooseAlbum}
              pitch={numberPitch}
              visible={isDesktop ? 7 : NUMBER_COLUMN_SHOWN}
              axis={isDesktop ? "x" : "y"}
              label={(i) => `Album ${i + 1}: ${albumsShown[i].title}`}
              renderItem={(i) => <span className="sbv2-num">{i + 1}</span>}
              testId="sbv2-albums"
              className={isDesktop ? "sbv2-nums" : "sbv2-nums-v"}
            />
          )}
        </div>

        {/* Cover, with the play button at its corner. */}
        <div className={`sbv2-area sbv2-area-cover${albumSwap.fading ? " is-fading" : ""}${idle ? " is-idle" : ""}`}>
          {shownAlbum && (
            <>
              <div className="sbv2-cover" ref={setCoverEl}>
                {shownAlbum.coverArtUrl ? <img src={shownAlbum.coverArtUrl} alt="" decoding="async" /> : <span className="sbv2-nocover" aria-hidden="true" />}
                <button type="button" className="sbv2-cover-play" onClick={() => playAlbum(shownAlbum)} disabled={shownAlbum.tracks.length === 0} aria-label={audioPlaying && nowAlbum === shownAlbum.slug ? `Pause ${shownAlbum.title}` : `Play ${shownAlbum.title}`} data-testid="sbv2-album-play">
                  {audioPlaying && nowAlbum === shownAlbum.slug ? <PauseIcon size={isDesktop ? 45 : 27} /> : <PlayIcon size={isDesktop ? 45 : 27} />}
                </button>
              </div>
              <p className="sbv2-album-title">{shownAlbum.title}{shownAlbum.composer ? <span className="home-dim"> · {shownAlbum.composer}</span> : null}</p>
            </>
          )}
        </div>

        {/* Tracks: the first three, faded at the foot. An arrow opens the whole list (only when there are four or more tracks). */}
        <div className={`sbv2-area sbv2-area-tracks${albumSwap.fading ? " is-fading" : ""}${idle ? " is-idle" : ""}`}>
          {shownAlbum && <TrackList album={shownAlbum} nowId={nowTrackId} onPlay={(i) => playTrack(shownAlbum, i)} />}
        </div>

        {/* The branch (its name and description, and what you can do with it), then the album's release line, notes and article. */}
        <div className={`sbv2-area sbv2-area-notes${!idle && albumSwap.fading ? " is-fading" : ""}`} data-testid="sbv2-notes">
          {idle ? null : (
            <>
              <div className={`sbv2-notes-head${branchSwap.fading ? " is-fading" : ""}`}>
                <h2 className="sbv2-branch-name">{selected?.name}</h2>
                {selected?.blurb && <p className="sbv2-branch-blurb">{selected.blurb}</p>}
                <div className="sbv2-branch-actions">
                  {selected?.chatSlug && <button type="button" className="btn sbv2-discuss" onClick={discuss} data-testid="sbv2-discuss">Discussion</button>}
                  <Link className="btn sbv2-discuss" to={`/xenolab?tab=contribute&branch=${encodeURIComponent(selected?.slug ?? "")}`} data-testid="sbv2-contribute">Contribute</Link>
                  <button type="button" className="btn sbv2-discuss" onClick={copyLink} aria-label="Copy a link to this view" title="Copy a link to this view" data-testid="copy-link">Copy link</button>
                </div>
              </div>
              {shownAlbum ? (
                <div className="sbv2-notes-body">
                  <p className="sbv2-release">{releaseLine(shownAlbum.releasedOn, shownAlbum.numberLabel || (shownNumber > 0 ? shownNumber : null))}</p>
                  {shownAlbum.description ? <p className="sbv2-text">{shownAlbum.description}</p> : <p className="home-dim">No release notes yet.</p>}
                  {shownAlbum.releasePage?.contentMarkdown?.trim() ? (
                    <>
                      <span className="sbv2-sep" aria-hidden="true" />
                      <div className="sbv2-article" data-testid="sbv2-article">{renderArticle(shownAlbum.releasePage.contentMarkdown, (p) => navigate(p))}</div>
                    </>
                  ) : null}
                </div>
              ) : albums && albums.length === 0 ? (
                <p className="home-dim">No albums yet.</p>
              ) : (
                <p className="home-dim" aria-hidden="true">&nbsp;</p>
              )}
            </>
          )}
        </div>

        {/* Pictures of the chosen album. */}
        {!idle && galleryImages.length > 0 && (
          <div className={`sbv2-area sbv2-area-gallery${albumSwap.fading ? " is-fading" : ""}`} data-testid="sbv2-gallery">
            <ul className="sbv2-gallery">
              {galleryImages.map((g, i) => (
                <li key={g.id}><button type="button" onClick={() => setGalleryAt(i)} aria-label={`Picture ${i + 1} of ${galleryImages.length}`}><img src={g.url} alt="" loading="lazy" decoding="async" /></button></li>
              ))}
            </ul>
          </div>
        )}
        {idle && <div className="sbv2-area sbv2-area-gallery is-idle" aria-hidden="true" />}
      </div>

      {galleryAt !== null && <GalleryLightbox images={galleryImages.map((g) => ({ url: g.url }))} index={galleryAt} onClose={() => setGalleryAt(null)} onNavigate={setGalleryAt} />}

      <BranchChatEdge channelSlug={chatSlugNow} name={selected?.name ?? ""} onOpen={() => setChatOpen(true)} />
      <BranchChatSheet open={chatOpen && !!chatSlugNow} channelSlug={chatSlugNow} name={selected?.name ?? ""} onClose={closeChat} />

      {linkedBranch && linkedBranch.length > 0 && (
        <ShareAutoplay ready tracks={linkedBranch.map((t) => ({ id: t.id, source: t.source, title: t.title, composer: t.composer }))} request={autoplayRequest} start={startFrom(linkedBranch)} />
      )}
      {linkedAlbum && (
        <ShareAutoplay ready tracks={linkedAlbum.tracks.map((t) => ({ id: t.id, source: t.source, title: t.title, composer: t.composer }))} request={autoplayRequest} start={startFrom(linkedAlbum.tracks)} />
      )}
    </div>
  );
}

/** The arrow of the cue: up when the branches are above it, down when they are below. */
function CueArrow({ up }: { up: boolean }) {
  return (
    <svg className="sbv2-cue-arrow" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {up ? <path d="M12 20V5M5 11l7-7 7 7" /> : <path d="M12 4v15M5 13l7 7 7-7" />}
    </svg>
  );
}

function BranchCard({ b, on }: { b: HomeBranch; on: boolean }) {
  const idn = identityOf({ slug: b.slug, color: b.color, glyph: b.glyph, seed: b.seed });
  const picture = b.image ?? b.secondaryImage ?? b.coverArtUrl;
  return (
    <span className="sbv2-card">
      <span className="sbv2-card-pic">
        {picture ? <img src={picture} alt="" loading="lazy" decoding="async" draggable={false} /> : <BranchEmblem glyph={idn.glyph} color={idn.color} size={on ? 64 : 44} />}
      </span>
      <span className="sbv2-card-name">{b.name}</span>
    </span>
  );
}

const COLLAPSED_TRACKS = 3;

/** The tracklist: three rows, then an arrow to open all of them (shown only when there are four or more). Tracks are numbered from 1. */
function TrackList({ album, nowId, onPlay }: { album: AlbumDetail; nowId: number | null; onPlay: (i: number) => void }) {
  const [open, setOpen] = useState(false);
  useEffect(() => { setOpen(false); }, [album.slug]);
  const expandable = album.tracks.length > COLLAPSED_TRACKS;
  return (
    <div className={`sbv2-tracks${open ? " open" : ""}${expandable && !open ? " has-more" : ""}`}>
      {album.tracks.length === 0 ? <p className="home-dim">No tracks yet.</p> : (
        <ol className="sbv2-track-list" aria-label={`Tracks of ${album.title}`}>
          {album.tracks.map((t, i) => (
            <li key={t.id}>
              <button type="button" className={`sbv2-track${t.id === nowId ? " now" : ""}`} onClick={() => onPlay(i)} data-testid="sbv2-track">
                <span className="sbv2-track-n">{i + 1}</span>
                <span className="sbv2-track-t">{t.title}</span>
                {t.composer && t.composer !== album.composer && <span className="sbv2-track-c home-dim">{t.composer}</span>}
                <span className="sbv2-track-d home-dim">{fmtDuration(t.durationSeconds)}</span>
              </button>
            </li>
          ))}
        </ol>
      )}
      {album.tracks.length >= 4 && (
        <button type="button" className={`sbv2-more${open ? " up" : ""}`} onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-label={open ? "Show fewer tracks" : `Show all ${album.tracks.length} tracks`} data-testid="sbv2-tracks-more">
          <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M2 4 L6 8 L10 4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></svg>
        </button>
      )}
    </div>
  );
}
