import { useMemo, useState } from "react";
import IssueCard from "./IssueCard";
import { SEVERITY_ORDER } from "../constants";

const TYPES = ["all", "SEO", "GEO", "AEO", "Trust"];

export default function CodeFixesTab({ report }) {
  const [filter, setFilter] = useState("all");

  const sorted = useMemo(() => {
    const list = report.issues || [];
    return [...list].sort(
      (a, b) => SEVERITY_ORDER.indexOf(a.severity) - SEVERITY_ORDER.indexOf(b.severity),
    );
  }, [report.issues]);

  const filtered = filter === "all" ? sorted : sorted.filter((i) => i.type === filter);

  if (sorted.length === 0) {
    return <div className="empty">No code-level issues detected. Nice work.</div>;
  }

  return (
    <div className="stack-sm">
      <div className="filter-row">
        {TYPES.map((t) => (
          <button
            key={t}
            type="button"
            className={`filter-pill ${filter === t ? "filter-pill-active" : ""}`}
            onClick={() => setFilter(t)}
          >
            {t === "all" ? "All" : t}
          </button>
        ))}
      </div>
      {filtered.map((issue, i) => (
        <IssueCard key={`${issue.type}-${issue.title}-${i}`} issue={issue} />
      ))}
    </div>
  );
}
