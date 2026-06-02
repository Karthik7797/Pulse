import { useMemo, useState } from "react";

const COST_PER_AUDIT = 0.005;
const SECONDS_PER_AUDIT_AT_5_CONCURRENCY = 7;

export default function DiscoveryPanel({ discovery, onRunAudit, disabled }) {
  const [checked, setChecked] = useState(() =>
    Object.fromEntries(discovery.pages.map((u) => [u, true])),
  );
  const [filter, setFilter] = useState("");

  const selectedCount = useMemo(
    () => Object.values(checked).filter(Boolean).length,
    [checked],
  );

  const filtered = useMemo(() => {
    if (!filter.trim()) return discovery.pages;
    const f = filter.toLowerCase();
    return discovery.pages.filter((u) => u.toLowerCase().includes(f));
  }, [discovery.pages, filter]);

  const toggle = (url) => setChecked((p) => ({ ...p, [url]: !p[url] }));
  const allOn = () => setChecked(Object.fromEntries(discovery.pages.map((u) => [u, true])));
  const allOff = () => setChecked(Object.fromEntries(discovery.pages.map((u) => [u, false])));
  const onlyFiltered = () => {
    const next = { ...checked };
    for (const u of discovery.pages) next[u] = filtered.includes(u);
    setChecked(next);
  };

  const estTime = Math.ceil((selectedCount * SECONDS_PER_AUDIT_AT_5_CONCURRENCY) / 5);
  const estCost = (selectedCount * COST_PER_AUDIT).toFixed(2);

  const run = () => {
    const pages = discovery.pages.filter((u) => checked[u]);
    if (pages.length === 0) return;
    onRunAudit(pages);
  };

  return (
    <div className="card discovery-panel">
      <div className="discovery-head">
        <div>
          <div className="discovery-title">
            Found {discovery.pages.length} page{discovery.pages.length === 1 ? "" : "s"}
          </div>
          <div className="discovery-sub">
            {discovery.sitemapFound
              ? `sitemap.xml had ${discovery.sitemapCount} URLs`
              : "No sitemap.xml — crawled from homepage"}
            {discovery.capped && ` · capped at ${discovery.maxPages}`}
            {discovery.robotsDisallowCount > 0 && ` · ${discovery.robotsDisallowCount} robots.txt rules respected`}
          </div>
        </div>
      </div>

      <div className="discovery-controls">
        <input
          type="text"
          placeholder="Filter URLs..."
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          className="discovery-filter"
        />
        <button type="button" className="filter-pill" onClick={allOn}>All</button>
        <button type="button" className="filter-pill" onClick={allOff}>None</button>
        {filter && (
          <button type="button" className="filter-pill" onClick={onlyFiltered}>
            Only filtered
          </button>
        )}
      </div>

      <div className="discovery-list">
        {filtered.map((url) => (
          <label key={url} className="discovery-row">
            <input
              type="checkbox"
              checked={!!checked[url]}
              onChange={() => toggle(url)}
              disabled={disabled}
            />
            <span className="discovery-url">{url}</span>
          </label>
        ))}
        {filtered.length === 0 && <div className="empty">No URLs match the filter.</div>}
      </div>

      <div className="discovery-footer">
        <div className="discovery-est">
          <strong>{selectedCount}</strong> selected · ~{estTime}s · ~${estCost}
        </div>
        <button
          type="button"
          className="btn btn-primary"
          onClick={run}
          disabled={disabled || selectedCount === 0}
        >
          <i className="ti ti-play" aria-hidden /> Audit {selectedCount} page{selectedCount === 1 ? "" : "s"}
        </button>
      </div>
    </div>
  );
}
