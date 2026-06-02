import { useState } from "react";

function CopyButton({ text, label = "Copy" }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* ignore */
    }
  };
  return (
    <button type="button" className="copy-btn" onClick={copy}>
      <i className={`ti ${copied ? "ti-check" : "ti-copy"}`} aria-hidden />
      {copied ? "Copied" : label}
    </button>
  );
}

function downloadText(filename, text) {
  const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(a.href);
}

function LlmsResult({ data }) {
  return (
    <div className="card">
      <div className="kicker code-kicker">
        llms.txt — {data.pagesUsed} of {data.pagesConsidered} pages used
        <span style={{ marginLeft: "auto", display: "inline-flex", gap: 8 }}>
          <CopyButton text={data.markdown} />
          <button type="button" className="copy-btn" onClick={() => downloadText(data.filename || "llms.txt", data.markdown)}>
            <i className="ti ti-download" aria-hidden /> Download
          </button>
        </span>
      </div>
      <pre className="code-block">{data.markdown}</pre>
      <div className="tech-hint" style={{ marginTop: 8 }}>
        Save this as <code>llms.txt</code> at your site root (<code>{data.origin}/llms.txt</code>) so AI engines can read a clean map of your site.
      </div>
    </div>
  );
}

function GeoResult({ data }) {
  return (
    <div className="stack-md">
      <div className="card">
        <div className="kicker">Citation-ready lede</div>
        {data.thesis?.original_lede ? (
          <div className="aeo-thesis" style={{ marginBottom: 10 }}>
            <div className="kicker">Current opening</div>
            <div className="aeo-thesis-text">"{data.thesis.original_lede}"</div>
          </div>
        ) : (
          <div className="tech-hint" style={{ marginBottom: 10 }}>
            No clear opening sentence detected on the page.
          </div>
        )}
        <div className="code-kicker kicker">
          Rewritten opener
          <span style={{ marginLeft: "auto" }}><CopyButton text={data.thesis?.rewritten_lede || ""} /></span>
        </div>
        <p style={{ margin: "4px 0 8px", fontWeight: 600 }}>{data.thesis?.rewritten_lede}</p>
        <div className="tech-hint">{data.thesis?.rationale}</div>
      </div>

      <div className="card">
        <div className="kicker">Extractable Q&amp;A ({data.faq?.length || 0})</div>
        <div className="stack-sm">
          {(data.faq || []).map((qa, i) => (
            <div key={i} className="aeo-finding">
              <div className="aeo-finding-title"><strong>Q:</strong> {qa.question}</div>
              <div className="aeo-finding-detail"><strong>A:</strong> {qa.answer}</div>
            </div>
          ))}
        </div>
      </div>

      {data.faq_jsonld && (
        <div className="card">
          <div className="kicker code-kicker">
            FAQPage JSON-LD (paste into &lt;head&gt;)
            <span style={{ marginLeft: "auto" }}><CopyButton text={data.faq_jsonld} /></span>
          </div>
          <pre className="code-block">{data.faq_jsonld}</pre>
        </div>
      )}

      {data.citation_tips?.length > 0 && (
        <div className="card">
          <div className="kicker">Make it more quotable</div>
          {data.citation_tips.map((t, i) => (
            <div key={i} className="bullet-row">
              <i className="ti ti-arrow-right" aria-hidden style={{ color: "#4338CA" }} />
              <span>{t}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default function StudioTab({ url }) {
  const [llms, setLlms] = useState(null);
  const [llmsLoading, setLlmsLoading] = useState(false);
  const [llmsError, setLlmsError] = useState(null);

  const [geo, setGeo] = useState(null);
  const [geoLoading, setGeoLoading] = useState(false);
  const [geoError, setGeoError] = useState(null);

  const runLlms = async () => {
    setLlmsError(null);
    setLlms(null);
    setLlmsLoading(true);
    try {
      const res = await fetch("/api/generate/llms-txt", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error || `Request failed (${res.status})`);
      setLlms(data);
    } catch (e) {
      setLlmsError(e.message || "Generation failed.");
    } finally {
      setLlmsLoading(false);
    }
  };

  const runGeo = async () => {
    setGeoError(null);
    setGeo(null);
    setGeoLoading(true);
    try {
      const res = await fetch("/api/generate/geo-fixes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error || `Request failed (${res.status})`);
      setGeo(data);
    } catch (e) {
      setGeoError(e.message || "Generation failed.");
    } finally {
      setGeoLoading(false);
    }
  };

  return (
    <div className="stack-md">
      <div className="card studio-intro">
        <div className="kicker">Content Studio</div>
        <p style={{ margin: "4px 0 0" }}>
          Beyond auditing — the studio <strong>generates</strong> paste-ready assets from your site, in seconds.
          These are the first generative agents, on the path to the AI-CMO roadmap.
        </p>
      </div>

      {/* llms.txt generator */}
      <div className="card studio-action">
        <div className="studio-action-head">
          <div>
            <div className="section-title" style={{ margin: 0 }}>
              <i className="ti ti-file-text" aria-hidden /> Generate llms.txt
            </div>
            <div className="tech-hint">
              Crawls your site and writes a spec-compliant <code>llms.txt</code> — a clean map of your site for AI engines.
            </div>
          </div>
          <button type="button" className="btn btn-primary" onClick={runLlms} disabled={llmsLoading || !url}>
            {llmsLoading ? (
              <>
                <i className="ti ti-loader-2 spin" aria-hidden /> Generating…
              </>
            ) : (
              <>
                <i className="ti ti-sparkles" aria-hidden /> Generate
              </>
            )}
          </button>
        </div>
        {llmsLoading && (
          <div className="tech-hint" style={{ marginTop: 8 }}>
            Discovering pages and summarizing… this can take 20–40s for larger sites.
          </div>
        )}
        {llmsError && <div className="perf-error" style={{ marginTop: 8 }}>{llmsError}</div>}
        {llms && <div style={{ marginTop: 12 }}><LlmsResult data={llms} /></div>}
      </div>

      {/* GEO citation-ready content */}
      <div className="card studio-action">
        <div className="studio-action-head">
          <div>
            <div className="section-title" style={{ margin: 0 }}>
              <i className="ti ti-quote" aria-hidden /> Make this page AI-citable
            </div>
            <div className="tech-hint">
              Rewrites the opener, drafts an extractable FAQ, and outputs paste-ready FAQPage JSON-LD so ChatGPT &amp; AI Overviews quote you.
            </div>
          </div>
          <button type="button" className="btn btn-primary" onClick={runGeo} disabled={geoLoading || !url}>
            {geoLoading ? (
              <>
                <i className="ti ti-loader-2 spin" aria-hidden /> Generating…
              </>
            ) : (
              <>
                <i className="ti ti-sparkles" aria-hidden /> Generate
              </>
            )}
          </button>
        </div>
        {geoError && <div className="perf-error" style={{ marginTop: 8 }}>{geoError}</div>}
        {geo && <div style={{ marginTop: 12 }}><GeoResult data={geo} /></div>}
      </div>
    </div>
  );
}
