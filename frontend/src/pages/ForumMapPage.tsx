import { PIN_GLYPH, PIN_LABEL, pinsFor, type PinKind } from "../lib/pins";
import { useAuth } from "../lib/auth";
import { useWasdKeys } from "../lib/useWasd";
import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "../lib/api";
import { renderMessageContent } from "../lib/formatMessage";
import { useIsDesktop } from "../lib/useIsDesktop";
import { useChatDockStore } from "../lib/chatDockStore";
import { isTypingTarget } from "../lib/isTypingTarget";
import { getRMS } from "../lib/audioAnalyser";
import { useMentionResolutionStore } from "../lib/mentionResolutionStore";

interface MapNode {
  id: number;
  type: "TOPIC" | "ACTIVE_BRANCHES" | "GROWING_SEEDS" | "PLAYLIST" | "SAMPLE_BANK_ITEM" | "CHALLENGE" | "STUDY";
  parentId: number | null;
  x: number;
  y: number;
  color: string | null;
  size: number | null;
  hidden: boolean;
  channel: { slug: string; name: string; contentMarkdown: string | null } | null;
  playlist: { slug: string; title: string; owner: { username: string } } | null;
  sampleBankItem: { id: number; title: string; owner: { username: string } } | null;
  challenge: { id: number; title: string } | null;
  study: { slug: string; title: string; status: "IN_PROGRESS" | "COMPLETE" } | null;
  speakerCount: number;
}

interface PreviewMessage {
  id: number;
  authorUsername: string;
  contentRaw: string;
}

// Site's own accent colors, not arbitrary ones - forum's established
// identity is the accretion-disk orange-red, audio's is the pulsar blue.
function nodeLabel(n: MapNode): string {
  if (n.type === "PLAYLIST") return n.playlist?.title ?? "";
  if (n.type === "SAMPLE_BANK_ITEM") return n.sampleBankItem?.title ?? "";
  if (n.type === "CHALLENGE") return n.challenge?.title ?? "";
  if (n.type === "STUDY") return n.study?.title ?? "";
  return n.channel?.name ?? "";
}

const NODE_STYLE: Record<MapNode["type"], { radius: number; color: string }> = {
  TOPIC: { radius: 14, color: "#e2703f" },
  ACTIVE_BRANCHES: { radius: 19, color: "#f0a06a" },
  GROWING_SEEDS: { radius: 19, color: "#4fa8e0" },
  PLAYLIST: { radius: 16, color: "#8a6fd8" },
  SAMPLE_BANK_ITEM: { radius: 14, color: "#5fbf8f" },
  CHALLENGE: { radius: 16, color: "#d4b13f" },
  STUDY: { radius: 16, color: "#4fd4c4" },
};

// Matches the spacemap's own camera feel exactly, just adapted to
// screen-pixel-equivalent units (converted to SVG units per frame via
// pxToSvgUnits) so speed stays consistent regardless of zoom level -
// the admin's configured multiplier applies on top of this baseline.
const CAMERA_ACCEL = 900;
const CAMERA_FRICTION = 5;
const CAMERA_MAX_SPEED = 450;
const CROSSHAIR_LOOKAHEAD = 0.16;
const CROSSHAIR_MAX_OFFSET = 65;
const CROSSHAIR_CATCHUP_RATE = 2.2;
const LOCK_RADIUS_PX = 60;

function seededRand(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 9301 + 49297) % 233280;
    return s / 233280;
  };
}
// Fireflies roaming around a node - count is driven by that channel's
// actual unique-speaker history (see speakerCount from /api/forum-map),
// not a fixed random range like the old dendrites. Ring-based placement
// guarantees no two fireflies ever overlap: each ring holds only as many
// as fit with real spacing between them, and rings themselves are spaced
// far enough apart radially that adjacent rings can't collide either.
function fireflies(nodeId: number, baseRadius: number, count: number) {
  const rand = seededRand(nodeId * 7919);
  const capped = Math.min(count, 24); // sane upper bound so one very active channel doesn't render hundreds of fireflies
  const result: { orbitRadius: number; startAngle: number; direction: 1 | -1; duration: number; size: number; twinkleDelay: number }[] = [];
  let ring = 0;
  let placed = 0;
  while (placed < capped) {
    const ringRadius = baseRadius + 22 + ring * 16;
    const circumference = 2 * Math.PI * ringRadius;
    const minGap = 14; // minimum arc distance between fireflies on the same ring
    const ringCapacity = Math.max(1, Math.floor(circumference / minGap));
    const onThisRing = Math.min(ringCapacity, capped - placed);
    const angleOffset = rand() * Math.PI * 2;
    for (let i = 0; i < onThisRing; i++) {
      const startAngle = angleOffset + (i / onThisRing) * Math.PI * 2 + (rand() - 0.5) * 0.15;
      result.push({
        orbitRadius: ringRadius,
        startAngle,
        direction: rand() > 0.5 ? 1 : -1,
        duration: 14 + rand() * 18, // 14-32s per full orbit - slow, ambient drift
        size: 1.4 + rand() * 1.3,
        twinkleDelay: rand() * 4,
      });
    }
    placed += onThisRing;
    ring++;
  }
  return result;
}

function dist(a: { x: number; y: number }, b: { x: number; y: number }) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

/** `embedded`: fill the window it is placed in (the Conversations page's Map view) instead of the whole screen. */
export function ForumMapPage({ embedded = false, onViewAsList }: { embedded?: boolean; onViewAsList?: () => void } = {}) {
  const [nodes, setNodes] = useState<MapNode[]>([]);
  const { user: me } = useAuth();
  const [pins, setPins] = useState<Map<string, Set<PinKind>>>(() => new Map());
  // Pins: drafts and the last-listened branch come from this browser, waiting replies from the member's unread notifications.
  useEffect(() => {
    if (!me) { setPins(new Map()); return; }
    let live = true;
    api<{ channelSlug: string | null; eventKey: string; read: boolean }[]>("/api/notifications").then((r) => live && setPins(pinsFor((Array.isArray(r) ? r : []).filter((n) => !n.read)))).catch(() => live && setPins(pinsFor([])));
    return () => { live = false; };
  }, [me?.id]);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const [navSpeed, setNavSpeed] = useState(1);
  const [fireflySize, setFireflySize] = useState(1);
  const [fireflySpeed, setFireflySpeed] = useState(1);
  const [activeNodeId, setActiveNodeId] = useState<number | null>(null);
  const [preview, setPreview] = useState<PreviewMessage[]>([]);
  const mentionCache = useMentionResolutionStore((s) => s.cache);
  const resolveMentions = useMentionResolutionStore((s) => s.resolve);
  const containerRef = useRef<HTMLDivElement>(null);
  const reticleRef = useRef<HTMLDivElement>(null);
  const dragState = useRef<{ startClientX: number; startClientY: number; panX: number; panY: number; moved: boolean; startNodeId: number | null } | null>(null);
  const pinchState = useRef<{ startDist: number; startZoom: number } | null>(null);
  const isDesktop = useIsDesktop();
  const navigate = useNavigate();
  const openChat = useChatDockStore((s) => s.openChat);
  const setSuppressGlobalEShortcut = useChatDockStore((s) => s.setSuppressGlobalEShortcut);
  const keysRef = useRef<Set<string>>(new Set());
  const cameraVelRef = useRef({ vx: 0, vy: 0 });
  const crosshairOffsetRef = useRef({ x: 0, y: 0 });
  const panRef = useRef(pan);
  panRef.current = pan;
  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;
  const navSpeedRef = useRef(navSpeed);
  navSpeedRef.current = navSpeed;
  const [lockedNodeId, setLockedNodeId] = useState<number | null>(null);
  const lockedNodeIdRef = useRef<number | null>(null);
  const [revealedIds, setRevealedIds] = useState<Set<number>>(new Set());
  const nodesRef = useRef<MapNode[]>([]);
  nodesRef.current = nodes;
  const lockableIdsRef = useRef<Set<number>>(new Set());

  useWasdKeys();
  useEffect(() => {
    api<MapNode[]>("/api/forum-map").then(setNodes);
    api<{ forumMapInitialX: number; forumMapInitialY: number; forumMapInitialZoom: number; forumMapNavSpeed: number; forumMapFireflySize: number; forumMapFireflySpeed: number }>("/api/site-settings").then((s) => {
      setPan({ x: s.forumMapInitialX ?? 0, y: s.forumMapInitialY ?? 0 });
      setZoom(s.forumMapInitialZoom ?? 1);
      setNavSpeed(s.forumMapNavSpeed ?? 1);
      setFireflySize(s.forumMapFireflySize ?? 1);
      setFireflySpeed(s.forumMapFireflySpeed ?? 1);
    });
  }, []);

  const { visibleIds, handleIds } = useMemo(() => {
    const byId = new Map(nodes.map((n) => [n.id, n]));
    const visible = new Set<number>();
    const handles = new Set<number>();
    function isVisible(n: MapNode): boolean {
      if (!n.hidden) {
        const parent = n.parentId !== null ? byId.get(n.parentId) : null;
        return !parent || isVisible(parent);
      }
      return revealedIds.has(n.id);
    }
    for (const n of nodes) {
      if (isVisible(n)) {
        visible.add(n.id);
      } else if (n.hidden) {
        // A handle is the topmost hidden node in its cluster whose parent
        // IS visible - that's the single point of entry into that cluster.
        const parent = n.parentId !== null ? byId.get(n.parentId) : null;
        if (!parent || isVisible(parent)) handles.add(n.id);
      }
    }
    return { visibleIds: visible, handleIds: handles };
  }, [nodes, revealedIds]);

  // Excludes handle nodes - a handle isn't revealed yet, so it should
  // never trigger the preview fetch/popup, only the crosshair's hint.
  const activeNode = useMemo(() => {
    const n = nodes.find((n) => n.id === activeNodeId) ?? null;
    return n && handleIds.has(n.id) ? null : n;
  }, [nodes, activeNodeId, handleIds]);

  useEffect(() => {
    lockableIdsRef.current = new Set([...visibleIds, ...handleIds]);
  }, [visibleIds, handleIds]);

  function revealCluster(rootId: number) {
    setRevealedIds((prev) => {
      const next = new Set(prev);
      const byId = new Map(nodesRef.current.map((n) => [n.id, n]));
      // Reveal the whole ensemble at once - the handle's node plus every
      // descendant beneath it, not just the single node clicked.
      const stack = [rootId];
      while (stack.length) {
        const id = stack.pop()!;
        next.add(id);
        for (const n of nodesRef.current) if (n.parentId === id) stack.push(n.id);
      }
      return next;
    });
  }

  useEffect(() => {
    if (!activeNode?.channel) {
      setPreview([]);
      return;
    }
    api<PreviewMessage[]>(`/api/channels/${activeNode.channel.slug}/messages?limit=4`).then((msgs) => {
      setPreview(msgs);
      const ids = msgs.flatMap((m) => [...m.contentRaw.matchAll(/<@(\d+)>/g)].map((match) => match[1]));
      if (ids.length > 0) resolveMentions(ids);
    });
  }, [activeNode, resolveMentions]);

  const previewScrollRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = previewScrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [preview]);

  function goToNode(n: MapNode) {
    if (n.type === "PLAYLIST" && n.playlist) {
      navigate(`/playlist/${n.playlist.slug}`);
      return;
    }
    if (n.type === "SAMPLE_BANK_ITEM") {
      navigate(`/xenolab?tab=resources`);
      return;
    }
    if (n.type === "CHALLENGE") {
      navigate(`/xenolab?tab=open`);
      return;
    }
    if (n.type === "STUDY" && n.study) {
      navigate(`/study/${n.study.slug}`);
      return;
    }
    if (!n.channel) return;
    if (isDesktop && !n.channel.contentMarkdown) {
      openChat(n.channel.slug, n.channel.name);
      return;
    }
    navigate(`/topic/${n.channel.slug}`);
  }

  function onNodeInteract(n: MapNode) {
    if (handleIds.has(n.id)) {
      revealCluster(n.id);
      return;
    }
    // The new node types (playlist/sample/challenge) have no chat preview
    // to show, so both desktop and mobile just navigate straight there.
    if (isDesktop || n.type === "PLAYLIST" || n.type === "SAMPLE_BANK_ITEM" || n.type === "CHALLENGE" || n.type === "STUDY") {
      goToNode(n);
      return;
    }
    setActiveNodeId((id) => (id === n.id ? null : n.id));
  }
  useEffect(() => {
    setSuppressGlobalEShortcut(true);
    return () => setSuppressGlobalEShortcut(false);
  }, [setSuppressGlobalEShortcut]);

  const onNodeInteractRef = useRef(onNodeInteract);
  onNodeInteractRef.current = onNodeInteract;

  // --- WASD + crosshair lock-on (desktop) / joystick (mobile) -----------
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (isTypingTarget(e.target)) return;
      if (["KeyW", "KeyA", "KeyS", "KeyD"].includes(e.code)) keysRef.current.add(e.code);
      if (e.code === "KeyE") {
        const n = nodesRef.current.find((n) => n.id === lockedNodeIdRef.current);
        if (n) onNodeInteractRef.current(n);
      }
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    let lastTime = performance.now();
    let frameId: number;

    function frame(now: number) {
      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;

      const keys = keysRef.current;
      let ax = 0;
      let ay = 0;
      if (keys.has("KeyA")) ax += CAMERA_ACCEL;
      if (keys.has("KeyD")) ax -= CAMERA_ACCEL;
      if (keys.has("KeyW")) ay += CAMERA_ACCEL;
      if (keys.has("KeyS")) ay -= CAMERA_ACCEL;
      ax *= navSpeedRef.current;
      ay *= navSpeedRef.current;

      const cam = cameraVelRef.current;
      if (!dragState.current) {
        cam.vx += ax * dt;
        cam.vy += ay * dt;
        cam.vx *= 1 - Math.min(CAMERA_FRICTION * dt, 1);
        cam.vy *= 1 - Math.min(CAMERA_FRICTION * dt, 1);
        const speed = Math.hypot(cam.vx, cam.vy);
        const maxSpeed = CAMERA_MAX_SPEED * navSpeedRef.current;
        if (speed > maxSpeed) {
          cam.vx = (cam.vx / speed) * maxSpeed;
          cam.vy = (cam.vy / speed) * maxSpeed;
        }
        if (Math.abs(cam.vx) > 0.05 || Math.abs(cam.vy) > 0.05) {
          const el = containerRef.current;
          const vbSize = 1600 / zoomRef.current;
          const pxToUnit = el ? vbSize / el.clientWidth : 1;
          const p = panRef.current;
          const next = { x: p.x + cam.vx * dt * pxToUnit, y: p.y + cam.vy * dt * pxToUnit };
          panRef.current = next;
          setPan(next);
        }
      }

      // Crosshair inertia - leads the camera's velocity, then eases back
      // to center once it settles, same feel as the spacemap reticle.
      {
        const targetX = Math.max(-CROSSHAIR_MAX_OFFSET, Math.min(CROSSHAIR_MAX_OFFSET, -cam.vx * CROSSHAIR_LOOKAHEAD));
        const targetY = Math.max(-CROSSHAIR_MAX_OFFSET, Math.min(CROSSHAIR_MAX_OFFSET, -cam.vy * CROSSHAIR_LOOKAHEAD));
        const co = crosshairOffsetRef.current;
        co.x += (targetX - co.x) * Math.min(CROSSHAIR_CATCHUP_RATE * dt, 1);
        co.y += (targetY - co.y) * Math.min(CROSSHAIR_CATCHUP_RATE * dt, 1);
        if (reticleRef.current) reticleRef.current.style.transform = `translate(-50%, -50%) translate(${co.x}px, ${co.y}px)`;
      }

      // Lock-on: nearest node to screen center, within radius, converted
      // through the same viewBox math the rest of the map uses.
      const el = containerRef.current;
      if (el) {
        const vbSize = 1600 / zoomRef.current;
        const pxPerUnit = el.clientWidth / vbSize;
        let nearest: MapNode | null = null;
        let nearestDist = LOCK_RADIUS_PX;
        for (const n of nodesRef.current) {
          if (!lockableIdsRef.current.has(n.id)) continue;
          const screenX = (n.x + panRef.current.x) * pxPerUnit;
          const screenY = (n.y + panRef.current.y) * pxPerUnit;
          const d = Math.hypot(screenX, screenY);
          if (d < nearestDist) {
            nearestDist = d;
            nearest = n;
          }
        }
        const nextLockedId = nearest?.id ?? null;
        if (nextLockedId !== lockedNodeIdRef.current) {
          lockedNodeIdRef.current = nextLockedId;
          setLockedNodeId(nextLockedId);
          if (isDesktop) setActiveNodeId(nextLockedId);
        }
      }

      frameId = requestAnimationFrame(frame);
    }
    frameId = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(frameId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isDesktop]);

  // RMS-driven pluck intensity - throttled well below animation-frame
  // rate since this only needs to feel responsive, not be perfectly
  // smooth, and updates the CSS variable directly rather than through
  // React state to avoid re-rendering the whole node tree constantly.
  useEffect(() => {
    const interval = setInterval(() => {
      const rms = getRMS(); // 0 when nothing's playing
      const intensity = 0.3 + Math.min(1, rms * 3) * 0.9; // baseline idle life, boosted while audio plays
      containerRef.current?.style.setProperty("--rms", intensity.toFixed(2));
    }, 120);
    return () => clearInterval(interval);
  }, []);

  // Screen-pixel deltas converted through the container's actual rendered
  // size against the viewBox size, not just divided by zoom - the earlier
  // version assumed the container was exactly as wide as the base viewBox,
  // which is essentially never true, so panning felt broken/unresponsive.
  function pxToSvgUnits(px: number) {
    const el = containerRef.current;
    if (!el) return px;
    const vbSize = 1600 / zoom;
    return (px / el.clientWidth) * vbSize;
  }

  function onPointerDown(e: React.PointerEvent) {
    if (e.pointerType === "touch") return; // touch handled separately, for pinch support
    if ((e.target as HTMLElement).closest?.("button, a")) return; // let clicks on controls behave normally, uninterfered with
    e.currentTarget.setPointerCapture?.(e.pointerId);
    const nodeEl = (e.target as HTMLElement).closest?.("[data-node-id]");
    const startNodeId = nodeEl ? Number(nodeEl.getAttribute("data-node-id")) : null;
    dragState.current = { startClientX: e.clientX, startClientY: e.clientY, panX: pan.x, panY: pan.y, moved: false, startNodeId };
  }
  function onPointerMove(e: React.PointerEvent) {
    if (!dragState.current) return;
    const rawDx = e.clientX - dragState.current.startClientX;
    const rawDy = e.clientY - dragState.current.startClientY;
    if (Math.abs(rawDx) + Math.abs(rawDy) > 4) dragState.current.moved = true;
    setPan({ x: dragState.current.panX + pxToSvgUnits(rawDx), y: dragState.current.panY + pxToSvgUnits(rawDy) });
  }
  // Clicks are detected here, on pointerup, rather than relying on the
  // browser's native "click" event - setPointerCapture on the container
  // (needed so a fast drag can't slip outside the element mid-gesture)
  // retargets pointerup to the container too, which can prevent a
  // separately-synthesized click from ever reaching the node that was
  // actually pressed. Tracking which node (if any) the gesture started on
  // ourselves sidesteps that entirely.
  function onPointerUp() {
    const drag = dragState.current;
    dragState.current = null;
    if (!drag || drag.moved || drag.startNodeId === null) return;
    const n = nodesRef.current.find((n) => n.id === drag.startNodeId);
    if (n) onNodeInteract(n);
  }

  // Touch: one finger pans, two fingers pinch-zoom (and pan together).
  function onTouchStart(e: React.TouchEvent) {
    if (e.touches.length === 1) {
      const t = e.touches[0];
      const nodeEl = (e.target as HTMLElement).closest?.("[data-node-id]");
      const startNodeId = nodeEl ? Number(nodeEl.getAttribute("data-node-id")) : null;
      dragState.current = { startClientX: t.clientX, startClientY: t.clientY, panX: pan.x, panY: pan.y, moved: false, startNodeId };
    } else if (e.touches.length === 2) {
      dragState.current = null;
      const [a, b] = [e.touches[0], e.touches[1]];
      pinchState.current = { startDist: dist({ x: a.clientX, y: a.clientY }, { x: b.clientX, y: b.clientY }), startZoom: zoom };
    }
  }
  function onTouchMove(e: React.TouchEvent) {
    if (e.touches.length === 2 && pinchState.current) {
      e.preventDefault();
      const [a, b] = [e.touches[0], e.touches[1]];
      const d = dist({ x: a.clientX, y: a.clientY }, { x: b.clientX, y: b.clientY });
      const ratio = d / pinchState.current.startDist;
      setZoom(Math.min(2.5, Math.max(0.4, pinchState.current.startZoom * ratio)));
      return;
    }
    if (e.touches.length === 1 && dragState.current) {
      const t = e.touches[0];
      const rawDx = t.clientX - dragState.current.startClientX;
      const rawDy = t.clientY - dragState.current.startClientY;
      if (Math.abs(rawDx) + Math.abs(rawDy) > 4) dragState.current.moved = true;
      setPan({ x: dragState.current.panX + pxToSvgUnits(rawDx), y: dragState.current.panY + pxToSvgUnits(rawDy) });
    }
  }
  function onTouchEnd() {
    const drag = dragState.current;
    dragState.current = null;
    pinchState.current = null;
    if (!drag || drag.moved || drag.startNodeId === null) return;
    const n = nodesRef.current.find((n) => n.id === drag.startNodeId);
    if (n) onNodeInteract(n);
  }

  const byId = new Map(nodes.map((n) => [n.id, n]));
  const vbSize = 1600 / zoom;

  return (
    <div
      ref={containerRef}
      style={{
        position: "relative",
        height: embedded ? "100%" : "calc(calc(100dvh / var(--page-zoom, 1)) - var(--nav-height, 3.6rem) - 3rem - var(--player-height, 0px))",
        background: "radial-gradient(ellipse at center, var(--bg-elevated) 0%, var(--bg-inset) 70%)",
        overflow: "hidden",
        borderRadius: "var(--radius)",
        border: "1px solid var(--border)",
        cursor: dragState.current ? "grabbing" : "grab",
        touchAction: "none",
        userSelect: "none",
        WebkitUserSelect: "none",
      }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerLeave={onPointerUp}
      onTouchStart={onTouchStart}
      onTouchMove={onTouchMove}
      onTouchEnd={onTouchEnd}
      onWheel={(e) => setZoom((z) => Math.min(2.5, Math.max(0.4, z - e.deltaY * 0.001)))}
    >
      <style>{`
        @keyframes forumMapTwinkle {
          0%, 100% { opacity: 0.4; }
          50% { opacity: 1; }
        }
        @keyframes forumMapPulse {
          0%, 100% { r: var(--pulse-r-min); }
          50% { r: var(--pulse-r-max); }
        }
        @keyframes forumMapCrackle {
          0%, 100% { opacity: 0.55; }
          50% { opacity: 0.9; }
        }
        @keyframes forumMapHandleSpinReverse {
          from { transform: rotate(0deg); }
          to { transform: rotate(-360deg); }
        }
        @keyframes forumMapHandleSpin {
          from { transform: rotate(0deg); }
          to { transform: rotate(360deg); }
        }
        @keyframes forumMapReveal {
          from { opacity: 0; transform: scale(0.4); }
          to { opacity: 1; transform: scale(1); }
        }
      `}</style>

      <button className="btn" style={{ position: "absolute", top: 12, left: 12, zIndex: 5 }} onClick={() => (onViewAsList ? onViewAsList() : navigate("/discussion"))}>
        View as list
      </button>

      {isDesktop && (
        <div style={{ position: "absolute", top: 12, left: "50%", transform: "translateX(-50%)", zIndex: 5, display: "flex", gap: "0.3rem" }}>
          <button className="btn" style={{ padding: "0.2rem 0.7rem" }} onClick={() => setZoom((z) => Math.min(2.5, z + 0.15))} title="Zoom in">
            +
          </button>
          <button className="btn" style={{ padding: "0.2rem 0.7rem" }} onClick={() => setZoom((z) => Math.max(0.4, z - 0.15))} title="Zoom out">
            −
          </button>
        </div>
      )}

      <div style={{ position: "absolute", top: 12, right: 12, zIndex: 5, display: "flex", gap: "1rem", fontSize: "0.75rem", color: "var(--text-dim)" }}>
        <span><span style={{ display: "inline-block", width: 10, height: 10, borderRadius: "50%", background: NODE_STYLE.TOPIC.color, marginRight: 4 }} />Topic</span>
        <span><span style={{ display: "inline-block", width: 10, height: 10, borderRadius: "50%", background: NODE_STYLE.ACTIVE_BRANCHES.color, marginRight: 4 }} />Active Branch</span>
        <span><span style={{ display: "inline-block", width: 10, height: 10, borderRadius: "50%", background: NODE_STYLE.GROWING_SEEDS.color, marginRight: 4 }} />Growing Seed</span>
      </div>

      {isDesktop && (
        <div className="space-reticle" ref={reticleRef}>
          <div
            className="space-reticle-ring"
            style={{ background: lockedNodeId !== null ? "conic-gradient(var(--accent-forum) 360deg, transparent 0deg)" : undefined }}
          />
          <div className="space-reticle-cross" />
        </div>
      )}
      {isDesktop && (
        <div style={{ position: "absolute", bottom: 16, left: "50%", transform: "translateX(-50%)", zIndex: 5, fontSize: lockedNodeId !== null ? "0.85rem" : "0.75rem", color: lockedNodeId !== null ? "var(--text)" : "var(--text-dim)", textAlign: "center" }}>
          {lockedNodeId !== null ? (
            <>
              Press <strong style={{ color: "var(--accent-forum)" }}>E</strong> to {handleIds.has(lockedNodeId) ? "reveal" : "enter"}
            </>
          ) : (
            "WASD to navigate"
          )}
        </div>
      )}

      <svg
        viewBox={`${-vbSize / 2 - pan.x} ${-vbSize / 2 - pan.y} ${vbSize} ${vbSize}`}
        style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }}
      >
        <defs>
          <filter id="forum-map-glow" x="-100%" y="-100%" width="300%" height="300%">
            <feGaussianBlur stdDeviation="6" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
          <radialGradient id="firefly-glow-gradient">
            <stop offset="0%" stopColor="#ffffff" stopOpacity="1" />
            <stop offset="60%" stopColor="#ffffff" stopOpacity="0.6" />
            <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
          </radialGradient>
          <ellipse id="firefly-glow" rx="4" ry="4" fill="url(#firefly-glow-gradient)" />
        </defs>

        {/* Thick, jagged synapse-like connections between nodes - Phazon
            crack aesthetic rather than a smooth clean curve. */}
        {nodes
          .filter((n) => n.parentId !== null && (visibleIds.has(n.id) || handleIds.has(n.id)))
          .map((n) => {
            const parent = byId.get(n.parentId!);
            if (!parent) return null;
            const midX = (parent.x + n.x) / 2 + (n.id % 7) - 3;
            const midY = (parent.y + n.y) / 2 - 30 + (n.id % 5) - 2;
            return (
              <g key={`edge-${n.id}`}>
                <path
                  d={`M ${parent.x} ${parent.y} Q ${midX} ${midY} ${n.x} ${n.y}`}
                  fill="none"
                  stroke="var(--accent-forum-dim)"
                  strokeWidth={2.5}
                  opacity={0.5}
                  style={{ animation: "forumMapCrackle 3.5s ease-in-out infinite" }}
                />
                <path d={`M ${parent.x} ${parent.y} Q ${midX} ${midY} ${n.x} ${n.y}`} fill="none" stroke="var(--accent-forum)" strokeWidth={0.8} opacity={0.6} />
              </g>
            );
          })}

        {nodes
          .filter((n) => visibleIds.has(n.id) || handleIds.has(n.id))
          .map((n) => {
          const isHandle = handleIds.has(n.id);
          const fallback = NODE_STYLE[n.type];
          const radius = n.size ?? fallback.radius;
          const color = n.color ?? fallback.color;
          const fliesForNode = fireflies(n.id, radius, n.speakerCount);

          if (isHandle) {
            return (
              <g
                key={n.id}
                data-node-id={n.id}
                transform={`translate(${n.x}, ${n.y})`}
                style={{ cursor: "pointer" }}
              >
                <circle r={radius * 1.5} fill="transparent" />
                <circle r={radius * 1.6} fill="none" stroke="var(--text-dim)" strokeDasharray="4 4" opacity={0.6} style={{ animation: "forumMapHandleSpin 12s linear infinite", transformOrigin: "0px 0px" }} />
                <circle r={radius} fill="var(--bg-elevated)" stroke={color} strokeWidth={2} style={{ animation: "forumMapTwinkle 2s ease-in-out infinite" }} />
                <text y={5} textAnchor="middle" fontSize={radius} fill={color}>+</text>
                <text y={radius + 16} textAnchor="middle" fill="var(--text-dim)" fontSize={Math.max(9, radius * 0.7)} fontFamily="var(--font-display)">
                  ??? - reveal
                </text>
              </g>
            );
          }

          return (
            <g
              key={n.id}
              data-node-id={n.id}
              transform={`translate(${n.x}, ${n.y})`}
              style={{ cursor: n.channel ? "pointer" : "default" }}
              onMouseEnter={() => isDesktop && setActiveNodeId(n.id)}
              onMouseLeave={() => isDesktop && setActiveNodeId((id) => (id === n.id ? null : id))}
            >
            <circle r={radius * 1.5} fill="transparent" />
            <g style={{ animation: "forumMapReveal 0.4s ease-out", transformOrigin: "0px 0px" }}>
              {/* Fireflies - each one a <use> reference to the single
                  shared glow defined once in <defs> (see below), not a
                  duplicated gradient per firefly. Orbits behind the node
                  and its label, ahead of nothing - rendered first in this
                  group so the node circle and text below paint over it. */}
              {fliesForNode.map((f, i) => (
                <g
                  key={i}
                  style={{
                    transformOrigin: "0px 0px",
                    animation: `forumMapHandleSpin${f.direction > 0 ? "" : "Reverse"} ${f.duration / Math.max(0.05, fireflySpeed)}s linear infinite`,
                  }}
                >
                  <g transform={`rotate(${(f.startAngle * 180) / Math.PI}) translate(${f.orbitRadius}, 0) scale(${f.size * fireflySize})`}>
                    <use href="#firefly-glow" style={{ animation: `forumMapTwinkle ${2.5 + f.twinkleDelay}s ease-in-out infinite`, animationDelay: `${f.twinkleDelay}s` }} />
                  </g>
                </g>
              ))}

              <circle
                r={radius}
                fill={color}
                opacity={0.85}
                filter="url(#forum-map-glow)"
                style={{ "--pulse-r-min": `${radius}px`, "--pulse-r-max": `${radius * 1.15}px`, animation: "forumMapPulse 4s ease-in-out infinite" } as React.CSSProperties}
              />
              <circle r={radius * 0.4} fill="var(--text)" opacity={0.9} />
              {n.channel && [...(pins.get(n.channel.slug) ?? [])].sort().map((k, i) => (
                <g key={k} transform={`translate(${radius * 0.9 + i * 15}, ${-radius * 0.9})`} data-testid={`map-pin-${k}`}>
                  <title>{PIN_LABEL[k]}</title>
                  <circle r={8} fill="var(--bg-inset)" stroke={k === "reply" ? "#e5484d" : "var(--accent-audio, #7cf)"} strokeWidth={1.5} />
                  <text textAnchor="middle" dy="0.35em" fontSize={10} fill={k === "reply" ? "#e5484d" : "var(--text)"}>{PIN_GLYPH[k]}</text>
                </g>
              ))}
              <text
                y={radius + 16}
                textAnchor="middle"
                fill="var(--text-dim)"
                stroke="var(--bg-inset)"
                strokeWidth={3}
                paintOrder="stroke"
                fontSize={Math.max(9, radius * 0.85)}
                fontFamily="var(--font-display)"
              >
                {nodeLabel(n)}
              </text>
            </g>
            </g>
          );
        })}

        {/* Rendered last, outside the per-node loop, so it always paints
            on top of every node regardless of array order - previously a
            node later in the list could visually cover an earlier node's
            open preview. */}
        {activeNode && (
          <g transform={`translate(${activeNode.x}, ${activeNode.y})`}>
            {(() => {
              const fallback = NODE_STYLE[activeNode.type];
              const radius = activeNode.size ?? fallback.radius;
              return (
                <foreignObject x={radius + 12} y={-radius * 2.5} width={Math.max(160, radius * 12)} height={Math.max(140, radius * 11)} style={{ pointerEvents: isDesktop ? "none" : "auto" }}>
                  <div
                    style={{
                      background: "var(--bg-elevated)",
                      border: "1px solid var(--border)",
                      borderRadius: 8,
                      padding: "0.6rem",
                      fontSize: `${Math.max(0.65, Math.min(1.1, radius / 16))}rem`,
                      color: "var(--text)",
                      maxHeight: Math.max(140, radius * 11) - 20,
                      display: "flex",
                      flexDirection: "column",
                      gap: "0.3rem",
                    }}
                  >
                    <div style={{ fontWeight: "bold", marginBottom: "0.1rem" }}>{nodeLabel(activeNode)}</div>
                    {activeNode.channel && (
                      <div style={{ display: "flex", alignItems: "center", gap: "0.35rem", fontSize: "0.85em", color: "var(--text-dim)", marginTop: "-0.15rem", marginBottom: "0.1rem" }}>
                        <span
                          style={{
                            width: 7,
                            height: 7,
                            borderRadius: "50%",
                            background: "#4ade80",
                            boxShadow: "0 0 6px 1px #4ade80",
                            animation: "forumMapTwinkle 1.6s ease-in-out infinite",
                            flexShrink: 0,
                          }}
                        />
                        {activeNode.speakerCount} user{activeNode.speakerCount !== 1 ? "s" : ""}
                      </div>
                    )}
                    <div ref={previewScrollRef} style={{ overflowY: "auto", flex: 1, minHeight: 0 }}>
                      {preview.length === 0 ? (
                        <div style={{ color: "var(--text-dim)" }}>No messages yet.</div>
                      ) : (
                        [...preview].reverse().map((m) => (
                          <div key={m.id} style={{ marginBottom: "0.25rem", overflowWrap: "break-word" }}>
                            <span style={{ color: "var(--accent-audio)" }}>{m.authorUsername}:</span> {renderMessageContent(m.contentRaw, navigate, mentionCache)}
                          </div>
                        ))
                      )}
                    </div>
                    {!isDesktop && (
                      <button
                        className="btn btn-primary"
                        style={{ fontSize: "0.75rem", alignSelf: "flex-start" }}
                        onClick={(e) => {
                          e.stopPropagation();
                          goToNode(activeNode);
                        }}
                      >
                        Go →
                      </button>
                    )}
                  </div>
                </foreignObject>
              );
            })()}
          </g>
        )}
      </svg>
    </div>
  );
}
