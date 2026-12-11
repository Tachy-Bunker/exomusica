import { Suspense, lazy } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { SamplesPanel } from "./SampleBankPage";
import { MerchHomePage } from "./merch/MerchPages";
import { Loading } from "../components/Loading";
import { useDocumentTitle } from "../lib/useDocumentTitle";

const Contribute = lazy(() => import("./ContributePage").then((m) => ({ default: m.ContributePage })));

const TABS = [
  { id: "resources", label: "Resources" },
  { id: "merch", label: "Merch" },
  { id: "submit", label: "Submit" },
] as const;
type WorkshopTab = (typeof TABS)[number]["id"];

/** The Workshop: what you can download and use (resources), what you can buy (merch), and the place to send your own work. */
export function WorkshopPage() {
  useDocumentTitle("Workshop");
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const named = params.get("tab");
  const tab: WorkshopTab = TABS.some((t) => t.id === named) ? (named as WorkshopTab) : "resources";
  const go = (t: WorkshopTab) => setParams(t === "resources" ? {} : { tab: t }, { replace: true });

  return (
    <div className="page-column xl2" data-testid="workshop-page">
      <header className="xl2-head">
        <h1>Workshop</h1>
        <p className="home-dim">Resources to download and use, merch from the shop, and a place to send your own work.</p>
      </header>
      <nav className="xl-tabs" aria-label="Workshop sections">
        {TABS.map((t) => <button key={t.id} className={`xl-tab${tab === t.id ? " on" : ""}`} aria-current={tab === t.id ? "page" : undefined} onClick={() => go(t.id)} data-testid={`ws-tab-${t.id}`}>{t.label}</button>)}
      </nav>

      {tab === "resources" && <SamplesPanel onAnalyze={() => navigate("/xenolab?tab=analyze")} focusId={Number(params.get("item")) || null} />}
      {tab === "merch" && <MerchHomePage />}
      {tab === "submit" && <Suspense fallback={<Loading />}><Contribute embedded /></Suspense>}
    </div>
  );
}
