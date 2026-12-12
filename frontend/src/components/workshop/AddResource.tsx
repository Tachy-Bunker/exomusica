import { useRef, useState } from "react";
import { api } from "../../lib/api";

/** The form to add a resource on the Workshop: its file, title, tags and donationware, and optionally a preview and its pictures. */
export function AddResource({ onAdded }: { onAdded: () => void }) {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [tags, setTags] = useState("");
  const [donationware, setDonationware] = useState(false);
  const [previewFile, setPreviewFile] = useState("");
  const [previewLink, setPreviewLink] = useState("");
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const coverInputRef = useRef<HTMLInputElement>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);
  const previewRef = useRef<HTMLInputElement>(null);

  async function upload() {
    const file = fileInputRef.current?.files?.[0];
    if (!file) { setError("Choose a file first."); return; }
    if (!title.trim()) { setError("Give it a title."); return; }
    setError(null);
    const formData = new FormData();
    formData.append("title", title.trim());
    if (description.trim()) formData.append("description", description.trim());
    formData.append("tags", tags);
    formData.append("donationware", donationware ? "true" : "false");
    formData.append("file", file);
    const cover = coverInputRef.current?.files?.[0];
    if (cover) formData.append("cover", cover);
    for (const g of Array.from(galleryInputRef.current?.files ?? []).slice(0, 3)) formData.append("gallery", g);
    const prev = previewRef.current?.files?.[0];
    if (prev) formData.append("preview", prev); else if (previewLink.trim()) formData.append("previewLink", previewLink.trim());
    try {
      await api("/api/sample-bank", { method: "POST", body: formData });
      setTitle(""); setDescription(""); setTags(""); setDonationware(false);
      for (const r of [fileInputRef, coverInputRef, galleryInputRef, previewRef]) if (r.current) r.current.value = "";
      setPreviewLink(""); setPreviewFile("");
      onAdded();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed");
    }
  }

  return (
    <div className="xl-form" data-testid="add-resource">
      <input placeholder="Title" value={title} onChange={(e) => setTitle(e.target.value)} aria-label="Sample title" />
      <input placeholder="Description (optional)" value={description} onChange={(e) => setDescription(e.target.value)} aria-label="Description" />
      <input placeholder="Tags, comma separated (field-recording, water, granular)" value={tags} onChange={(e) => setTags(e.target.value)} aria-label="Tags" />
      <label><input type="checkbox" checked={donationware} onChange={(e) => setDonationware(e.target.checked)} /> Donationware: free to use, and people are asked to donate</label>
      <label className="xl-file"><span className="home-dim">The file</span><input ref={fileInputRef} type="file" aria-label="Resource file" /></label>
      <label className="xl-file"><span className="home-dim">A short audio preview (optional; people hear it before they have the file). You can take one from an Exomusica track afterwards.</span><input ref={previewRef} type="file" accept="audio/*" aria-label="Preview audio" data-testid="resource-preview" onChange={(e) => setPreviewFile(e.target.files?.[0]?.name ?? "")} /></label>
      {!previewFile && <input placeholder="…or a link to a preview (https://…)" value={previewLink} onChange={(e) => setPreviewLink(e.target.value)} aria-label="Preview link" />}
      <label className="xl-file"><span className="home-dim">Cover image (optional)</span><input ref={coverInputRef} type="file" accept="image/*" aria-label="Cover image" data-testid="resource-cover" /></label>
      <label className="xl-file"><span className="home-dim">Gallery, up to 3 images (optional; videos and more can be linked after it is added)</span><input ref={galleryInputRef} type="file" accept="image/*" multiple aria-label="Gallery images" data-testid="resource-gallery" onChange={(e) => { if (e.target.files && e.target.files.length > 3) setError("A gallery holds up to 3 images: only the first 3 will be added."); }} /></label>
      {error && <p className="an-err" role="alert">{error}</p>}
      <div className="xl-form-row"><button className="btn btn-primary" onClick={upload}>Upload</button></div>
    </div>
  );
}
