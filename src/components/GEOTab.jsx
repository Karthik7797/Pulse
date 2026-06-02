import { useMemo, useState } from "react";

const AXIS_LABEL = {
  location_signals: "Location signals",
  service_area_clarity: "Service-area clarity",
  local_proof: "Local proof",
  local_content_depth: "Local content depth",
};

const AXIS_DESC = {
  location_signals: "Explicit address/geo/hours via schema. Not just plain-text addresses.",
  service_area_clarity: "Clear statement of WHERE the business operates.",
  local_proof: "Reviews, testimonials, case studies tied to specific places.",
  local_content_depth: "Neighborhood/city pages and content specific to served markets.",
};

const INTENT_META = {
  local: { color: "#16A34A", label: "Local business", hint: "GEO is a top priority." },
  regional: { color: "#2563EB", label: "Regional business", hint: "GEO matters across your operating area." },
  national: { color: "#7C3AED", label: "National business", hint: "Mark up office locations, but full local optimization isn't critical." },
  global: { color: "#475569", label: "Global / non-local business", hint: "GEO is not a primary ranking lever. Focus elsewhere unless you have physical offices to promote." },
  unclear: { color: "#94A3B8", label: "Unclear intent", hint: "Couldn't determine local focus from page content." },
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

function IntentBanner({ classification, confidence, rationale, detected_locations }) {
  const meta = INTENT_META[classification] || INTENT_META.unclear;
  return (
    <div className="card geo-intent-banner" style={{ borderLeft: `4px solid ${meta.color}` }}>
      <div className="geo-intent-head">
        <i className="ti ti-map-pin" aria-hidden style={{ color: meta.color }} />
        <span className="geo-intent-label" style={{ color: meta.color }}>{meta.label}</span>
        <span className="geo-intent-confidence">confidence: {confidence}</span>
      </div>
      <div className="geo-intent-hint">{meta.hint}</div>
      {rationale && <div className="geo-intent-rationale">{rationale}</div>}
      {detected_locations?.length > 0 && (
        <div className="geo-locations">
          <span className="kicker" style={{ marginRight: 6 }}>Mentions:</span>
          {detected_locations.slice(0, 8).map((l) => (
            <span key={l} className="chip">{l}</span>
          ))}
        </div>
      )}
    </div>
  );
}

function DeterministicCard({ deterministic }) {
  if (!deterministic) return null;
  const { schema, bodySignals, flags } = deterministic;
  const checks = [
    { label: "LocalBusiness schema", ok: schema.localBusinessCount > 0, value: schema.localBusinessCount > 0 ? `${schema.localBusinessCount} found` : "missing" },
    { label: "Organization schema", ok: schema.organizationCount > 0, value: schema.organizationCount > 0 ? `${schema.organizationCount} found` : "missing" },
    { label: "Address in schema", ok: schema.addressInSchema, value: schema.addressInSchema ? "yes" : "no" },
    { label: "Phone in schema", ok: schema.phoneInSchema, value: schema.phoneInSchema ? "yes" : "no" },
    { label: "Geo coordinates", ok: schema.geoCoordsInSchema, value: schema.geoCoordsInSchema ? "yes" : "no" },
    { label: "Opening hours", ok: schema.openingHoursInSchema, value: schema.openingHoursInSchema ? "yes" : "no" },
    { label: "Area served", ok: schema.areaServedInSchema, value: schema.areaServedInSchema ? "yes" : "no" },
    { label: "Map embed", ok: bodySignals.hasMapEmbed, value: bodySignals.hasMapEmbed ? "found" : "none" },
  ];

  return (
    <div className="card geo-deterministic">
      <div className="kicker">Local schema & NAP signals</div>
      <div className="geo-checks-grid">
        {checks.map((c) => (
          <div key={c.label} className="geo-check">
            <i className={`ti ${c.ok ? "ti-check" : "ti-x"}`} aria-hidden style={{ color: c.ok ? "#16A34A" : "#DC2626" }} />
            <span className="geo-check-label">{c.label}</span>
            <span className="geo-check-value">{c.value}</span>
          </div>
        ))}
      </div>
      {(bodySignals.addressMatches.length > 0 || bodySignals.phoneMatches.length > 0) && (
        <div className="geo-body-signals">
          {bodySignals.addressMatches.length > 0 && (
            <div>
              <span className="kicker" style={{ marginRight: 6 }}>Address text:</span>
              {bodySignals.addressMatches.slice(0, 2).map((a, i) => (
                <code key={i} className="ex-url">{a}</code>
              ))}
            </div>
          )}
          {bodySignals.phoneMatches.length > 0 && (
            <div>
              <span className="kicker" style={{ marginRight: 6 }}>Phone:</span>
              {bodySignals.phoneMatches.map((p, i) => (
                <code key={i} className="ex-url">{p}</code>
              ))}
            </div>
          )}
        </div>
      )}
      {flags.addressTextButNoSchema && (
        <div className="warn-banner" style={{ marginTop: 8 }}>
          <i className="ti ti-alert-hexagon" aria-hidden />
          Address found in page text but not in JSON-LD schema. Mark it up with{" "}
          <code style={{ fontFamily: "var(--mono)", fontSize: 11 }}>PostalAddress</code> on a{" "}
          <code style={{ fontFamily: "var(--mono)", fontSize: 11 }}>LocalBusiness</code> or{" "}
          <code style={{ fontFamily: "var(--mono)", fontSize: 11 }}>Organization</code> entity.
        </div>
      )}
    </div>
  );
}

function PageGeoCard({ page, expanded, onToggle }) {
  if (!page.scores) {
    return (
      <div className="card aeo-page-card">
        <div className="aeo-page-head">
          <span className="aeo-page-url">{page.url}</span>
          <span className="badge" style={{ color: "#DC2626" }}>error: {page.error || "no data"}</span>
        </div>
      </div>
    );
  }
  const sc = page.scores;
  const intent = page.intent;
  return (
    <div className="card aeo-page-card">
      <button type="button" className="aeo-page-head" onClick={onToggle} aria-expanded={expanded}>
        <div className="aeo-page-url">{page.url}</div>
        <div className="aeo-page-mini">
          {intent && (
            <span
              className="status-pill"
              style={{
                background: "#F1F5F9",
                color: INTENT_META[intent.classification]?.color || "#475569",
              }}
            >
              {intent.classification}
            </span>
          )}
          <span className="aeo-page-score" style={{ color: scoreColor(sc.overall) }}>{sc.overall}</span>
          <i className={`ti ${expanded ? "ti-chevron-up" : "ti-chevron-down"}`} aria-hidden />
        </div>
      </button>
      {expanded && (
        <div className="aeo-page-body">
          <div className="aeo-axes">
            {Object.keys(AXIS_LABEL).map((k) => (
              <ScoreBar key={k} value={sc[k]} label={AXIS_LABEL[k]} hint={AXIS_DESC[k]} />
            ))}
          </div>
          {page.deterministic && <DeterministicCard deterministic={page.deterministic} />}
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
        </div>
      )}
    </div>
  );
}

export default function GEOTab({ geo }) {
  const [openUrl, setOpenUrl] = useState(null);

  const isSiteMode = !!geo?.siteScores;
  const pages = useMemo(() => {
    if (!geo) return [];
    if (isSiteMode) return geo.perPage || [];
    if (geo.perPage) return [geo.perPage];
    return [];
  }, [geo, isSiteMode]);

  if (!geo) return <div className="empty">GEO audit unavailable.</div>;
  if (!geo.ok) {
    return (
      <div className="card aeo-error">
        <div className="kicker">GEO audit</div>
        <div className="perf-error">Couldn't run GEO scoring: {geo.error || "unknown error"}</div>
      </div>
    );
  }

  const headerScores = isSiteMode ? geo.siteScores : pages[0]?.scores;
  const headerIntent = isSiteMode
    ? { classification: geo.siteIntent || "unclear", confidence: "medium", rationale: `Inferred from ${geo.perPageCovered} of ${geo.perPageTotal} audited pages.`, detected_locations: [] }
    : pages[0]?.intent;

  return (
    <div className="stack-md">
      {headerIntent && <IntentBanner {...headerIntent} />}

      {headerScores && (
        <div className="card">
          <div className="kicker">{isSiteMode ? "Site-level GEO" : "Page GEO"}</div>
          <div className="aeo-axes">
            {Object.keys(AXIS_LABEL).map((k) => (
              <ScoreBar key={k} value={headerScores[k]} label={AXIS_LABEL[k]} hint={AXIS_DESC[k]} />
            ))}
          </div>
          {isSiteMode && (
            <div className="tech-hint" style={{ marginTop: 8 }}>
              Scores are the median across {geo.perPageCovered} of {geo.perPageTotal} pages audited.
            </div>
          )}
        </div>
      )}

      {!isSiteMode && pages[0]?.deterministic && (
        <DeterministicCard deterministic={pages[0].deterministic} />
      )}

      {pages.length > 0 && (
        <div>
          <div className="section-title" style={{ marginTop: 4 }}>
            {isSiteMode ? "Per-page GEO breakdown" : "This page"}
          </div>
          <div className="stack-sm">
            {pages
              .slice()
              .sort((a, b) => (a.scores?.overall ?? 999) - (b.scores?.overall ?? 999))
              .map((p, i) => (
                <PageGeoCard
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
