import { Suspense, lazy, useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { PlotTool } from "../components/xenolab/PlotTool";
import { PhenomenaPanel } from "../components/xenolab/PhenomenaPanel";
import { StudiesPanel } from "../components/xenolab/StudiesPanel";
import { SoundAnalyzer } from "../components/SoundAnalyzer";
import { ChallengesPanel } from "./ChallengesPage";
import { SamplesPanel } from "./SampleBankPage";
import { api } from "../lib/api";
import { useDocumentTitle } from "../lib/useDocumentTitle";
import { LAB_TABS, parseTab, rememberedTab, rememberTab, type LabTab, type StudyCard } from "../lib/xenolab";
import { Loading } from "../components/Loading";

const VoiceLab = lazy(() => import("./VoiceLabPage").then((m) => ({ default: m.VoiceLabPage })));
const Contribute = lazy(() => import("./ContributePage").then((m) => ({ default: m.ContributePage })));

export function ResearchPage() {
  useDocumentTitle("XenoLab");
  const [params, setParams] = useSearchParams();
  const tab = parseTab(params.get("tab"));
  // With no section named in the address, open the one left open last time in this browser.
  const [remembered] = useState(() => (params.get("tab") ? null : rememberedTab()));
  useEffect(() => { if (remembered && remembered !== "studies") setParams({ tab: remembered }, { replace: true }); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const named = params.get("tab"); if (named) rememberTab(parseTab(named)); }, [params]);
  // switching section starts that section clean: another section's search or filter doesn't follow along
  const go = (t: LabTab) => { rememberTab(t); setParams(t === "studies" ? {} : { tab: t }, { replace: true }); window.scrollTo({ top: 0 }); };
  const [studies, setStudies] = useState<StudyCard[] | null>(null);
  useEffect(() => { api<StudyCard[]>("/api/studies").then(setStudies).catch(() => setStudies([])); }, []);

  return (
    <div className="page-column xl2" data-testid="xenolab-page">
      <header className="xl2-head">
        <h1>XenoLab</h1>
        <p className="home-dim">Study sound, measure it, share what you find.</p>
      </header>
      <nav className="xl-tabs" aria-label="XenoLab sections">
        {LAB_TABS.map((t) => <button key={t.id} className={`xl-tab${tab === t.id ? " on" : ""}`} aria-current={tab === t.id ? "page" : undefined} onClick={() => go(t.id)} data-testid={`xl-tab-${t.id}`}>{t.label}</button>)}
      </nav>

      {tab === "studies" && <StudiesPanel studies={studies} />}
      {tab === "resources" && <SamplesPanel onAnalyze={() => go("analyze")} focusId={Number(params.get("item")) || null} />}
      {tab === "analyze" && (
        <div>
          <SoundAnalyzer />
          <PlotTool latestSlug={studies?.[0]?.slug ?? null} />
        </div>
      )}
      {tab === "effects" && <Suspense fallback={<Loading />}><VoiceLab embedded /></Suspense>}
      {tab === "phenomena" && <PhenomenaPanel focusSlug={params.get("item")} />}
      {tab === "open" && <ChallengesPanel focusId={Number(params.get("call")) || null} />}
      {tab === "contribute" && <Suspense fallback={<Loading />}><Contribute embedded /></Suspense>}
    </div>
  );
}
