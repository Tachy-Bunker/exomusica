import { useEffect, useState } from "react";
import { recordThreadVisit } from "../lib/phazon";
import { useParams, useNavigate, Link } from "react-router-dom";
import { api } from "../lib/api";
import { useChatDockStore } from "../lib/chatDockStore";
import { useIsDesktop } from "../lib/useIsDesktop";
import { useDocumentTitle } from "../lib/useDocumentTitle";
import { ChannelPage } from "./ChannelPage";
import { renderMarkdown } from "../lib/markdown";
import { isTypingTarget } from "../lib/isTypingTarget";
import { underlineLetter } from "../lib/underlineLetter";

interface ChannelInfo {
  slug: string;
  name: string;
  description: string | null;
  contentMarkdown: string | null;
}

export function TopicPage() {
  const { slug } = useParams<{ slug: string }>();
  useEffect(() => { if (slug) recordThreadVisit(slug); }, [slug]);
  const navigate = useNavigate();
  const [channel, setChannel] = useState<ChannelInfo | null>(null);
  const isDesktop = useIsDesktop();
  const openChat = useChatDockStore((s) => s.openChat);
  const setPageChannel = useChatDockStore((s) => s.setPageChannel);

  useEffect(() => {
    if (!channel) return;
    setPageChannel({ slug: channel.slug, name: channel.name });
    return () => setPageChannel(null);
  }, [channel, setPageChannel]);

  useEffect(() => {
    if (!isDesktop) return;
    function handleKeyDown(e: KeyboardEvent) {
      if (isTypingTarget(e.target)) return;
      if (e.code === "KeyR") navigate("/telemetry");
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isDesktop, navigate]);


  useEffect(() => {
    if (!slug) return;
    api<ChannelInfo>(`/api/channels/${slug}`).then(setChannel);
  }, [slug]);

  useDocumentTitle(channel?.name ?? "");

  useEffect(() => {
    if (isDesktop && channel) {
      // No branch slug - this is a standalone forum topic, not tied to a branch.
      openChat(channel.slug, channel.name);
    }
  }, [isDesktop, channel, openChat]);

  if (!channel) return <p>Loading…</p>;

  if (isDesktop) {
    return (
      <div>
        <p style={{ marginBottom: "0.5rem" }}>
          <Link to="/telemetry">← Telemetry</Link>{" "}
          <span style={{ fontSize: "0.85rem", color: "var(--text-dim)" }}>(R)</span>
        </p>
        <h1>
          {channel.name} <span style={{ fontSize: "0.85rem", color: "var(--text-dim)" }}>(E)</span>
        </h1>
        {channel.description && <p style={{ color: "var(--text-dim)", maxWidth: 640 }}>{channel.description}</p>}
        {channel.contentMarkdown && <div style={{ maxWidth: 640 }}>{renderMarkdown(channel.contentMarkdown, navigate)}</div>}
      </div>
    );
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "calc(calc(100dvh / var(--page-zoom, 1)) - var(--nav-height, 3.6rem) - 3rem - var(--player-height, 0px))" }}>
      <p style={{ marginBottom: "0.4rem", flexShrink: 0 }}>
        <Link to="/telemetry">← Telemetry</Link>
      </p>
      <div style={{ flex: 1, minHeight: 0 }}>
        <ChannelPage channelSlug={channel.slug} parentControlsHeight />
      </div>
    </div>
  );
}
