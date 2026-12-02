import { randomInt } from "node:crypto";

// Paid resources: who may have the file. Pure rules, tested without a database.

/** Codes are typed by hand, so case and spaces never matter. */
export const normalizeCode = (s: unknown): string => (typeof s === "string" ? s.trim().toUpperCase().replace(/\s+/g, "") : "");
export const isValidCode = (c: string): boolean => /^[A-Z0-9][A-Z0-9_-]{3,31}$/.test(c);

// No 0/O, 1/I/L: a code read out loud or copied from a message is not mistyped.
const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export function generateCode(pick: (max: number) => number = (m) => randomInt(m)): string {
  const part = () => Array.from({ length: 5 }, () => ALPHABET[pick(ALPHABET.length)]).join("");
  return `${part()}-${part()}`;
}

export interface CouponLike { active: boolean; itemId: number | null; maxUses: number | null; uses: number; expiresAt: Date | null }

/** null = the code works for this resource; otherwise what to tell the person. */
export function couponProblem(c: CouponLike, itemId: number, now: Date = new Date()): string | null {
  if (!c.active) return "That code has been switched off.";
  if (c.itemId !== null && c.itemId !== itemId) return "That code is for a different resource.";
  if (c.expiresAt && c.expiresAt.getTime() <= now.getTime()) return "That code has expired.";
  if (c.maxUses !== null && c.uses >= c.maxUses) return "That code has been used up.";
  return null;
}

/** The file is handed out when the resource is free, or the viewer owns it, is an admin, or has unlocked it. */
export function canHaveFile(item: { paid: boolean; ownerId: number }, viewer: { id: number; isAdmin: boolean } | null, unlocked: boolean): boolean {
  if (!item.paid) return true;
  if (viewer && (viewer.isAdmin || viewer.id === item.ownerId)) return true;
  return unlocked;
}

/** The author of a resource (and an admin) may change it: its words, its files, its pictures, its preview. */
export function canEditResource(item: { ownerId: number }, viewer: { id: number; isAdmin: boolean } | null): boolean {
  return !!viewer && (viewer.isAdmin || viewer.id === item.ownerId);
}

const PICTURE_OR_VIDEO = /\.(png|jpe?g|gif|webp|avif|mp4|m4v|webm|mov|ogv)(?:[?#][^\s]*)?$/i;
/** A gallery entry that is a link must point straight at an image or video file (not a page that shows one). null = fine. */
export function galleryLinkProblem(url: string): string | null {
  if (!/^(https:\/\/|\/uploads\/)\S+$/i.test(url)) return "A gallery link must be a web address (https://...) or a file already on this site.";
  if (!PICTURE_OR_VIDEO.test(url)) return "A gallery link must point straight at an image or video file (.jpg, .png, .webp, .gif, .mp4, .webm, .mov).";
  return null;
}
export const isVideoAddress = (url: string): boolean => /\.(mp4|m4v|webm|mov|ogv)(?:[?#][^\s]*)?$/i.test(url);

/** A preview taken from a track: a window of at least a second and at most two minutes, starting at or after 0. null = fine. */
export function previewWindowProblem(start: unknown, end: unknown): string | null {
  if (typeof start !== "number" || typeof end !== "number" || !Number.isFinite(start) || !Number.isFinite(end)) return "The preview needs a start and an end time.";
  if (start < 0) return "The preview can't start before the beginning of the track.";
  if (end - start < 1) return "The preview must last at least a second.";
  if (end - start > 120) return "A preview is a short listen: keep it to two minutes or less.";
  return null;
}

/** Tags as typed (a list or comma-separated text): lower case, no repeats, at most 12. */
export function normalizeTags(v: unknown): string[] {
  const parts = Array.isArray(v) ? v.map(String) : typeof v === "string" ? v.split(",") : [];
  return [...new Set(parts.map((t) => t.trim().toLowerCase().slice(0, 40)).filter(Boolean))].slice(0, 12);
}

/** Guessing codes is slowed down: at most `limit` tries per key in `windowMs`. */
export function makeLimiter(limit: number, windowMs: number, now: () => number = Date.now) {
  const tries = new Map<string, number[]>();
  return {
    /** true = allowed (and counted); false = too many tries. */
    hit(key: string): boolean {
      const t = now();
      const recent = (tries.get(key) ?? []).filter((x) => t - x < windowMs);
      if (recent.length >= limit) { tries.set(key, recent); return false; }
      recent.push(t);
      tries.set(key, recent);
      if (tries.size > 5000) for (const [k, v] of tries) if (!v.some((x) => t - x < windowMs)) tries.delete(k);
      return true;
    },
  };
}

/** Pictures named in a text, in order (`![alt](url)` with an optional {…} attribute list), without repeats. */
export function imagesInMarkdown(md: string, max = 24): string[] {
  const out: string[] = [];
  for (const m of md.matchAll(/!\[[^\]]*\]\(\s*([^)\s]+)[^)]*\)/g)) {
    const url = m[1];
    if (/^(\/uploads\/|https?:\/\/)/i.test(url) && !out.includes(url)) out.push(url);
    if (out.length >= max) break;
  }
  return out;
}
