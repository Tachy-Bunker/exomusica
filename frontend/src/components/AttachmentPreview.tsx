import { useState } from "react";
import { createPortal } from "react-dom";
import { VoiceStrip } from "./VoiceStrip";
import { GalleryLightbox, type GalleryItem } from "./GalleryLightbox";
import { isVoiceNoteName } from "../lib/voiceNoteUpload";

interface AttachmentInfo {
  id: number;
  filename: string;
  url: string;
  sizeBytes: number;
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function guessKind(filename: string): "image" | "audio" | "video" | "text" | "other" {
  const ext = filename.split(".").pop()?.toLowerCase() ?? "";
  if (["png", "jpg", "jpeg", "gif", "webp"].includes(ext)) return "image";
  if (["mp3", "wav", "ogg", "opus", "flac", "m4a", "aac"].includes(ext)) return "audio";
  if (["mp4", "webm", "mov"].includes(ext)) return "video";
  if (["txt", "md", "log"].includes(ext)) return "text";
  return "other";
}

/** One attachment. With `onExpand` (the message's gallery), a picture opens in the lightbox and a video gets an Enlarge button. */
export function AttachmentPreview({ attachment, messageId, onExpand }: { attachment: AttachmentInfo; messageId?: number; onExpand?: () => void }) {
  const kind = guessKind(attachment.filename);
  const filenameLabel = (
    <div style={{ fontSize: "0.7rem", color: "var(--text-dim)", marginTop: "0.3rem" }}>{attachment.filename}</div>
  );

  if (kind === "image") {
    const picture = <img src={attachment.url} alt={attachment.filename} style={{ maxWidth: 320, maxHeight: 240, borderRadius: "var(--radius)", display: "block" }} />;
    return (
      <div>
        {filenameLabel}
        {onExpand
          ? <button type="button" className="chat-media-btn" onClick={onExpand} aria-label={`Enlarge ${attachment.filename}`}>{picture}</button>
          : <a href={attachment.url} target="_blank" rel="noreferrer">{picture}</a>}
      </div>
    );
  }
  if (kind === "audio") {
    const voice = isVoiceNoteName(attachment.filename);
    return (
      <div data-testid={voice ? "voice-note-message" : undefined}>
        {voice ? <div style={{ fontSize: "0.75rem", color: "var(--text-dim)", marginTop: "0.3rem" }}>🎙 Voice note</div> : filenameLabel}
        {voice && messageId ? <VoiceStrip id={attachment.id} url={attachment.url} messageId={messageId} /> : <audio controls src={attachment.url} style={{ display: "block", width: "100%", maxWidth: 320 }} />}
      </div>
    );
  }
  if (kind === "video") {
    return (
      <div>
        {filenameLabel}
        <video controls src={attachment.url} style={{ display: "block", maxWidth: 320, borderRadius: "var(--radius)" }} />
        {onExpand && <button type="button" className="btn" onClick={onExpand} style={{ marginTop: "0.3rem", fontSize: "0.75rem" }}>⤢ Enlarge</button>}
      </div>
    );
  }
  return (
    <a
      href={attachment.url}
      target="_blank"
      rel="noreferrer"
      className="btn"
      style={{ display: "inline-block", marginTop: "0.3rem", fontSize: "0.8rem" }}
    >
      📎 {attachment.filename} ({formatSize(attachment.sizeBytes)})
    </a>
  );
}

/**
 * A message's attachments. Its pictures and videos open in the album gallery's lightbox, with arrows through all of them;
 * the rest show as before. The lightbox sits on the page (not inside the message), so the chat's layout can't clip it.
 */
export function MessageAttachments({ attachments, messageId }: { attachments: AttachmentInfo[]; messageId?: number }) {
  const [open, setOpen] = useState<number | null>(null);
  const media = attachments.filter((a) => ["image", "video"].includes(guessKind(a.filename)));
  const items: GalleryItem[] = media.map((a) => ({ url: a.url, alt: a.filename, kind: guessKind(a.filename) === "video" ? "video" : "image" }));
  return (
    <>
      {attachments.map((a) => {
        const at = media.indexOf(a);
        return <AttachmentPreview key={a.id} attachment={a} messageId={messageId} onExpand={at >= 0 ? () => setOpen(at) : undefined} />;
      })}
      {open !== null && items[open] && createPortal(
        <GalleryLightbox images={items} index={open} onClose={() => setOpen(null)} onNavigate={setOpen} />,
        document.body,
      )}
    </>
  );
}
