const DEPTH_COLOR = {
  strong: { bg: "#DCFCE7", fg: "#166534", label: "Strong" },
  moderate: { bg: "#FEF3C7", fg: "#92400E", label: "Moderate" },
  shallow: { bg: "#FEE2E2", fg: "#991B1B", label: "Shallow" },
};

const SEV_COLOR = {
  critical: { bg: "#FEE2E2", fg: "#991B1B" },
  high: { bg: "#FEF3C7", fg: "#92400E" },
  medium: { bg: "#DBEAFE", fg: "#1E40AF" },
  low: { bg: "#F1F5F9", fg: "#475569" },
};

export default function TopicalMapCard({ topical }) {
  if (!topical) return null;
  if (!topical.ok) {
    return (
      <div className="card tech-card tech-card-error">
        <div className="tech-head">
          <i className="ti ti-mind-map" aria-hidden />
          <span className="tech-title">Topical authority map</span>
        </div>
        <div className="perf-error">{topical.error || "Topical analysis unavailable"}</div>
      </div>
    );
  }

  const { topic_clusters = [], site_focus, coverage_gaps = [], orphaned_topics = [], summary, pageCount } = topical;

  return (
    <div className="card tech-card">
      <div className="tech-head">
        <i className="ti ti-mind-map" aria-hidden />
        <span className="tech-title">Topical authority map</span>
        <span className="badge" style={{ marginLeft: "auto", color: "#475569", fontSize: 11 }}>
          {pageCount} pages analyzed
        </span>
      </div>

      {site_focus && (
        <div className="topical-focus">
          <div className="kicker">Detected site focus</div>
          <div style={{ fontSize: 13, color: "var(--text)", marginTop: 2 }}>{site_focus}</div>
        </div>
      )}

      {summary && (
        <div className="prose" style={{ fontSize: 13, lineHeight: 1.6, color: "var(--text-2)" }}>
          {summary}
        </div>
      )}

      {topic_clusters.length > 0 && (
        <div>
          <div className="kicker">Topic clusters ({topic_clusters.length})</div>
          <div className="topic-grid">
            {topic_clusters.map((c, i) => {
              const d = DEPTH_COLOR[c.depth] || DEPTH_COLOR.shallow;
              return (
                <div key={i} className="topic-cluster">
                  <div className="topic-cluster-head">
                    <span className="topic-name">{c.name}</span>
                    <span className="badge" style={{ background: d.bg, color: d.fg }}>{d.label}</span>
                  </div>
                  <div className="topic-desc">{c.description}</div>
                  <div className="topic-meta">
                    <span>{c.page_count} page{c.page_count === 1 ? "" : "s"}</span>
                  </div>
                  {c.example_urls?.length > 0 && (
                    <div className="topic-examples">
                      {c.example_urls.slice(0, 2).map((u, j) => (
                        <code key={j} className="ex-url">{u}</code>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {coverage_gaps.length > 0 && (
        <div>
          <div className="kicker">Coverage gaps ({coverage_gaps.length})</div>
          <div className="stack-sm">
            {coverage_gaps.map((g, i) => {
              const c = SEV_COLOR[g.severity] || SEV_COLOR.low;
              return (
                <div key={i} className="gap-row">
                  <span className="status-pill" style={{ background: c.bg, color: c.fg }}>{g.severity}</span>
                  <div className="gap-body">
                    <div className="gap-title">{g.gap}</div>
                    <div className="gap-rationale">{g.rationale}</div>
                    <div className="gap-fix">
                      <strong>Recommended:</strong> {g.recommended_content}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {orphaned_topics.length > 0 && (
        <div>
          <div className="kicker">Orphaned topics ({orphaned_topics.length})</div>
          <div className="tech-hint">
            Pages that don't connect to any cluster. They exist in isolation, which weakens topical authority and makes them hard to rank.
          </div>
          <div className="stack-sm">
            {orphaned_topics.map((o, i) => (
              <div key={i} className="orphan-row">
                <div className="orphan-topic">{o.topic}</div>
                <div className="orphan-why">{o.why_orphaned}</div>
                {o.example_url && <code className="ex-url">{o.example_url}</code>}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
