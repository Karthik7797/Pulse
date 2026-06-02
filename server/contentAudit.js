import * as cheerio from "cheerio";
import crypto from "node:crypto";
import { fetchSiteDigest } from "./siteFetcher.js";

const VOWELS = "aeiouy";
const PASSIVE_BE_FORMS = ["am", "is", "are", "was", "were", "be", "been", "being"];

function countSyllables(word) {
  word = word.toLowerCase().replace(/[^a-z]/g, "");
  if (!word) return 0;
  if (word.length <= 3) return 1;
  word = word.replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, "");
  word = word.replace(/^y/, "");
  const matches = word.match(/[aeiouy]{1,2}/g);
  return matches ? matches.length : 1;
}

function splitSentences(text) {
  return text
    .split(/(?<=[.!?])["')\]]?\s+(?=[A-Z(])|(?<=[.!?])\n+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

function splitWords(text) {
  return text.match(/\b[a-zA-Z][a-zA-Z'-]*\b/g) || [];
}

function fleschKincaid(text) {
  const sentences = splitSentences(text);
  const words = splitWords(text);
  if (sentences.length === 0 || words.length === 0) return null;
  const syllables = words.reduce((acc, w) => acc + countSyllables(w), 0);
  const score = 206.835 - 1.015 * (words.length / sentences.length) - 84.6 * (syllables / words.length);
  return {
    score: Math.round(score * 10) / 10,
    grade: classifyReadability(score),
    sentenceCount: sentences.length,
    wordCount: words.length,
    avgSentenceLength: Math.round((words.length / sentences.length) * 10) / 10,
    avgSyllablesPerWord: Math.round((syllables / words.length) * 100) / 100,
  };
}

function classifyReadability(score) {
  if (score >= 90) return "very-easy";
  if (score >= 80) return "easy";
  if (score >= 70) return "fairly-easy";
  if (score >= 60) return "standard";
  if (score >= 50) return "fairly-difficult";
  if (score >= 30) return "difficult";
  return "very-difficult";
}

function estimatePassiveVoice(text) {
  const sentences = splitSentences(text);
  if (sentences.length === 0) return { ratio: 0, sentenceCount: 0 };
  let passive = 0;
  for (const s of sentences) {
    const lower = s.toLowerCase();
    for (const be of PASSIVE_BE_FORMS) {
      const regex = new RegExp(`\\b${be}\\s+\\w*ed\\b`);
      if (regex.test(lower)) {
        passive += 1;
        break;
      }
    }
  }
  return {
    passiveCount: passive,
    sentenceCount: sentences.length,
    ratio: Math.round((passive / sentences.length) * 100),
  };
}

function paragraphStats(paragraphs) {
  if (paragraphs.length === 0) return { count: 0, avgLength: 0, longCount: 0, shortCount: 0 };
  const lengths = paragraphs.map((p) => splitWords(p).length);
  const avg = Math.round(lengths.reduce((a, b) => a + b, 0) / lengths.length);
  const longCount = lengths.filter((l) => l > 100).length;
  const shortCount = lengths.filter((l) => l < 10).length;
  return { count: paragraphs.length, avgLength: avg, longCount, shortCount };
}

function cleanCheerioText(text) {
  return text
    .replace(/\[\d+\]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function extractParagraphs($, fallbackText) {
  $("script, style, noscript, svg, iframe, nav, header, footer, aside, form, button").remove();
  $("sup, .reference, .mw-editsection").remove();
  const paragraphs = [];
  $("p").each((_, el) => {
    $(el).find("br").replaceWith(" ");
    const t = cleanCheerioText($(el).text());
    if (t.length > 30) paragraphs.push(t);
  });
  if (paragraphs.length === 0 && fallbackText) {
    fallbackText
      .split(/\n\n+/)
      .map((p) => p.trim())
      .filter((p) => p.length > 30)
      .forEach((p) => paragraphs.push(p));
  }
  return paragraphs;
}

function detectAuthorDate($, jsonLd) {
  const meta = (name) => $(`meta[name="${name}"], meta[property="${name}"]`).attr("content") || null;
  const authorMeta = meta("author") || meta("article:author");
  const dateMeta = meta("article:published_time") || meta("article:modified_time") || meta("date") || meta("dcterms.modified");

  let authorFromSchema = null;
  let dateFromSchema = null;
  for (const ld of jsonLd || []) {
    const items = Array.isArray(ld) ? ld : [ld];
    for (const item of items) {
      if (!item || typeof item !== "object") continue;
      if (item.author) {
        authorFromSchema = typeof item.author === "string" ? item.author : item.author.name || JSON.stringify(item.author).slice(0, 80);
      }
      if (item.datePublished || item.dateModified) {
        dateFromSchema = item.datePublished || item.dateModified;
      }
    }
  }

  return {
    authorPresent: !!(authorMeta || authorFromSchema),
    author: authorMeta || authorFromSchema || null,
    datePresent: !!(dateMeta || dateFromSchema),
    date: dateMeta || dateFromSchema || null,
  };
}

function normalizeParagraph(text) {
  return text.toLowerCase().replace(/[^\w\s]/g, "").replace(/\s+/g, " ").trim();
}

function hashParagraph(p) {
  return crypto.createHash("sha1").update(normalizeParagraph(p)).digest("hex").slice(0, 16);
}

async function fetchHtml(url) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 15000);
  try {
    const res = await fetch(url, {
      signal: ctrl.signal,
      redirect: "follow",
      headers: {
        "User-Agent": "Mozilla/5.0 (compatible; ASOGEO-Content/1.0)",
        Accept: "text/html",
      },
    });
    if (!res.ok) return null;
    return await res.text();
  } catch {
    return null;
  } finally {
    clearTimeout(t);
  }
}

export async function runContentAuditForPage(url) {
  const [digest, rawHtml] = await Promise.all([
    fetchSiteDigest(url),
    fetchHtml(url),
  ]);
  return analyzeFromDigest(digest, url, rawHtml);
}

function analyzeFromDigest(digest, url, rawHtml = null) {
  const $ = rawHtml ? cheerio.load(rawHtml) : cheerio.load(digest.bodyExcerpt ? `<html><body>${digest.bodyExcerpt}</body></html>` : "");
  const paragraphs = extractParagraphs($, digest.bodyExcerpt);
  const fullText = paragraphs.join("\n\n") || digest.bodyExcerpt || "";

  const readability = fleschKincaid(fullText);
  const passive = estimatePassiveVoice(fullText);
  const paraStats = paragraphStats(paragraphs);
  const wordCount = readability?.wordCount || 0;

  const thinContent = wordCount < 300;

  const authorDateCheerio = rawHtml ? cheerio.load(rawHtml) : $;
  const authorDate = detectAuthorDate(authorDateCheerio, digest.jsonLd);

  const findings = [];
  if (thinContent) {
    findings.push({
      severity: "high",
      title: `Thin content: only ${wordCount} words`,
      detail: "Pages under 300 words tend to be flagged as low-value by Google and rarely rank for competitive queries.",
      fix: "Expand the page to at least 600-1,000 words with substantive content. Add use cases, examples, FAQ, or detailed explanations.",
    });
  }
  if (readability && readability.score < 30) {
    findings.push({
      severity: "medium",
      title: `Very difficult to read (Flesch-Kincaid ${readability.score})`,
      detail: `Average sentence length: ${readability.avgSentenceLength} words. Most users abandon difficult prose.`,
      fix: "Shorten sentences (aim for 15-20 words), use simpler vocabulary, break long paragraphs into smaller chunks.",
    });
  } else if (readability && readability.score < 50) {
    findings.push({
      severity: "low",
      title: `Reading level is difficult (Flesch-Kincaid ${readability.score})`,
      detail: "Most readers find this level challenging.",
      fix: "Aim for a score of 60-70 (8th-grade reading level) for general audiences.",
    });
  }
  if (passive.ratio > 30 && passive.sentenceCount > 5) {
    findings.push({
      severity: "low",
      title: `${passive.ratio}% passive voice`,
      detail: "Passive voice makes prose less direct and harder to scan.",
      fix: "Rewrite sentences to put the subject first. Replace 'The bug was fixed by the team' with 'The team fixed the bug'.",
    });
  }
  if (paraStats.longCount >= 3) {
    findings.push({
      severity: "low",
      title: `${paraStats.longCount} paragraphs over 100 words`,
      detail: "Long paragraphs reduce skim-ability on screens and hurt mobile readability.",
      fix: "Break paragraphs over 100 words into 2-3 smaller ones. One idea per paragraph.",
    });
  }
  if (!authorDate.authorPresent && wordCount > 300) {
    findings.push({
      severity: "medium",
      title: "No author attribution",
      detail: "E-E-A-T (Experience, Expertise, Authoritativeness, Trustworthiness) ranking factors favor pages with named authors.",
      fix: 'Add `<meta name="author" content="Author Name">` and a visible byline. For articles, add `Article` schema with `author` property.',
    });
  }
  if (!authorDate.datePresent && wordCount > 300) {
    findings.push({
      severity: "medium",
      title: "No publication or modification date",
      detail: "Search engines and users want to know when content was last updated. Undated pages are treated as potentially stale.",
      fix: 'Add `<meta property="article:published_time" content="2024-01-15T10:00:00Z">` and `article:modified_time`. Display the date visibly on the page.',
    });
  }

  return {
    url,
    wordCount,
    thinContent,
    readability,
    passive,
    paragraphs: paraStats,
    authorDate,
    paragraphHashes: paragraphs.filter((p) => normalizeParagraph(p).length > 80).map(hashParagraph),
    paragraphSamples: paragraphs
      .filter((p) => normalizeParagraph(p).length > 80)
      .map((p) => ({ hash: hashParagraph(p), text: p.slice(0, 200) })),
    findings,
  };
}

export async function runContentAuditForSite(perPageResults, { signal, concurrency = 4 } = {}) {
  const limited = perPageResults.slice(0, 25);
  const out = [];

  for (let i = 0; i < limited.length; i += concurrency) {
    if (signal?.aborted) break;
    const batch = limited.slice(i, i + concurrency);
    const results = await Promise.all(
      batch.map(async (page) => {
        try {
          const [digest, rawHtml] = await Promise.all([fetchSiteDigest(page.url), fetchHtml(page.url)]);
          return analyzeFromDigest(digest, page.url, rawHtml);
        } catch (e) {
          return { url: page.url, error: e.message };
        }
      }),
    );
    out.push(...results);
  }

  const hashUsage = new Map();
  for (const p of out) {
    if (!p.paragraphSamples) continue;
    for (const s of p.paragraphSamples) {
      if (!hashUsage.has(s.hash)) hashUsage.set(s.hash, { hash: s.hash, sample: s.text, urls: [] });
      hashUsage.get(s.hash).urls.push(p.url);
    }
  }
  const duplicates = [...hashUsage.values()].filter((d) => d.urls.length >= 2);
  duplicates.sort((a, b) => b.urls.length - a.urls.length);

  const valid = out.filter((p) => !p.error);
  const summary = {
    pagesAudited: out.length,
    pagesValid: valid.length,
    thinContentCount: valid.filter((p) => p.thinContent).length,
    avgWordCount: valid.length === 0 ? 0 : Math.round(valid.reduce((a, p) => a + (p.wordCount || 0), 0) / valid.length),
    avgReadability: valid.length === 0 ? null : Math.round(valid.reduce((a, p) => a + (p.readability?.score || 0), 0) / valid.length * 10) / 10,
    missingAuthor: valid.filter((p) => !p.authorDate?.authorPresent).length,
    missingDate: valid.filter((p) => !p.authorDate?.datePresent).length,
    duplicateClusters: duplicates.slice(0, 8),
  };

  return {
    ok: true,
    summary,
    perPage: out.map((p) => {
      if (p.error) return p;
      const { paragraphHashes, paragraphSamples, ...rest } = p;
      return rest;
    }),
  };
}
