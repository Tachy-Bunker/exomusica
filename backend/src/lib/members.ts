import { plainExcerpt } from "./publicChannels.js";

export interface MemberRow { username: string; avatarUrl: string | null; bio: string | null; createdAt: Date; tint?: string | null; studies: number; messages: number; ghostReason?: string | null }
export interface Member { username: string; avatarUrl: string | null; bio: string; joinedAt: number; tint: string | null; studies: number; messages: number; fromDiscord: boolean }

/** Exactly what a public profile already shows (name, picture, bio, join date), plus two counts. Nothing private. */
export const shapeMember = (r: MemberRow): Member => ({
  username: r.username,
  avatarUrl: r.avatarUrl,
  bio: plainExcerpt(r.bio ?? "", 140),
  joinedAt: r.createdAt.getTime(),
  tint: typeof r.tint === "string" && /^#[0-9a-fA-F]{6}$/.test(r.tint) ? r.tint.toLowerCase() : null, // the colour they chose for their own marks (Suit); public like the rest
  studies: r.studies,
  messages: r.messages,
  fromDiscord: r.ghostReason === "DISCORD_IMPORT", // a Discord account that has not claimed its site account: it can't log in
});
