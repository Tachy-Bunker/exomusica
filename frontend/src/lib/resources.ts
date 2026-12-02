// A XenoLab resource as the site gives it to a card or a page, and the small helpers both use.

export interface ResourceItem {
  id: number;
  title: string;
  description: string | null;
  tags: string[];
  kind: string;
  fileUrl: string | null; // null while a paid resource is still locked
  filename: string;
  paid?: boolean;
  locked?: boolean;
  price?: string | null;
  payNote?: string | null;
  paypalUrl?: string | null;
  donationware?: boolean;
  previewUrl?: string | null;
  previewClip?: { title: string; url: string; start: number; end: number } | null; // a stretch of an Exomusica track, by its timestamps
  pointsReward?: { id: number; cost: number; stock: number | null } | null;
  owner: string;
  canEdit?: boolean;
  cover?: string | null;
  gallery?: string[]; // pictures and videos after the cover
  article?: string | null;
  createdAt?: string;
}

export const isVideoAddress = (u: string): boolean => /\.(mp4|m4v|webm|mov|ogv)(?:[?#][^\s]*)?$/i.test(u);

/** "83.5", "1:23" or "1:23.5" in seconds, or null when it isn't a time. */
export function parseTime(text: string): number | null {
  const t = text.trim();
  if (!t) return null;
  const m = t.match(/^(\d+):(\d{1,2}(?:\.\d+)?)$/);
  if (m) return Number(m[1]) * 60 + Number(m[2]);
  return /^\d+(\.\d+)?$/.test(t) ? Number(t) : null;
}

/** 83.5 -> "1:23.5" */
export function formatTime(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = Math.round((seconds - m * 60) * 10) / 10;
  return `${m}:${s < 10 ? "0" : ""}${s}`;
}
