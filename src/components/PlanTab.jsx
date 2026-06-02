import { useMemo } from "react";

const TYPE_COLOR = {
  code: "#2563EB",
  content: "#D97706",
  external: "#16A34A",
  tool: "#64748B",
};

export default function PlanTab({ report, checkedItems, toggleCheck }) {
  const items = useMemo(() => {
    const list = report.action_plan || [];
    return [...list].sort((a, b) => (a.priority || 99) - (b.priority || 99));
  }, [report.action_plan]);

  const done = items.filter((_, i) => checkedItems[keyOf(items[i])]).length;

  if (items.length === 0) {
    return <div className="empty">No action plan returned.</div>;
  }

  return (
    <div className="stack-sm">
      <div className="plan-header">
        <span>Prioritized by impact. Tap to check off.</span>
        <span className="plan-progress">
          {done} / {items.length} done
        </span>
      </div>
      {items.map((item) => {
        const k = keyOf(item);
        const checked = !!checkedItems[k];
        return (
          <button
            key={k}
            type="button"
            className={`card plan-row ${checked ? "plan-row-done" : ""}`}
            onClick={() => toggleCheck(k)}
          >
            <span className={`check ${checked ? "check-on" : ""}`}>
              {checked && <i className="ti ti-check" aria-hidden />}
            </span>
            <div className="plan-body">
              <div className="plan-meta">
                <span className="plan-priority">#{item.priority}</span>
                <span
                  className="badge plan-type"
                  style={{ color: TYPE_COLOR[item.type] || "#64748B" }}
                >
                  {item.type}
                </span>
                <span className="plan-effort">{item.effort}</span>
                <span
                  className="badge plan-impact"
                  style={{
                    background: item.impact === "high" ? "#DCFCE7" : "#F1F5F9",
                    color: item.impact === "high" ? "#166534" : "#475569",
                  }}
                >
                  {item.impact} impact
                </span>
              </div>
              <div className="plan-action">{item.action}</div>
            </div>
          </button>
        );
      })}
    </div>
  );
}

function keyOf(item) {
  return `${item.priority}::${item.action}`;
}
