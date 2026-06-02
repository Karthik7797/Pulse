import { useMemo, useState } from "react";

const AXIS_LABEL = {
  extractable_answer: "Extractable answer",
  qa_pattern: "Q&A pattern",
  citation_readiness: "Citation readiness",
  semantic_clarity: "Semantic clarity",
};

const AXIS_DESC = {
  extractable_answer: "Has a clear thesis sentence in the first ~200 chars of body. AI systems quote the lede.",
  qa_pattern: "Content answers questions in 'What is X? X is…' format. FAQ schema is a big plus.",
  citation_readiness: "Statements are specific, attributed, dated. AI systems prefer concrete sources.",
  semantic_clarity: "Page is focused on one topic. Multi-topic pages confuse extraction.",
};

function scoreColor(n) {
  if (n == null) return "#94A3B8";
  if (n >= 75) return "#16A34A";
  if (n >= 50) return "#D97706";
  return "#DC2626";
}

function ScoreBar({ value, label, hint }) {
  const v = Math.max(0, Math.min(100, value || 0));
  return (
    <div className="axis-row" title={hint}>
      <div className="axis-label">{label}</div>
      <div className="axis-bar">
        <div className="axis-fill" style={{ width: `${v}%`, background: scoreColor(v) }} />
      </div>
      <div className="axis-score" style={{ color: scoreColor(v) }}>{v}</div>
    </div>
  );
}

function BotsMatrix({ bots }) {
  if (!bots) return null;
  if (!bots.ok && bots.error) {
    return (
      <div className="card">
        <div className="kicker">AI crawler allowlist</div>
        <div className="tech-empty">Couldn't check: {bots.error}</div>
      </div>
    );
  }
  const grouped = {
    "OpenAI / ChatGPT": ["GPTBot", "ChatGPT-User", "OAI-SearchBot"],
    "Anthropic / Claude": ["ClaudeBot", "Claude-User", "Claude-SearchBot", "anthropic-ai"],
    "Perplexity": ["PerplexityBot", "Perplexity-User"],
    "Google / Apple / Meta": ["Google-Extended", "Applebot-Extended", "FacebookBot"],
    "Other": ["CCBot"],
  };
  const byAgent = Object.fromEntries(bots.checks.map((c) => [c.agent, c]));
  return (
    <div className="card aeo-bots-card">
      <div className="aeo-bots-head">
        <i className="ti ti-robot" aria-hidden />
        <span className="aeo-section-title">AI crawler allowlist</span>
        <span className="badge" style={{ marginLeft: "auto", color: bots.blockedCount === 0 ? "#16A34A" : "#D97706" }}>
          {bots.allowedCount}/{bots.totalChecked} allowed
        </span>
      </div>
      <div className="tech-hint">
        Which AI systems are allowed to fetch your content by your robots.txt.
        {!bots.robotsFound && " No robots.txt found — all bots allowed by default."}
      </div>
      {Object.entries(grouped).map(([group, agents]) => (
        <div key={group} className="aeo-bot-group">
          <div className="aeo-bot-group-title">{group}</div>
          {agents.map((agent) => {
            const c = byAgent[agent];
            if (!c) return null;
            const allowed = c.status === "allowed";
            return (
              <div key={agent} className="aeo-bot-row">
                <i
                  className={`ti ${allowed ? "ti-check" : "ti-x"}`}
                  aria-hidden
                  style={{ color: allowed ? "#16A34A" : "#DC2626", fontSize: 14, flexShrink: 0 }}
                />
                <div className="aeo-bot-body">
                  <div className="aeo-bot-label">{c.label}</div>
                  <div className="aeo-bot-purpose">{c.purpose}</div>
                  {!allowed && <div className="aeo-bot-reason">Blocked by: <code>{c.reason}</code></div>}
                </div>
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}

const PRIORITY_COLOR = {
  critical: { bg: "#FEE2E2", fg: "#991B1B" },
  high: { bg: "#FEF3C7", fg: "#92400E" },
  medium: { bg: "#DBEAFE", fg: "#1E40AF" },
  low: { bg: "#F1F5F9", fg: "#475569" },
};

function SchemaSection({ schema }) {
  const [openIdx, setOpenIdx] = useState(null);
  const [copiedIdx, setCopiedIdx] = useState(null);
  if (!schema) return null;
  const { page_type_guess, existing_types = [], opportunities = [] } = schema;

  const copy = async (text, idx) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedIdx(idx);
      setTimeout(() => setCopiedIdx(null), 1500);
    } catch { /* ignore */ }
  };

  return (
    <div className="schema-section">
      <div className="schema-summary">
        {page_type_guess && (
          <div>
            <span className="schema-label">Page type:</span>{" "}
            <code className="schema-code">{page_type_guess}</code>
          </div>
        )}
        <div>
          <span className="schema-label">Existing:</span>{" "}
          {existing_types.length === 0 ? (
            <span className="schema-empty">none</span>
          ) : (
            existing_types.map((t) => <code key={t} className="schema-code schema-existing">{t}</code>)
          )}
        </div>
      </div>
      {opportunities.length === 0 ? (
        <div className="tech-empty">No additional schema opportunities — this page is well-marked-up.</div>
      ) : (
        <div className="stack-sm">
          {opportunities.map((o, i) => {
            const c = PRIORITY_COLOR[o.priority] || PRIORITY_COLOR.low;
            const open = openIdx === i;
            return (
              <div key={i} className="schema-opp">
                <button
                  type="button"
                  className="schema-opp-head"
                  onClick={() => setOpenIdx((v) => (v === i ? null : i))}
                  aria-expanded={open}
                >
                  <span className="badge" style={{ background: c.bg, color: c.fg }}>{o.priority}</span>
                  <code className="schema-code">{o.type}</code>
                  <span className="schema-reasoning">{o.reasoning}</span>
                  <i className={`ti ${open ? "ti-chevron-up" : "ti-chevron-down"}`} aria-hidden />
                </button>
                {open && (
                  <div className="schema-opp-body">
                    <div className="kicker code-kicker">
                      Paste-ready JSON-LD
                      <button type="button" className="copy-btn" onClick={() => copy(o.snippet, i)}>
                        <i className={`ti ${copiedIdx === i ? "ti-check" : "ti-copy"}`} aria-hidden />
                        {copiedIdx === i ? "Copied" : "Copy"}
                      </button>
                    </div>
                    <pre className="code-block">{o.snippet}</pre>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function PageScoreCard({ page, expanded, onToggle }) {
  const sc = page.scores;
  if (!sc) {
    return (
      <div className="card aeo-page-card">
        <div className="aeo-page-head">
          <span className="aeo-page-url">{page.url}</span>
          <span className="badge" style={{ color: "#DC2626" }}>error: {page.error || "no data"}</span>
        </div>
      </div>
    );
  }
  return (
    <div className="card aeo-page-card">
      <button type="button" className="aeo-page-head" onClick={onToggle} aria-expanded={expanded}>
        <div className="aeo-page-url">{page.url}</div>
        <div className="aeo-page-mini">
          <span className="aeo-page-score" style={{ color: scoreColor(sc.overall) }}>{sc.overall}</span>
          <i className={`ti ${expanded ? "ti-chevron-up" : "ti-chevron-down"}`} aria-hidden />
        </div>
      </button>
      {expanded && (
        <div className="aeo-page-body">
          {page.thesis_sentence && (
            <div className="aeo-thesis">
              <div className="kicker">Detected thesis</div>
              <div className="aeo-thesis-text">"{page.thesis_sentence}"</div>
            </div>
          )}
          <div className="aeo-axes">
            {Object.keys(AXIS_LABEL).map((k) => (
              <ScoreBar key={k} value={sc[k]} label={AXIS_LABEL[k]} hint={AXIS_DESC[k]} />
            ))}
          </div>
          {page.findings?.length > 0 && (
            <div>
              <div className="kicker">Findings</div>
              {page.findings.map((f, i) => (
                <div key={i} className="aeo-finding">
                  <div className="aeo-finding-title">
                    <strong>{AXIS_LABEL[f.axis] || f.axis}:</strong> {f.title}
                  </div>
                  <div className="aeo-finding-detail">{f.detail}</div>
                  <div className="aeo-finding-fix"><strong>Fix:</strong> {f.fix}</div>
                </div>
              ))}
            </div>
          )}
          {page.strengths?.length > 0 && (
            <div>
              <div className="kicker">Strengths</div>
              {page.strengths.map((s, i) => (
                <div key={i} className="bullet-row">
                  <i className="ti ti-check" aria-hidden style={{ color: "#16A34A" }} />
                  <span>{s}</span>
                </div>
              ))}
            </div>
          )}
          {page.schema && (
            <div>
              <div className="kicker">Structured data ({page.schema.opportunities?.length || 0} opportunity{(page.schema.opportunities?.length || 0) === 1 ? "" : "ies"})</div>
              <SchemaSection schema={page.schema} />
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default function AEOTab({ aeo }) {
  const [openUrl, setOpenUrl] = useState(null);

  const isSiteMode = !!aeo?.siteScores;
  const pages = useMemo(() => {
    if (!aeo) return [];
    if (isSiteMode) return aeo.perPage || [];
    if (aeo.perPage) return [aeo.perPage];
    return [];
  }, [aeo, isSiteMode]);

  if (!aeo) return <div className="empty">AEO deep-dive unavailable.</div>;
  if (!aeo.ok && !isSiteMode) {
    return (
      <div className="card aeo-error">
        <div className="kicker">AEO deep-dive</div>
        <div className="perf-error">Couldn't run AEO scoring: {aeo.perPageError || "unknown error"}</div>
        <BotsMatrix bots={aeo.bots} />
      </div>
    );
  }

  const headerScores = isSiteMode ? aeo.siteScores : pages[0]?.scores;

  return (
    <div className="stack-md">
      {headerScores && (
        <div className="card">
          <div className="kicker">{isSiteMode ? "Site-level AEO" : "Page AEO"}</div>
          <div className="aeo-axes">
            {Object.keys(AXIS_LABEL).map((k) => (
              <ScoreBar key={k} value={headerScores[k]} label={AXIS_LABEL[k]} hint={AXIS_DESC[k]} />
            ))}
          </div>
          {isSiteMode && (
            <div className="tech-hint" style={{ marginTop: 8 }}>
              Scores are the median across {aeo.perPageCovered} of {aeo.perPageTotal} pages audited.
            </div>
          )}
        </div>
      )}

      <BotsMatrix bots={aeo.bots} />

      {pages.length > 0 && (
        <div>
          <div className="section-title" style={{ marginTop: 4 }}>
            {isSiteMode ? "Per-page AEO breakdown" : "This page"}
          </div>
          <div className="stack-sm">
            {pages
              .slice()
              .sort((a, b) => (a.scores?.overall ?? 999) - (b.scores?.overall ?? 999))
              .map((p, i) => (
                <PageScoreCard
                  key={p.url + i}
                  page={p}
                  expanded={openUrl === p.url || (!isSiteMode && i === 0)}
                  onToggle={() => setOpenUrl((u) => (u === p.url ? null : p.url))}
                />
              ))}
          </div>
        </div>
      )}
    </div>
  );
}
