import { P_COLOR, STATUS_LABEL } from "../constants";

export default function ExternalTab({ report }) {
  const factors = report.external_factors || [];
  if (factors.length === 0) {
    return <div className="empty">No external factors returned.</div>;
  }

  return (
    <div className="stack-sm">
      {factors.map((cat, i) => {
        const s = STATUS_LABEL[cat.status] || STATUS_LABEL.missing;
        const p = P_COLOR[cat.priority] || P_COLOR.low;
        return (
          <div key={i} className="card">
            <div className="ext-head">
              <i className={`ti ${s.icon}`} aria-hidden style={{ color: s.color, fontSize: 16 }} />
              <span className="ext-title">{cat.category}</span>
              <span className="badge" style={{ background: p.bg, color: p.fg, marginLeft: "auto" }}>
                {cat.priority}
              </span>
            </div>
            {(cat.items || []).length === 0 ? (
              <div className="ext-empty">
                {cat.status === "good" ? "All clear here." : "No specific actions listed."}
              </div>
            ) : (
              cat.items.map((item, j) => (
                <div key={j} className="bullet-row">
                  <i className="ti ti-arrow-right" aria-hidden />
                  <span>{item}</span>
                </div>
              ))
            )}
          </div>
        );
      })}
    </div>
  );
}
