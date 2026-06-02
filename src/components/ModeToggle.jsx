export default function ModeToggle({ mode, onChange, disabled }) {
  return (
    <div className="mode-toggle" role="tablist" aria-label="Audit mode">
      <button
        type="button"
        role="tab"
        aria-selected={mode === "single"}
        className={`mode-btn ${mode === "single" ? "mode-btn-active" : ""}`}
        onClick={() => onChange("single")}
        disabled={disabled}
      >
        <i className="ti ti-file" aria-hidden /> Single page
      </button>
      <button
        type="button"
        role="tab"
        aria-selected={mode === "site"}
        className={`mode-btn ${mode === "site" ? "mode-btn-active" : ""}`}
        onClick={() => onChange("site")}
        disabled={disabled}
      >
        <i className="ti ti-sitemap" aria-hidden /> Whole site
      </button>
    </div>
  );
}
