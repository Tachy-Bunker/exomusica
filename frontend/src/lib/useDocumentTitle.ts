import { useEffect } from "react";

export function useDocumentTitle(title: string, enabled = true): void {
  useEffect(() => {
    if (!enabled) return;
    const previous = document.title;
    document.title = title ? `Exomusica - ${title}` : "Exomusica";
    return () => {
      document.title = previous;
    };
  }, [title, enabled]);
}
