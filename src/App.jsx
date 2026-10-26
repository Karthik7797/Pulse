import { useEffect, useRef, useState } from "react";
import AuditInput from "./components/AuditInput";
import TabBar from "./components/TabBar";
import SiteSummary from "./components/SiteSummary";
import OverviewTab from "./components/OverviewTab";
import CodeFixesTab from "./components/CodeFixesTab";
import ExternalTab from "./components/ExternalTab";
import PlanTab from "./components/PlanTab";
import ModeToggle from "./components/ModeToggle";
import DiscoveryPanel from "./components/DiscoveryPanel";
import SiteAuditProgress from "./components/SiteAuditProgress";
import SiteReport from "./components/SiteReport";
import PerformanceCard from "./components/PerformanceCard";
import SecurityCard from "./components/SecurityCard";
import CredibilityCard from "./components/CredibilityCard";
import TechHealthCard from "./components/TechHealthCard";
import ReachCard from "./components/ReachCard";
import AEOTab from "./components/AEOTab";
import GEOTab from "./components/GEOTab";
import ContentTab from "./components/ContentTab";
import StudioTab from "./components/StudioTab";
import Landing from "./components/Landing";
import SeoWorkPanel from "./components/SeoWorkPanel";
import GithubConnection from "./components/GithubConnection";

export default function App() {
  const [view, setView] = useState(() => new URLSearchParams(window.location.search).get("github") === "connected" ? "app" : "landing"); // 'landing' | 'app'
  const [theme, setTheme] = useState(() => {
    if (typeof localStorage !== "undefined") {
      const t = localStorage.getItem("asogeo-theme");
      if (t === "light" || t === "dark") return t;
    }
    return "dark";
  });
  const [mode, setMode] = useState("single");
  const [url, setUrl] = useState(() => {
    if (new URLSearchParams(window.location.search).get("github") !== "connected") return "";
    try { return sessionStorage.getItem("pulse-return-url") || ""; } catch { return ""; }
  });
  const [error, setError] = useState(null);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try { localStorage.setItem("asogeo-theme", theme); } catch { /* ignore */ }
  }, [theme]);
  const toggleTheme = () => setTheme((t) => (t === "dark" ? "light" : "dark"));

  // single-page state
  const [singleLoading, setSingleLoading] = useState(false);
  const [singleReport, setSingleReport] = useState(() => {
    if (new URLSearchParams(window.location.search).get("github") !== "connected") return null;
    try { return JSON.parse(sessionStorage.getItem("pulse-return-report") || "null"); } catch { return null; }
  });
  const [activeTab, setActiveTab] = useState("overview");
  const [planChecks, setPlanChecks] = useState({});
  const singleAbortRef = useRef(null);

  // site state
  const [discovery, setDiscovery] = useState(null);
  const [discoverLoading, setDiscoverLoading] = useState(false);
  const [siteProgress, setSiteProgress] = useState(null);
  const [siteResult, setSiteResult] = useState(null);
  const [jobId, setJobId] = useState(null);
  const eventSourceRef = useRef(null);

  useEffect(() => () => eventSourceRef.current?.close(), []);

  const togglePlanCheck = (k) => setPlanChecks((p) => ({ ...p, [k]: !p[k] }));

  const switchMode = (m) => {
    if (discoverLoading || singleLoading || siteProgress) return;
    setMode(m);
    setError(null);
    setSingleReport(null);
    setDiscovery(null);
    setSiteResult(null);
  };

  const runSingle = async () => {
    if (!url.trim()) {
      setError("Enter a URL to analyze.");
      return;
    }
    setError(null);
    setSingleReport(null);
    setSingleLoading(true);
    setActiveTab("overview");
    setPlanChecks({});

    const ctrl = new AbortController();
    singleAbortRef.current = ctrl;
    try {
      const res = await fetch("/api/audit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url }),
        signal: ctrl.signal,
      });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error || `Request failed (${res.status})`);
      setSingleReport({ report: data.report, spa: data.spa, psi: data.psi, security: data.security, reach: data.reach, aeo: data.aeo, geo: data.geo, content: data.content, credibility: data.credibility });
    } catch (e) {
      if (e.name === "AbortError") setError("Audit cancelled.");
      else setError(e.message || "Audit failed.");
    } finally {
      setSingleLoading(false);
      singleAbortRef.current = null;
    }
  };

  const cancelSingle = () => singleAbortRef.current?.abort();

  const runDiscover = async () => {
    if (!url.trim()) {
      setError("Enter a URL to analyze.");
      return;
    }
    setError(null);
    setDiscovery(null);
    setSiteResult(null);
    setDiscoverLoading(true);
    try {
      const res = await fetch("/api/discover", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error || `Discovery failed (${res.status})`);
      if (data.pages.length === 0) throw new Error("No pages discovered. Site may block crawlers.");
      setDiscovery(data);
    } catch (e) {
      setError(e.message || "Discovery failed.");
    } finally {
      setDiscoverLoading(false);
    }
  };

  const startSiteAudit = async (pages) => {
    setError(null);
    setSiteResult(null);
    setSiteProgress({
      total: pages.length,
      completed: 0,
      pages: pages.map((u) => ({ url: u, status: "queued" })),
      phase: "auditing",
    });

    try {
      const res = await fetch("/api/audit-site", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pages, lastmodMap: discovery?.lastmodMap || {} }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error || `Start failed (${res.status})`);
      setJobId(data.jobId);

      const es = new EventSource(`/api/audit-site/${data.jobId}/stream`);
      eventSourceRef.current = es;

      es.onmessage = (ev) => {
        const event = JSON.parse(ev.data);
        if (event.type === "page-start") {
          setSiteProgress((p) =>
            p && {
              ...p,
              pages: p.pages.map((pg) =>
                pg.url === event.url ? { ...pg, status: "auditing" } : pg,
              ),
            },
          );
        } else if (event.type === "page-done") {
          setSiteProgress((p) =>
            p && {
              ...p,
              completed: event.completed,
              pages: p.pages.map((pg) =>
                pg.url === event.url
                  ? { ...pg, status: "done", scores: event.scores, title: event.title }
                  : pg,
              ),
            },
          );
        } else if (event.type === "page-error") {
          setSiteProgress((p) =>
            p && {
              ...p,
              completed: event.completed,
              pages: p.pages.map((pg) =>
                pg.url === event.url ? { ...pg, status: "error" } : pg,
              ),
            },
          );
        } else if (event.type === "aggregating") {
          setSiteProgress((p) => p && { ...p, phase: "aggregating" });
        } else if (event.type === "done") {
          setSiteResult(event);
          setSiteProgress(null);
          es.close();
          eventSourceRef.current = null;
        } else if (event.type === "cancelled") {
          setSiteProgress(null);
          setError("Audit cancelled.");
          es.close();
          eventSourceRef.current = null;
        } else if (event.type === "error") {
          setSiteProgress(null);
          setError(event.error || "Audit failed.");
          es.close();
          eventSourceRef.current = null;
        }
      };

      es.onerror = () => {
        es.close();
        eventSourceRef.current = null;
        setSiteProgress((p) => {
          if (p) setError("Lost connection to audit stream.");
          return null;
        });
      };
    } catch (e) {
      setSiteProgress(null);
      setError(e.message || "Failed to start site audit.");
    }
  };

  const cancelSiteAudit = async () => {
    if (!jobId) return;
    await fetch(`/api/audit-site/${jobId}/cancel`, { method: "POST" });
  };

  const resetSite = () => {
    setDiscovery(null);
    setSiteResult(null);
    setError(null);
    setUrl("");
  };

  const critical =
    (singleReport?.report?.issues || []).filter((i) => i.severity === "critical").length;

  if (view === "landing") {
    return (
      <Landing
        theme={theme}
        onToggleTheme={toggleTheme}
        onStart={() => setView("app")}
      />
    );
  }

  return (
    <div className="app">
      <header className="app-header">
        <div className="app-header-row">
          <div>
            <h1>Pulse</h1>
            <p>SEO · GEO · AEO · Trust — full audits with paste-ready fixes</p>
          </div>
          <div className="app-header-actions">
            <button
              className="theme-toggle"
              onClick={toggleTheme}
              aria-label={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
              type="button"
            >
              <i className={`ti ${theme === "dark" ? "ti-sun" : "ti-moon"}`} aria-hidden />
            </button>
            <button className="btn btn-secondary" onClick={() => setView("landing")} type="button">
              <i className="ti ti-arrow-left" aria-hidden /> Home
            </button>
          </div>
        </div>
      </header>

      <ModeToggle
        mode={mode}
        onChange={switchMode}
        disabled={singleLoading || discoverLoading || !!siteProgress}
      />

      {mode === "single" && (
        <>
          <AuditInput
            url={url}
            setUrl={setUrl}
            loading={singleLoading}
            error={error}
            onRun={runSingle}
            onCancel={cancelSingle}
          />

          {url && new URLSearchParams(window.location.search).get("github") === "connected" && !singleReport && (
            <GithubConnection url={url} />
          )}

          {singleReport?.spa?.isSpa && (
            <div className="warn-banner" role="status">
              <i className="ti ti-alert-hexagon" aria-hidden /> {singleReport.spa.reason}
            </div>
          )}

          {singleReport?.report && (
            <>
              <SiteSummary report={singleReport.report} />
              <GithubConnection url={singleReport.report?.site?.url || url} report={singleReport} />
              <SeoWorkPanel key={singleReport.report?.site?.url || url} url={singleReport.report?.site?.url || url} />
              {singleReport.psi && (
                <div style={{ marginBottom: "12px" }}>
                  <PerformanceCard psi={singleReport.psi} />
                </div>
              )}
              {critical > 0 && (
                <div className="critical-banner" role="alert">
                  <i className="ti ti-alert-triangle" aria-hidden />
                  {critical} critical issue{critical > 1 ? "s" : ""} found — fix these first.
                </div>
              )}
              <div className="tab-layout">
                <aside className="tab-layout-nav">
                  <TabBar active={activeTab} onChange={setActiveTab} orientation="vertical" />
                </aside>
                <div className="tab-layout-content">
                  {activeTab === "overview" && <OverviewTab report={singleReport.report} />}
                  {activeTab === "code" && <CodeFixesTab report={singleReport.report} />}
                  {activeTab === "aeo" && <AEOTab aeo={singleReport.aeo} />}
                  {activeTab === "geo" && <GEOTab geo={singleReport.geo} />}
                  {activeTab === "studio" && <StudioTab url={singleReport.report?.site?.url || url} />}
                  {activeTab === "content" && <ContentTab content={singleReport.content} mode="single" />}
                  {activeTab === "security" && (
                    <div style={{ display: "grid", gap: "12px" }}>
                      {singleReport.credibility && <CredibilityCard credibility={singleReport.credibility} />}
                      <SecurityCard security={singleReport.security} />
                      {singleReport.reach && <ReachCard reach={singleReport.reach} />}
                    </div>
                  )}
                  {activeTab === "external" && <ExternalTab report={singleReport.report} />}
                  {activeTab === "plan" && (
                    <PlanTab
                      report={singleReport.report}
                      checkedItems={planChecks}
                      toggleCheck={togglePlanCheck}
                    />
                  )}
                </div>
              </div>
            </>
          )}
        </>
      )}

      {mode === "site" && (
        <>
          {!discovery && !siteProgress && !siteResult && (
            <AuditInput
              url={url}
              setUrl={setUrl}
              loading={discoverLoading}
              error={error}
              onRun={runDiscover}
              onCancel={() => {}}
            />
          )}

          {discovery && !siteProgress && !siteResult && (
            <>
              <DiscoveryPanel discovery={discovery} onRunAudit={startSiteAudit} />
              <div className="reset-row">
                <button type="button" className="btn btn-secondary" onClick={resetSite}>
                  <i className="ti ti-arrow-left" aria-hidden /> Try a different URL
                </button>
              </div>
            </>
          )}

          {siteProgress && (
            <SiteAuditProgress progress={siteProgress} onCancel={cancelSiteAudit} />
          )}

          {siteResult && <SiteReport data={siteResult} onReset={resetSite} />}

          {error && !siteProgress && (
            <div className="error-row" role="alert">
              <i className="ti ti-alert-circle" aria-hidden /> {error}
            </div>
          )}
        </>
      )}

      <footer className="app-footer">
        Built with React + Express + Gemini 2.5 Flash. Your API key stays on the server.
      </footer>
    </div>
  );
}
