import { useState } from "react";

export function useLightbox() {
  const [index, setIndex] = useState<number | null>(null);
  return { index, open: setIndex, close: () => setIndex(null) };
}

export interface GalleryItem { url: string; kind?: "image" | "video"; alt?: string }

export function GalleryLightbox({ images, index, onClose, onNavigate }: { images: GalleryItem[]; index: number; onClose: () => void; onNavigate: (i: number) => void }) {
  const item = images[index];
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
