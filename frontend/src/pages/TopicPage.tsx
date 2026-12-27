import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { api } from "../lib/api";
import { useChatDockStore } from "../lib/chatDockStore";
import { recordThreadVisit } from "../lib/phazon";

interface ChannelInfo {
  slug: string;
  name: string;
  branch?: { slug: string } | null;
}

export function TopicPage() {
  const { slug } = useParams<{ slug: string }>();
  const { search, hash } = useLocation();
  const navigate = useNavigate();
  const [unavailable, setUnavailable] = useState(false);

  useEffect(() => {
    if (!slug) return;
    let active = true;
    setUnavailable(false);
    api<ChannelInfo>(`/api/channels/${encodeURIComponent(slug)}`).then((channel) => {
      if (!active) return;
      recordThreadVisit(channel.slug);
      const dock = useChatDockStore.getState();
      const room = { slug: channel.slug, name: channel.name, branchSlug: channel.branch?.slug };
      const messageId = Number(/^#m-(\d+)$/.exec(hash)?.[1]);
      const day = new URLSearchParams(search).get("day");
      if (messageId) dock.jumpTo(room, messageId, day);
      else dock.openChat(room.slug, room.name, room.branchSlug);
      navigate({ pathname: "/telemetry", search, hash }, { replace: true });
    }).catch(() => { if (active) setUnavailable(true); });
    return () => { active = false; };
  }, [slug, search, hash, navigate]);

  return unavailable ? <p>This chat is unavailable. <Link to="/telemetry">Telemetry</Link></p> : <p role="status">Opening chat…</p>;
}
