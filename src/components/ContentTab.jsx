import { useState } from "react";

const READABILITY_LABEL = {
  "very-easy": { label: "Very easy", color: "#16A34A" },
  "easy": { label: "Easy", color: "#16A34A" },
  "fairly-easy": { label: "Fairly easy", color: "#22C55E" },
  "standard": { label: "Standard", color: "#D97706" },
  "fairly-difficult": { label: "Fairly difficult", color: "#D97706" },
  "difficult": { label: "Difficult", color: "#DC2626" },
  "very-difficult": { label: "Very difficult", color: "#DC2626" },
};

function readabilityColor(score) {
  if (score == null) return "#94A3B8";
  if (score >= 70) return "#16A34A";
  if (score >= 50) return "#D97706";
  return "#DC2626";
}

function FindingRow({ f }) {
  const c =
    f.severity === "critical" ? { bg: "#FEE2E2", fg: "#991B1B" } :
    f.severity === "high" ? { bg: "#FEF3C7", fg: "#92400E" } :
    f.severity === "medium" ? { bg: "#DBEAFE", fg: "#1E40AF" } :
    { bg: "#F1F5F9", fg: "#475569" };
  return (
    <div className="tech-row">
      <span className="status-pill" style={{ background: c.bg, color: c.fg }}>{f.severity}</span>
      <div className="tech-row-body">
        <div style={{ fontSize: 12, fontWeight: 500 }}>{f.title}</div>
        <div style={{ fontSize: 11, color: "var(--text-2)", lineHeight: 1.5, marginTop: 2 }}>{f.detail}</div>
        <div style={{ fontSize: 11, color: "var(--text-2)", lineHeight: 1.5, marginTop: 2 }}>
          <strong>Fix:</strong> {f.fix}
        </div>
      </div>
    </div>
  );
}

function MetricCell({ label, value, color, sub }) {
  return (
    <div className="content-metric">
      <div className="content-metric-value" style={{ color: color || "var(--text)" }}>{value}</div>
      <div className="content-metric-label">{label}</div>
      {sub && <div className="content-metric-sub">{sub}</div>}
    </div>
  );
}

function SinglePageView({ content }) {
  if (content.error) return <div className="empty">Content analysis failed: {content.error}</div>;
  const r = content.readability;
  const rLabel = r ? READABILITY_LABEL[r.grade] : null;
  return (
    <div className="stack-md">
      <div className="card">
        <div className="kicker">Content metrics</div>
        <div className="content-metrics-grid">
          <MetricCell
            label="Word count"
            value={content.wordCount}
            color={content.thinContent ? "#DC2626" : "var(--text)"}
            sub={content.thinContent ? "Thin" : null}
          />
          <MetricCell
            label="Readability"
            value={r ? r.score : "—"}
            color={readabilityColor(r?.score)}
            sub={rLabel?.label || null}
          />
          <MetricCell
            label="Avg sentence"
            value={r ? `${r.avgSentenceLength}w` : "—"}
            color="var(--text)"
          />
          <MetricCell
            label="Passive voice"
            value={content.passive ? `${content.passive.ratio}%` : "—"}
            color={content.passive?.ratio > 30 ? "#D97706" : "var(--text)"}
          />
          <MetricCell
            label="Paragraphs"
            value={content.paragraphs?.count || 0}
            sub={content.paragraphs?.longCount ? `${content.paragraphs.longCount} long` : null}
          />
          <MetricCell
            label="Author"
            value={content.authorDate?.authorPresent ? "✓" : "—"}
            color={content.authorDate?.authorPresent ? "#16A34A" : "#DC2626"}
          />
        </div>
        {content.authorDate?.author && (
          <div className="tech-hint" style={{ marginTop: 8 }}>
            Author: <code style={{ fontFamily: "var(--mono)", fontSize: 11 }}>{content.authorDate.author}</code>
            {content.authorDate.date && (<> · Date: <code style={{ fontFamily: "var(--mono)", fontSize: 11 }}>{content.authorDate.date}</code></>)}
          </div>
        )}
      </div>

      {content.findings?.length > 0 && (
        <div className="card">
          <div className="kicker">Findings ({content.findings.length})</div>
          <div className="stack-sm">
            {content.findings.map((f, i) => <FindingRow key={i} f={f} />)}
          </div>
        </div>
      )}
    </div>
  );
}

function SiteView({ content }) {
  const [openUrl, setOpenUrl] = useState(null);
  if (!content.ok) return <div className="empty">Content audit failed: {content.error}</div>;
  const s = content.summary;
  const dup = s.duplicateClusters || [];

  return (
    <div className="stack-md">
      <div className="card">
        <div className="kicker">Site content summary</div>
        <div className="content-metrics-grid">
          <MetricCell label="Pages audited" value={s.pagesValid} sub={s.pagesAudited > s.pagesValid ? `${s.pagesAudited - s.pagesValid} failed` : null} />
          <MetricCell
            label="Thin content"
            value={s.thinContentCount}
            color={s.thinContentCount > 0 ? "#DC2626" : "#16A34A"}
            sub={s.thinContentCount > 0 ? "pages < 300 words" : null}
          />
          <MetricCell
            label="Avg words/page"
            value={s.avgWordCount}
            color={s.avgWordCount < 500 ? "#D97706" : "var(--text)"}
          />
          <MetricCell
            label="Avg readability"
            value={s.avgReadability ?? "—"}
            color={readabilityColor(s.avgReadability)}
          />
          <MetricCell
            label="Missing author"
            value={s.missingAuthor}
            color={s.missingAuthor > 0 ? "#D97706" : "#16A34A"}
          />
          <MetricCell
            label="Missing date"
            value={s.missingDate}
            color={s.missingDate > 0 ? "#D97706" : "#16A34A"}
          />
        </div>
      </div>

      {dup.length > 0 && (
        <div className="card">
          <div className="kicker">Duplicate paragraphs across pages ({dup.length} cluster{dup.length === 1 ? "" : "s"})</div>
          <div className="tech-hint">
            The same paragraph appears on multiple pages. Search engines may pick one canonical version and ignore the others, or flag the site for thin/duplicate content.
          </div>
          <div className="stack-sm">
            {dup.map((d, i) => (
              <div key={i} className="dup-cluster">
                <div className="dup-sample">"{d.sample.slice(0, 200)}{d.sample.length > 200 ? '…' : ''}"</div>
                <div className="dup-urls">
                  <strong>Appears on {d.urls.length} pages:</strong>
                  <ul>
                    {d.urls.slice(0, 5).map((u, j) => (
                      <li key={j}><code style={{ fontFamily: "var(--mono)", fontSize: 11 }}>{u}</code></li>
                    ))}
                    {d.urls.length > 5 && <li>+ {d.urls.length - 5} more</li>}
                  </ul>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="card">
        <div className="kicker">Per-page breakdown</div>
        <div className="stack-sm" style={{ marginTop: 6 }}>
          {content.perPage
            .slice()
            .sort((a, b) => {
              const aBad = (a.thinContent ? 100 : 0) + (a.findings?.length || 0);
              const bBad = (b.thinContent ? 100 : 0) + (b.findings?.length || 0);
              return bBad - aBad;
            })
            .map((p) => {
              if (p.error) {
                return (
                  <div key={p.url} className="card aeo-page-card" style={{ padding: "10px 14px" }}>
                    <div className="aeo-page-url">{p.url}</div>
                    <div style={{ fontSize: 11, color: "var(--danger-fg)" }}>{p.error}</div>
                  </div>
                );
              }
              const open = openUrl === p.url;
              return (
                <div key={p.url} className="card aeo-page-card">
                  <button
                    type="button"
                    className="aeo-page-head"
                    onClick={() => setOpenUrl((u) => (u === p.url ? null : p.url))}
                    aria-expanded={open}
                  >
                    <div className="aeo-page-url">{p.url}</div>
                    <div className="aeo-page-mini">
                      <span style={{ fontSize: 11, color: "var(--text-3)" }}>
                        {p.wordCount} w · readability {p.readability?.score ?? "—"}
                      </span>
                      {p.thinContent && <span className="status-pill" style={{ background: "#FEE2E2", color: "#991B1B" }}>thin</span>}
                      {(p.findings?.length > 0) && (
                        <span className="status-pill" style={{ background: "#FEF3C7", color: "#92400E" }}>
                          {p.findings.length} issue{p.findings.length === 1 ? "" : "s"}
                        </span>
                      )}
                      <i className={`ti ${open ? "ti-chevron-up" : "ti-chevron-down"}`} aria-hidden />
                    </div>
                  </button>
                  {open && (
                    <div className="aeo-page-body">
                      <SinglePageView content={p} />
                    </div>
                  )}
                </div>
              );
            })}
        </div>
      </div>
    </div>
  );
}

export default function ContentTab({ content, mode = "single" }) {
  if (!content) return <div className="empty">Content audit unavailable.</div>;
  if (mode === "site") return <SiteView content={content} />;
  return <SinglePageView content={content} />;
}
