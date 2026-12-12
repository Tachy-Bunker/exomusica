// A XenoLab resource as the site gives it to a card or a page, and the small helpers both use.

export interface ResourceItem {
  id: number;
  title: string;
  description: string | null;
  tags: string[];
  kind: string;
  fileUrl: string | null; // null while a paid resource is still locked
  filename: string;
  linked?: boolean; // the download is a link to another page (a releases page), not an uploaded file
  paid?: boolean;
  locked?: boolean;
  price?: string | null;
  priceCents?: number | null; // what the Workshop cart charges (paid resources only)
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

/** The kind shown after the owner's name: a link when the download is one, otherwise the file's kind. "other" (a file that is none of the known kinds) is not shown. */
export function kindWord(item: { kind: string; linked?: boolean }): string | null {
  if (item.linked) return "link";
  return item.kind === "OTHER" ? null : item.kind.toLowerCase();
}

/** A download button's link attributes: an uploaded file downloads, a link opens in a new tab. */
export const downloadAttrs = (item: { linked?: boolean; filename: string }) =>
  item.linked ? { target: "_blank", rel: "noopener noreferrer" } : { download: item.filename };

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
