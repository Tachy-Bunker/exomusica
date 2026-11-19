import { PopoutChatContent } from "../components/PopoutChatContent";

export function MiniChatWindowPage() {
  const params = new URLSearchParams(window.location.search);
  return (
    <div style={{ height: "calc(100vh / var(--page-zoom, 1))" }}>
      <PopoutChatContent initialSlug={params.get("slug")} initialName={params.get("name")} />
    </div>
  );
}
