export default function SiteAuditProgress({ progress, onCancel }) {
  const { total, completed, pages, phase } = progress;
  const pct = total > 0 ? Math.round((completed / total) * 100) : 0;
  const phaseLabel =
    phase === "aggregating"
      ? "Synthesizing site-wide report..."
      : `Auditing pages... ${completed} of ${total}`;

  return (
    <div className="card progress-card">
      <div className="progress-head">
        <div>
          <div className="progress-title">{phaseLabel}</div>
          <div className="progress-sub">{pct}% complete</div>
        </div>
        <button type="button" className="btn btn-secondary" onClick={onCancel}>
          <i className="ti ti-x" aria-hidden /> Cancel
        </button>
      </div>

      <div className="progress-bar">
        <div className="progress-fill" style={{ width: `${pct}%` }} />
      </div>

      <div className="progress-list">
        {pages.map((p) => (
          <div key={p.url} className={`progress-row progress-${p.status}`}>
            <i
              className={`ti ${
                p.status === "done"
                  ? "ti-check"
                  : p.status === "auditing"
                    ? "ti-loader"
                    : p.status === "error"
                      ? "ti-alert-circle"
                      : "ti-clock"
              } ${p.status === "auditing" ? "spin-icon" : ""}`}
              aria-hidden
            />
            <span className="progress-url">{p.url}</span>
            {p.scores && (
              <span className="progress-score">{p.scores.overall}</span>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
