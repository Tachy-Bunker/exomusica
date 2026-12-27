import { branchHref } from "../lib/branchLinks";
import { useClassicMode } from "../lib/classicMode";
import { PROBE_VISIBLE, useProbeStore } from "../lib/probeStore";
import { DEFAULT_COLORS, type ProbeColors } from "../lib/probeCore";
import { setSiteColors } from "../lib/siteColors";
import { writeLastPlay } from "../lib/visits";
import { applyTint, loadChoice } from "../lib/suit";
import { installJingles, syncJingles, useJingles } from "../lib/jingles";
import { DoorWipe, DOOR_WIPE_ON } from "./DoorWipe";
import { AccessTags } from "./AccessTags";
import { ProbeLayer } from "./ProbeLayer";
import { useHeaderThemeStore } from "../lib/headerTheme";
import { useEffect, useRef, useState } from "react";
import { Link, Outlet, useNavigate, useLocation } from "react-router-dom";
import { isTypingTarget } from "../lib/isTypingTarget";
import { underlineLetter } from "../lib/underlineLetter";
import { sectionOf, type Section } from "../lib/navSections";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { useCustomFont } from "../lib/useCustomFont";
import { useAmbienceStore } from "../lib/ambienceStore";
import { useProfileStore } from "../lib/profileStore";
import { useVolumeMixerStore, playLinkClickSound } from "../lib/volumeMixerStore";
import { useContentScaleStore } from "../lib/contentScaleStore";
import { paintPageZoom, usePageZoom } from "../lib/pageZoom";
import { openDonate as openSiteDonate } from "../lib/siteActions";
import { useSiteEffectsStore } from "../lib/siteEffectsStore";

/** Darkens a #rrggbb hex color by mixing it toward black by `amount`
 *  (0..1). Used to derive the "-dim" variant of the admin-configurable
 *  primary color at runtime, since .btn-primary/Live/Send/etc. all use
 *  the dim variant for background/border, not the bright color directly. */
function darkenHex(hex: string, amount: number): string {
  const m = hex.replace("#", "");
  if (m.length !== 6) return hex;
  const r = parseInt(m.slice(0, 2), 16);
  const g = parseInt(m.slice(2, 4), 16);
  const b = parseInt(m.slice(4, 6), 16);
  const mix = (c: number) => Math.round(c * (1 - amount));
  const toHex = (c: number) => c.toString(16).padStart(2, "0");
  return `#${toHex(mix(r))}${toHex(mix(g))}${toHex(mix(b))}`;
}


import { Avatar } from "./Avatar";
import { MobileAccountHook } from "./MobileAccountHook";
import { useAudioStore, isMainElement } from "../lib/audioStore";
import { announcePlaying, registerPlayer } from "../lib/mediaPlayback";
import { useEmojiStore } from "../lib/emojiStore";
import { useGlobalPlayerShortcuts } from "../lib/useGlobalPlayerShortcuts";
import { useChatDockStore } from "../lib/chatDockStore";
import { useReelLayoutStore, type ReelLayout } from "../lib/reelLayout";
import { usePresenceStore } from "../lib/presenceStore";
import { useChatPipStore } from "../lib/chatPipStore";
import { PopoutChatContent } from "./PopoutChatContent";
import { Toast } from "./Toast";
import { createPortal } from "react-dom";
import { useIsDesktop } from "../lib/useIsDesktop";
import { ChatDock } from "./ChatDock";
import { ChatBubble } from "./ChatBubble";
import { NotificationWidget } from "./NotificationWidget";
import { LogWidget } from "./LogWidget";
import { OnlineOrbs } from "./OnlineOrbs";
import { useGuestOnline } from "../lib/useGuestOnline";
import { PlayerBar } from "./PlayerBar";
import { AtlasShell } from "./AtlasShell";
import { TerminalShell } from "./TerminalShell";
import { terminalCtx } from "../lib/terminal";
import { takeArrival } from "../lib/arrive";
import { TrackPreloader } from "./TrackPreloader";
import { useSeasonShift } from "../lib/useSeasonShift";
import { isDoorReplay } from "../lib/doorReplay";
import { resumeSharedContextIfNeeded } from "../lib/oneShotSfx";
import { resumeAnalyserContextIfNeeded } from "../lib/audioAnalyser";
import { shortcutsOn } from "../lib/shortcutsPref";
import { useMonthlyListening } from "../lib/monthlyListen";
import { saveAppearance } from "../lib/appearanceCache";
import { GlossPopover } from "./GlossPopover";
import { preloadGlossary } from "../lib/glossary";

// Pages name themselves with useDocumentTitle. A section that does not gets its name here, after the page has mounted.
const SECTION_TITLES: [prefix: string, name: string][] = [["/soundbay", "Soundbay"], ["/xenolab", "XenoLab"], ["/workshop", "Workshop"], ["/telemetry", "Telemetry"], ["/wiki", "Log"]];

// The header's order: the first two sit left of the brand, the last two right of it.
const NAV_SECTIONS: { section: Section; label: string; to: string; letter: string }[] = [
  { section: "xenolab", label: "XenoLab", to: "/xenolab", letter: "x" },
  { section: "soundbay", label: "Soundbay", to: "/soundbay", letter: "b" },
  { section: "telemetry", label: "Telemetry", to: "/telemetry", letter: "m" },
  { section: "workshop", label: "Workshop", to: "/workshop", letter: "w" },
];

export function Layout() {
  const { user } = useAuth();
  useEffect(() => { useProbeStore.getState().setAllowed(PROBE_VISIBLE && !!user?.isAdmin); }, [user?.isAdmin]);
  useEffect(() => { if (user) void loadChoice(); else applyTint(null); }, [user?.id]);
  useEffect(() => { preloadGlossary(); }, []);
  useEffect(() => { if (user) void syncJingles(); }, [user?.id]); // each pickup jingle plays once per account, on any device
  const pathname = useLocation().pathname;
  useEffect(() => {
    // A timeout, so every page's own title (set in its effects during this same render) is in place first.
    const t = window.setTimeout(() => {
      if (document.title !== "Exomusica") return;
      const name = SECTION_TITLES.find(([prefix]) => pathname.startsWith(prefix))?.[1];
      if (name) document.title = `Exomusica - ${name}`;
    }, 0);
    return () => window.clearTimeout(t);
  }, [pathname]);
  useGuestOnline(!user);
  useSeasonShift();
  const loadEmojis = useEmojiStore((s) => s.load);
  useGlobalPlayerShortcuts();
  useMonthlyListening();
  const pipWindow = useChatPipStore((s) => s.pipWindow);

  const isDesktop = useIsDesktop();
  const pageZoom = usePageZoom((s) => (isDesktop ? s.desktop : s.mobile));
  useEffect(() => { paintPageZoom(pageZoom); }, [pageZoom]);
  const location = useLocation();
  useEffect(() => { installJingles(); }, []);
  useEffect(() => useAudioStore.subscribe((st, prev) => { const t = st.currentTrack; if (t && t.branchSlug && t !== prev.currentTrack) writeLastPlay({ branchSlug: t.branchSlug, title: t.albumTitle || t.title, at: Date.now() }); }), []);
  const navigate = useNavigate();
  const activeSection = sectionOf(location.pathname);

  const openDonate = openSiteDonate;

  const dockOpenChannelSlug = useChatDockStore((s) => s.openChannelSlug);
  const dockPageChannel = useChatDockStore((s) => s.pageChannel);
  const dockOpenChat = useChatDockStore((s) => s.openChat);
  const dockToggleCollapse = useChatDockStore((s) => s.toggleCollapse);
  const suppressGlobalEShortcut = useChatDockStore((s) => s.suppressGlobalEShortcut);

  useEffect(() => {
    function handleEscape(e: KeyboardEvent) {
      if (e.key !== "Escape") return;
      if (!isTypingTarget(e.target)) return;
      (e.target as HTMLElement).blur();
    }
    window.addEventListener("keydown", handleEscape);
    return () => window.removeEventListener("keydown", handleEscape);
  }, []);
  useEffect(() => {
    if (!isDesktop) return;
    function handleShortcut(e: KeyboardEvent) {
      if (!shortcutsOn()) return;
      if (isTypingTarget(e.target)) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (document.querySelector('[aria-modal="true"]')) return; // a dialog or the full-screen map is open: its keys are its own
      // These are letter shortcuts, matched to the actual character
      // produced (e.key), not the physical key position (e.code) - on
      // AZERTY and other non-QWERTY layouts, the key at the QWERTY "M"
      // position doesn't produce "m" at all, so e.code would silently
      // never fire for anyone not on QWERTY.
      switch (e.key.toLowerCase()) {
        // Only shortcuts that are shown on screen (the underlined letters) exist. The letters are chosen to stay clear of
        // everything else: W A S D E F T R move around the maps and return from a page, L and P belong to the player.
        case "c":
          navigate("/");
          break;
        case "b":
          navigate("/soundbay");
          break;
        case "x":
          navigate("/xenolab");
          break;
        case "m":
          navigate("/telemetry");
          break;
        case "g":
          navigate("/wiki");
          break;
        case "e":
          if (suppressGlobalEShortcut) break; // a page with its own E-key handling (e.g. the forum map's crosshair reveal/enter) owns this keypress instead
          if (dockPageChannel && dockOpenChannelSlug !== dockPageChannel.slug) {
            dockOpenChat(dockPageChannel.slug, dockPageChannel.name, dockPageChannel.branchSlug);
          } else if (dockOpenChannelSlug) {
            dockToggleCollapse();
          }
          break;
      }
    }
    window.addEventListener("keydown", handleShortcut);
    return () => window.removeEventListener("keydown", handleShortcut);
  }, [isDesktop, navigate, dockPageChannel, dockOpenChannelSlug, dockOpenChat, dockToggleCollapse, suppressGlobalEShortcut]);
  const dockOpen = useChatDockStore((s) => !!s.openChannelSlug);
  const dockCollapsed = useChatDockStore((s) => s.collapsed);
  const dockWidth = useChatDockStore((s) => s.width);
  // The player bar and notification widget "nudge" out of the dock's way
  // automatically - nobody has to manually rearrange anything.
  const dockOffset = isDesktop && dockOpen && !dockCollapsed ? dockWidth : 0;

  useEffect(() => {
    document.documentElement.style.setProperty("--dock-offset", `${dockOffset}px`);
  }, [dockOffset]);

  useEffect(() => {
    loadEmojis();
  }, [loadEmojis]);

  const connectPresence = usePresenceStore((s) => s.connect);
  useEffect(() => {
    if (user) connectPresence();
  }, [user, connectPresence]);

  const avatarUrl = useProfileStore((s) => s.avatarUrl);
  const refreshProfile = useProfileStore((s) => s.refresh);
  useEffect(() => {
    if (!user) return;
    refreshProfile();
    const interval = setInterval(refreshProfile, 20000);
    return () => clearInterval(interval);
  }, [user, refreshProfile]);

  const loadVolumeMixer = useVolumeMixerStore((s) => s.load);

  useEffect(() => {
    function handleLinkClick(e: MouseEvent) {
      const target = e.target as HTMLElement;
      if (!target.closest("a") || isDoorReplay()) return;
      playLinkClickSound();
    }
    document.addEventListener("click", handleLinkClick, true);
    return () => document.removeEventListener("click", handleLinkClick, true);
  }, []);
  useEffect(() => {
    if (user) loadVolumeMixer();
  }, [user, loadVolumeMixer]);

  useEffect(() => {
    if (!user) return;
    api<{ caEnabled: boolean; moireEnabled: boolean; exclusiveMediaPlayback: boolean }>("/api/account/me").then((me) => {
      useSiteEffectsStore
        .getState()
        .setEffects({ userCaEnabled: me.caEnabled, userMoireEnabled: me.moireEnabled, exclusiveMediaPlayback: me.exclusiveMediaPlayback });
    });
  }, [user]);

  // "Only one audio/video plays at a time": every player on the site reports when it starts (see lib/mediaPlayback.ts). The music
  // player and native media elements are covered here; clips and players inside frames report from their own code.
  useEffect(() => {
    function handleMediaPlay(e: Event) {
      const target = e.target as Element;
      announcePlaying(isMainElement(target) ? "main" : "native", target);
    }
    // 'play' doesn't bubble on media elements, but capture phase at the
    // document level still sees it fire on the way down.
    document.addEventListener("play", handleMediaPlay, true);
    // The music player is paused by a cue here too (it may not be a native element of the page), and it announces itself when it starts.
    const unregisterMain = registerPlayer("main", () => { const m = useAudioStore.getState(); if (m.isPlaying) m.toggle(); });
    const unsubscribeMain = useAudioStore.subscribe((s, prev) => { if (s.isPlaying && !prev.isPlaying) announcePlaying("main"); });
    return () => { document.removeEventListener("play", handleMediaPlay, true); unregisterMain(); unsubscribeMain(); };
  }, []);

  useEffect(() => {
    function resumeOnce() {
      resumeSharedContextIfNeeded();
      resumeAnalyserContextIfNeeded();
      window.removeEventListener("pointerdown", resumeOnce);
      window.removeEventListener("keydown", resumeOnce);
    }
    window.addEventListener("pointerdown", resumeOnce);
    window.addEventListener("keydown", resumeOnce);
    return () => {
      window.removeEventListener("pointerdown", resumeOnce);
      window.removeEventListener("keydown", resumeOnce);
    };
  }, []);

  const [siteFont, setSiteFont] = useState<{ familyName: string; fileUrl: string; format: string } | null>(null);
  const navRef = useRef<HTMLElement>(null);
  const mainRef = useRef<HTMLElement>(null);
  useEffect(() => { // a jump from the margins / terminal / faceplate: the new page slides in from the side it was reached from
    const edge = takeArrival();
    const el = mainRef.current;
    if (!edge || !el) return;
    el.dataset.arrive = edge;
    const id = window.setTimeout(() => { delete el.dataset.arrive; }, 380);
    return () => window.clearTimeout(id);
  }, [location.pathname, location.search]);
  useEffect(() => { // --nav-height is everything pinned above the page: the header and the faceplate under it
    const header = navRef.current;
    if (!header) return;
    const faceplate = document.querySelector<HTMLElement>(".faceplate");
    const apply = () => document.documentElement.style.setProperty("--nav-height", `${header.getBoundingClientRect().height + (faceplate?.getBoundingClientRect().height ?? 0)}px`);
    const observer = new ResizeObserver(apply);
    observer.observe(header);
    if (faceplate) observer.observe(faceplate);
    apply();
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    api<{
      defaultFont: typeof siteFont;
      ambienceUrl: string | null;
      textColorPrimary: string | null;
      textColorSecondary: string | null;
      chatTitleColor: string | null;
      accentPrimaryColor: string | null;
      visorColor?: string | null;
      probeColors?: Partial<ProbeColors> | null;
      jingleUrls?: unknown;
      visorMineColor?: string | null;
      contentTextScaleDesktop: number;
      contentTextScaleMobile: number;
      caInitial: number;
      chatOpenSfxUrl: string | null;
      chatHudRevealRate: number;
      chatHudSfxUrl: string | null;
      chatSplashMessages: string[] | null;
      linkClickSfxUrl: string | null;
      caBurst: number;
      moireImageUrl: string | null;
      moireOpacity: number;
      moireSize: number;
      moireOffsetMin: number;
      moireOffsetMax: number;
      moireOffsetSpeed: number;
      moireWaveform: "sine" | "triangle";
      moireRotationSpeed: number;
      faviconUrl: string | null;
      usernameColor: string | null;
      playHighlightColor?: string | null;
      bubbleChannel?: { slug: string; name: string } | null;
      reelLayout?: ReelLayout | null;
    }>("/api/site-settings").then((s) => {
      useChatDockStore.getState().setDefaultRoom(s.bubbleChannel ?? null);
      useReelLayoutStore.getState().setLayout(s.reelLayout ?? null);
      setSiteFont(s.defaultFont);
      useAmbienceStore.getState().setUrl(s.ambienceUrl);
      if (s.faviconUrl) {
        let link = document.querySelector<HTMLLinkElement>("link[rel~='icon']");
        if (!link) {
          link = document.createElement("link");
          link.rel = "icon";
          document.head.appendChild(link);
        }
        link.href = s.faviconUrl;
      }
      const root = document.documentElement.style;
      const hex = (v: string | null | undefined) => (v && /^#[0-9a-fA-F]{6}$/.test(v) ? v : null);
      const siteVars = {
        "--text": hex(s.textColorPrimary),
        "--text-dim": hex(s.textColorSecondary),
        "--chat-title-color": hex(s.chatTitleColor),
        "--username-color": hex(s.usernameColor),
        "--accent-forum": hex(s.accentPrimaryColor),
        "--accent-forum-dim": s.accentPrimaryColor ? darkenHex(s.accentPrimaryColor, 0.45) : null,
        "--visor": hex(s.visorColor),
        "--visor-mine": hex(s.visorMineColor),
      };
      setSiteColors(siteVars);
      saveAppearance({ ...siteVars, "--content-scale-desktop": String(s.contentTextScaleDesktop), "--content-scale-mobile": String(s.contentTextScaleMobile) }, s.defaultFont);
      useSiteEffectsStore.getState().setEffects({ playHighlightColor: s.playHighlightColor === "off" ? null : (s.playHighlightColor ?? "#8fd8ff") });
      setProbeColors({ ...DEFAULT_COLORS, ...(s.probeColors ?? {}) });
      useJingles.getState().setUrls(s.jingleUrls);
      // The site's own text size (the Log, the chat toolbar). The viewer's zoom is applied to the whole page on top of it.
      root.setProperty("--content-scale-desktop", String(s.contentTextScaleDesktop));
      root.setProperty("--content-scale-mobile", String(s.contentTextScaleMobile));
      useContentScaleStore.getState().setScale(s.contentTextScaleDesktop, s.contentTextScaleMobile);
      useSiteEffectsStore.getState().setEffects({
        caInitial: s.caInitial,
        chatOpenSfxUrl: s.chatOpenSfxUrl,
        chatHudRevealRate: s.chatHudRevealRate,
        chatHudSfxUrl: s.chatHudSfxUrl,
        chatSplashMessages: s.chatSplashMessages ?? [],
        linkClickSfxUrl: s.linkClickSfxUrl,
        caBurst: s.caBurst,
        moireImageUrl: s.moireImageUrl,
        moireOpacity: s.moireOpacity,
        moireSize: s.moireSize,
        moireOffsetMin: s.moireOffsetMin,
        moireOffsetMax: s.moireOffsetMax,
        moireOffsetSpeed: s.moireOffsetSpeed,
        moireWaveform: s.moireWaveform,
        moireRotationSpeed: s.moireRotationSpeed,
      });
    }).finally(() => document.documentElement.removeAttribute("data-appearance"));
  }, []);
  useCustomFont(siteFont); // still needed for its @font-face injection side effect

  const headerTheme = useHeaderThemeStore((s) => s.theme);
  const [probeColors, setProbeColors] = useState<ProbeColors>(DEFAULT_COLORS);
  const classic = useClassicMode((s) => s.classic);
  const probeOn = useProbeStore((s) => s.on);
  const currentTrack = useAudioStore((s) => s.currentTrack);
  const setAmbienceHasMainTrack = useAmbienceStore((s) => s.setHasMainTrack);
  useEffect(() => {
    setAmbienceHasMainTrack(!!currentTrack);
  }, [currentTrack, setAmbienceHasMainTrack]);
  useEffect(() => {
    // Deliberately using siteFont.familyName directly here, not
    // siteFontFamily below - that value's own fallback chain ends in
    // var(--font-body), which is exactly the property being set. Assigning
    // that in would make --font-body reference itself: an invalid CSS
    // custom property that silently falls back to the browser default
    // instead of the chosen font.
    if (siteFont) {
      document.documentElement.style.setProperty("--font-body", `"${siteFont.familyName}"`);
      document.documentElement.style.setProperty("--font-display", `"${siteFont.familyName}"`);
    } else {
      document.documentElement.style.removeProperty("--font-body");
      document.documentElement.style.removeProperty("--font-display");
    }
  }, [siteFont]);

  // Inside a room's terminal the window is a page of the site and nothing else: no header, no menus, no way out but the links the terminal allows.
  const termCtx = window.top !== window.self ? terminalCtx(window.name) : null;
  if (termCtx) return <TerminalShell ctx={termCtx} />;

  return (
    <div
      className="app-shell"
      style={{ "--dock-offset": `${dockOffset}px` } as React.CSSProperties}
    >
      <header className={`top-nav${headerTheme ? " themed" : ""}`} ref={navRef} style={headerTheme ? ({ "--hdr": headerTheme.color } as React.CSSProperties) : undefined} data-testid="top-nav">
        <div className="nav-side nav-left">
          {isDesktop && <OnlineOrbs />}
          <nav className="nav-pair" aria-label="Primary">
            {NAV_SECTIONS.slice(0, 2).map((n) => (
              <Link key={n.section} to={n.to} className="nav-link" aria-current={activeSection === n.section ? "page" : undefined}>
                {isDesktop ? underlineLetter(n.label, n.letter) : n.label}
              </Link>
            ))}
          </nav>
        </div>
        {headerTheme && <Link to={branchHref(headerTheme.slug)} className="hdr-branch" data-testid="hdr-branch" title={`You're in ${headerTheme.name}`}>{headerTheme.name}</Link>}
        <Link to="/" className="brand" aria-current={location.pathname === "/" ? "page" : undefined}>
          {isDesktop ? <>⩽ {underlineLetter("EXOMUSICA", "c")} ⪖</> : "⩽EXOMUSICA⪖"}
        </Link>
        <div className="nav-side nav-right">
          <nav className="nav-pair" aria-label="Secondary">
            {NAV_SECTIONS.slice(2).map((n) => (
              <Link key={n.section} to={n.to} className="nav-link" aria-current={activeSection === n.section ? "page" : undefined}>
                {isDesktop ? underlineLetter(n.label, n.letter) : n.label}
              </Link>
            ))}
          </nav>
          <div className="nav-tools">
            {/* Jam and Radio are hidden from the header for now (their pages still work at /jam and /radio). */}
            {isDesktop ? (
              user ? (
                <>
                  {user.isAdmin && (
                    <Link to="/admin" className="nav-admin" title="Admin" aria-label="Admin">
                      <span className="nav-admin-label">Admin</span>
                      <span className="nav-admin-icon" aria-hidden="true">⚙</span>
                    </Link>
                  )}
                  <NotificationWidget inline offsetRight={dockOffset} />
                  <Link to="/account" title={user.username}>
                    <Avatar url={avatarUrl} />
                  </Link>
                  <button className="btn nav-donate" onClick={() => openDonate("Header")} title="Donate">
                    💛<span className="nav-donate-label"> Donate</span>
                  </button>
                </>
              ) : (
                <>
                  <NotificationWidget inline offsetRight={dockOffset} />
                  <Link to="/login">Log in</Link>
                  <button className="btn nav-donate" onClick={() => openDonate("Header")} title="Donate">
                    💛<span className="nav-donate-label"> Donate</span>
                  </button>
                </>
              )
            ) : user ? (
              <>
                <NotificationWidget inline />
                <MobileAccountHook loggedIn avatarUrl={avatarUrl} username={user.username} isAdmin={user.isAdmin} />
              </>
            ) : (
              <>
                <NotificationWidget inline />
                <MobileAccountHook loggedIn={false} />
              </>
            )}
          </div>
        </div>
      </header>

      <AtlasShell />

      <main className="main-content" ref={mainRef} style={{ marginRight: dockOffset }}>
        <Outlet />
        {DOOR_WIPE_ON && <DoorWipe />}
        <AccessTags />
        <ProbeLayer colors={probeColors} />
      </main>

      <PlayerBar />
      <TrackPreloader />
      <ChatDock />
      <ChatBubble />
      <LogWidget />
      <GlossPopover />
      {(isDesktop || location.pathname === "/" || location.pathname.startsWith("/playlist/") || location.pathname.startsWith("/discussion")) && (
        <div className="crt-overlay" />
      )}
      <Toast />
      {pipWindow && createPortal(<PopoutChatContent />, pipWindow.document.body)}
    </div>
  );
}
