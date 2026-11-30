// The picture of an album that has no cover: a spiral drawn from the measured spectrum of its first track. The same points the
// track page draws are used (see specStrip.ts), so nothing is measured twice. Frequency is the arms (low bands near the centre),
// time is the way round the spiral, and the loudness of each band pushes its arm out. Drawn as SVG: small, sharp at any size,
// and in the branch's colour, opacity and ground.
import { POINT_COLS, POINT_ROWS } from "./specStrip.js";
import { isArtOpacity, isArtTheme, isHexColor } from "./branchIdentity.js";

const SIZE = 480;
const C = SIZE / 2;
const TURNS = 5.5;
const STEPS = 120; // points along each arm (enough to look smooth at any size; keeps the picture to about 25 KB)

/** The address of an album's generated picture (used wherever the album has no cover of its own). */
export const artUrlFor = (slug: string): string => `/api/albums/${encodeURIComponent(slug)}/art.svg`;
/** The album's cover, or its generated picture when it has none. */
export const coverOf = (a: { slug: string; coverArtUrl: string | null }): string => a.coverArtUrl ?? artUrlFor(a.slug);

/** The colour a branch gets when nobody has chosen one: the same hue the site derives from its name (see branchIdentity.ts). */
export function derivedHex(slug: string): string {
  let h = 0;
  for (const ch of slug) h = (h * 31 + ch.codePointAt(0)!) % 360;
  return hslToHex(h, 0.55, 0.64);
}
function hslToHex(h: number, s: number, l: number): string {
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => {
    const k = (n + h / 30) % 12;
    const v = l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    return Math.round(v * 255).toString(16).padStart(2, "0");
  };
  return `#${f(0)}${f(8)}${f(4)}`;
}

export interface ArtLook { color: string; opacity: number; theme: "dark" | "light" }

/** The look of a branch's generated pictures. Preview values (from the admin panel) win over the saved ones, when they are valid. */
export function artLookOf(
  branch: { slug: string; identityColor: string | null; artColor: string | null; artOpacity: number | null; artTheme: string | null },
  preview: { c?: unknown; o?: unknown; t?: unknown } = {},
): ArtLook {
  const color = isHexColor(preview.c) ? preview.c.toLowerCase() : isHexColor(branch.artColor) ? branch.artColor : isHexColor(branch.identityColor) ? branch.identityColor : derivedHex(branch.slug);
  const opacity = isArtOpacity(Number(preview.o)) ? Number(preview.o) : isArtOpacity(branch.artOpacity) ? branch.artOpacity : 1;
  const theme = isArtTheme(preview.t) ? preview.t : isArtTheme(branch.artTheme) ? branch.artTheme : "dark";
  return { color, opacity, theme };
}

/** `points` is POINT_COLS x POINT_ROWS levels (0..15, row-major, row 0 the lowest band), or null for a picture drawn before any measurement. */
export function spiralSvg(points: Uint8Array | null, look: ArtLook, title: string): string {
  const ground = look.theme === "light" ? "#f3efe6" : "#0b0d12";
  const arms: string[] = [];
  for (let arm = 0; arm < POINT_ROWS; arm++) {
    const phase = (arm / POINT_ROWS) * Math.PI * 2;
    const coords: string[] = [];
    let energy = 0;
    for (let j = 0; j < STEPS; j++) {
      const t = j / (STEPS - 1);
      const col = Math.min(POINT_COLS - 1, Math.floor(t * (POINT_COLS - 1)));
      const level = points ? points[arm * POINT_COLS + col] / 15 : 0.35;
      energy += level;
      const theta = t * TURNS * Math.PI * 2 + phase;
      const r = 16 + t * (C - 40) + level * 18;
      coords.push(`${(C + r * Math.cos(theta)).toFixed(1)} ${(C + r * Math.sin(theta)).toFixed(1)}`);
    }
    const strength = energy / STEPS;
    arms.push(`<path d="M${coords.join("L")}" stroke-opacity="${(0.3 + 0.7 * strength).toFixed(2)}"/>`);
  }
  const label = title.replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[ch] ?? ch);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${SIZE} ${SIZE}" role="img"><title>${label}</title>`
    + `<rect width="${SIZE}" height="${SIZE}" fill="${ground}"/>`
    + `<g fill="none" stroke="${look.color}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" opacity="${look.opacity}">${arms.join("")}</g>`
    + `<circle cx="${C}" cy="${C}" r="3.5" fill="${look.color}" opacity="${look.opacity}"/></svg>`;
}
