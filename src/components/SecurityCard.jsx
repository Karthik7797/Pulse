import { useState } from "react";
import { P_COLOR } from "../constants";

const SEV_ORDER = ["critical", "high", "medium", "low"];

function fmtDate(iso) {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
  } catch {
    return iso;
  }
}

function scoreColor(n) {
  if (n == null) return "#94A3B8";
  if (n >= 85) return "#16A34A";
  if (n >= 60) return "#D97706";
  return "#DC2626";
}

function CheckRow({ label, ok, value, hint }) {
  return (
    <div className="check-row">
      <i className={`ti ${ok ? "ti-shield-check" : "ti-shield-off"}`} aria-hidden style={{ color: ok ? "#16A34A" : "#DC2626" }} />
      <span className="check-label">{label}</span>
      <span className="check-value">{value}</span>
      {hint && <span className="check-hint">{hint}</span>}
    </div>
  );
}

export default function SecurityCard({ security }) {
  const [expanded, setExpanded] = useState(false);
  if (!security) return null;

  if (!security.ok) {
    return (
      <div className="card sec-card sec-card-error">
        <div className="sec-head">
          <i className="ti ti-shield" aria-hidden />
          <span className="sec-title">Security & Trust</span>
        </div>
        <div className="perf-error">Couldn't run security checks: {security.error}</div>
      </div>
    );
  }

  const { cert, headers, cookies, mixedContent, findings, score, isHttps } = security;
  const sortedFindings = [...(findings || [])].sort(
    (a, b) => SEV_ORDER.indexOf(a.severity) - SEV_ORDER.indexOf(b.severity),
  );

  const headerChecks = headers
    ? [
        { label: "HTTPS", ok: isHttps, value: isHttps ? "Yes" : "No" },
        {
          label: "HSTS",
          ok: headers.hsts.present,
          value: headers.hsts.present
            ? `max-age=${headers.hsts.maxAge}${headers.hsts.includeSubDomains ? " · subdomains" : ""}${headers.hsts.preload ? " · preload" : ""}`
            : "Missing",
        },
        {
          label: "CSP",
          ok: headers.csp.present && !headers.csp.hasUnsafeInline && !headers.csp.hasUnsafeEval,
          value: headers.csp.present
            ? (headers.csp.hasUnsafeInline || headers.csp.hasUnsafeEval ? "Present (weak)" : "Present")
            : "Missing",
        },
        { label: "X-Frame-Options", ok: headers.xFrameOptions.present, value: headers.xFrameOptions.value || "Missing" },
        { label: "X-Content-Type-Options", ok: headers.xContentTypeOptions.isNosniff, value: headers.xContentTypeOptions.value || "Missing" },
        { label: "Referrer-Policy", ok: headers.referrerPolicy.present, value: headers.referrerPolicy.value || "Missing" },
        { label: "Permissions-Policy", ok: headers.permissionsPolicy.present, value: headers.permissionsPolicy.present ? "Present" : "Missing" },
      ]
    : [];

  return (
    <div className="card sec-card">
      <div className="sec-head">
        <i className="ti ti-shield" aria-hidden />
        <span className="sec-title">Security & Trust</span>
        <span className="badge" style={{ marginLeft: "auto", color: scoreColor(score), fontSize: 12 }}>
          Score {score}
        </span>
      </div>

      <div className="sec-grid">
        <div className="sec-cell">
          <div className="kicker">SSL Certificate</div>
          {cert?.ok ? (
            <>
              <div className="sec-line">
                <strong>Issuer:</strong> {cert.issuer || "—"}
              </div>
              <div className="sec-line">
                <strong>Expires:</strong> {fmtDate(cert.validTo)}
                {cert.daysToExpiry != null && (
                  <span
                    style={{
                      marginLeft: 6,
                      color:
                        cert.daysToExpiry < 0
                          ? "#DC2626"
                          : cert.daysToExpiry < 14
                            ? "#DC2626"
                            : cert.daysToExpiry < 30
                              ? "#D97706"
                              : "#16A34A",
                    }}
                  >
                    ({cert.daysToExpiry < 0 ? `expired ${Math.abs(cert.daysToExpiry)}d ago` : `${cert.daysToExpiry}d left`})
                  </span>
                )}
              </div>
              <div className="sec-line">
                <strong>TLS:</strong> {cert.tlsProtocol || "—"} {cert.authorized ? "· valid" : <span style={{ color: "#DC2626" }}>· not trusted</span>}
              </div>
            </>
          ) : (
            <div className="sec-line sec-line-error">{cert?.error || "Not available"}</div>
          )}
        </div>

        <div className="sec-cell">
          <div className="kicker">Security Headers</div>
          {headerChecks.map((c) => (
            <CheckRow key={c.label} label={c.label} ok={c.ok} value={c.value} />
          ))}
        </div>

        <div className="sec-cell">
          <div className="kicker">Cookies & Mixed Content</div>
          {cookies && cookies.total > 0 ? (
            <>
              <div className="sec-line">
                <strong>Cookies set:</strong> {cookies.total}
              </div>
              <div className="sec-line">
                <strong>Missing Secure:</strong> {cookies.insecure.length}
              </div>
              <div className="sec-line">
                <strong>Missing HttpOnly:</strong> {cookies.notHttpOnly.length}
              </div>
              <div className="sec-line">
                <strong>Missing SameSite:</strong> {cookies.missingSameSite.length}
              </div>
            </>
          ) : (
            <div className="sec-line"><strong>Cookies:</strong> none set</div>
          )}
          <div className="sec-line">
            <strong>Mixed content:</strong>{" "}
            {mixedContent?.applicable === false
              ? "—"
              : mixedContent?.ok
                ? mixedContent.count === 0
                  ? "None ✓"
                  : <span style={{ color: "#DC2626" }}>{mixedContent.count} HTTP resource{mixedContent.count === 1 ? "" : "s"}</span>
                : `error: ${mixedContent?.error || "unknown"}`}
          </div>
        </div>
      </div>

      {sortedFindings.length > 0 && (
        <div className="sec-findings">
          <div className="kicker">
            Findings ({sortedFindings.length})
            {sortedFindings.length > 3 && (
              <button type="button" className="opp-toggle" onClick={() => setExpanded((v) => !v)} style={{ marginLeft: 8 }}>
                {expanded ? "Show top 3" : `Show all`}
              </button>
            )}
          </div>
          {(expanded ? sortedFindings : sortedFindings.slice(0, 3)).map((f, i) => {
            const c = P_COLOR[f.severity] || P_COLOR.low;
            return (
              <div key={i} className="sec-finding">
                <span className="badge" style={{ background: c.bg, color: c.fg }}>{f.severity}</span>
                <div className="sec-finding-body">
                  <div className="sec-finding-title">{f.title}</div>
                  <div className="prose">{f.detail}</div>
                  <div className="sec-finding-fix"><strong>Fix:</strong> {f.fix}</div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
