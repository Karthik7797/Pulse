import { Type } from "@google/genai";
import { generateWithRetry } from "./audit.js";

const SITE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    site_scores: {
      type: Type.OBJECT,
      properties: {
        seo: { type: Type.INTEGER },
        geo: { type: Type.INTEGER },
        aeo: { type: Type.INTEGER },
        trust: { type: Type.INTEGER },
        overall: { type: Type.INTEGER },
      },
      required: ["seo", "geo", "aeo", "trust", "overall"],
      propertyOrdering: ["seo", "geo", "aeo", "trust", "overall"],
    },
    score_rationale: {
      type: Type.OBJECT,
      properties: {
        seo: { type: Type.STRING },
        geo: { type: Type.STRING },
        aeo: { type: Type.STRING },
        trust: { type: Type.STRING },
      },
      required: ["seo", "geo", "aeo", "trust"],
      propertyOrdering: ["seo", "geo", "aeo", "trust"],
    },
    patterns: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING },
          type: { type: Type.STRING, enum: ["SEO", "GEO", "AEO", "Trust"] },
          severity: { type: Type.STRING, enum: ["critical", "high", "medium", "low"] },
          affected_count: { type: Type.INTEGER },
          example_urls: { type: Type.ARRAY, items: { type: Type.STRING } },
          fix: { type: Type.STRING },
          code_example: { type: Type.STRING },
        },
        required: ["title", "type", "severity", "affected_count", "example_urls", "fix", "code_example"],
        propertyOrdering: ["title", "type", "severity", "affected_count", "example_urls", "fix", "code_example"],
      },
    },
    site_action_plan: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          priority: { type: Type.INTEGER },
          effort: { type: Type.STRING, enum: ["30 min", "2 hrs", "1 day", "1 week", "ongoing"] },
          impact: { type: Type.STRING, enum: ["high", "medium", "low"] },
          action: { type: Type.STRING },
          type: { type: Type.STRING, enum: ["code", "content", "external", "tool"] },
          affected_pages: { type: Type.INTEGER },
        },
        required: ["priority", "effort", "impact", "action", "type", "affected_pages"],
        propertyOrdering: ["priority", "effort", "impact", "action", "type", "affected_pages"],
      },
    },
    executive_summary: { type: Type.STRING },
  },
  required: ["site_scores", "score_rationale", "patterns", "site_action_plan", "executive_summary"],
  propertyOrdering: ["site_scores", "score_rationale", "patterns", "site_action_plan", "executive_summary"],
};

const SYSTEM = `You are a senior auditor synthesizing per-page SEO/GEO/AEO/Trust audits into a single site-level report.

You will receive a compact summary of each audited page: URL, scores, and the titles of its top issues. Your job:

1. Produce site-wide scores (0-100) as the median of per-page scores, weighted toward the homepage if obvious. "overall" is rounded weighted average: SEO 30%, AEO 25%, Trust 25%, GEO 20%.
2. Detect patterns: issues that recur across multiple pages. Each pattern's affected_count must reflect how many pages have that issue. example_urls: 2-3 representative URLs.
3. Build a deduplicated site_action_plan (max 12 items, sorted by priority). One action covers all affected pages, not one per page. affected_pages = how many pages benefit from that action.
4. executive_summary: 2-3 sentences a non-technical stakeholder could read.

Be concrete. Do not invent issues that aren't in the per-page summaries.`;

function compressPageAudits(perPage) {
  return perPage.map((p) => ({
    url: p.url,
    scores: p.report.scores,
    top_issues: (p.report.issues || []).slice(0, 5).map((i) => ({
      title: i.title,
      type: i.type,
      severity: i.severity,
    })),
    description_found: p.report.site?.description_found,
  }));
}

export async function aggregateSiteReport(perPageResults, { signal } = {}) {
  const successful = perPageResults.filter((r) => r && r.report);
  if (successful.length === 0) {
    throw new Error("No successful page audits to aggregate.");
  }

  const compressed = compressPageAudits(successful);
  const model = process.env.GEMINI_MODEL || "gemini-2.5-flash";

  const result = await generateWithRetry({
    model,
    contents: `Synthesize a site-level audit from these ${compressed.length} per-page audits:\n\n${JSON.stringify(
      compressed,
      null,
      2,
    )}`,
    config: {
      systemInstruction: SYSTEM,
      temperature: 0.2,
      maxOutputTokens: 8000,
      responseMimeType: "application/json",
      responseSchema: SITE_SCHEMA,
      abortSignal: signal,
    },
  }, { label: "aggregator" });

  const raw = result.text;
  if (!raw) throw new Error("Empty aggregator response.");
  return JSON.parse(raw);
}
