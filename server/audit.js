import { GoogleGenAI } from "@google/genai";
import { fetchSiteDigest } from "./siteFetcher.js";
import { AUDIT_SCHEMA, SYSTEM_PROMPT } from "./auditSchema.js";

let _genai = null;
function getGenAI() {
  if (!_genai) _genai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
  return _genai;
}

const RETRYABLE_STATUS = new Set([429, 500, 502, 503, 504]);
const RETRYABLE_PATTERNS = [/unavailable/i, /overload/i, /high demand/i, /try again/i, /rate.?limit/i];

function isRetryable(err) {
  if (!err) return false;
  const status = err.status || err.code || err?.error?.code;
  if (typeof status === "number" && RETRYABLE_STATUS.has(status)) return true;
  const message = String(err.message || err?.error?.message || "");
  return RETRYABLE_PATTERNS.some((p) => p.test(message));
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

export async function generateWithRetry(args, { retries = 3, baseDelayMs = 1500, label = "gemini" } = {}) {
  let attempt = 0;
  let lastErr;
  while (attempt <= retries) {
    try {
      return await getGenAI().models.generateContent(args);
    } catch (err) {
      lastErr = err;
      if (attempt === retries || !isRetryable(err)) {
        throw err;
      }
      const jitter = Math.floor(Math.random() * 400);
      const delay = baseDelayMs * Math.pow(2, attempt) + jitter;
      console.warn(`[asogeo] ${label} attempt ${attempt + 1}/${retries + 1} failed (${err.status || err.code || "?"}: ${(err.message || "").slice(0, 80)}). Retrying in ${delay}ms.`);
      await sleep(delay);
      attempt += 1;
    }
  }
  throw lastErr;
}

function extractJsonLdDates(jsonLd) {
  const dates = { datePublished: null, dateModified: null };
  for (const ld of jsonLd) {
    const items = Array.isArray(ld) ? ld : [ld];
    for (const item of items) {
      if (!item || typeof item !== "object") continue;
      if (item.datePublished && !dates.datePublished) dates.datePublished = item.datePublished;
      if (item.dateModified && !dates.dateModified) dates.dateModified = item.dateModified;
    }
  }
  return dates;
}

export function detectSpa(digest) {
  const bodyLen = digest.bodyExcerpt?.length || 0;
  const html = (digest.bodyExcerpt || "") + JSON.stringify(digest.headings?.samples || "");
  const looksEmpty = bodyLen < 200;
  const hasSpaRoot =
    /<div[^>]+id=["'](root|__next|app|__nuxt|svelte)/i.test(digest.bodyExcerpt || "") ||
    digest.htmlBytes < 5000;
  if (looksEmpty && hasSpaRoot) {
    return {
      isSpa: true,
      reason:
        "Page body is nearly empty and looks like a JS-rendered SPA. Audit accuracy will be limited — the model can only see what server-rendered HTML provides.",
    };
  }
  return { isSpa: false };
}

export async function runAudit(url, { model, signal } = {}) {
  if (!process.env.GEMINI_API_KEY) throw new Error("Server is missing GEMINI_API_KEY.");
  const m = model || process.env.GEMINI_MODEL || "gemini-2.5-flash";

  const digest = await fetchSiteDigest(url);
  const spa = detectSpa(digest);

  const result = await generateWithRetry({
    model: m,
    contents: `Audit this site. Here is the structured digest extracted server-side.\n\n${JSON.stringify(
      digest,
      null,
      2,
    )}`,
    config: {
      systemInstruction: SYSTEM_PROMPT,
      temperature: 0.2,
      maxOutputTokens: 8000,
      responseMimeType: "application/json",
      responseSchema: AUDIT_SCHEMA,
      abortSignal: signal,
    },
  }, { label: "main-audit" });

  const raw = result.text;
  if (!raw) throw new Error("Empty response from model.");

  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error("Model returned invalid JSON.");
  }

  parsed.site = parsed.site || {};
  parsed.site.url = url;
  parsed.site.title = parsed.site.title || digest.title || "";

  return {
    report: parsed,
    digest: {
      title: digest.title,
      finalUrl: digest.finalUrl,
      robotsFound: digest.robots.found,
      sitemapFound: digest.sitemap.found,
      jsonLdCount: digest.jsonLdCount,
      h1Count: digest.headings.counts.h1,
      bodyLength: digest.bodyExcerpt?.length || 0,
      htmlBytes: digest.htmlBytes || 0,
      imagesTotal: digest.images?.total || 0,
      imagesMissingAlt: digest.images?.missingAlt || 0,
      internalHrefs: digest.links?.internalHrefs || [],
      externalLinkCount: digest.links?.external || 0,
      lastModifiedHeader: digest.lastModifiedHeader || null,
      jsonLdDates: extractJsonLdDates(digest.jsonLd || []),
    },
    fullDigest: digest,
    spa,
    usage: result.usageMetadata,
  };
}

export { getGenAI };
