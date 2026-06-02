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

export default function ReachCard({ reach }) {
  if (!reach) return null;
  if (!reach.ok) {
    return (
      <div className="card tech-card tech-card-error">
        <div className="tech-head">
          <i className="ti ti-device-mobile" aria-hidden />
          <span className="tech-title">Mobile & internationalization</span>
        </div>
        <div className="perf-error">{reach.error || "Reach audit unavailable"}</div>
      </div>
    );
  }

  const mobile = reach.mobile;
  const hreflang = reach.hreflang;

  return (
    <div className="card tech-card">
      <div className="tech-head">
        <i className="ti ti-device-mobile" aria-hidden />
        <span className="tech-title">Mobile & internationalization</span>
        <span
          className="badge"
          style={{
            marginLeft: "auto",
            color: reach.findings.length === 0 ? "#16A34A" : "#D97706",
            fontSize: 12,
          }}
        >
          {reach.findings.length === 0 ? "All clear" : `${reach.findings.length} issue${reach.findings.length === 1 ? "" : "s"}`}
        </span>
      </div>

      <div className="tech-sub">
        <div className="tech-sub-head" style={{ cursor: "default" }}>
          <i className={`ti ${mobile.findings.length === 0 ? "ti-check" : "ti-alert-circle"}`} aria-hidden style={{ color: mobile.findings.length === 0 ? "#16A34A" : "#DC2626" }} />
          <span className="tech-sub-title">Mobile-friendliness</span>
          <span className="tech-sub-count">{mobile.findings.length} issue{mobile.findings.length === 1 ? "" : "s"}</span>
        </div>
        <div className="tech-sub-body">
          {mobile.hasViewport && (
            <div className="tech-hint">
              Viewport: <code style={{ fontFamily: "var(--mono)", fontSize: 11 }}>{mobile.viewport}</code>
            </div>
          )}
          {mobile.findings.length === 0 ? (
            <div className="tech-empty">Mobile checks passed: viewport configured, no excessive fixed widths or tiny text detected.</div>
          ) : (
            mobile.findings.map((f, i) => <FindingRow key={i} f={f} />)
          )}
        </div>
      </div>

      <div className="tech-sub">
        <div className="tech-sub-head" style={{ cursor: "default" }}>
          <i className={`ti ${hreflang.findings.length === 0 ? "ti-check" : "ti-alert-circle"}`} aria-hidden style={{ color: hreflang.findings.length === 0 ? "#16A34A" : "#DC2626" }} />
          <span className="tech-sub-title">
            Internationalization {hreflang.present && `(${hreflang.count} hreflang)`}
          </span>
          <span className="tech-sub-count">{hreflang.findings.length} issue{hreflang.findings.length === 1 ? "" : "s"}</span>
        </div>
        <div className="tech-sub-body">
          {!hreflang.present ? (
            <div className="tech-empty">
              No hreflang tags found. Only needed if you target multiple languages or regions.
            </div>
          ) : hreflang.findings.length === 0 ? (
            <div className="tech-empty">
              {hreflang.count} hreflang entries configured, no issues detected.
            </div>
          ) : (
            hreflang.findings.map((f, i) => <FindingRow key={i} f={f} />)
          )}
        </div>
      </div>
    </div>
  );
}
