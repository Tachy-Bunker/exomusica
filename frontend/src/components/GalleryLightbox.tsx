import { useEffect, useState } from "react";

export function useLightbox() {
  const [index, setIndex] = useState<number | null>(null);
  return { index, open: setIndex, close: () => setIndex(null) };
}

export interface GalleryItem { url: string; kind?: "image" | "video"; alt?: string }

export function GalleryLightbox({ images, index, onClose, onNavigate }: { images: GalleryItem[]; index: number; onClose: () => void; onNavigate: (i: number) => void }) {
  const item = images[index];
  // While the pictures are open, the arrow keys move between them and Escape closes them. This listener runs before the player's (capture on the
  // window, and it stops the event there), so the arrows never seek the song underneath.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") { e.preventDefault(); e.stopImmediatePropagation(); onClose(); return; }
      if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.key === "ArrowLeft" && index > 0) onNavigate(index - 1);
      else if (e.key === "ArrowRight" && index < images.length - 1) onNavigate(index + 1);
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [index, images.length, onClose, onNavigate]);
  return (
    <div
      onClick={onClose}
      style={{
        position: "fixed",
        inset: 0,
        background: "rgba(0,0,0,0.9)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        zIndex: 200,
      }}
    >
      {index > 0 && (
        <button
          className="btn"
          style={{ position: "absolute", left: "1rem", fontSize: "1.5rem" }}
          onClick={(e) => {
            e.stopPropagation();
            onNavigate(index - 1);
          }}
        >
          ‹
        </button>
      )}
      {item.kind === "video"
        ? <video src={item.url} controls autoPlay onClick={(e) => e.stopPropagation()} style={{ maxWidth: "calc(90vw / var(--page-zoom, 1))", maxHeight: "calc(90vh / var(--page-zoom, 1))" }} />
        : <img src={item.url} alt={item.alt ?? ""} style={{ maxWidth: "calc(90vw / var(--page-zoom, 1))", maxHeight: "calc(90vh / var(--page-zoom, 1))", objectFit: "contain" }} />}
      {index < images.length - 1 && (
        <button
          className="btn"
          style={{ position: "absolute", right: "1rem", fontSize: "1.5rem" }}
          onClick={(e) => {
            e.stopPropagation();
            onNavigate(index + 1);
          }}
        >
          ›
        </button>
      )}
    </div>
  );
}
