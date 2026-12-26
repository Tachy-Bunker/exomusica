import { identityOf } from "./branchIdentity";

export type BranchEdgeStyle = "organic" | "corrupted";
export type Point = { x: number; y: number };
export type Bounds = { left: number; top: number; right: number; bottom: number };
type Curve = [Point, Point, Point, Point];

export interface TreeBranch {
  slug: string;
  name: string;
  parentSlug: string | null;
  color?: string | null;
  seed?: boolean;
  hidden?: boolean;
  mapEdgeStyle?: BranchEdgeStyle | null;
}

export interface TreeBulb extends TreeBranch, Point {
  color: string;
  depth: number;
}

export interface TreeLimb {
  slug: string;
  curve: Curve;
  shoots: Curve[];
  bounds: Bounds;
  width: number;
  color: string;
  parentColor: string;
  corrupted: boolean;
  phase: number;
}

const ROOT = { x: 0, y: 0 };
const ROOT_COLOR = "#a9d8bd";
const CELL = 256;
const pointAt = (p: Point, angle: number, distance: number): Point => ({
  x: p.x + Math.cos(angle) * distance,
  y: p.y + Math.sin(angle) * distance,
});
const boundsOf = (points: Point[]): Bounds => ({
  left: Math.min(...points.map((p) => p.x)),
  top: Math.min(...points.map((p) => p.y)),
  right: Math.max(...points.map((p) => p.x)),
  bottom: Math.max(...points.map((p) => p.y)),
});

export function branchMapHash(text: string): number {
  let value = 2166136261;
  for (let i = 0; i < text.length; i++) value = Math.imul(value ^ text.charCodeAt(i), 16777619);
  return value >>> 0;
}

export function curvePoint([a, b, c, d]: Curve, t: number): Point {
  const u = 1 - t;
  const weights = [u ** 3, 3 * u ** 2 * t, 3 * u * t ** 2, t ** 3];
  return {
    x: a.x * weights[0] + b.x * weights[1] + c.x * weights[2] + d.x * weights[3],
    y: a.y * weights[0] + b.y * weights[1] + c.y * weights[2] + d.y * weights[3],
  };
}

export function inside(p: Point, r: Bounds): boolean {
  return p.x >= r.left && p.x <= r.right && p.y >= r.top && p.y <= r.bottom;
}

export function intersects(a: Bounds, b: Bounds): boolean {
  return a.left <= b.right && a.right >= b.left && a.top <= b.bottom && a.bottom >= b.top;
}

function spatialIndex<T>(items: T[], boundsFor: (item: T) => Bounds) {
  const cells = new Map<string, T[]>();
  const cellRange = (r: Bounds) => [r.left, r.top, r.right, r.bottom].map((n) => Math.floor(n / CELL));
  for (const item of items) {
    const [left, top, right, bottom] = cellRange(boundsFor(item));
    for (let x = left; x <= right; x++) {
      for (let y = top; y <= bottom; y++) {
        const key = `${x},${y}`;
        const cell = cells.get(key) ?? [];
        cell.push(item);
        cells.set(key, cell);
      }
    }
  }
  return (view: Bounds): T[] => {
    const found = new Set<T>();
    const [left, top, right, bottom] = cellRange(view);
    for (let x = left; x <= right; x++) {
      for (let y = top; y <= bottom; y++) {
        for (const item of cells.get(`${x},${y}`) ?? []) {
          if (intersects(view, boundsFor(item))) found.add(item);
        }
      }
    }
    return [...found];
  };
}

/** Existing parents determine the limbs. Missing parents and cycles from older data attach to the root. */
export function layoutBranchTree(branches: TreeBranch[]) {
  const ordered = [...branches].sort((a, b) => a.slug.localeCompare(b.slug, "en"));
  const slugs = new Set(ordered.map((b) => b.slug));
  const parentOf = new Map(ordered.map((b) => [
    b.slug, b.parentSlug && slugs.has(b.parentSlug) && b.parentSlug !== b.slug ? b.parentSlug : null,
  ]));
  const checked = new Set<string>();
  for (const branch of ordered) {
    const trail = new Set<string>();
    let slug: string | null = branch.slug;
    while (slug && !checked.has(slug)) {
      if (trail.has(slug)) { parentOf.set(slug, null); break; }
      trail.add(slug);
      slug = parentOf.get(slug) ?? null;
    }
    for (const id of trail) checked.add(id);
  }

  const children = new Map<string | null, TreeBranch[]>();
  for (const b of ordered) {
    const parent = parentOf.get(b.slug) ?? null;
    const siblings = children.get(parent) ?? [];
    siblings.push(b);
    children.set(parent, siblings);
  }
  const roots = children.get(null) ?? [];
  const breadthFirst = roots.slice();
  for (let i = 0; i < breadthFirst.length; i++) {
    for (const b of children.get(breadthFirst[i].slug) ?? []) breadthFirst.push(b);
  }
  const sizes = new Map<string, number>();
  for (let i = breadthFirst.length - 1; i >= 0; i--) {
    const { slug } = breadthFirst[i];
    sizes.set(slug, 1 + (children.get(slug) ?? []).reduce((total, b) => total + sizes.get(b.slug)!, 0));
  }

  interface Sector { b: TreeBranch; start: number; end: number; depth: number; parent: Point; parentAngle: number; color: string }
  const pending: Sector[] = [];
  function space(siblings: TreeBranch[], start: number, end: number, depth: number, parent: Point, parentAngle: number, color: string) {
    const weights = siblings.map((b) => 1 + Math.sqrt(sizes.get(b.slug)!));
    const total = weights.reduce((sum, weight) => sum + weight, 0);
    let cursor = start;
    siblings.forEach((b, i) => {
      const step = (end - start) * weights[i] / total;
      pending.push({ b, start: cursor, end: cursor + step, depth, parent, parentAngle, color });
      cursor += step;
    });
  }
  space(roots, -3.60, 0.46, 1, ROOT, -Math.PI / 2, ROOT_COLOR);
  const bulbs: TreeBulb[] = [];
  const limbs: TreeLimb[] = [];
  const rootRadius = Math.min(230, Math.max(168, roots.length * 17));
  for (let i = 0; i < pending.length; i++) {
    const { b, start, end, depth, parent, parentAngle, color: parentColor } = pending[i];
    const hash = branchMapHash(b.slug);
    const bend = (hash % 25 - 12) / 80;
    const angle = (start + end) / 2 + bend * Math.min(end - start, 1);
    const rootBand = roots.length > 16 ? i % 3 * 82 : 0;
    const radius = depth === 1 ? rootRadius + rootBand : Math.max(rootRadius + (depth - 1) * 144, Math.hypot(parent.x, parent.y) + 129);
    const p = pointAt(ROOT, angle, radius + hash % 53 - 26);
    const color = identityOf(b).color;
    const bulb = { ...b, ...p, color, depth };
    bulbs.push(bulb);

    const length = Math.hypot(p.x - parent.x, p.y - parent.y);
    const incoming = depth === 1 ? angle - bend * 3 : parentAngle + (angle - parentAngle) * 0.50;
    const curve: Curve = [parent, pointAt(parent, incoming, length * 0.46), pointAt(p, angle + Math.PI + bend * 2, length * 0.26), p];
    const siblings = children.get(b.slug) ?? [];
    const shoots: Curve[] = [];
    const side = hash % 2 === 0 ? 1 : -1;
    const joint = curvePoint(curve, 0.60 + (hash % 9) / 100);
    const tip = pointAt(joint, angle + side * 0.65, 33 + hash % 22);
    shoots.push([joint, pointAt(joint, angle + side * 0.22, 16), pointAt(tip, angle + Math.PI, 11), tip]);
    if (!siblings.length) {
      const tipAngle = angle - side * 0.26;
      const endPoint = pointAt(p, tipAngle, 56 + hash % 28);
      shoots.push([p, pointAt(p, angle, 22), pointAt(endPoint, tipAngle + Math.PI, 22), endPoint]);
    }
    const r = boundsOf([...curve, ...shoots.flat()]);
    limbs.push({
      slug: b.slug, curve, shoots, color, parentColor,
      width: depth === 1 ? 2.8 : Math.max(1.05, 2.2 - depth * 0.23),
      corrupted: b.mapEdgeStyle === "corrupted", phase: hash % 13,
      bounds: { left: r.left - 10, top: r.top - 10, right: r.right + 10, bottom: r.bottom + 10 },
    });
    const trim = (end - start) * 0.045;
    space(siblings, start + trim, end - trim, depth + 1, p, angle, color);
  }

  const bulbsIn = spatialIndex(bulbs, (p) => ({ left: p.x, right: p.x, top: p.y, bottom: p.y }));
  const limbsIn = spatialIndex(limbs, (limb) => limb.bounds);
  const bounds = bulbs.reduce<Bounds>((r, p) => ({
    left: Math.min(r.left, p.x), right: Math.max(r.right, p.x),
    top: Math.min(r.top, p.y), bottom: Math.max(r.bottom, p.y),
  }), { left: 0, right: 0, top: 0, bottom: 0 });
  return { bulbs, bySlug: new Map(bulbs.map((b) => [b.slug, b])), bounds, bulbsIn, limbsIn };
}
