import { TRACK_FORMATS, type TrackFormat } from "./trackSearch.js";
import { randomUUID } from "node:crypto";
import { mkdir, writeFile, unlink } from "node:fs/promises";
import path from "node:path";
import { prisma } from "./prisma.js";
import { signatureError } from "./fileSig.js";

const UPLOADS_DIR = path.join(process.cwd(), "uploads");

/** Refuses an upload whose bytes are not the type its extension claims (see lib/fileSig.ts). */
function requireContent(ext: string, buffer: Buffer): void {
  const problem = signatureError(ext, buffer);
  if (problem) throw new Error(problem);
}

// Deletes an attachment's disk file and DB row, and reclaims its size
// from the uploader's storage quota. Used whenever an attachment is
// being replaced (a new cover, a new PFP, etc.) - without this, the
// old file becomes orphaned but still counts against quota forever,
// eventually silently blocking all future uploads for that user.
export async function deleteAttachmentAndReclaim(attachmentId: number): Promise<void> {
  const attachment = await prisma.attachment.findUnique({ where: { id: attachmentId } });
  if (!attachment) return;
  if (attachment.storagePath.startsWith("/uploads/")) {
    try {
      await unlink(path.join(UPLOADS_DIR, attachment.storagePath.slice("/uploads/".length)));
    } catch {
      // Already gone, or never existed on disk (e.g. an external URL) - fine either way.
    }
  }
  await prisma.$transaction([
    prisma.attachment.delete({ where: { id: attachmentId } }),
    prisma.user.update({
      where: { id: attachment.uploaderId },
      data: { storageUsedBytes: { decrement: attachment.sizeBytes } },
    }),
  ]);
}

/** Keeps the human-readable filename shown to users (and offered as a
 *  download name) unique across the whole site. The actual file on disk
 *  is always saved under a random UUID name and never collides - this is
 *  purely about avoiding confusion when, say, two different users both
 *  upload something called "cover.jpg": the second becomes "cover-2.jpg". */
async function uniqueAttachmentFilename(desired: string): Promise<string> {
  const ext = path.extname(desired);
  const base = desired.slice(0, desired.length - ext.length);
  let candidate = desired;
  let n = 1;
  while (await prisma.attachment.findFirst({ where: { filename: candidate } })) {
    candidate = `${base}-${++n}${ext}`;
  }
  return candidate;
}

const ALLOWED_EMOJI_TYPES: Record<string, string> = {
  "image/png": ".png",
  "image/bmp": ".bmp",
  "image/x-ms-bmp": ".bmp",
};
const ALLOWED_EXTENSIONS = new Set([".png", ".bmp"]);

/** Saves one uploaded emoji image to disk. Returns the public URL path
 *  (served by @fastify/static under /uploads) and a filesystem-safe name
 *  derived from the original filename, for use as the emoji's default name. */
export async function saveEmojiFile(
  filename: string,
  mimeType: string,
  buffer: Buffer,
): Promise<{ url: string; suggestedName: string }> {
  // Mimetype first, but browsers disagree on what to call a BMP - fall
  // back to the file extension rather than reject a legitimate upload.
  const ext =
    ALLOWED_EMOJI_TYPES[mimeType] ??
    (ALLOWED_EXTENSIONS.has(path.extname(filename).toLowerCase()) ? path.extname(filename).toLowerCase() : null);
  if (!ext) {
    throw new Error(`unsupported image type "${mimeType}" - only PNG and BMP are accepted`);
  }
  requireContent(ext, buffer);
  const dir = path.join(UPLOADS_DIR, "emojis");
  await mkdir(dir, { recursive: true });

  const diskName = `${randomUUID()}${ext}`;
  await writeFile(path.join(dir, diskName), buffer);

  const suggestedName = path
    .basename(filename, path.extname(filename))
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, "_")
    .slice(0, 32);

  return { url: `/uploads/emojis/${diskName}`, suggestedName: suggestedName || "emoji" };
}

/** Saves a forum-message attachment for a user, enforcing their 65MB quota
 *  unless explicitly bypassed (the Discord importer bypasses it - a bulk
 *  historical backfill isn't the same thing as live upload behavior, but
 *  storageUsedBytes is still updated for accurate accounting). Returns the
 *  created Attachment row (not yet linked to a message - the caller sets
 *  messageId once the message exists). */
export async function saveMessageAttachment(
  uploaderId: number,
  filename: string,
  mimeType: string,
  buffer: Buffer,
  options: { bypassQuota?: boolean } = {},
) {
  requireContent(path.extname(filename).toLowerCase(), buffer);
  const user = await prisma.user.findUniqueOrThrow({ where: { id: uploaderId } });
  const newTotal = user.storageUsedBytes + BigInt(buffer.length);
  if (!options.bypassQuota && !user.isAdmin && newTotal > user.storageLimitBytes) {
    throw new Error(
      `this attachment would push you over your ${Number(user.storageLimitBytes) / 1024 / 1024}MB storage limit`,
    );
  }

  const dir = path.join(UPLOADS_DIR, "messages");
  await mkdir(dir, { recursive: true });
  const ext = path.extname(filename) || "";
  const diskName = `${randomUUID()}${ext}`;
  await writeFile(path.join(dir, diskName), buffer);
  const uniqueFilename = await uniqueAttachmentFilename(path.basename(filename));

  const [attachment] = await prisma.$transaction([
    prisma.attachment.create({
      data: {
        uploaderId,
        filename: uniqueFilename,
        mimeType,
        sizeBytes: buffer.length,
        storagePath: `/uploads/messages/${diskName}`,
      },
    }),
    prisma.user.update({ where: { id: uploaderId }, data: { storageUsedBytes: newTotal } }),
  ]);
  return attachment;
}

const ALLOWED_IMAGE_TYPES: Record<string, string> = {
  "image/png": ".png",
  "image/jpeg": ".jpg",
  "image/webp": ".webp",
  "image/gif": ".gif",
  "image/bmp": ".bmp",
  "image/x-ms-bmp": ".bmp", // browsers are inconsistent about which of these two they send for BMP
  "image/svg+xml": ".svg",
};

/** Saves a general site image (album cover/gallery, About-page entries).
 *  No user quota applies - these are admin-only site assets, same
 *  reasoning as emoji images. `subfolder` just keeps uploads/ organized. */
export async function saveSiteImage(
  filename: string,
  mimeType: string,
  buffer: Buffer,
  subfolder: "albums" | "about" | "guide" | "avatars" | "moire" | "og-images" | "link-icons" | "community-albums" | "branch-identity" | "artifacts",
): Promise<{ url: string }> {
  const ext =
    ALLOWED_IMAGE_TYPES[mimeType] ??
    ([".png", ".jpg", ".jpeg", ".webp", ".gif", ".bmp"].includes(path.extname(filename).toLowerCase())
      ? path.extname(filename).toLowerCase()
      : null);
  if (!ext) {
    throw new Error(`unsupported image type "${mimeType}" - PNG, JPEG, WebP, or GIF only`);
  }
  requireContent(ext, buffer);
  const dir = path.join(UPLOADS_DIR, subfolder);
  await mkdir(dir, { recursive: true });
  const diskName = `${randomUUID()}${ext}`;
  await writeFile(path.join(dir, diskName), buffer);
  return { url: `/uploads/${subfolder}/${diskName}` };
}

/** Saves a community album cover - unlike saveSiteImage (admin-only site
 *  assets, no quota), this is a regular user's own upload: it enforces
 *  the same quota as their tracks, and creates a real Attachment row so
 *  it shows up in Admin → Storage with the same migrate-to-archive.org
 *  tool, which saveSiteImage's plain file-write never gave it access to. */
export async function saveCommunityAlbumCover(uploaderId: number, filename: string, mimeType: string, buffer: Buffer) {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: uploaderId } });
  const newTotal = user.storageUsedBytes + BigInt(buffer.length);
  if (!user.isAdmin && newTotal > user.storageLimitBytes) {
    throw new Error(`this cover would push you over your ${Number(user.storageLimitBytes) / 1024 / 1024}MB storage limit`);
  }

  const ext =
    ALLOWED_IMAGE_TYPES[mimeType] ??
    ([".png", ".jpg", ".jpeg", ".webp", ".gif", ".bmp"].includes(path.extname(filename).toLowerCase()) ? path.extname(filename).toLowerCase() : null);
  if (!ext) throw new Error(`unsupported image type "${mimeType}" - PNG, JPEG, WebP, or GIF only`);

  requireContent(ext, buffer);
  const dir = path.join(UPLOADS_DIR, "community-albums");
  await mkdir(dir, { recursive: true });
  const diskName = `${randomUUID()}${ext}`;
  await writeFile(path.join(dir, diskName), buffer);
  const uniqueFilename = await uniqueAttachmentFilename(path.basename(filename));

  const [attachment] = await prisma.$transaction([
    prisma.attachment.create({
      data: { uploaderId, filename: uniqueFilename, mimeType, sizeBytes: buffer.length, storagePath: `/uploads/community-albums/${diskName}` },
    }),
    prisma.user.update({ where: { id: uploaderId }, data: { storageUsedBytes: newTotal } }),
  ]);
  return attachment;
}

const ALLOWED_MEDIA_TYPES: Record<string, string> = {
  "image/png": ".png",
  "image/jpeg": ".jpg",
  "image/webp": ".webp",
  "image/gif": ".gif",
  "audio/mpeg": ".mp3",
  "audio/wav": ".wav",
  "audio/ogg": ".ogg",
  "audio/flac": ".flac",
  "video/mp4": ".mp4",
  "video/webm": ".webm",
  "video/quicktime": ".mov",
  "video/x-matroska": ".mkv",
  "text/plain": ".txt",
};

/** General-purpose media upload for embedding in wiki pages, blog posts,
 *  and anywhere else that isn't a forum message attachment or an
 *  album/emoji/about image specifically. No user quota - admin-only. */
export async function saveMediaFile(filename: string, mimeType: string, buffer: Buffer): Promise<{ url: string; mimeType: string }> {
  const ext = ALLOWED_MEDIA_TYPES[mimeType] ?? path.extname(filename).toLowerCase();
  if (!ext) {
    throw new Error(`unsupported file type "${mimeType}"`);
  }
  requireContent(ext, buffer);
  const dir = path.join(UPLOADS_DIR, "media");
  await mkdir(dir, { recursive: true });
  const diskName = `${randomUUID()}${ext}`;
  await writeFile(path.join(dir, diskName), buffer);
  return { url: `/uploads/media/${diskName}`, mimeType };
}

const ALLOWED_FONT_TYPES: Record<string, string> = {
  "font/otf": "opentype",
  "font/ttf": "truetype",
  "font/woff": "woff",
  "font/woff2": "woff2",
  "application/vnd.ms-opentype": "opentype",
  "application/x-font-opentype": "opentype",
  "application/x-font-ttf": "truetype",
  "application/octet-stream": "", // browsers often send this for font files; fall back to extension
};

const FONT_EXT_FORMAT: Record<string, string> = {
  ".otf": "opentype",
  ".ttf": "truetype",
  ".woff": "woff",
  ".woff2": "woff2",
};

/** Saves an admin-uploaded font file. Returns the public URL and the CSS
 *  @font-face format string it needs (not guessable from mimetype alone -
 *  browsers are inconsistent about what mimetype they send for fonts, so
 *  the file extension is the more reliable signal here). */
export async function saveFontFile(filename: string, mimeType: string, buffer: Buffer): Promise<{ url: string; format: string }> {
  const ext = path.extname(filename).toLowerCase();
  const format = FONT_EXT_FORMAT[ext] ?? ALLOWED_FONT_TYPES[mimeType];
  if (!format) {
    throw new Error(`unsupported font type - use OTF, TTF, WOFF, or WOFF2`);
  }
  requireContent(ext, buffer);
  const dir = path.join(UPLOADS_DIR, "fonts");
  await mkdir(dir, { recursive: true });
  const diskName = `${randomUUID()}${ext || ".font"}`;
  await writeFile(path.join(dir, diskName), buffer);
  return { url: `/uploads/fonts/${diskName}`, format };
}

const ALLOWED_SOUND_TYPES: Record<string, string> = {
  "audio/mpeg": ".mp3",
  "audio/wav": ".wav",
  "audio/ogg": ".ogg",
};

/** Saves an admin-uploaded notification sound clip. */
/** An admin's own audio file for an album track, kept on this server (for when an external host doesn't work). Any of the seven track formats. */
export async function saveTrackFile(filename: string, _mimeType: string, buffer: Buffer): Promise<{ url: string; format: TrackFormat }> {
  const ext = path.extname(filename).toLowerCase();
  const format = TRACK_FORMATS[ext];
  if (!format) throw new Error("unsupported audio type - use MP3, WAV, OGG, Opus, M4A, AAC or FLAC");
  requireContent(ext, buffer);
  const dir = path.join(UPLOADS_DIR, "tracks");
  await mkdir(dir, { recursive: true });
  const diskName = `${randomUUID()}${ext}`;
  await writeFile(path.join(dir, diskName), buffer);
  return { url: `/uploads/tracks/${diskName}`, format };
}

export async function saveSoundFile(filename: string, mimeType: string, buffer: Buffer): Promise<{ url: string }> {
  const ext = ALLOWED_SOUND_TYPES[mimeType] ?? path.extname(filename).toLowerCase();
  if (![".mp3", ".wav", ".ogg"].includes(ext)) {
    throw new Error("unsupported sound type - use MP3, WAV, or OGG");
  }
  requireContent(ext, buffer);
  const dir = path.join(UPLOADS_DIR, "sounds");
  await mkdir(dir, { recursive: true });
  const diskName = `${randomUUID()}${ext}`;
  await writeFile(path.join(dir, diskName), buffer);
  return { url: `/uploads/sounds/${diskName}` };
}

const ALLOWED_AUDIO_TYPES: Record<string, string> = {
  "audio/mpeg": ".mp3",
  "audio/mp3": ".mp3",
  "audio/wav": ".wav",
  "audio/x-wav": ".wav",
  "audio/wave": ".wav",
  "audio/vnd.wave": ".wav",
  "audio/flac": ".flac",
  "audio/x-flac": ".flac",
  "audio/ogg": ".ogg",
  "application/ogg": ".ogg",
  "audio/aac": ".aac",
  "audio/x-aac": ".aac",
  "audio/mp4": ".m4a",
  "audio/x-m4a": ".m4a",
  "audio/m4a": ".m4a",
  "audio/opus": ".opus",
  "audio/webm": ".webm",
};

/** Saves a user-uploaded track audio file, enforcing the same 65MB quota
 *  as message attachments (reusing the exact same Attachment row + quota
 *  accounting) - this is what makes it show up in Admin → Storage with the
 *  same migrate-to-archive.org tool already built for message uploads. The
 *  Attachment isn't linked to a message; the caller links it to a
 *  CommunityTrack via attachmentId once the track row exists. */
export async function saveCommunityTrackAudio(uploaderId: number, filename: string, mimeType: string, buffer: Buffer) {
  const ext = ALLOWED_AUDIO_TYPES[mimeType] ?? null;
  if (!ext) throw new Error(`unsupported audio type "${mimeType}"`);

  const user = await prisma.user.findUniqueOrThrow({ where: { id: uploaderId } });
  const newTotal = user.storageUsedBytes + BigInt(buffer.length);
  if (!user.isAdmin && newTotal > user.storageLimitBytes) {
    throw new Error(`this file would push you over your ${Number(user.storageLimitBytes) / 1024 / 1024}MB storage limit`);
  }

  requireContent(ext, buffer);
  const dir = path.join(UPLOADS_DIR, "community-tracks");
  await mkdir(dir, { recursive: true });
  const diskName = `${randomUUID()}${ext}`;
  await writeFile(path.join(dir, diskName), buffer);
  const uniqueFilename = await uniqueAttachmentFilename(path.basename(filename));

  const [attachment] = await prisma.$transaction([
    prisma.attachment.create({
      data: {
        uploaderId,
        filename: uniqueFilename,
        mimeType,
        sizeBytes: buffer.length,
        storagePath: `/uploads/community-tracks/${diskName}`,
      },
    }),
    prisma.user.update({ where: { id: uploaderId }, data: { storageUsedBytes: newTotal } }),
  ]);
  return attachment;
}

/** Saves a sample bank upload - deliberately permissive on file type
 *  (audio, synth patches, DSP scripts are all fair game here, unlike the
 *  audio-only whitelist for finished tracks) but still enforces the same
 *  65MB quota via the same Attachment accounting. */
export async function saveSampleBankFile(uploaderId: number, filename: string, mimeType: string, buffer: Buffer) {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: uploaderId } });
  const newTotal = user.storageUsedBytes + BigInt(buffer.length);
  if (!user.isAdmin && newTotal > user.storageLimitBytes) {
    throw new Error(`this file would push you over your ${Number(user.storageLimitBytes) / 1024 / 1024}MB storage limit`);
  }

  requireContent(path.extname(filename).toLowerCase(), buffer);
  const dir = path.join(UPLOADS_DIR, "sample-bank");
  await mkdir(dir, { recursive: true });
  const ext = path.extname(filename) || "";
  const diskName = `${randomUUID()}${ext}`;
  await writeFile(path.join(dir, diskName), buffer);
  const uniqueFilename = await uniqueAttachmentFilename(path.basename(filename));

  const [attachment] = await prisma.$transaction([
    prisma.attachment.create({
      data: {
        uploaderId,
        filename: uniqueFilename,
        mimeType,
        sizeBytes: buffer.length,
        storagePath: `/uploads/sample-bank/${diskName}`,
      },
    }),
    prisma.user.update({ where: { id: uploaderId }, data: { storageUsedBytes: newTotal } }),
  ]);
  return attachment;
}

export { UPLOADS_DIR };

const ALLOWED_GALLERY_VIDEO_TYPES: Record<string, string> = {
  "video/mp4": ".mp4",
  "video/quicktime": ".mov",
};

/** Album gallery items specifically can be images OR short video clips
 *  (MOV/MP4) - cover art stays image-only via saveSiteImage above. */
export async function saveGalleryFile(filename: string, mimeType: string, buffer: Buffer): Promise<{ url: string; kind: "image" | "video" }> {
  const videoExt = ALLOWED_GALLERY_VIDEO_TYPES[mimeType] ?? (path.extname(filename).toLowerCase() === ".mov" || path.extname(filename).toLowerCase() === ".mp4" ? path.extname(filename).toLowerCase() : null);
  if (videoExt) {
    requireContent(videoExt, buffer);
    const dir = path.join(UPLOADS_DIR, "albums");
    await mkdir(dir, { recursive: true });
    const diskName = `${randomUUID()}${videoExt}`;
    await writeFile(path.join(dir, diskName), buffer);
    return { url: `/uploads/albums/${diskName}`, kind: "video" };
  }
  const { url } = await saveSiteImage(filename, mimeType, buffer, "albums");
  return { url, kind: "image" };
}

/** Stores a transmission's audio or image under uploads/signal/. Lossless audio is welcome; the caller has already checked the type. */
export async function saveSignalMedia(ext: string, buffer: Buffer): Promise<{ url: string }> {
  requireContent(ext, buffer);
  const dir = path.join(UPLOADS_DIR, "signal");
  await mkdir(dir, { recursive: true });
  const diskName = `${randomUUID()}${ext}`;
  await writeFile(path.join(dir, diskName), buffer);
  return { url: `/uploads/signal/${diskName}` };
}
