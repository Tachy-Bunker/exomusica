import { lazy, Suspense, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { create } from "zustand";
import { useLocation, useNavigate } from "react-router-dom";
import { useIsDesktop } from "../lib/useIsDesktop";
import { useFixedPortalRoot } from "../lib/useFixedPortalRoot";
import { useChatDockStore } from "../lib/chatDockStore";
import { Loading } from "./Loading";

const LogPage = lazy(() => import("../pages/LogPage").then((m) => ({ default: m.LogPage })));
type LogMode = "closed" | "inline" | "floating";

export function logPathOf(value: string) {
  const path = value.split(/[?#]/, 1)[0].replace(/\/$/, "");
  return /^\/(?:wiki|news)(?:\/[\w%.-]+)?$/.test(path) ? path : "/wiki";
}

export const useLogWidget = create<{
  mode: LogMode;
  path: string;
  show: (mode: LogMode, path?: string) => void;
  read: (path: string) => void;
}>((set) => ({
  mode: "closed",
  path: "/wiki",
  show: (mode, path) => set(path ? { mode, path: logPathOf(path) } : { mode }),
  read: (path) => set({ path: logPathOf(path) }),
}));

export function LogIcon() {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.55" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M5 2.8h9l5 5V21H5zM14 2.8V8h5M8 11h8m-8 3.5h8M8 18h5" />
  </svg>;
}

export function LogWidget({ inline = false }: { inline?: boolean }) {
  const { mode, path, show, read } = useLogWidget();
  const desktop = useIsDesktop();
  const portal = useFixedPortalRoot();
  const location = useLocation();
  const navigate = useNavigate();
  const chatOpen = useChatDockStore((state) => state.sheetOpen && !state.collapsed);
  const bodyRef = useRef<HTMLDivElement>(null);
  const visible = mode !== "closed" && (inline ? desktop && mode === "inline" : !desktop || mode === "floating");
  useEffect(() => { bodyRef.current?.scrollTo({ top: 0 }); }, [path]);

  function dock() {
    show("inline");
    if (location.pathname !== "/xenolab") navigate("/xenolab");
  }

  const panel = visible && (
    <section className={`log-widget ${inline ? "log-widget-inline" : desktop ? "log-widget-floating" : "log-widget-mobile"}`} aria-label="Log">
      <header className="log-widget-head">
        <strong>Log</strong>
        {desktop && <button className="btn" type="button" onClick={inline ? () => show("floating") : dock}>
          {inline ? "Float" : "Dock in XenoLab"}
        </button>}
        <button className="btn" type="button" aria-label="Close Log" onClick={() => show("closed")}>×</button>
      </header>
      <div className="log-widget-body" ref={bodyRef}>
        <Suspense fallback={<Loading />}><LogPage logPath={path} onRead={read} /></Suspense>
      </div>
    </section>
  );
  if (inline) return panel;
  return portal ? createPortal(<>
    {!desktop && !visible && !chatOpen && <button type="button" className="chat-bubble log-launch-mobile" aria-label="Open Log" onClick={() => show("floating")}>
      <LogIcon />
    </button>}
    {panel}
  </>, portal) : null;
}
