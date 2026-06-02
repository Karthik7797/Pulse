import { useEffect, useRef, useState } from "react";

const STEPS = [
  "Fetching page content...",
  "Reading robots.txt and sitemap.xml...",
  "Extracting meta and structured data...",
  "Auditing SEO and AEO signals...",
  "Scoring and building report...",
];

export default function AuditInput({ url, setUrl, loading, error, onRun, onCancel }) {
  const [step, setStep] = useState(0);
  const tickerRef = useRef(null);

  useEffect(() => {
    if (!loading) {
      setStep(0);
      if (tickerRef.current) clearInterval(tickerRef.current);
      return;
    }
    setStep(0);
    tickerRef.current = setInterval(() => {
      setStep((s) => (s + 1) % STEPS.length);
    }, 3500);
    return () => clearInterval(tickerRef.current);
  }, [loading]);

  const onKey = (e) => {
    if (e.key === "Enter" && !loading && url.trim()) onRun();
  };

  return (
    <div className="card input-card">
      <label className="input-label" htmlFor="audit-url">Website URL</label>
      <div className="input-row">
        <input
          id="audit-url"
          type="text"
          placeholder="https://yourwebsite.com"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          onKeyDown={onKey}
          disabled={loading}
          autoFocus
        />
        {loading ? (
          <button className="btn btn-secondary" onClick={onCancel} type="button">
            <i className="ti ti-x" aria-hidden /> Cancel
          </button>
        ) : (
          <button className="btn btn-primary" onClick={onRun} disabled={!url.trim()} type="button">
            <i className="ti ti-search" aria-hidden /> Run Audit
          </button>
        )}
      </div>

      {loading && (
        <div className="status-row">
          <span className="spin" />
          <span>{STEPS[step]}</span>
        </div>
      )}

      {error && (
        <div className="error-row" role="alert">
          <i className="ti ti-alert-circle" aria-hidden /> {error}
        </div>
      )}
    </div>
  );
}
