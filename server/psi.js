const PSI_ENDPOINT = "https://www.googleapis.com/pagespeedonline/v5/runPagespeed";
const TIMEOUT_MS = 45000;

export async function fetchPsi(url, { strategy = "mobile" } = {}) {
  const params = new URLSearchParams({ url, strategy });
  for (const cat of ["performance", "accessibility", "best-practices", "seo"]) {
    params.append("category", cat);
  }
  if (process.env.PSI_API_KEY) {
    params.append("key", process.env.PSI_API_KEY);
  }

  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), TIMEOUT_MS);

  let res;
  try {
    res = await fetch(`${PSI_ENDPOINT}?${params.toString()}`, { signal: ctrl.signal });
  } catch (e) {
    clearTimeout(t);
    return { ok: false, error: e.name === "AbortError" ? "PSI timed out" : e.message };
  }
  clearTimeout(t);

  if (!res.ok) {
    let body = "";
    try { body = await res.text(); } catch { /* ignore */ }
    if (res.status === 429) {
      return {
        ok: false,
        error: process.env.PSI_API_KEY
          ? "PageSpeed quota exceeded for your API key (resets daily)."
          : "PageSpeed shared-IP quota exceeded. Add a free PSI_API_KEY to .env — see .env.example.",
      };
    }
    return { ok: false, error: `PSI returned ${res.status}: ${body.slice(0, 200)}` };
  }

  let data;
  try {
    data = await res.json();
  } catch {
    return { ok: false, error: "PSI returned non-JSON response." };
  }

  return { ok: true, summary: extractSummary(data, url, strategy) };
}

function extractSummary(data, url, strategy) {
  const lh = data.lighthouseResult;
  if (!lh) return { url, strategy, error: "No lighthouseResult in PSI response" };

  const cats = lh.categories || {};
  const audits = lh.audits || {};
  const fieldData = data.loadingExperience?.metrics || {};
  const labFieldData = data.originLoadingExperience?.metrics || {};

  const lighthouseScores = {
    performance: scoreOrNull(cats.performance),
    accessibility: scoreOrNull(cats.accessibility),
    best_practices: scoreOrNull(cats["best-practices"]),
    seo: scoreOrNull(cats.seo),
  };

  const cwv = {
    lcp: extractMetric(fieldData.LARGEST_CONTENTFUL_PAINT_MS, labFieldData.LARGEST_CONTENTFUL_PAINT_MS, audits["largest-contentful-paint"]?.numericValue, "ms"),
    inp: extractMetric(fieldData.INTERACTION_TO_NEXT_PAINT, labFieldData.INTERACTION_TO_NEXT_PAINT, null, "ms"),
    cls: extractMetric(fieldData.CUMULATIVE_LAYOUT_SHIFT_SCORE, labFieldData.CUMULATIVE_LAYOUT_SHIFT_SCORE, audits["cumulative-layout-shift"]?.numericValue, "score"),
    fcp: extractMetric(fieldData.FIRST_CONTENTFUL_PAINT_MS, labFieldData.FIRST_CONTENTFUL_PAINT_MS, audits["first-contentful-paint"]?.numericValue, "ms"),
    ttfb: extractMetric(fieldData.EXPERIMENTAL_TIME_TO_FIRST_BYTE, labFieldData.EXPERIMENTAL_TIME_TO_FIRST_BYTE, audits["server-response-time"]?.numericValue, "ms"),
  };

  const overallCategory = data.loadingExperience?.overall_category || null;
  const dataSource = data.loadingExperience?.id ? "field" : "lab";

  const opportunities = collectOpportunities(audits);

  return {
    url,
    strategy,
    fetchedAt: new Date().toISOString(),
    overallCategory,
    dataSource,
    lighthouseScores,
    cwv,
    opportunities,
  };
}

function scoreOrNull(cat) {
  if (!cat || typeof cat.score !== "number") return null;
  return Math.round(cat.score * 100);
}

function extractMetric(fieldMetric, originMetric, labValue, unit) {
  if (fieldMetric && typeof fieldMetric.percentile === "number") {
    return {
      value: fieldMetric.percentile,
      unit,
      source: "field",
      category: fieldMetric.category || classify(unit, fieldMetric.percentile),
    };
  }
  if (originMetric && typeof originMetric.percentile === "number") {
    return {
      value: originMetric.percentile,
      unit,
      source: "origin",
      category: originMetric.category || classify(unit, originMetric.percentile),
    };
  }
  if (typeof labValue === "number") {
    return { value: Math.round(labValue), unit, source: "lab", category: classify(unit, labValue) };
  }
  return null;
}

function classify(unit, val) {
  if (val == null) return "unknown";
  if (unit === "score") {
    if (val <= 0.1) return "FAST";
    if (val <= 0.25) return "AVERAGE";
    return "SLOW";
  }
  if (val <= 2500) return "FAST";
  if (val <= 4000) return "AVERAGE";
  return "SLOW";
}

function collectOpportunities(audits) {
  const candidates = [
    "render-blocking-resources",
    "unused-css-rules",
    "unused-javascript",
    "modern-image-formats",
    "uses-optimized-images",
    "uses-text-compression",
    "uses-responsive-images",
    "efficient-animated-content",
    "duplicated-javascript",
    "legacy-javascript",
    "preload-lcp-image",
    "server-response-time",
    "total-byte-weight",
    "dom-size",
    "third-party-summary",
  ];

  const out = [];
  for (const id of candidates) {
    const a = audits[id];
    if (!a) continue;
    if (a.score === 1 || a.score === null) continue;
    const savingsMs = a.details?.overallSavingsMs;
    const savingsBytes = a.details?.overallSavingsBytes;
    out.push({
      id,
      title: a.title,
      description: stripMarkdownLinks(a.description || ""),
      displayValue: a.displayValue || null,
      savingsMs: typeof savingsMs === "number" ? Math.round(savingsMs) : null,
      savingsBytes: typeof savingsBytes === "number" ? Math.round(savingsBytes) : null,
      score: a.score,
    });
  }

  return out
    .sort((a, b) => (b.savingsMs || 0) - (a.savingsMs || 0))
    .slice(0, 6);
}

function stripMarkdownLinks(text) {
  return text.replace(/\[([^\]]+)\]\([^)]+\)/g, "$1").trim();
}
