import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from "react";
import { ExpandIcon } from "./Icons";
import { branchBiomeIndices, hasBranchMusic } from "../lib/branchBiomes";
import { paintBranchBiomes } from "../lib/branchBiomeArt";
import { curvePoint, inside, intersects, layoutBranchTree, type Bounds, type Point, type TreeBranch, type TreeBulb, type TreeLimb } from "../lib/branchTreeLayout";
import "./branch-tree-map.css";

type Camera = Point & { zoom: number };
type Viewport = { width: number; height: number };
type PlacedBulb = { bulb: TreeBulb; at: Point; angle: number; distance: number };
type VisibleBulb = { bulb: TreeBulb; at: Point };
const DEFAULT_VIEW = { width: 800, height: 440 };
const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const limit = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));
const initialZoom = (width: number) => limit(width / 670, 0.62, 1.16);
const origin = ({ width, height }: Viewport) => ({ x: width / 2, y: height / 2 });

function project(point: Point, camera: Camera, view: Viewport): Point {
  const center = origin(view);
  return { x: center.x + (point.x - camera.x) * camera.zoom, y: center.y + (point.y - camera.y) * camera.zoom };
}

function unproject(point: Point, camera: Camera, view: Viewport): Point {
  const center = origin(view);
  return { x: camera.x + (point.x - center.x) / camera.zoom, y: camera.y + (point.y - center.y) / camera.zoom };
}

function worldBounds(camera: Camera, view: Viewport, buffer = 0): Bounds {
  const a = unproject({ x: -buffer, y: -buffer }, camera, view);
  const b = unproject({ x: view.width + buffer, y: view.height + buffer }, camera, view);
  return { left: a.x, top: a.y, right: b.x, bottom: b.y };
}

/** Project off-screen bulbs onto the border along the same sightline. Share close bearings so arrows stay tappable. */
function compass(bulbs: TreeBulb[], camera: Camera, view: Viewport, playing: string | null): PlacedBulb[] {
  const { width, height } = view;
  const safe = { left: 28, top: 61, right: width - 28, bottom: height - 52 };
  const screen = { left: 7, top: 8, right: width - 7, bottom: height - 8 };
  const center = { x: width / 2, y: (safe.top + safe.bottom) / 2 };
  const arrows = new Map<number, PlacedBulb>();
  let playingArrow: PlacedBulb | undefined;
  for (const bulb of bulbs) {
    const p = project(bulb, camera, view);
    if (inside(p, screen)) continue;
    const dx = p.x - center.x;
    const dy = p.y - center.y;
    const ratio = Math.min(
      dx ? (dx > 0 ? safe.right - center.x : safe.left - center.x) / dx : Infinity,
      dy ? (dy > 0 ? safe.bottom - center.y : safe.top - center.y) / dy : Infinity,
    );
    const arrow = { bulb, at: { x: center.x + dx * ratio, y: center.y + dy * ratio }, angle: Math.atan2(dy, dx), distance: Math.hypot(dx, dy) };
    if (bulb.slug === playing) playingArrow = arrow;
    else {
      const bearing = Math.round(arrow.angle * 18 / Math.PI);
      const nearest = arrows.get(bearing);
      if (!nearest || arrow.distance < nearest.distance) arrows.set(bearing, arrow);
    }
  }
  const picked = playingArrow ? [playingArrow] : [];
  for (const arrow of [...arrows.values()].sort((a, b) => a.distance - b.distance)) {
    if (picked.every(({ at }) => Math.hypot(at.x - arrow.at.x, at.y - arrow.at.y) >= 43)) picked.push(arrow);
    if (picked.length >= (width < 460 ? 8 : 13)) break;
  }
  return picked;
}

function placeLabels(bulbs: VisibleBulb[], indicators: PlacedBulb[], center: Point, view: Viewport, selected: string | null, playing: string | null) {
  const { width, height } = view;
  const mobile = width < 430;
  const area = { left: 3, right: width - 3, top: 3, bottom: height - 3 };
  const occupied: Bounds[] = [
    { left: 0, right: 113, top: 0, bottom: 52 },
    { left: width - 108, right: width, top: 0, bottom: 52 },
    { left: width - 142, right: width, top: height - 53, bottom: height },
    { left: center.x - 39, right: center.x + 39, top: center.y - 20, bottom: center.y + 52 },
    ...bulbs.map(({ at: { x, y } }) => ({ left: x - 10, right: x + 10, top: y - 10, bottom: y + 10 })),
    ...indicators.map(({ at: { x, y } }) => ({ left: x - 14, right: x + 14, top: y - 14, bottom: y + 14 })),
  ];
  const priority = (b: TreeBulb) => b.slug === selected ? -2 : b.slug === playing ? -1 : b.depth;
  const placed = new Map<string, Point>();
  const order = [...bulbs].sort((a, b) => priority(a.bulb) - priority(b.bulb));
  for (const { bulb, at: { x, y } } of order) {
    if (!inside({ x, y }, area)) continue;
    const textWidth = Math.min(mobile ? 106 : 134, bulb.name.length * (mobile ? 6.35 : 6.65) + 10);
    const textHeight = bulb.name.length * (mobile ? 6.35 : 6.65) + 10 > textWidth ? 30 : 16;
    const half = textWidth / 2;
    const centerX = limit(x, area.left + half, area.right - half);
    const options = [
      { x: centerX, y: y + 13 },
      { x: centerX, y: y - textHeight - 13 },
      { x: x + half + 13, y: y - textHeight / 2 },
      { x: x - half - 13, y: y - textHeight / 2 },
    ];
    for (const option of options) {
      const box = { left: option.x - half, right: option.x + half, top: option.y, bottom: option.y + textHeight };
      if (!inside({ x: box.left, y: box.top }, area) || !inside({ x: box.right, y: box.bottom }, area)) continue;
      if (occupied.some((other) => intersects(other, box))) continue;
      occupied.push(box);
      placed.set(bulb.slug, { x: option.x - x, y: option.y - y });
      break;
    }
  }
  return placed;
}

function trace(ctx: CanvasRenderingContext2D, [a, b, c, d]: TreeLimb["curve"]) {
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.bezierCurveTo(b.x, b.y, c.x, c.y, d.x, d.y);
}

function drawLimb(ctx: CanvasRenderingContext2D, limb: TreeLimb, opacity: number, time = 0) {
  const [a, , , b] = limb.curve;
  const gradient = ctx.createLinearGradient(a.x, a.y, b.x, b.y);
  gradient.addColorStop(0, limb.parentColor);
  gradient.addColorStop(1, limb.corrupted ? "#f08599" : limb.color);
  const [, c1, c2] = limb.curve;
  const sway = time ? Math.sin(time / 1550 + limb.phase) * 6 : 0;
  trace(ctx, [a, { x: c1.x + sway, y: c1.y - sway }, { x: c2.x - sway, y: c2.y + sway }, b]);
  ctx.strokeStyle = gradient;
  ctx.globalAlpha = opacity * 0.10;
  ctx.lineWidth = limb.width + 6;
  ctx.stroke();
  ctx.globalAlpha = opacity * 0.65;
  ctx.lineWidth = limb.width;
  ctx.stroke();

  ctx.strokeStyle = limb.corrupted ? "#f08599" : limb.color;
  ctx.globalAlpha = opacity * 0.37;
  ctx.lineWidth = 0.85;
  for (const shoot of limb.shoots) {
    trace(ctx, shoot);
    ctx.stroke();
  }
  if (!limb.corrupted) return;

  ctx.beginPath();
  for (let i = 0; i <= 16; i++) {
    const t = i / 16;
    const p = curvePoint(limb.curve, t);
    const offset = Math.sin(t * Math.PI) * (i % 2 ? 1 : -1) * (3 + Math.sin(i * 2.4 + limb.phase + time / 320) * 2);
    if (i === 0) ctx.moveTo(p.x, p.y);
    else ctx.lineTo(p.x - offset, p.y + offset);
  }
  ctx.strokeStyle = "#ffb5ad";
  ctx.globalAlpha = opacity * 0.82;
  ctx.lineWidth = 1.2;
  ctx.setLineDash([6, 3, 1, 4]);
  ctx.lineDashOffset = -time / 90;
  ctx.stroke();
  ctx.setLineDash([]);
}

interface TreeMapProps {
  branches: TreeBranch[];
  selected: string | null;
  onSelect: (slug: string) => void;
  playing?: string | null;
  initialSlug?: string | null;
  focusRequest?: { slug: string | null };
  onExpand?: () => void;
  heading?: string;
  paused?: boolean;
  quiet?: boolean;
  shake?: number;
}

export function BranchTreeMap({ branches, selected, onSelect, playing = null, initialSlug, focusRequest, onExpand, heading = "Branch map", paused = false, quiet = false, shake = 0 }: TreeMapProps) {
  const tree = useMemo(() => layoutBranchTree(branches, true), [branches]);
  const biomes = useMemo(() => branchBiomeIndices(branches), [branches]);
  const focusedBiome = selected ? biomes.get(selected) ?? null : null;
  const host = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const background = useRef<HTMLCanvasElement>(null);
  const [view, setView] = useState(DEFAULT_VIEW);
  const [camera, setCamera] = useState<Camera>({ x: 0, y: 0, zoom: 1 });
  const cameraRef = useRef(camera);
  const [inView, setInView] = useState(true);
  const [motion, setMotion] = useState(true);
  const [dragging, setDragging] = useState(false);
  const pointers = useRef(new Map<number, Point>());
  const cameraFrame = useRef(0);
  const arrivals = useRef(new Map<string, number>());
  const initial = useRef(initialSlug);
  const seenRequest = useRef(focusRequest);

  function cap(next: Camera): Camera {
    const padding = 110 / next.zoom;
    return {
      x: limit(next.x, tree.bounds.left - padding, tree.bounds.right + padding),
      y: limit(next.y, tree.bounds.top - padding, tree.bounds.bottom + padding),
      zoom: next.zoom,
    };
  }

  function move(next: Camera, animate = false) {
    const target = cap(next);
    const start = cameraRef.current;
    cancelAnimationFrame(cameraFrame.current);
    if (!animate || reducedMotion()) {
      cameraRef.current = target;
      cameraFrame.current = requestAnimationFrame(() => { cameraFrame.current = 0; setCamera(cameraRef.current); });
      return;
    }
    const began = performance.now();
    const step = (now: number) => {
      const progress = limit((now - began) / 320, 0, 1);
      const t = 1 - (1 - progress) ** 3;
      cameraRef.current = { x: start.x + (target.x - start.x) * t, y: start.y + (target.y - start.y) * t, zoom: start.zoom + (target.zoom - start.zoom) * t };
      setCamera(cameraRef.current);
      cameraFrame.current = progress < 1 ? requestAnimationFrame(step) : 0;
    };
    cameraFrame.current = requestAnimationFrame(step);
  }

  function fit(width: number, height: number) {
    const { bounds } = tree;
    return Math.max(.22, Math.min(initialZoom(width), (width - 51) / (Math.max(-bounds.left, bounds.right, 20) * 2), (height - 51) / (Math.max(-bounds.top, bounds.bottom, 20) * 2)));
  }

  function focusOn(slug: string | null) {
    const p = slug ? tree.bySlug.get(slug) : null;
    const zoom = Math.max(cameraRef.current.zoom, fit(view.width, view.height));
    if (p) move({ x: p.x, y: p.y, zoom }, true);
    else move({ x: 0, y: 0, zoom: fit(view.width, view.height) }, true);
  }

  useLayoutEffect(() => {
    const el = host.current;
    if (!el) return;
    let previousWidth = 0;
    let previousHeight = 0;
    const measure = () => {
      const width = el.clientWidth;
      const height = el.clientHeight;
      if (!width || !height) return;
      setView((prev) => prev.width === width && prev.height === height ? prev : { width, height });
      if (previousWidth === 0) {
        const zoom = fit(width, height);
        const p = initial.current ? tree.bySlug.get(initial.current) : null;
        const next = p && !inside(project(p, { x: 0, y: 0, zoom }, { width, height }), { left: 20, right: width - 20, top: 20, bottom: height - 20 })
          ? { x: p.x, y: p.y, zoom } : { x: 0, y: 0, zoom };
        cameraRef.current = next;
        setCamera(next);
      } else if (width !== previousWidth || height !== previousHeight) {
        cancelAnimationFrame(cameraFrame.current);
        const current = cameraRef.current;
        const zoom = limit(current.zoom * fit(width, height) / fit(previousWidth, previousHeight), .22, 2.25);
        cameraRef.current = { ...current, zoom };
        setCamera(cameraRef.current);
      }
      previousWidth = width;
      previousHeight = height;
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => { observer.disconnect(); cancelAnimationFrame(cameraFrame.current); };
  }, []); // Initial framing only. Preserve the reader's camera on resize and edits.

  useEffect(() => {
    if (seenRequest.current !== focusRequest && focusRequest) focusOn(focusRequest.slug);
    seenRequest.current = focusRequest;
  }, [focusRequest, tree]);

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const updateVisibility = () => setInView(intersecting && !document.hidden);
    let intersecting = true;
    const observer = new IntersectionObserver(([entry]) => { intersecting = entry.isIntersecting; updateVisibility(); });
    observer.observe(el);
    document.addEventListener("visibilitychange", updateVisibility);
    const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
    const updateMotion = () => setMotion(!preference.matches);
    updateMotion();
    preference.addEventListener("change", updateMotion);
    return () => {
      observer.disconnect();
      document.removeEventListener("visibilitychange", updateVisibility);
      preference.removeEventListener("change", updateMotion);
    };
  }, []);

  const visible = useMemo(() => {
    const bounds = worldBounds(camera, view, 15);
    return { bulbs: tree.bulbsIn(bounds), limbs: tree.limbsIn(bounds) };
  }, [camera, tree, view]);
  const indicators = useMemo(() => compass(tree.bulbs, camera, view, playing), [camera, playing, tree.bulbs, view]);
  const markers = useMemo(() => visible.bulbs.map((bulb) => ({ bulb, at: project(bulb, camera, view) })), [camera, view, visible.bulbs]);
  const root = project({ x: 0, y: 0 }, camera, view);
  const labels = placeLabels(markers, indicators, root, view, selected, playing);

  useLayoutEffect(() => {
    const layer = background.current;
    const ctx = layer?.getContext("2d");
    if (!layer || !ctx || !inView || paused) return;
    layer.width = view.width;
    layer.height = view.height;
    paintBranchBiomes(ctx, view.width, view.height, root, focusedBiome);
  }, [view, root.x, root.y, focusedBiome, inView, paused]);

  useLayoutEffect(() => {
    const layer = canvas.current;
    const ctx = layer?.getContext("2d", { alpha: true });
    if (!layer || !ctx || !inView || paused) return;
    const pixelRatio = Math.min(window.devicePixelRatio || 1, 1.5);
    const w = Math.round(view.width * pixelRatio);
    const h = Math.round(view.height * pixelRatio);
    if (layer.width !== w) layer.width = w;
    if (layer.height !== h) layer.height = h;
    const center = project({ x: 0, y: 0 }, camera, view);
    const scale = camera.zoom * pixelRatio;
    const now = performance.now();
    const entries = new Map(visible.limbs.map((limb) => [limb.slug, arrivals.current.get(limb.slug) ?? now]));
    arrivals.current = entries;
    let frame = 0;
    let last = 0;
    const draw = (time: number) => {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, w, h);
      ctx.setTransform(scale, 0, 0, scale, center.x * pixelRatio, center.y * pixelRatio);
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      let repaint = false;
      const rotating = Math.floor(time / 9000) % Math.max(1, visible.limbs.length);
      for (let index = 0; index < visible.limbs.length; index++) {
        const limb = visible.limbs[index];
        const opacity = motion ? limit((time - entries.get(limb.slug)!) / 190, 0, 1) : 1;
        const animated = motion && (index === rotating || index === (rotating + 1) % visible.limbs.length);
        drawLimb(ctx, limb, opacity, animated ? time : 0);
        repaint ||= animated || (motion && opacity < 1);
      }
      if (repaint) frame = requestAnimationFrame(tick);
    };
    const tick = (time: number) => {
      if (time - last >= 1000 / 24) { last = time; draw(time); }
      else frame = requestAnimationFrame(tick);
    };
    draw(now);
    return () => cancelAnimationFrame(frame);
  }, [camera, inView, motion, paused, view, visible.limbs]);

  function localPoint(e: PointerEvent<HTMLDivElement>): Point {
    const rect = e.currentTarget.getBoundingClientRect();
    return { x: (e.clientX - rect.left) * view.width / rect.width, y: (e.clientY - rect.top) * view.height / rect.height };
  }

  function pointerDown(e: PointerEvent<HTMLDivElement>) {
    if (e.button !== 0 || (e.target as Element).closest("button")) return;
    cancelAnimationFrame(cameraFrame.current);
    pointers.current.set(e.pointerId, localPoint(e));
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragging(true);
  }

  function pointerMove(e: PointerEvent<HTMLDivElement>) {
    const previous = pointers.current.get(e.pointerId);
    if (!previous) return;
    const at = localPoint(e);
    const current = cameraRef.current;
    const other = [...pointers.current].find(([id]) => id !== e.pointerId)?.[1];
    pointers.current.set(e.pointerId, at);
    if (other) {
      const distance = Math.hypot(previous.x - other.x, previous.y - other.y);
      const zoom = limit(current.zoom * Math.hypot(at.x - other.x, at.y - other.y) / Math.max(distance, 1), .22, 2.25);
      const world = unproject({ x: (previous.x + other.x) / 2, y: (previous.y + other.y) / 2 }, current, view);
      const center = origin(view);
      move({ x: world.x - ((at.x + other.x) / 2 - center.x) / zoom, y: world.y - ((at.y + other.y) / 2 - center.y) / zoom, zoom });
    } else {
      move({ ...current, x: current.x - (at.x - previous.x) / current.zoom, y: current.y - (at.y - previous.y) / current.zoom });
    }
  }

  function pointerEnd(e: PointerEvent<HTMLDivElement>) {
    pointers.current.delete(e.pointerId);
    if (!pointers.current.size) setDragging(false);
  }

  function zoomBy(factor: number) {
    const current = cameraRef.current;
    const zoom = limit(current.zoom * factor, .22, 2.25);
    const anchor = (view.height / 2 - origin(view).y);
    move({ x: current.x, y: current.y + anchor / current.zoom - anchor / zoom, zoom }, true);
  }

  function handleKeys(e: KeyboardEvent<HTMLDivElement>) {
    if (e.target !== e.currentTarget) return;
    const current = cameraRef.current;
    const step = 100 / current.zoom;
    const offsets: Record<string, Point> = {
      ArrowLeft: { x: -step, y: 0 }, ArrowRight: { x: step, y: 0 },
      ArrowUp: { x: 0, y: -step }, ArrowDown: { x: 0, y: step },
    };
    const shift = offsets[e.key];
    if (shift) move({ ...current, x: current.x + shift.x, y: current.y + shift.y }, true);
    else if (e.key === "+" || e.key === "=") zoomBy(1.25);
    else if (e.key === "-") zoomBy(0.8);
    else if (e.key === "Home") focusOn(null);
    else return;
    e.preventDefault();
  }

  return (
    <div ref={host} tabIndex={0} role="group" aria-label={`${heading}. Drag or use arrow keys to move.`}
      className="branch-tree-map" data-dragging={dragging || undefined} data-testid="branch-tree-map"
      onPointerDown={pointerDown} onPointerMove={pointerMove} onPointerUp={pointerEnd} onPointerCancel={pointerEnd}
      onLostPointerCapture={pointerEnd} onKeyDown={handleKeys}>
      <canvas ref={background} aria-hidden="true" />
      <canvas ref={canvas} aria-hidden="true" />
      {inside(root, { left: -20, right: view.width + 20, top: -20, bottom: view.height + 20 }) && (
        <div className="branch-tree-root" aria-hidden="true" style={{ left: root.x, top: root.y }}>
          <span className="branch-tree-core" />
        </div>
      )}
      {markers.map(({ bulb, at: { x, y } }) => {
        const edge = limit(Math.min(x, view.width - x, y + 8, view.height - y) / 83, 0, 1);
        const active = selected === bulb.slug;
        const live = playing === bulb.slug;
        const dormant = bulb.tracks !== undefined && !hasBranchMusic(bulb);
        const nearby = focusedBiome === null || biomes.get(bulb.slug) === focusedBiome;
        const label = labels.get(bulb.slug);
        return (
          <button key={bulb.slug} className="branch-tree-bulb" type="button" aria-label={bulb.name}
            title={bulb.name}
            style={{ left: x, top: y, "--bulb": bulb.color, "--label-fade": edge ** (active || live ? 0.75 : 1.9) * (nearby ? 1 : .29) * (dormant ? .6 : 1) } as CSSProperties}
            data-playing={live || undefined} data-seed={bulb.seed || undefined} data-hidden={bulb.hidden || undefined}
            data-dormant={dormant || undefined}
            data-depth={bulb.depth} aria-pressed={active} onClick={() => onSelect(bulb.slug)}>
            <span className="branch-tree-light" key={active && dormant ? shake : 0} data-shake={active && dormant && shake > 0 || undefined} aria-hidden="true" />
            <span className="branch-tree-name" data-placed={label ? "" : undefined} aria-hidden="true"
              style={{ left: `calc(50% + ${label?.x ?? limit(x, 58, view.width - 58) - x}px)`, top: `calc(50% + ${label?.y ?? 13}px)` }}>{bulb.name}</span>
          </button>
        );
      })}
      {indicators.map(({ bulb, at, angle }) => {
        const live = playing === bulb.slug;
        const label = live ? `Currently playing: ${bulb.name}` : `Find ${bulb.name}`;
        return <button key={bulb.slug} type="button" className="branch-tree-arrow" title={label} aria-label={label}
          data-playing={live || undefined} style={{ left: at.x, top: at.y, "--bulb": bulb.color, "--bearing": `${angle}rad` } as CSSProperties}
          onClick={() => { onSelect(bulb.slug); focusOn(bulb.slug); }}><span aria-hidden="true">➤</span></button>;
      })}
      {(!quiet || onExpand) && <div className="branch-tree-heading">
        {!quiet && <span className="branch-tree-title">{heading}</span>}
        {onExpand && <button className="branch-tree-control" type="button" onClick={onExpand} title="Expand map" aria-label="Expand map"><ExpandIcon size={16} /></button>}
      </div>}
      <div className="branch-tree-navigation" role="group" aria-label="Map controls">
        <button className="branch-tree-control" type="button" onClick={() => zoomBy(0.8)} aria-label="Zoom out" title="Zoom out" disabled={camera.zoom <= .22}>−</button>
        <button className="branch-tree-control" type="button" onClick={() => zoomBy(1.25)} aria-label="Zoom in" title="Zoom in" disabled={camera.zoom >= 2.25}>+</button>
      </div>
    </div>
  );
}
