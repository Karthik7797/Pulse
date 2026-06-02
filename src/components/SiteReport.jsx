import { useMemo, useState } from "react";
import ScoreRing from "./ScoreRing";
import { P_COLOR, TYPE_COLOR, SEVERITY_ORDER } from "../constants";
import OverviewTab from "./OverviewTab";
import CodeFixesTab from "./CodeFixesTab";
import ExternalTab from "./ExternalTab";
import PlanTab from "./PlanTab";
import PerformanceCard from "./PerformanceCard";
import SecurityCard from "./SecurityCard";
import CredibilityCard from "./CredibilityCard";
import TechHealthCard from "./TechHealthCard";
import AEOTab from "./AEOTab";
import GEOTab from "./GEOTab";
import ContentTab from "./ContentTab";
import TopicalMapCard from "./TopicalMapCard";

const SORT_OPTIONS = [
  { key: "overall_desc", label: "Best first" },
  { key: "overall_asc", label: "Worst first" },
  { key: "url", label: "URL A→Z" },
];

export default function SiteReport({ data, onReset }) {
  const { siteReport, pageResults, spaWarnings = [], errors = {}, psi, security, techHealth, reach, aeo, geo, content, topical, freshness, credibility } = data;
  const aggregatorFailed = !siteReport || !!siteReport.error || !siteReport.site_scores;
  const s = aggregatorFailed ? null : siteReport.site_scores;

  const [sortKey, setSortKey] = useState("overall_asc");
  const [drilldown, setDrilldown] = useState(null);
  const [drillTab, setDrillTab] = useState("overview");
  const [planChecks, setPlanChecks] = useState({});

  const sortedPages = useMemo(() => {
    const arr = [...pageResults];
    if (sortKey === "overall_desc") {
      arr.sort((a, b) => (b.report.scores?.overall ?? 0) - (a.report.scores?.overall ?? 0));
    } else if (sortKey === "overall_asc") {
      arr.sort((a, b) => (a.report.scores?.overall ?? 0) - (b.report.scores?.overall ?? 0));
    } else {
      arr.sort((a, b) => a.url.localeCompare(b.url));
    }
    return arr;
  }, [pageResults, sortKey]);

  const errorEntries = Object.entries(errors);

  const planForOverview = {
    quick_wins: siteReport.patterns?.slice(0, 3).map((p) => p.title) || [],
    scores: siteReport.site_scores,
    score_rationale: siteReport.score_rationale,
    issues: (siteReport.patterns || []).map((p) => ({
      type: p.type,
      severity: p.severity,
      title: p.title,
      problem: `Affects ${p.affected_count} page${p.affected_count === 1 ? "" : "s"}. Example: ${(p.example_urls || []).slice(0, 2).join(", ")}`,
      fix: p.fix,
      code_example: p.code_example,
    })),
  };

  const togglePlan = (k) => setPlanChecks((p) => ({ ...p, [k]: !p[k] }));

  return (
    <div className="site-report">
      <div className="site-summary">
        <div className="card site-summary-meta">
          <div className="kicker">Executive Summary</div>
          <div className="exec-summary">
            {aggregatorFailed
              ? `Site-level synthesis didn't complete${siteReport?.error ? `: ${siteReport.error}` : ""}. Per-page reports and the technical audits below are still available.`
              : siteReport.executive_summary}
          </div>
          <div className="site-stats">
            <span>{pageResults.length} pages audited</span>
            {errorEntries.length > 0 && <span className="stat-error">{errorEntries.length} failed</span>}
            {spaWarnings.length > 0 && <span className="stat-warn">{spaWarnings.length} SPA-rendered</span>}
          </div>
        </div>
        {s && (
          <div className="card summary-rings">
            <ScoreRing score={s.overall ?? 0} label="Overall" size={76} />
            <div className="vsep" />
            <ScoreRing score={s.seo ?? 0} label="SEO" size={64} />
            <ScoreRing score={s.geo ?? 0} label="GEO" size={64} />
            <ScoreRing score={s.aeo ?? 0} label="AEO" size={64} />
            <ScoreRing score={s.trust ?? 0} label="Trust" size={64} />
          </div>
        )}
      </div>

      <div className="reset-row">
        <button type="button" className="btn btn-secondary" onClick={onReset}>
          <i className="ti ti-refresh" aria-hidden /> Audit a different site
        </button>
      </div>

      {psi && (
        <section className="report-section">
          <h2 className="section-title">Homepage performance (Google PageSpeed)</h2>
          <PerformanceCard psi={psi} />
        </section>
      )}

      {credibility && (
        <section className="report-section">
          <h2 className="section-title">Consumer credibility</h2>
          <CredibilityCard credibility={credibility} />
        </section>
      )}

      {security && (
        <section className="report-section">
          <h2 className="section-title">Homepage security</h2>
          <SecurityCard security={security} />
        </section>
      )}

      {techHealth && (
        <section className="report-section">
          <h2 className="section-title">Technical health</h2>
          <TechHealthCard techHealth={techHealth} reach={reach} freshness={freshness} />
        </section>
      )}

      {aeo && (
        <section className="report-section">
          <h2 className="section-title">Answer Engine Optimization (AEO)</h2>
          <AEOTab aeo={aeo} />
        </section>
      )}

      {geo && (
        <section className="report-section">
          <h2 className="section-title">Geographic / Local SEO (GEO)</h2>
          <GEOTab geo={geo} />
        </section>
      )}

      {content && (
        <section className="report-section">
          <h2 className="section-title">Content quality</h2>
          <ContentTab content={content} mode="site" />
        </section>
      )}

      {topical && (
        <section className="report-section">
          <h2 className="section-title">Topical authority map</h2>
          <TopicalMapCard topical={topical} />
        </section>
      )}

      <section className="report-section" style={{ display: aggregatorFailed ? "none" : undefined }}>
        <h2 className="section-title">Patterns across the site</h2>
        {(siteReport.patterns || []).length === 0 ? (
          <div className="empty">No site-wide patterns detected.</div>
        ) : (
          <div className="stack-sm">
            {siteReport.patterns.map((p, i) => {
              const tc = TYPE_COLOR[p.type] || TYPE_COLOR.SEO;
              const pc = P_COLOR[p.severity] || P_COLOR.low;
              return (
                <div key={i} className="card pattern-card">
                  <div className="pattern-head">
                    <span className="badge" style={{ background: tc.bg, color: tc.fg }}>{p.type}</span>
                    <span className="pattern-title">{p.title}</span>
                    <span className="badge" style={{ background: pc.bg, color: pc.fg }}>{p.severity}</span>
                    <span className="pattern-count">{p.affected_count} page{p.affected_count === 1 ? "" : "s"}</span>
                  </div>
                  <div className="prose">{p.fix}</div>
                  {p.example_urls?.length > 0 && (
                    <div className="pattern-examples">
                      Examples: {p.example_urls.slice(0, 3).map((u, j) => (
                        <code key={j} className="ex-url">{u}</code>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      <section className="report-section" style={{ display: aggregatorFailed ? "none" : undefined }}>
        <h2 className="section-title">Site-wide action plan</h2>
        <PlanTab
          report={{ action_plan: (siteReport.site_action_plan || []).map((a) => ({ ...a, action: `${a.action} (${a.affected_pages} page${a.affected_pages === 1 ? "" : "s"})` })) }}
          checkedItems={planChecks}
          toggleCheck={togglePlan}
        />
      </section>

      <section className="report-section">
        <div className="section-head">
          <h2 className="section-title">Per-page breakdown</h2>
          <select
            value={sortKey}
            onChange={(e) => setSortKey(e.target.value)}
            className="sort-select"
          >
            {SORT_OPTIONS.map((o) => (
              <option key={o.key} value={o.key}>Sort: {o.label}</option>
            ))}
          </select>
        </div>
        <div className="page-table">
          <div className="page-table-head">
            <div className="col-url">URL</div>
            <div className="col-score">Overall</div>
            <div className="col-score">SEO</div>
            <div className="col-score">GEO</div>
            <div className="col-score">AEO</div>
            <div className="col-score">Trust</div>
            <div className="col-issues">Issues</div>
          </div>
          {sortedPages.map((p) => {
            const sc = p.report.scores || {};
            const issues = p.report.issues || [];
            const crit = issues.filter((i) => i.severity === "critical").length;
            return (
              <button
                type="button"
                key={p.url}
                className="page-row"
                onClick={() => {
                  setDrilldown(p);
                  setDrillTab("overview");
                }}
              >
                <div className="col-url">{p.url}</div>
                <ScoreCell n={sc.overall} />
                <ScoreCell n={sc.seo} />
                <ScoreCell n={sc.geo} />
                <ScoreCell n={sc.aeo} />
                <ScoreCell n={sc.trust} />
                <div className="col-issues">
                  {issues.length}
                  {crit > 0 && <span className="critical-dot" title={`${crit} critical`}>{crit}</span>}
                </div>
              </button>
            );
          })}
          {errorEntries.length > 0 && errorEntries.map(([url, err]) => (
            <div key={url} className="page-row page-row-error">
              <div className="col-url">{url}</div>
              <div className="col-issues" style={{ gridColumn: "2 / -1" }}>Failed: {err}</div>
            </div>
          ))}
        </div>
      </section>

      {drilldown && (
        <div className="drill-overlay" onClick={() => setDrilldown(null)}>
          <div className="drill-modal" onClick={(e) => e.stopPropagation()}>
            <div className="drill-head">
              <div className="drill-title">{drilldown.report.site?.title || "Page audit"}</div>
              <div className="drill-url">{drilldown.url}</div>
              <button type="button" className="drill-close" onClick={() => setDrilldown(null)}>
                <i className="ti ti-x" aria-hidden />
              </button>
            </div>
            <div className="drill-tabs">
              {["overview", "code", "external"].map((k) => (
                <button
                  key={k}
                  type="button"
                  className={`tab ${drillTab === k ? "tab-active" : ""}`}
                  onClick={() => setDrillTab(k)}
                >
                  {k === "overview" ? "Overview" : k === "code" ? "Code Fixes" : "External"}
                </button>
              ))}
            </div>
            <div className="drill-body">
              {drillTab === "overview" && <OverviewTab report={drilldown.report} />}
              {drillTab === "code" && <CodeFixesTab report={drilldown.report} />}
              {drillTab === "external" && <ExternalTab report={drilldown.report} />}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function ScoreCell({ n }) {
  const v = Number.isFinite(n) ? n : 0;
  const color = v >= 75 ? "#16A34A" : v >= 50 ? "#D97706" : "#DC2626";
  return (
    <div className="col-score" style={{ color, fontWeight: 600 }}>
      {v}
    </div>
  );
}
