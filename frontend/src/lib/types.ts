export interface PlayableTrackDTO {
  id: number;
  title: string;
  fileUrl: string;
  format: string;
  durationSeconds: number | null;
  position: number;
  albumTitle: string;
  albumSlug: string;
  coverArtUrl: string | null;
  composer: string;
  branchSlug: string | null;
  bookmarks: { label: string; timestampSeconds: number }[];
  replayGainDb: number | null;
  source: "official" | "community";
  genres: string[];
  /** For a file that is not a track of an album (a chat attachment): where it came from, as a link the player can show. */
  origin?: { label: string; href: string } | null;
}

export interface MessageDTO {
  id: number;
  channelId: number;
  authorId: number;
  authorUsername: string;
  authorAvatarUrl: string | null;
  /** One line the author chose to show under their posts (null when they have none). */
  authorSignature?: string | null;
  unixTimestamp: number;
  replyToId: number | null;
  replyPreview: { id: number; authorUsername: string; excerpt: string } | null;
  contentRaw: string;
  attachments: { id: number; filename: string; url: string; sizeBytes: number }[];
  isDeleted: boolean;
  editedAt: number | null;
  reactions: { emojiId: number; emojiName: string; usernames: string[] }[];
  embeds: PlayableTrackDTO[];
  /** text | cq | report | poll | ab | clip. contentRaw always holds a readable version. */
  kind?: string;
  data?: unknown;
}

export interface Branch {
  id: number;
  slug: string;
  name: string;
  description: string | null;
  coverArtUrl: string | null;
  hidden?: boolean; // only present on the admin listing, not the public one
  visibility?: "VISIBLE" | "HIDDEN" | "BABY_CRYSTALS";
  chartHidden?: boolean;
  /** hidden branches: the milestone key that gates the sealed room's door (null: none) */
  sealedGate?: string | null;
  crystalCount?: number;
  fontId?: number | null;
  font?: { familyName: string; fileUrl: string; format: string } | null;
  parentId: number | null;
  mapEdgeStyle?: "organic" | "corrupted";
  isAnchor?: boolean;
  guideAssetId?: number | null;
  guideAsset?: { id: number; name: string; gifUrl: string } | null;
  voiceoverUrl?: string | null;
  voiceoverText?: string | null;
  posX: number | null;
  posY: number | null;
  ogTitle?: string | null;
  ogDescription?: string | null;
  ogImageUrl?: string | null;
  identityColor?: string | null;
  identityGlyph?: string | null;
  identityImageUrl?: string | null;
  longDescription?: string | null;
  identitySecondaryImageUrl?: string | null;
  identityBgOpacity?: number | null;
  artColor?: string | null; // colour of the generated picture for albums with no cover (null = the branch's colour)
  artOpacity?: number | null; // how strongly that picture's lines show (null = full)
  artTheme?: "dark" | "light" | null; // its ground (null = dark)
  reactionEmojiIds?: number[];
  channel: { id: number; slug: string; discordChannelId: string | null; discordWebhookUrl: string | null } | null;
}

export interface BranchAlbum {
  id: number;
  slug: string;
  title: string;
  composer: string;
  coverArtUrl: string | null;
  previewTrack: PlayableTrackDTO | null;
}
