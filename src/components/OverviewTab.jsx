import ScoreRing from "./ScoreRing";
import { DIMENSION_LABEL } from "../constants";

export default function OverviewTab({ report }) {
  const dimensions = ["seo", "geo", "aeo", "trust"];
  const issuesByDim = (k) =>
    (report.issues || []).filter(
      (i) => i.type?.toLowerCase() === k || (k === "trust" && i.type === "Trust"),
    );

  return (
    <div className="stack-md">
      {report.quick_wins?.length > 0 && (
        <div className="card">
          <div className="card-title">
            <i className="ti ti-star" aria-hidden style={{ color: "#D97706" }} /> Quick wins
          </div>
          {report.quick_wins.map((w, i) => (
            <div key={i} className="bullet-row">
              <i className="ti ti-arrow-right" aria-hidden />
              <span>{w}</span>
            </div>
          ))}
        </div>
      )}

      {dimensions.map((k) => {
        const count = issuesByDim(k).length;
        return (
          <div key={k} className="card row-card">
            <ScoreRing score={report.scores?.[k] ?? 0} label={k.toUpperCase()} size={60} />
            <div className="row-card-body">
              <div className="row-card-label">{DIMENSION_LABEL[k]}</div>
              <div className="row-card-text">
                {report.score_rationale?.[k] || "No rationale provided."}
              </div>
              <div className="row-card-meta">
                {count} issue{count === 1 ? "" : "s"} found
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
