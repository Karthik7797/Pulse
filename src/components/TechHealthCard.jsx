import { useState } from "react";

function formatBytes(n) {
  if (!n) return "0 B";
  if (n >= 1024 * 1024) return `${(n / 1024 / 1024).toFixed(1)} MB`;
  if (n >= 1024) return `${Math.round(n / 1024)} KB`;
  return `${n} B`;
}

function statusColor(status) {
  if (status === 0) return "#94A3B8";
  if (status >= 500) return "#DC2626";
  if (status >= 400) return "#DC2626";
  if (status >= 300) return "#D97706";
  return "#16A34A";
}

function SubSection({ title, count, total, children, defaultOpen = false }) {
  const [open, setOpen] = useState(defaultOpen);
  const noIssues = count === 0;
  return (
    <div className="tech-sub">
      <button
        type="button"
        className="tech-sub-head"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
      >
        <i
          className={`ti ${noIssues ? "ti-check" : count > 0 ? "ti-alert-circle" : "ti-info-circle"}`}
          aria-hidden
          style={{ color: noIssues ? "#16A34A" : count > 0 ? "#DC2626" : "#94A3B8" }}
        />
        <span className="tech-sub-title">{title}</span>
        <span className="tech-sub-count">
          {count}{total != null ? ` / ${total}` : ""}
        </span>
        <i className={`ti ${open ? "ti-chevron-up" : "ti-chevron-down"}`} aria-hidden />
      </button>
      {open && <div className="tech-sub-body">{children}</div>}
    </div>
  );
}

export default function TechHealthCard({ techHealth, reach, freshness }) {
  if (!techHealth) return null;
  if (!techHealth.ok) {
    return (
      <div className="card tech-card tech-card-error">
        <div className="tech-head">
          <i className="ti ti-stethoscope" aria-hidden />
          <span className="tech-title">Technical health</span>
        </div>
        <div className="perf-error">{techHealth.error || "Tech health analysis unavailable"}</div>
      </div>
    );
  }

  const { broken, brokenCount, orphans, orphanCount, weight, linksChecked, totalInternalLinks } = techHealth;
  const heavyHtml = weight?.heavyHtml || [];
  const imageHeavy = weight?.imageHeavy || [];
  const reachOk = reach?.ok;
  const mobileFindings = reachOk ? (reach.mobile?.findings || []) : [];
  const hreflangFindings = reachOk ? (reach.hreflang?.findings || []) : [];
  const freshnessIssueCount = freshness?.ok
    ? (freshness.summary.futureDates + freshness.summary.conflictCount + freshness.summary.staleCount)
    : 0;
  const totalHealthIssues = brokenCount + orphanCount + heavyHtml.length + imageHeavy.length + mobileFindings.length + hreflangFindings.length + freshnessIssueCount;

  return (
    <div className="card tech-card">
      <div className="tech-head">
        <i className="ti ti-stethoscope" aria-hidden />
        <span className="tech-title">Technical health</span>
        <span
          className="badge"
          style={{
            marginLeft: "auto",
            color: totalHealthIssues === 0 ? "#16A34A" : totalHealthIssues > 5 ? "#DC2626" : "#D97706",
            fontSize: 12,
          }}
        >
          {totalHealthIssues === 0 ? "All clear" : `${totalHealthIssues} issue${totalHealthIssues === 1 ? "" : "s"}`}
        </span>
      </div>

      <SubSection
        title="Broken internal links"
        count={brokenCount}
        total={linksChecked}
        defaultOpen={brokenCount > 0}
      >
        {brokenCount === 0 ? (
          <div className="tech-empty">
            Checked {linksChecked} of {totalInternalLinks} unique internal links — all responded successfully.
          </div>
        ) : (
          broken.map((b, i) => (
            <div key={i} className="tech-row">
              <span className="status-pill" style={{ background: statusColor(b.status) + "22", color: statusColor(b.status) }}>
                {b.status === 0 ? (b.error || "error") : b.status}
              </span>
              <div className="tech-row-body">
                <div className="tech-url">{b.url}</div>
                {b.referrers?.length > 0 && (
                  <div className="tech-ref">
                    Linked from: {b.referrers.slice(0, 2).join(", ")}
                    {b.referrers.length > 2 && ` and ${b.referrers.length - 2} more`}
                  </div>
                )}
              </div>
            </div>
          ))
        )}
      </SubSection>

      <SubSection title="Orphan pages (no internal links)" count={orphanCount} defaultOpen={orphanCount > 0 && orphanCount < 5}>
        {orphanCount === 0 ? (
          <div className="tech-empty">Every audited page is linked to from at least one other audited page.</div>
        ) : (
          <>
            <div className="tech-hint">
              These pages are in the sitemap or were audited but have no incoming internal links. Search engines and users may struggle to discover them.
            </div>
            {orphans.map((u, i) => (
              <div key={i} className="tech-row tech-row-simple">
                <i className="ti ti-link-off" aria-hidden />
                <div className="tech-url">{u}</div>
              </div>
            ))}
          </>
        )}
      </SubSection>

      <SubSection
        title="Heavy HTML pages (over 500 KB)"
        count={heavyHtml.length}
        defaultOpen={heavyHtml.length > 0 && heavyHtml.length < 5}
      >
        {heavyHtml.length === 0 ? (
          <div className="tech-empty">No oversized HTML pages detected.</div>
        ) : (
          heavyHtml.map((p, i) => (
            <div key={i} className="tech-row tech-row-simple">
              <span className="status-pill" style={{ background: "#FEE2E2", color: "#991B1B" }}>{formatBytes(p.htmlBytes)}</span>
              <div className="tech-url">{p.url}</div>
            </div>
          ))
        )}
      </SubSection>

      <SubSection
        title="Image-heavy pages (50+ images)"
        count={imageHeavy.length}
        defaultOpen={imageHeavy.length > 0 && imageHeavy.length < 5}
      >
        {imageHeavy.length === 0 ? (
          <div className="tech-empty">No pages with excessive image counts.</div>
        ) : (
          imageHeavy.map((p, i) => (
            <div key={i} className="tech-row tech-row-simple">
              <span className="status-pill" style={{ background: "#FEF3C7", color: "#92400E" }}>{p.imagesTotal} images</span>
              <div className="tech-url">{p.url}</div>
            </div>
          ))
        )}
      </SubSection>

      {reach && reach.ok && (
        <>
          <SubSection
            title="Mobile-friendliness"
            count={mobileFindings.length}
            defaultOpen={mobileFindings.length > 0 && mobileFindings.length < 4}
          >
            {!reach.mobile?.hasViewport ? null : (
              <div className="tech-hint">
                Viewport: <code style={{ fontFamily: "var(--mono)", fontSize: 11 }}>{reach.mobile.viewport}</code>
              </div>
            )}
            {mobileFindings.length === 0 ? (
              <div className="tech-empty">Mobile checks passed: viewport configured, no excessive fixed widths or tiny text detected.</div>
            ) : (
              mobileFindings.map((f, i) => (
                <FindingRow key={i} f={f} />
              ))
            )}
          </SubSection>

          <SubSection
            title={
              reach.hreflang?.present
                ? `Internationalization (${reach.hreflang.count} hreflang tag${reach.hreflang.count === 1 ? "" : "s"})`
                : "Internationalization"
            }
            count={hreflangFindings.length}
            defaultOpen={hreflangFindings.length > 0 && hreflangFindings.length < 4}
          >
            {!reach.hreflang?.present ? (
              <div className="tech-empty">
                No hreflang tags found. If your site targets multiple languages or regions, add hreflang to help search engines serve the right version.
              </div>
            ) : hreflangFindings.length === 0 ? (
              <div className="tech-empty">
                {reach.hreflang.count} hreflang entries configured, no issues detected.
              </div>
            ) : (
              hreflangFindings.map((f, i) => <FindingRow key={i} f={f} />)
            )}
          </SubSection>
        </>
      )}

      {freshness && freshness.ok && (
        <SubSection
          title="Content freshness"
          count={freshnessIssueCount}
          defaultOpen={freshnessIssueCount > 0 && freshnessIssueCount < 6}
        >
          {!freshness.summary.sitemapHasDates && freshnessIssueCount === 0 ? (
            <div className="tech-empty">
              No sitemap lastmod dates available. Add `&lt;lastmod&gt;` to your sitemap.xml entries so search engines know when content changed.
            </div>
          ) : (
            <>
              <div className="tech-hint">
                {freshness.summary.futureDates > 0 && (
                  <div style={{ color: "#DC2626", marginBottom: 4 }}>
                    ⚠ {freshness.summary.futureDates} page{freshness.summary.futureDates === 1 ? "" : "s"} have future-dated lastmod values. Search engines may distrust your sitemap.
                  </div>
                )}
                {freshness.summary.conflictCount > 0 && (
                  <div>
                    {freshness.summary.conflictCount} page{freshness.summary.conflictCount === 1 ? "" : "s"} have sitemap lastmod that conflicts with the server's Last-Modified header.
                  </div>
                )}
                {freshness.summary.staleCount > 0 && (
                  <div>
                    {freshness.summary.staleCount} page{freshness.summary.staleCount === 1 ? "" : "s"} appear stale (over 1 year old).
                  </div>
                )}
              </div>
              {freshness.pages.filter((p) => p.flags.length > 0).slice(0, 8).map((p) => (
                <div key={p.url} className="tech-row" style={{ flexDirection: "column", alignItems: "stretch" }}>
                  <div className="tech-url" style={{ marginBottom: 4 }}>{p.url}</div>
                  {p.flags.map((f, i) => (
                    <div key={i} style={{ display: "flex", gap: 6, fontSize: 11, color: "var(--text-2)", marginTop: 2 }}>
                      <span
                        className="status-pill"
                        style={{
                          background: f.severity === "high" ? "#FEE2E2" : f.severity === "medium" ? "#FEF3C7" : "#F1F5F9",
                          color: f.severity === "high" ? "#991B1B" : f.severity === "medium" ? "#92400E" : "#475569",
                        }}
                      >
                        {f.severity}
                      </span>
                      <span>{f.title}</span>
                    </div>
                  ))}
                </div>
              ))}
            </>
          )}
        </SubSection>
      )}
    </div>
  );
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
        <div style={{ fontSize: 12, fontWeight: 500, color: "var(--text)" }}>{f.title}</div>
        <div style={{ fontSize: 11, color: "var(--text-2)", lineHeight: 1.5, marginTop: 2 }}>{f.detail}</div>
        <div style={{ fontSize: 11, color: "var(--text-2)", lineHeight: 1.5, marginTop: 2 }}>
          <strong>Fix:</strong> {f.fix}
        </div>
      </div>
    </div>
  );
}
