import { Type } from "@google/genai";
import { generateWithRetry } from "./audit.js";
import { fetchSiteDigest } from "./siteFetcher.js";
import { checkAiBots } from "./aiBots.js";
import { runPool } from "./concurrency.js";

const AEO_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    scores: {
      type: Type.OBJECT,
      properties: {
        extractable_answer: { type: Type.INTEGER, minimum: 0, maximum: 100 },
        qa_pattern: { type: Type.INTEGER, minimum: 0, maximum: 100 },
        citation_readiness: { type: Type.INTEGER, minimum: 0, maximum: 100 },
        semantic_clarity: { type: Type.INTEGER, minimum: 0, maximum: 100 },
        overall: { type: Type.INTEGER, minimum: 0, maximum: 100 },
      },
      required: ["extractable_answer", "qa_pattern", "citation_readiness", "semantic_clarity", "overall"],
      propertyOrdering: ["extractable_answer", "qa_pattern", "citation_readiness", "semantic_clarity", "overall"],
    },
    thesis_sentence: { type: Type.STRING },
    findings: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          axis: { type: Type.STRING, enum: ["extractable_answer", "qa_pattern", "citation_readiness", "semantic_clarity"] },
          severity: { type: Type.STRING, enum: ["critical", "high", "medium", "low"] },
          title: { type: Type.STRING },
          detail: { type: Type.STRING },
          fix: { type: Type.STRING },
        },
        required: ["axis", "severity", "title", "detail", "fix"],
        propertyOrdering: ["axis", "severity", "title", "detail", "fix"],
      },
    },
    strengths: { type: Type.ARRAY, items: { type: Type.STRING } },
    schema: {
      type: Type.OBJECT,
      properties: {
        page_type_guess: { type: Type.STRING },
        existing_types: { type: Type.ARRAY, items: { type: Type.STRING } },
        opportunities: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              type: { type: Type.STRING },
              priority: { type: Type.STRING, enum: ["critical", "high", "medium", "low"] },
              reasoning: { type: Type.STRING },
              snippet: { type: Type.STRING },
            },
            required: ["type", "priority", "reasoning", "snippet"],
            propertyOrdering: ["type", "priority", "reasoning", "snippet"],
          },
        },
      },
      required: ["page_type_guess", "existing_types", "opportunities"],
      propertyOrdering: ["page_type_guess", "existing_types", "opportunities"],
    },
  },
  required: ["scores", "thesis_sentence", "findings", "strengths", "schema"],
  propertyOrdering: ["scores", "thesis_sentence", "findings", "strengths", "schema"],
};

const AEO_SYSTEM = `You are an Answer Engine Optimization (AEO) auditor. AEO is the practice of optimizing content so it gets cited by ChatGPT, Perplexity, Claude, Google AI Overviews, and similar systems.

You will receive a page's title, meta description, headings, body excerpt, and JSON-LD. Score it on 4 axes (0-100):

1. **extractable_answer** — Does the page have a clear, self-contained answer in the first 200 characters of body text? AI systems quote the lede. A page that buries the thesis loses.
2. **qa_pattern** — Are common user questions answered in "What is X? X is..." format? Does the headings hierarchy match question-shaped queries? FAQ schema is a big plus.
3. **citation_readiness** — Are statements specific, attributed, dated, and quotable? AI systems prefer citing pages that say "In 2024, our study found 73% of..." over vague claims. Author bylines, dates, and named entities help.
4. **semantic_clarity** — Is the page focused on one topic the AI can label? Multi-topic pages confuse extraction. Clear H1 + supporting H2s wins.

"overall" = simple average of the 4 axes, rounded.

Be honest. A page with no clear thesis, no Q&A pattern, no dates, and a vague title should not score above 35.

Output findings only for axes scoring under 70. Each finding's fix must be concrete and paste-ready.
"thesis_sentence" = quote the actual first complete sentence from the page body. If the page has no clear thesis, return an empty string.
"strengths" = 1-3 genuine wins (or empty array).

You must also analyze structured data opportunities:
- "page_type_guess" = the schema.org type that best matches this page (e.g., "Article", "Product", "Organization", "FAQPage", "WebSite", "Person", "JobPosting", "LocalBusiness", "Course", "Recipe", "Event", "VideoObject"). Use empty string if ambiguous.
- "existing_types" = JSON-LD @types already present on the page (from the digest).
- "opportunities" = schema types that SHOULD be present but aren't. Each opportunity:
  - "type" = the missing schema.org type (e.g., "Article", "BreadcrumbList")
  - "priority" = critical/high/medium/low based on how much it would help SEO/AEO
  - "reasoning" = 1 sentence on WHY this page needs this type
  - "snippet" = a complete, paste-ready JSON-LD <script> tag (with placeholder values clearly marked like [Author Name])
  Return only schema types that genuinely apply. Do not suggest LocalBusiness for a global SaaS; do not suggest Product for an About page. Maximum 4 opportunities, prioritized.`;

async function scoreAeoForDigest(digest, signal) {
  const compact = {
    url: digest.url,
    title: digest.title,
    meta: digest.meta,
    headings: digest.headings.samples,
    headingCounts: digest.headings.counts,
    bodyExcerpt: (digest.bodyExcerpt || "").slice(0, 2000),
    jsonLdTypes: (digest.jsonLd || [])
      .map((x) => x && (Array.isArray(x) ? x.map((y) => y?.["@type"]) : x["@type"]))
      .flat()
      .filter(Boolean),
    canonical: digest.canonical,
    lang: digest.lang,
  };

  const model = process.env.GEMINI_MODEL || "gemini-2.5-flash";
  const result = await generateWithRetry({
    model,
    contents: `Score this page for AEO. Here is the structured digest:\n\n${JSON.stringify(compact, null, 2)}`,
    config: {
      systemInstruction: AEO_SYSTEM,
      temperature: 0.2,
      maxOutputTokens: 8000,
      responseMimeType: "application/json",
      responseSchema: AEO_SCHEMA,
      abortSignal: signal,
    },
  }, { label: "aeo" });

  const raw = result.text;
  if (!raw) throw new Error("Empty AEO response");
  return JSON.parse(raw);
}

export async function runAeoAudit(url, { signal } = {}) {
  const digest = await fetchSiteDigest(url);
  const origin = new URL(url).origin;

  const [aeoScores, bots] = await Promise.all([
    scoreAeoForDigest({ ...digest, url }, signal).catch((e) => ({ error: e.message })),
    checkAiBots(origin).catch((e) => ({ ok: false, error: e.message })),
  ]);

  return {
    ok: !aeoScores.error,
    url,
    perPage: aeoScores.error ? null : { url, ...aeoScores },
    perPageError: aeoScores.error || null,
    bots,
  };
}

export async function runAeoForSite(perPageResults, origin, { signal } = {}) {
  const bots = await checkAiBots(origin).catch((e) => ({ ok: false, error: e.message }));

  const limited = perPageResults.slice(0, 12);

  const results = await runPool(
    limited,
    async (page, _i, sig) => {
      try {
        const digest = await fetchSiteDigest(page.url);
        const scores = await scoreAeoForDigest({ ...digest, url: page.url }, sig);
        return { url: page.url, ...scores };
      } catch (e) {
        return { url: page.url, error: e.message };
      }
    },
    { concurrency: 4, signal },
  );

  const perPage = results.map((r) => (r.ok ? r.value : { error: r.error?.message || "failed" }));

  const validScores = perPage.filter((p) => p.scores);
  const siteScores = validScores.length === 0 ? null : {
    extractable_answer: median(validScores.map((p) => p.scores.extractable_answer)),
    qa_pattern: median(validScores.map((p) => p.scores.qa_pattern)),
    citation_readiness: median(validScores.map((p) => p.scores.citation_readiness)),
    semantic_clarity: median(validScores.map((p) => p.scores.semantic_clarity)),
    overall: median(validScores.map((p) => p.scores.overall)),
  };

  return {
    ok: true,
    siteScores,
    perPage,
    perPageCovered: limited.length,
    perPageTotal: perPageResults.length,
    bots,
  };
}

function median(arr) {
  if (arr.length === 0) return 0;
  const s = [...arr].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 === 0 ? Math.round((s[mid - 1] + s[mid]) / 2) : s[mid];
}
