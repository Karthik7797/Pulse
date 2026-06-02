import { useState } from "react";

const VERDICT_META = {
  high: { color: "#16A34A", label: "High credibility", icon: "ti-shield-check" },
  moderate: { color: "#D97706", label: "Moderate credibility", icon: "ti-alert-triangle" },
  low: { color: "#DC2626", label: "Low credibility", icon: "ti-shield-x" },
  "very-low": { color: "#7F1D1D", label: "Very low credibility", icon: "ti-skull" },
};

const CATEGORY_LABEL = {
  unverified_claims: "Unverified claims",
  vague_metrics: "Vague metrics",
  missing_team: "Missing team / leadership",
  no_third_party_validation: "No third-party validation",
  pricing_opacity: "Pricing not transparent",
  thin_about: "Thin About page",
  no_credentials: "Missing credentials",
  weasel_language: "Weasel words",
  contact_depth: "Contact info incomplete",
  other: "Other",
};

const SEV_COLOR = {
  critical: { bg: "#FEE2E2", fg: "#991B1B" },
  high: { bg: "#FEF3C7", fg: "#92400E" },
  medium: { bg: "#DBEAFE", fg: "#1E40AF" },
  low: { bg: "#F1F5F9", fg: "#475569" },
};

function scoreColor(n) {
  if (n == null) return "#94A3B8";
  if (n >= 75) return "#16A34A";
  if (n >= 50) return "#D97706";
  if (n >= 30) return "#DC2626";
  return "#7F1D1D";
}

export default function CredibilityCard({ credibility }) {
  const [showAll, setShowAll] = useState(false);

  if (!credibility) return null;
  if (!credibility.ok) {
    return (
      <div className="card cred-card cred-card-error">
        <div className="cred-head">
          <i className="ti ti-user-check" aria-hidden />
          <span className="cred-title">Consumer credibility</span>
        </div>
        <div className="perf-error">Couldn't run credibility analysis: {credibility.error}</div>
      </div>
    );
  }

  const verdict = VERDICT_META[credibility.verdict] || VERDICT_META.moderate;
  const findings = credibility.findings || [];
  const visibleFindings = showAll ? findings : findings.slice(0, 4);
  const hasMore = findings.length > 4;
  const det = credibility.deterministic_signals || {};
  const dup = credibility.duplicated_blocks || [];

  return (
    <div className="card cred-card">
      <div className="cred-head">
        <i className={`ti ${verdict.icon}`} aria-hidden style={{ color: verdict.color, fontSize: 18 }} />
        <span className="cred-title">Consumer credibility</span>
        <span className="cred-verdict" style={{ color: verdict.color }}>{verdict.label}</span>
        <span className="cred-score" style={{ color: scoreColor(credibility.score) }}>{credibility.score}</span>
      </div>

      {credibility.summary && (
        <div className="cred-summary">{credibility.summary}</div>
      )}

      <div className="cred-det-grid">
        <Check ok={det.hasTeamPage} label="Team / leadership page" />
        <Check ok={det.hasNamedPeople || det.hasLinkedInLinks > 0} label={`Named people${det.hasLinkedInLinks ? ` (${det.hasLinkedInLinks} LinkedIn)` : ""}`} />
        <Check ok={det.hasAboutPage} label="About page linked" />
        <Check ok={det.hasPricingPage} label="Pricing page" />
        <Check ok={det.hasContactPage} label="Contact page" />
        <Check ok={det.hasPhoneNumber} label="Phone number visible" />
        <Check ok={det.hasPhysicalAddress} label="Physical address visible" />
        <Check
          ok={det.hasReviewSiteLinks?.length > 0}
          label={det.hasReviewSiteLinks?.length > 0 ? `Review links: ${det.hasReviewSiteLinks.join(", ")}` : "No third-party review links"}
        />
      </div>

      {dup.length > 0 && (
        <div className="cred-dup-banner">
          <i className="ti ti-copy" aria-hidden />
          <div>
            <strong>{dup.length} duplicated text block{dup.length === 1 ? "" : "s"} found on this page.</strong>
            <div className="cred-dup-sample">"{dup[0].sample.slice(0, 160)}{dup[0].sample.length > 160 ? "…" : ""}" — appears {dup[0].count}×</div>
          </div>
        </div>
      )}

      {findings.length > 0 ? (
        <div>
          <div className="kicker">Findings ({findings.length})</div>
          <div className="stack-sm">
            {visibleFindings.map((f, i) => {
              const c = SEV_COLOR[f.severity] || SEV_COLOR.low;
              return (
                <div key={i} className="cred-finding">
                  <div className="cred-finding-head">
                    <span className="status-pill" style={{ background: c.bg, color: c.fg }}>{f.severity}</span>
                    <span className="cred-finding-cat">{CATEGORY_LABEL[f.category] || f.category}</span>
                  </div>
                  <div className="cred-finding-title">{f.title}</div>
                  {f.evidence && (
                    <div className="cred-finding-evidence">
                      <span className="kicker">Evidence:</span> {f.evidence}
                    </div>
                  )}
                  <div className="cred-finding-fix">
                    <strong>Fix:</strong> {f.fix}
                  </div>
                </div>
              );
            })}
            {hasMore && (
              <button type="button" className="opp-toggle" onClick={() => setShowAll((v) => !v)}>
                {showAll ? "Show fewer" : `Show ${findings.length - 4} more`}
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="tech-empty">No credibility red flags detected.</div>
      )}

      {credibility.positives?.length > 0 && (
        <div>
          <div className="kicker">What's working</div>
          {credibility.positives.map((p, i) => (
            <div key={i} className="bullet-row">
              <i className="ti ti-check" aria-hidden style={{ color: "#16A34A" }} />
              <span>{p}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function Check({ ok, label }) {
  return (
    <div className="check-row">
      <i className={`ti ${ok ? "ti-check" : "ti-x"}`} aria-hidden style={{ color: ok ? "#16A34A" : "#DC2626", fontSize: 13 }} />
      <span className="check-label" style={{ fontWeight: 500, fontSize: 12 }}>{label}</span>
    </div>
  );
}
