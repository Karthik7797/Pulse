import { Type } from "@google/genai";
import { generateWithRetry } from "./audit.js";
import { fetchSiteDigest } from "./siteFetcher.js";
import { discoverPages } from "./crawler.js";
import { runPool } from "./concurrency.js";

/**
 * Generator module — the first "generative agent" for ASOGEO.
 *
 * Two capabilities, both Gemini-only (no external OAuth/keys beyond GEMINI_API_KEY):
 *   1. generateLlmsTxt(url)  — crawls the site and produces a spec-compliant /llms.txt
 *   2. generateGeoFixes(url) — turns a page into a citation-ready rewrite for AI engines
 *      (a clear thesis lede, an extractable Q&A/FAQ block, and paste-ready FAQPage JSON-LD)
 *
 * This mirrors the existing audit modules: structured Gemini output via responseSchema,
 * shared generateWithRetry, fetchSiteDigest, and runPool for fan-out.
 */

// ---------------------------------------------------------------------------
// 1. llms.txt generator
// ---------------------------------------------------------------------------

const LLMS_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    site_name: { type: Type.STRING },
    summary: { type: Type.STRING }, // one-line blockquote summary
    description: { type: Type.STRING }, // 1-3 sentence paragraph
    sections: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          heading: { type: Type.STRING }, // e.g. "Docs", "Products", "About"
          links: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                title: { type: Type.STRING },
                url: { type: Type.STRING },
                note: { type: Type.STRING }, // optional short note, may be ""
              },
              required: ["title", "url", "note"],
              propertyOrdering: ["title", "url", "note"],
            },
          },
        },
        required: ["heading", "links"],
        propertyOrdering: ["heading", "links"],
      },
    },
  },
  required: ["site_name", "summary", "description", "sections"],
  propertyOrdering: ["site_name", "summary", "description", "sections"],
};

const LLMS_SYSTEM = `You are generating an /llms.txt file following the llmstxt.org specification.

llms.txt is a Markdown file at a site's root that helps LLMs understand the site. The format is:

# Site Name

> A one-sentence summary of what the site is.

A short paragraph (1-3 sentences) giving more context.

## Section Heading
- [Link title](https://full-url): optional short note
- [Another link](https://full-url)

## Another Section
- [Link](https://full-url): note

You will receive the site name and a list of its real pages (URL + title + short description). Your job:

1. "site_name" = the brand/site name (NOT the page title — strip taglines).
2. "summary" = ONE sentence, blockquote-worthy, describing what the site/company does. No marketing fluff.
3. "description" = 1-3 sentences of useful context an LLM would want: what it offers, who it's for.
4. "sections" = group the REAL pages into 2-6 logical sections (e.g. "Main Pages", "Products", "Docs", "Company", "Blog").
   - Use ONLY URLs from the provided page list. Never invent URLs.
   - title = a clean human title (clean up the raw page title; strip " | Brand" suffixes).
   - note = a brief note ONLY when it adds clarity, otherwise "".
   - Put the most important pages (home, product, pricing, docs) first.
   - Skip obvious junk (cart, login, tag archives) if any slipped through.

Be accurate and concise. This file is read by machines — clarity over marketing.`;

/**
 * Render the structured llms.txt object into the actual Markdown file text.
 */
function renderLlmsTxt(obj) {
  const lines = [];
  lines.push(`# ${obj.site_name || "Site"}`);
  lines.push("");
  if (obj.summary) {
    lines.push(`> ${obj.summary}`);
    lines.push("");
  }
  if (obj.description) {
    lines.push(obj.description);
    lines.push("");
  }
  for (const section of obj.sections || []) {
    if (!section.heading || !(section.links || []).length) continue;
    lines.push(`## ${section.heading}`);
    for (const link of section.links) {
      if (!link.url || !link.title) continue;
      const note = link.note && link.note.trim() ? `: ${link.note.trim()}` : "";
      lines.push(`- [${link.title}](${link.url})${note}`);
    }
    lines.push("");
  }
  return lines.join("\n").trim() + "\n";
}

/**
 * Generate an llms.txt for a site. Discovers pages, fetches lightweight digests
 * for the top pages to get titles/descriptions, then asks Gemini to structure them.
 *
 * @param {string} url
 * @param {{ maxPages?: number, pages?: string[], signal?: AbortSignal }} opts
 */
export async function generateLlmsTxt(url, { maxPages = 25, pages: providedPages, signal } = {}) {
  if (!process.env.GEMINI_API_KEY) throw new Error("Server is missing GEMINI_API_KEY.");

  // 1. Get the page list — either provided (e.g. from a prior site audit) or discover.
  let pageUrls;
  let origin;
  if (Array.isArray(providedPages) && providedPages.length) {
    pageUrls = providedPages;
    origin = new URL(providedPages[0]).origin;
  } else {
    const disc = await discoverPages(url);
    pageUrls = disc.pages;
    origin = disc.origin;
  }

  if (!pageUrls.length) {
    throw new Error("No pages discovered — the site may block crawlers.");
  }

  // Cap to the most relevant pages: homepage first, then by shortest path (usually top-level).
  const home = pageUrls.find((p) => {
    try { return new URL(p).pathname === "/" || new URL(p).pathname === ""; } catch { return false; }
  });
  const sorted = [...pageUrls].sort((a, b) => {
    try { return new URL(a).pathname.length - new URL(b).pathname.length; } catch { return 0; }
  });
  const ordered = home ? [home, ...sorted.filter((p) => p !== home)] : sorted;
  const selected = ordered.slice(0, maxPages);

  // 2. Fetch lightweight digests to get real titles + descriptions.
  const digestResults = await runPool(
    selected,
    async (pageUrl) => {
      try {
        const d = await fetchSiteDigest(pageUrl);
        return {
          url: d.finalUrl || pageUrl,
          title: d.title || "",
          description: d.meta?.description || d.meta?.ogDescription || "",
          h1: d.headings?.samples?.h1?.[0] || "",
        };
      } catch {
        return { url: pageUrl, title: "", description: "", h1: "" };
      }
    },
    { concurrency: 5, signal },
  );

  const pageData = digestResults.filter((r) => r.ok).map((r) => r.value);

  // 3. Ask Gemini to structure them into llms.txt sections.
  const model = process.env.GEMINI_MODEL || "gemini-2.5-flash";
  const result = await generateWithRetry({
    model,
    contents: `Site origin: ${origin}\nGenerate an llms.txt from these ${pageData.length} real pages:\n\n${JSON.stringify(pageData, null, 2)}`,
    config: {
      systemInstruction: LLMS_SYSTEM,
      temperature: 0.3,
      maxOutputTokens: 8000,
      responseMimeType: "application/json",
      responseSchema: LLMS_SCHEMA,
      abortSignal: signal,
    },
  }, { label: "llms-txt" });

  const raw = result.text;
  if (!raw) throw new Error("Empty llms.txt response from model.");
  const structured = JSON.parse(raw);
  const markdown = renderLlmsTxt(structured);

  return {
    ok: true,
    origin,
    pagesConsidered: pageUrls.length,
    pagesUsed: pageData.length,
    structured,
    markdown,
    filename: "llms.txt",
  };
}

// ---------------------------------------------------------------------------
// 2. GEO / AI-citation fix generator
// ---------------------------------------------------------------------------

const GEO_FIX_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    thesis: {
      type: Type.OBJECT,
      properties: {
        original_lede: { type: Type.STRING }, // quote the current opening, or "" if none
        rewritten_lede: { type: Type.STRING }, // a clear, self-contained 1-2 sentence opener
        rationale: { type: Type.STRING },
      },
      required: ["original_lede", "rewritten_lede", "rationale"],
      propertyOrdering: ["original_lede", "rewritten_lede", "rationale"],
    },
    faq: {
      type: Type.ARRAY, // 3-6 extractable Q&A pairs AI engines can quote
      items: {
        type: Type.OBJECT,
        properties: {
          question: { type: Type.STRING },
          answer: { type: Type.STRING }, // self-contained, starts by restating the subject
        },
        required: ["question", "answer"],
        propertyOrdering: ["question", "answer"],
      },
    },
    faq_jsonld: { type: Type.STRING }, // complete paste-ready <script type="application/ld+json"> FAQPage block
    citation_tips: { type: Type.ARRAY, items: { type: Type.STRING } }, // 2-4 concrete edits
  },
  required: ["thesis", "faq", "faq_jsonld", "citation_tips"],
  propertyOrdering: ["thesis", "faq", "faq_jsonld", "citation_tips"],
};

const GEO_FIX_SYSTEM = `You are a Generative Engine Optimization (GEO) writer. GEO = making a page more likely to be QUOTED and CITED by AI answer engines (ChatGPT, Perplexity, Claude, Google AI Overviews).

You receive a page's title, meta, headings, and body excerpt. Produce paste-ready content that makes it citation-ready. Do NOT just critique — WRITE the actual content.

1. thesis:
   - original_lede = quote the page's actual current opening sentence(s) (from the body excerpt), or "" if there's no clear opener.
   - rewritten_lede = a 1-2 sentence opener that states, self-contained, exactly what this page/product/topic IS. AI engines quote the lede; it must make sense out of context. Pattern: "[Subject] is [what it is] that [key value]."
   - rationale = one sentence on why the rewrite is more citable.

2. faq = 3-6 question/answer pairs reflecting what real users would ask about this subject. Each answer must be SELF-CONTAINED and start by restating the subject (e.g. "ASOGEO is a..." not "It is a..."), because AI engines extract single Q&A pairs out of context. Ground every answer in the page content — do NOT invent facts, prices, or claims not supported by the excerpt. If a detail is unknown, keep the answer general rather than fabricating.

3. faq_jsonld = a COMPLETE, valid, paste-ready <script type="application/ld+json"> block of @type FAQPage built from your faq pairs above. Properly escaped JSON.

4. citation_tips = 2-4 concrete, specific edits the author should make to become more quotable (e.g. "Add the founding year and team size to the About paragraph", "Convert the bulleted features into a 'What is X?' H2"). Specific to THIS page, not generic advice.

Accuracy over marketing. Never fabricate statistics, dates, or claims.`;

/**
 * Generate citation-ready content for a single page.
 * @param {string} url
 * @param {{ signal?: AbortSignal }} opts
 */
export async function generateGeoFixes(url, { signal } = {}) {
  if (!process.env.GEMINI_API_KEY) throw new Error("Server is missing GEMINI_API_KEY.");

  const digest = await fetchSiteDigest(url);
  const compact = {
    url: digest.finalUrl || url,
    title: digest.title,
    meta: {
      description: digest.meta?.description,
      ogDescription: digest.meta?.ogDescription,
    },
    headings: digest.headings?.samples,
    bodyExcerpt: (digest.bodyExcerpt || "").slice(0, 2500),
  };

  const model = process.env.GEMINI_MODEL || "gemini-2.5-flash";
  const result = await generateWithRetry({
    model,
    contents: `Make this page citation-ready for AI answer engines. Structured digest:\n\n${JSON.stringify(compact, null, 2)}`,
    config: {
      systemInstruction: GEO_FIX_SYSTEM,
      temperature: 0.4,
      maxOutputTokens: 8000,
      responseMimeType: "application/json",
      responseSchema: GEO_FIX_SCHEMA,
      abortSignal: signal,
    },
  }, { label: "geo-fix" });

  const raw = result.text;
  if (!raw) throw new Error("Empty GEO-fix response from model.");
  const structured = JSON.parse(raw);

  return {
    ok: true,
    url: compact.url,
    title: digest.title || "",
    ...structured,
  };
}

export { renderLlmsTxt };
