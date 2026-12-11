import { GAME_RELEASED, roomsFirst, setRoomsFirst } from "../lib/roomFirst";
import { FeedLink } from "../components/FeedLink";
import { useHeaderTheme } from "../lib/headerTheme";
import { ChatSheet } from "../components/ChatSheet";
import { useEffect, useState } from "react";
import { useParams, Link, useNavigate } from "react-router-dom";
import { api } from "../lib/api";
import { useAudioStore } from "../lib/audioStore";
import type { Branch, BranchAlbum, PlayableTrackDTO } from "../lib/types";
import { ChannelPage } from "./ChannelPage";
import { RootDivider } from "../components/RootDivider";
import { useDocumentTitle } from "../lib/useDocumentTitle";
import { useCustomFont } from "../lib/useCustomFont";
import { useChatDockStore } from "../lib/chatDockStore";
import { useIsDesktop } from "../lib/useIsDesktop";
import { recordVisit } from "../lib/visits";
import { BranchIntroOverlay } from "../components/BranchIntroOverlay";
import { isTypingTarget } from "../lib/isTypingTarget";
import { glossNodes } from "../components/GlossRef";

export function BranchPage() {
  const { slug } = useParams<{ slug: string }>();
  const navigate = useNavigate();
  const [rooms3d, setRooms3d] = useState(roomsFirst);
  const [branch, setBranch] = useState<Branch | null>(null);
  const [albums, setAlbums] = useState<BranchAlbum[]>([]);
  const play = useAudioStore((s) => s.play);
  const addToQueue = useAudioStore((s) => s.addToQueue);
  const fontFamily = useCustomFont(branch?.font);
  const isDesktop = useIsDesktop();
  const openChat = useChatDockStore((s) => s.openChat);
  const [showIntro, setShowIntro] = useState(false);
  const [pendingPlayAlbumSlug, setPendingPlayAlbumSlug] = useState<string | null>(null);

  useEffect(() => {
    if (isDesktop && branch?.channel) {
      openChat(branch.channel.slug, branch.name, branch.slug);
    }
    // Deliberately not closing on unmount - the dock is meant to persist
    // across navigation until the user closes it themselves.
  }, [isDesktop, branch?.channel, branch?.name, openChat]);

  async function queueAlbum(albumSlug: string) {
    const full = await api<{ tracks: PlayableTrackDTO[] }>(`/api/albums/${albumSlug}`);
    addToQueue(full.tracks);
  }

  async function playAlbum(albumSlug: string) {
    if (branch?.guideAsset) {
      setPendingPlayAlbumSlug(albumSlug);
      setShowIntro(true);
      return;
    }
    const full = await api<{ tracks: PlayableTrackDTO[] }>(`/api/albums/${albumSlug}`);
    if (full.tracks.length === 0) return;
    const [first, ...rest] = full.tracks;
    play(first);
    addToQueue(rest);
  }

  async function afterIntro() {
    setShowIntro(false);
    if (pendingPlayAlbumSlug) {
      const slug = pendingPlayAlbumSlug;
      setPendingPlayAlbumSlug(null);
      const full = await api<{ tracks: PlayableTrackDTO[] }>(`/api/albums/${slug}`);
      if (full.tracks.length > 0) {
        const [first, ...rest] = full.tracks;
        play(first);
        addToQueue(rest);
      }
    }
  }

  useEffect(() => {
    if (!slug) return;
    recordVisit(slug);
    api<Branch>(`/api/branches/${slug}`).then(setBranch);
    api<BranchAlbum[]>(`/api/branches/${slug}/albums`).then(setAlbums);
  }, [slug]);

  useDocumentTitle(branch?.name ?? "");
  useHeaderTheme(slug);

  const setPageChannel = useChatDockStore((s) => s.setPageChannel);
  useEffect(() => {
    if (!branch?.channel) return;
    setPageChannel({ slug: branch.channel.slug, name: branch.name, branchSlug: branch.slug });
    return () => setPageChannel(null);
  }, [branch?.channel, branch?.name, branch?.slug, setPageChannel]);

  useEffect(() => {
    if (!isDesktop) return;
    function handleKeyDown(e: KeyboardEvent) {
      if (isTypingTarget(e.target)) return;
      if (e.code === "KeyR") navigate("/soundbay");
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isDesktop, navigate]);

  if (!branch) return <p>Loading…</p>;

  const coverMinWidth = isDesktop ? "160px" : "calc(28vw / var(--page-zoom, 1))";
  const coverTextScale = isDesktop ? 1 : 0.6;
  const albumTextScale = isDesktop ? coverTextScale : coverTextScale * 2.2;

  return (
    <div className={isDesktop ? "page-column" : undefined} style={{ fontFamily, ...(isDesktop ? { maxWidth: 1000 } : { display: "flex", flexDirection: "column", marginTop: "-0.6rem", paddingBottom: branch.channel ? 200 : 0 }) }}>
      <div style={isDesktop ? {} : { flexShrink: 0 }}>
        <p style={{ marginBottom: "0.5rem" }}>
          <Link to="/soundbay">{isDesktop ? "← Soundbay (R)" : "← Soundbay"}</Link>
        </p>
        <h1>{branch.name}</h1>
        {GAME_RELEASED && <p style={{ margin: "0 0 .4rem" }}><Link to={`/branch/${branch.slug}/room`} data-testid="branch-room-link">Walk into this room (3D)</Link> · <label style={{ fontSize: "0.85rem" }}><input type="checkbox" data-testid="rooms-first" checked={rooms3d} onChange={(e) => { setRoomsFirst(e.target.checked); setRooms3d(e.target.checked); }} /> Open branches as 3D rooms</label></p>}
        <FeedLink href={`/api/feed/branch/${branch.slug}`} title={`${branch.name} — new work`} />
        {branch.description && <p style={{ color: "var(--text-dim)", maxWidth: 640 }}>{glossNodes(branch.description, "branch")}</p>}
      </div>

      {!isDesktop && branch.channel && (
        <ChatSheet title={`Chat · ${branch.name}`}>
          <ChannelPage channelSlug={branch.channel.slug} parentControlsHeight />
        </ChatSheet>
      )}

      <div style={isDesktop ? {} : { flexShrink: 0 }}>
        <h2 style={{ fontSize: "1.1rem", color: "var(--accent-audio)" }}>Music</h2>
        {albums.length === 0 ? (
          <p style={{ color: "var(--text-dim)" }}>
            No releases yet. Full album pages (streaming/download links, collaborator cards) are a Phase 3 build -
            this shows whatever's already in the database.
          </p>
        ) : (
          <div style={{ display: "grid", gridTemplateColumns: `repeat(auto-fill, minmax(${coverMinWidth}, 1fr))`, gap: isDesktop ? "1rem" : "0.5rem" }}>
            {albums.map((a) => (
              <div key={a.id}>
                <Link to={`/album/${a.slug}`} style={{ display: "block", textDecoration: "none", color: "inherit" }}>
                  <div
                    style={{
                      aspectRatio: "1",
                      background: a.coverArtUrl ? `url(${a.coverArtUrl}) center/cover` : "var(--bg-elevated)",
                      borderRadius: "var(--radius)",
                      border: "1px solid var(--border)",
                      position: "relative",
                    }}
                  >
                    {a.previewTrack && (
                      <button
                        className="btn"
                        style={{ position: "absolute", bottom: 8, right: 40, fontSize: `${coverTextScale}rem`, padding: "0.2rem 0.4rem" }}
                        title="Play album"
                        onClick={(e) => {
                          e.preventDefault();
                          void playAlbum(a.slug);
                        }}
                      >
                        ▶
                      </button>
                    )}
                    <button
                      className="btn"
                      style={{ position: "absolute", bottom: 8, right: 8, fontSize: `${coverTextScale}rem`, padding: "0.2rem 0.4rem" }}
                      title="Add whole album to queue"
                      onClick={(e) => {
                        e.preventDefault();
                        void queueAlbum(a.slug);
                      }}
                    >
                      +
                    </button>
                  </div>
                  <div style={{ fontSize: `${0.9 * albumTextScale}rem`, marginTop: "0.3rem", overflowWrap: "break-word", wordBreak: "break-word" }}>{a.title}</div>
                </Link>
                <div style={{ fontSize: `${0.8 * albumTextScale}rem`, color: "var(--text-dim)", overflowWrap: "break-word", wordBreak: "break-word" }}>{a.composer}</div>
              </div>
            ))}
          </div>
        )}

        {isDesktop && <RootDivider />}
        {isDesktop && <h2 style={{ fontSize: "1.1rem", color: "var(--accent-forum)" }}>Forum</h2>}
      </div>

      {isDesktop &&
        (!branch.channel ? (
          <p>No topic yet.</p>
        ) : (
          <p style={{ color: "var(--text-dim)", fontSize: "0.9rem" }}>This topic's chat is open in the dock → (E)</p>
        ))}
      {!isDesktop && !branch.channel && <p style={{ color: "var(--text-dim)" }}>No topic yet.</p>}

      {showIntro && branch.guideAsset && (
        <BranchIntroOverlay
          gifUrl={branch.guideAsset.gifUrl}
          voiceoverUrl={branch.voiceoverUrl ?? null}
          text={branch.voiceoverText ?? null}
          onDone={afterIntro}
        />
      )}
    </div>
  );
}
