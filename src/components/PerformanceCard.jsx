import { useState } from "react";

const CATEGORY_COLORS = {
  FAST: { color: "#16A34A", label: "Good" },
  AVERAGE: { color: "#D97706", label: "Needs improvement" },
  SLOW: { color: "#DC2626", label: "Poor" },
  unknown: { color: "#94A3B8", label: "—" },
};

const METRIC_META = {
  lcp: { label: "LCP", full: "Largest Contentful Paint" },
  inp: { label: "INP", full: "Interaction to Next Paint" },
  cls: { label: "CLS", full: "Cumulative Layout Shift" },
  fcp: { label: "FCP", full: "First Contentful Paint" },
  ttfb: { label: "TTFB", full: "Time to First Byte" },
};

function formatMetric(metric) {
  if (!metric) return "—";
  if (metric.unit === "ms") {
    return metric.value >= 1000
      ? `${(metric.value / 1000).toFixed(metric.value >= 10000 ? 1 : 2)} s`
      : `${Math.round(metric.value)} ms`;
  }
  if (metric.unit === "score") {
    return (metric.value / 100).toFixed(3).replace(/\.?0+$/, "") || "0";
  }
  return String(metric.value);
}

function scoreColor(n) {
  if (n == null) return "#94A3B8";
  if (n >= 90) return "#16A34A";
  if (n >= 50) return "#D97706";
  return "#DC2626";
}

function formatBytes(n) {
  if (!n) return null;
  if (n >= 1024 * 1024) return `${(n / 1024 / 1024).toFixed(1)} MB`;
  if (n >= 1024) return `${Math.round(n / 1024)} KB`;
  return `${n} B`;
}

export default function PerformanceCard({ psi, compact = false }) {
  const [showAll, setShowAll] = useState(false);

  if (!psi) return null;
  if (!psi.ok) {
    return (
      <div className="card perf-card perf-card-error">
        <div className="perf-head">
          <i className="ti ti-gauge" aria-hidden />
          <span className="perf-title">Performance (PageSpeed Insights)</span>
        </div>
        <div className="perf-error">Couldn't fetch PSI: {psi.error}</div>
      </div>
    );
  }

  const s = psi.summary;
  if (!s) return null;
  const { lighthouseScores, cwv, opportunities, dataSource, overallCategory, strategy } = s;

  const opps = showAll ? opportunities : opportunities.slice(0, 3);
  const hasMore = opportunities.length > 3;

  return (
    <div className="card perf-card">
      <div className="perf-head">
        <i className="ti ti-gauge" aria-hidden />
        <span className="perf-title">Performance · {strategy === "mobile" ? "Mobile" : "Desktop"}</span>
        <span className="perf-source" title={dataSource === "field" ? "Real-user data from Chrome UX Report" : "Lab simulation from Lighthouse"}>
          {dataSource === "field" ? "Field data" : "Lab data"}
        </span>
        {overallCategory && (
          <span
            className="badge"
            style={{ color: CATEGORY_COLORS[overallCategory]?.color || "#475569", marginLeft: "auto" }}
          >
            {CATEGORY_COLORS[overallCategory]?.label || overallCategory}
          </span>
        )}
      </div>

      <div className="lh-scores">
        {[
          ["Performance", lighthouseScores.performance],
          ["Accessibility", lighthouseScores.accessibility],
          ["Best Practices", lighthouseScores.best_practices],
          ["SEO", lighthouseScores.seo],
        ].map(([label, score]) => (
          <div key={label} className="lh-score">
            <div className="lh-score-value" style={{ color: scoreColor(score) }}>
              {score == null ? "—" : score}
            </div>
            <div className="lh-score-label">{label}</div>
          </div>
        ))}
      </div>

      {!compact && (
        <>
          <div className="cwv-grid">
            {["lcp", "inp", "cls", "fcp", "ttfb"].map((k) => {
              const m = cwv[k];
              const meta = METRIC_META[k];
              const cat = m?.category || "unknown";
              const c = CATEGORY_COLORS[cat] || CATEGORY_COLORS.unknown;
              return (
                <div key={k} className="cwv-cell" title={meta.full}>
                  <div className="cwv-label">{meta.label}</div>
                  <div className="cwv-value" style={{ color: c.color }}>
                    {formatMetric(m)}
                  </div>
                </div>
              );
            })}
          </div>

          {opportunities.length > 0 && (
            <div className="perf-opps">
              <div className="kicker">Top opportunities</div>
              {opps.map((o) => (
                <div key={o.id} className="opp-row">
                  <i className="ti ti-bolt" aria-hidden />
                  <div className="opp-body">
                    <div className="opp-title">{o.title}</div>
                    <div className="opp-savings">
                      {o.savingsMs ? `~${(o.savingsMs / 1000).toFixed(1)}s` : null}
                      {o.savingsMs && o.savingsBytes ? " · " : null}
                      {formatBytes(o.savingsBytes) || ""}
                      {!o.savingsMs && !o.savingsBytes && o.displayValue ? o.displayValue : ""}
                    </div>
                  </div>
                </div>
              ))}
              {hasMore && (
                <button
                  type="button"
                  className="opp-toggle"
                  onClick={() => setShowAll((v) => !v)}
                >
                  {showAll ? "Show less" : `Show ${opportunities.length - 3} more`}
                </button>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
