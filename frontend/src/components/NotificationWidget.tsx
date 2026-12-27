import { useEffect, useRef, useState } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { useIsDesktop } from "../lib/useIsDesktop";
import { useChatDockStore } from "../lib/chatDockStore";
import { useVolumeMixerStore } from "../lib/volumeMixerStore";
import { DigestCard, useActivityDigest } from "./DigestCard";

function playNotificationSound(url: string) {
  const audio = new Audio(url);
  audio.volume = useVolumeMixerStore.getState().notifications;
  audio.play().catch(() => {});
}

interface Notification {
  id: number;
  eventKey: string;
  channelSlug: string | null;
  messageId: number | null;
  title: string;
  body: string;
  read: boolean;
  createdAt: string;
}

interface RecentMessage {
  id: number;
  channelSlug: string;
  channelName: string;
  authorUsername: string;
  excerpt: string;
  unixTimestamp: number;
}

interface SoundPref {
  key: string;
  soundUrl: string | null;
}

const POLL_MS = 20000;

export function NotificationWidget({ offsetRight = 0, inline = false }: { offsetRight?: number; inline?: boolean }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const isDesktop = useIsDesktop();
  const isHomepage = location.pathname === "/";
  const [open, setOpen] = useState(false);
  const { digest, last, close } = useActivityDigest();
  const [digestSeen, setDigestSeen] = useState(false);
  const [activitySeenThrough, setActivitySeenThrough] = useState<number | null>(null);
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [recent, setRecent] = useState<RecentMessage[]>([]);
  const seenNotificationIds = useRef<Set<number>>(new Set());
  const seenRecentIds = useRef<Set<number>>(new Set());
  const soundPrefs = useRef<Map<string, string | null>>(new Map());
  const followedSlugs = useRef<Set<string>>(new Set());
  const hasLoadedOnce = useRef(false);

  useEffect(() => {
    if (!user) return;
    api<SoundPref[]>("/api/account/sound-prefs").then((prefs) => {
      soundPrefs.current = new Map(prefs.map((p) => [p.key, p.soundUrl]));
    });
    api<string[]>("/api/account/followed-channels").then((slugs) => {
      followedSlugs.current = new Set(slugs);
    });
  }, [user]);

  useEffect(() => {
    let cancelled = false;

    async function poll() {
      if (!user) {
        // Logged out: only the public recent-activity feed applies - no
        // personal notifications, no per-user sound preferences to honor.
        const recentList = await api<RecentMessage[]>("/api/recent-messages?limit=3");
        if (!cancelled) {
          setRecent(recentList);
          setActivitySeenThrough((previous) => previous ?? recentList[0]?.id ?? null);
        }
        return;
      }
      const username = user.username;
      const [notifList, recentList] = await Promise.all([
        api<Notification[]>("/api/notifications"),
        api<RecentMessage[]>("/api/recent-messages?limit=3"),
      ]);
      if (cancelled) return;

      for (const n of notifList) {
        if (hasLoadedOnce.current && !seenNotificationIds.current.has(n.id)) {
          const soundUrl = soundPrefs.current.get(n.eventKey);
          if (soundUrl) playNotificationSound(soundUrl);
        }
        seenNotificationIds.current.add(n.id);
      }

      // Unfollowed-topic attention ping - site-wide, not tied to whichever
      // page you're currently on, since the whole point is to get your
      // attention when you're looking at something else entirely.
      for (const m of recentList) {
        const isNew = hasLoadedOnce.current && !seenRecentIds.current.has(m.id);
        const isOwnPost = m.authorUsername === username;
        const isFollowed = followedSlugs.current.has(m.channelSlug);
        if (isNew && !isOwnPost && !isFollowed) {
          const soundUrl = soundPrefs.current.get("message_other_topic");
          if (soundUrl) playNotificationSound(soundUrl);
        }
        seenRecentIds.current.add(m.id);
      }

      hasLoadedOnce.current = true;
      setNotifications(notifList);
      setRecent(recentList);
      setActivitySeenThrough((previous) => previous ?? recentList[0]?.id ?? null);
    }

    const refresh = () => { void poll().catch(() => undefined); };
    refresh();
    const interval = setInterval(refresh, POLL_MS);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [user]);

  const unread = notifications.filter((n) => !n.read).length;
  const hasNewActivity = !!digest && !digestSeen
    || recent.some((message) => activitySeenThrough !== null && message.id > activitySeenThrough && message.authorUsername !== user?.username);

  async function handleOpen() {
    setOpen((v) => !v);
    if (!open) {
      if (digest) setDigestSeen(true);
      setActivitySeenThrough(recent[0]?.id ?? null);
    }
    if (!open && unread > 0) {
      const readIds = new Set(notifications.map((n) => n.id));
      await api("/api/notifications/read-all", { method: "POST" }).then(() => {
        setNotifications((prev) => prev.map((n) => readIds.has(n.id) ? { ...n, read: true } : n));
      }).catch(() => undefined);
    }
  }

  function openMessage(slug: string, name: string | undefined, unix: number, id: number) {
    const iso = new Date(unix * 1000).toISOString().slice(0, 10);
    const today = new Date().toISOString().slice(0, 10);
    const known = useChatDockStore.getState().recents.find((r) => r.slug === slug);
    useChatDockStore.getState().jumpTo({ slug, name: name ?? known?.name ?? slug, branchSlug: known?.branchSlug }, id, iso === today ? null : iso);
  }

  function handleNotificationClick(n: Notification) {
    setOpen(false);
    if (n.eventKey === "pm" && n.channelSlug) {
      navigate(`/pms/${n.channelSlug}`);
      return;
    }
    if (n.eventKey === "welcome_buddy" && n.channelSlug) {
      navigate(`/topic/${n.channelSlug}?say=${encodeURIComponent(n.body)}`);
      return;
    }
    if (n.channelSlug && n.messageId) {
      openMessage(n.channelSlug, recent.find((r) => r.channelSlug === n.channelSlug)?.channelName, Math.floor(new Date(n.createdAt).getTime() / 1000), n.messageId);
    }
  }

  function handleRecentClick(m: RecentMessage) {
    setOpen(false);
    openMessage(m.channelSlug, m.channelName, m.unixTimestamp, m.id);
  }

  return (
    <div
      style={
        inline
          ? { position: "relative", display: "inline-flex" }
          : {
              position: "fixed",
              zIndex: 40,
              right: isDesktop ? `calc(1rem + ${offsetRight}px)` : "1rem",
              ...(isDesktop
                ? isHomepage
                  ? { bottom: "calc(1.2rem + var(--player-height, 0px))" }
                  : { top: "4.4rem" }
                : { top: "0.9rem" }),
            }
      }
    >
      <button
        className={`btn notif-bell ${!open && (unread > 0 || hasNewActivity) ? "notif-bell-active" : ""}`}
        onClick={handleOpen}
        style={{
          borderRadius: "50%",
          width: "2.6rem",
          height: "2.6rem",
          padding: 0,
          position: "relative",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
        title="Notifications"
        aria-label={unread ? `Notifications, ${unread} unread` : hasNewActivity ? "Notifications, new activity" : "Notifications"}
        aria-expanded={open}
      >
        <svg width="33" height="33" viewBox="0 0 24 24" fill="currentColor" xmlns="http://www.w3.org/2000/svg">
          <path d="M10,20h4a2,2,0,0,1-4,0Zm8-4V10a6,6,0,0,0-5-5.91V3a1,1,0,0,0-2,0V4.09A6,6,0,0,0,6,10v6L4,18H20Z" />
        </svg>
        {(unread > 0 || hasNewActivity) && (
          <span className={`notif-badge${unread > 0 ? " notif-badge-count" : ""}`} aria-hidden="true">
            {unread > 0 ? (unread > 99 ? "99+" : unread) : null}
          </span>
        )}
      </button>
      {open && (
        <div
          onClick={(event) => {
            if ((event.target as Element).closest("a")) setOpen(false);
          }}
          style={{
            position: "absolute",
            right: 0,
            zIndex: 47,
            ...(inline ? { top: "calc(100% + 0.5rem)" } : isHomepage && isDesktop ? { bottom: "calc(100% + 0.5rem)" } : { top: "calc(100% + 0.5rem)" }),
            width: "min(340px, calc(100vw - 2rem))",
            maxHeight: "min(480px, 70dvh)",
            overflowY: "auto",
            background: "var(--bg-elevated)",
            border: "1px solid var(--border)",
            borderRadius: "var(--radius)",
            boxShadow: "0 12px 30px rgba(0,0,0,0.4)",
          }}
        >
          <div style={{ padding: "0.5rem 0.7rem", borderBottom: "1px solid var(--border)" }}>
            <strong style={{ fontSize: "0.85rem" }}>Notifications</strong>
          </div>
          {digest && <DigestCard digest={digest} last={last} close={close} />}
          {user && !digest && notifications.length === 0 && recent.length === 0 && <p style={{ padding: "0.7rem 0.7rem 0.3rem", fontSize: "0.8rem", color: "var(--text-dim)" }}>Nothing yet.</p>}
          {user &&
            (() => {
            const priorityKeys = new Set(["mention", "message_followed_topic"]);
            const priority = notifications.filter((n) => priorityKeys.has(n.eventKey));
            const other = notifications.filter((n) => !priorityKeys.has(n.eventKey));
            const renderNotification = (n: (typeof notifications)[number]) => (
              <div
                key={n.id}
                onClick={() => handleNotificationClick(n)}
                style={{
                  padding: "0.5rem 0.7rem",
                  borderBottom: "1px solid var(--border)",
                  cursor: n.channelSlug ? "pointer" : "default",
                  fontSize: "0.8rem",
                }}
              >
                <div style={{ fontWeight: 600 }}>{n.title}</div>
                <div style={{ color: "var(--text-dim)" }}>{n.body}</div>
              </div>
            );
            return (
              <>
                {priority.length > 0 && (
                  <>
                    <div style={{ padding: "0.3rem 0.7rem", fontSize: "0.7rem", textTransform: "uppercase", color: "var(--accent-forum)" }}>Priority</div>
                    {priority.map(renderNotification)}
                  </>
                )}
                {other.length > 0 && (
                  <>
                    <div style={{ padding: "0.3rem 0.7rem", fontSize: "0.7rem", textTransform: "uppercase", color: "var(--text-dim)" }}>Other</div>
                    {other.map(renderNotification)}
                  </>
                )}
              </>
            );
          })()}

          <div style={{ padding: "0.4rem 0.7rem", fontSize: "0.7rem", textTransform: "uppercase", color: "var(--text-dim)", borderTop: "1px solid var(--border)" }}>
            Recent activity - any topic
          </div>
          {recent.map((m) => (
            <div
              key={m.id}
              onClick={() => handleRecentClick(m)}
              style={{ padding: "0.5rem 0.7rem", borderBottom: "1px solid var(--border)", cursor: "pointer", fontSize: "0.8rem" }}
            >
              <div style={{ color: "var(--text-dim)", fontSize: "0.7rem" }}>{m.channelName}</div>
              <div>
                <strong>{m.authorUsername}</strong>: {m.excerpt}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
