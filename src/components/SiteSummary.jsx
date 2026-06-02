import ScoreRing from "./ScoreRing";

export default function SiteSummary({ report }) {
  const s = report.scores || {};
  return (
    <div className="summary">
      <div className="card summary-meta">
        <div className="summary-title">{report.site?.title || "Untitled"}</div>
        <div className="summary-url">{report.site?.url}</div>
        <div className="chip-row">
          {report.site?.framework_guess && (
            <span className="chip">{report.site.framework_guess}</span>
          )}
          <span className="chip">
            Meta desc · {report.site?.description_found ? "found" : "missing"}
          </span>
        </div>
      </div>

      <div className="card summary-rings">
        <ScoreRing score={s.overall ?? 0} label="Overall" size={76} />
        <div className="vsep" />
        <ScoreRing score={s.seo ?? 0} label="SEO" size={64} />
        <ScoreRing score={s.geo ?? 0} label="GEO" size={64} />
        <ScoreRing score={s.aeo ?? 0} label="AEO" size={64} />
        <ScoreRing score={s.trust ?? 0} label="Trust" size={64} />
      </div>
    </div>
  );
}
