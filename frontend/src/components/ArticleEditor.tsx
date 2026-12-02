import { api } from "../lib/api";
import type { UploadedStudyFile } from "../lib/uploadAttachment";
import { articleAudio, articleEmbed, articleExo, articleFile } from "./ArticleView";
import { StudyEditor } from "./StudyEditor";

// News posts and wiki pages are written in the same editor as studies (pictures with resizing, audio, files, an outline, a live preview that
// scrolls with the text). Their files go to the admin media folder instead of a study. Footnote notes are a study thing, so that tray is left out.
// A resource's article is written by its owner, who need not be an admin: their files are their own attachments (counted against their storage).

async function uploadMedia(blob: Blob, filename: string): Promise<UploadedStudyFile> {
  const form = new FormData();
  form.append("file", blob, filename);
  const r = await api<{ url: string; mimeType: string; filename: string }>("/api/admin/media", { method: "POST", body: form });
  if (!r?.url) throw new Error("upload failed");
  return { id: 0, url: r.url, filename: r.filename, mimeType: r.mimeType, sizeBytes: blob.size };
}

async function uploadOwn(blob: Blob, filename: string): Promise<UploadedStudyFile> {
  const form = new FormData();
  form.append("file", blob, filename);
  const r = await api<{ created: { id: number; url: string; filename: string; sizeBytes: number }[] }>("/api/attachments", { method: "POST", body: form });
  const a = r?.created?.[0];
  if (!a) throw new Error("upload failed");
  return { id: a.id, url: a.url, filename: a.filename, mimeType: blob.type || "application/octet-stream", sizeBytes: a.sizeBytes };
}

const noNote = async () => {};

export function ArticleEditor({ body, onBodyChange, onNavigate, ownFiles = false }: { body: string; onBodyChange: (next: string) => void; onNavigate: (path: string) => void; ownFiles?: boolean }) {
  const upload = ownFiles ? uploadOwn : uploadMedia;
  return (
    <StudyEditor
      body={body}
      onBodyChange={onBodyChange}
      notes={[]}
      charts={[]}
      hideNotes
      renderAudio={articleAudio}
      uploadFile={async (blob, name) => (await upload(blob, name)).url}
      uploadFileInfo={upload}
      renderFile={articleFile}
      renderEmbed={articleEmbed}
      renderExo={articleExo}
      onAddNote={noNote}
      onNavigate={onNavigate}
    />
  );
}
