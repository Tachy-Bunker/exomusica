import { Suspense, lazy, useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { PlotTool } from "../components/xenolab/PlotTool";
import { LogIcon, LogWidget, useLogWidget } from "../components/LogWidget";
import { StudiesPanel } from "../components/xenolab/StudiesPanel";
import { SoundAnalyzer } from "../components/SoundAnalyzer";
import { ChallengesPanel } from "./ChallengesPage";
import { api } from "../lib/api";
import { useDocumentTitle } from "../lib/useDocumentTitle";
import { parseTab, type LabTab, type StudyCard } from "../lib/xenolab";
import { useIsDesktop } from "../lib/useIsDesktop";
import { Loading } from "../components/Loading";

const VoiceLab = lazy(() => import("./VoiceLabPage").then((m) => ({ default: m.VoiceLabPage })));
const Contribute = lazy(() => import("./ContributePage").then((m) => ({ default: m.ContributePage })));

/** Sections that moved: the resources live in the Workshop, the phenomena are the glossary in the Log. */
function movedTo(tab: LabTab, item: string | null): string | null {
  if (tab === "resources") return `/workshop${item ? `?item=${encodeURIComponent(item)}` : ""}`;
  if (tab === "phenomena") return "/wiki/glossary";
  return null;
}

export function ResearchPage() {
  useDocumentTitle("XenoLab");
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const tab = parseTab(params.get("tab"));
  const moved = movedTo(tab, params.get("item"));
  const log = params.get("log") ?? (tab === "log" ? "/wiki" : null);
  const desktop = useIsDesktop();
  const { mode, show } = useLogWidget();
  useEffect(() => { if (moved) navigate(moved, { replace: true }); }, [moved, navigate]);
  useEffect(() => {
    if (log) show(useLogWidget.getState().mode === "floating" ? "floating" : "inline", log);
  }, [log, show]);
  useEffect(() => {
    const section = tab === "open" ? "open-calls" : tab === "contribute" ? "submit" : null;
    if (!section) return;
    const frame = requestAnimationFrame(() => document.getElementById(section)?.scrollIntoView());
    return () => cancelAnimationFrame(frame);
  }, [tab]);
  const [studies, setStudies] = useState<StudyCard[] | null>(null);
  useEffect(() => { api<StudyCard[]>("/api/studies").then(setStudies).catch(() => setStudies([])); }, []);

  if (moved) return <Loading />;
  return (
    <div className="page-column xl2" data-testid="xenolab-page">
      <header className="xl2-head">
        <div>
          <h1>XenoLab</h1>
          <p className="home-dim">Study sound, measure it, share what you find.</p>
        </div>
        {desktop && <button className="xl-log-launch" type="button" onClick={() => show(mode === "closed" ? "inline" : "closed")} aria-label="Toggle Log" aria-expanded={mode !== "closed"} title="Log">
          <LogIcon />
        </button>}
      </header>
      <LogWidget inline />

      {tab !== "analyze" && tab !== "effects" && <>
        <section className="xl2-section" id="studies">
          <h2>Studies</h2>
          <StudiesPanel studies={studies} />
        </section>
        <section className="xl2-section" id="open-calls">
          <h2>Open Calls</h2>
          <ChallengesPanel focusId={Number(params.get("call")) || null} />
        </section>
        <section className="xl2-section" id="submit">
          <h2>Submit Music</h2>
          <Suspense fallback={<Loading />}><Contribute embedded /></Suspense>
        </section>
      </>}
      {/* Not listed for now (the user's menu gets them later), but their addresses still open them */}
      {tab === "analyze" && (
        <div>
          <SoundAnalyzer />
          <PlotTool latestSlug={studies?.[0]?.slug ?? null} />
        </div>
      )}
      {tab === "effects" && <Suspense fallback={<Loading />}><VoiceLab embedded /></Suspense>}
    </div>
  );
}
