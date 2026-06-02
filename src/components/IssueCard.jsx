import { useState } from "react";
import { P_COLOR, TYPE_COLOR } from "../constants";

export default function IssueCard({ issue, defaultOpen = false }) {
  const [open, setOpen] = useState(defaultOpen);
  const [copied, setCopied] = useState(false);
  const tc = TYPE_COLOR[issue.type] || TYPE_COLOR.SEO;
  const pc = P_COLOR[issue.severity] || P_COLOR.low;

  const copy = async (e) => {
    e.stopPropagation();
    try {
      await navigator.clipboard.writeText(issue.code_example || "");
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* ignore */
    }
  };

  return (
    <div className="card issue-card">
      <button
        type="button"
        className="issue-head"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
      >
        <span className="badge" style={{ background: tc.bg, color: tc.fg }}>{issue.type}</span>
        <span className="issue-title">{issue.title}</span>
        <span className="badge" style={{ background: pc.bg, color: pc.fg }}>{issue.severity}</span>
        <i className={`ti ${open ? "ti-chevron-up" : "ti-chevron-down"}`} aria-hidden />
      </button>
      {open && (
        <div className="issue-body">
          <div>
            <div className="kicker">Problem</div>
            <div className="prose">{issue.problem}</div>
          </div>
          <div>
            <div className="kicker">How to fix</div>
            <div className="prose">{issue.fix}</div>
          </div>
          {issue.code_example && (
            <div>
              <div className="kicker code-kicker">
                Code to add
                <button type="button" className="copy-btn" onClick={copy}>
                  <i className={`ti ${copied ? "ti-check" : "ti-copy"}`} aria-hidden />
                  {copied ? "Copied" : "Copy"}
                </button>
              </div>
              <pre className="code-block">{issue.code_example}</pre>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
