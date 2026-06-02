import { Type } from "@google/genai";
import { generateWithRetry } from "./audit.js";

const SCHEMA = {
  type: Type.OBJECT,
  properties: {
    topic_clusters: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          name: { type: Type.STRING },
          description: { type: Type.STRING },
          depth: { type: Type.STRING, enum: ["strong", "moderate", "shallow"] },
          page_count: { type: Type.INTEGER, minimum: 0 },
          example_urls: { type: Type.ARRAY, items: { type: Type.STRING } },
        },
        required: ["name", "description", "depth", "page_count", "example_urls"],
        propertyOrdering: ["name", "description", "depth", "page_count", "example_urls"],
      },
    },
    site_focus: { type: Type.STRING },
    coverage_gaps: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          gap: { type: Type.STRING },
          severity: { type: Type.STRING, enum: ["critical", "high", "medium", "low"] },
          rationale: { type: Type.STRING },
          recommended_content: { type: Type.STRING },
        },
        required: ["gap", "severity", "rationale", "recommended_content"],
        propertyOrdering: ["gap", "severity", "rationale", "recommended_content"],
      },
    },
    orphaned_topics: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          topic: { type: Type.STRING },
          why_orphaned: { type: Type.STRING },
          example_url: { type: Type.STRING },
        },
        required: ["topic", "why_orphaned", "example_url"],
        propertyOrdering: ["topic", "why_orphaned", "example_url"],
      },
    },
    summary: { type: Type.STRING },
  },
  required: ["topic_clusters", "site_focus", "coverage_gaps", "orphaned_topics", "summary"],
  propertyOrdering: ["topic_clusters", "site_focus", "coverage_gaps", "orphaned_topics", "summary"],
};

const SYSTEM = `You are a senior SEO content strategist analyzing the topical authority of a website.

You will receive an inventory of every audited page: URL, title, H1, meta description, and a few top-level H2s. Your job is to produce a topical authority map.

Definitions:
- A **topic cluster** is a coherent grouping of related pages around one subject (e.g., "Product features", "Engineering blog", "Customer case studies", "Pricing & billing", "Documentation").
- **Depth**: "strong" = 5+ pages with substantive coverage; "moderate" = 2-4 pages; "shallow" = 1-2 pages or pages that only touch the topic.
- A **coverage gap** is a topic that the site's apparent business/purpose suggests it SHOULD cover but doesn't (e.g., a SaaS with no pricing page, an agency with no case studies, a blog covering 8 topics with no obvious specialty).
- An **orphaned topic** is a one-off page that doesn't connect to any cluster — it exists but has no surrounding pages to give it context, hurting topical authority.

Be honest and specific. "Build more content" is not a gap. "No dedicated page explaining pricing tiers and contract terms" is a gap.

site_focus: 1 sentence identifying what this site actually is (e.g., "B2B SaaS for SMB CRM" not "a website").
summary: 2-3 sentences a marketing lead could read to understand the topical map.

Limit topic_clusters to 8, coverage_gaps to 6, orphaned_topics to 5. Sort coverage_gaps by severity (critical first).`;

function compressPagesForTopical(perPageResults) {
  return perPageResults.map((p) => ({
    url: p.url,
    title: p.report?.site?.title || "",
    description: p.report?.site?.description_found ? "[present]" : "[missing]",
    h1: p.digest?.title || "",
    issues: (p.report?.issues || []).slice(0, 2).map((i) => i.title),
    scores: p.report?.scores,
  }));
}

export async function buildTopicalMap(perPageResults, { signal } = {}) {
  if (!perPageResults || perPageResults.length === 0) {
    return { ok: false, error: "No pages to analyze" };
  }

  const compressed = compressPagesForTopical(perPageResults);
  const model = process.env.GEMINI_MODEL || "gemini-2.5-flash";

  try {
    const result = await generateWithRetry({
      model,
      contents: `Build a topical authority map for this ${compressed.length}-page site:\n\n${JSON.stringify(compressed, null, 2)}`,
      config: {
        systemInstruction: SYSTEM,
        temperature: 0.2,
        maxOutputTokens: 6000,
        responseMimeType: "application/json",
        responseSchema: SCHEMA,
        abortSignal: signal,
      },
    }, { label: "topical" });

    const raw = result.text;
    if (!raw) throw new Error("Empty topical map response");
    const parsed = JSON.parse(raw);
    return { ok: true, ...parsed, pageCount: perPageResults.length };
  } catch (e) {
    return { ok: false, error: e.message };
  }
}
