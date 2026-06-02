import { Type } from "@google/genai";
import * as cheerio from "cheerio";
import crypto from "node:crypto";
import { generateWithRetry } from "./audit.js";

const FETCH_TIMEOUT_MS = 15000;

const CRED_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    score: { type: Type.INTEGER, minimum: 0, maximum: 100 },
    verdict: { type: Type.STRING, enum: ["high", "moderate", "low", "very-low"] },
    summary: { type: Type.STRING },
    findings: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          category: {
            type: Type.STRING,
            enum: [
              "unverified_claims",
              "vague_metrics",
              "missing_team",
              "no_third_party_validation",
              "pricing_opacity",
              "thin_about",
              "no_credentials",
              "weasel_language",
              "contact_depth",
              "other",
            ],
          },
          severity: { type: Type.STRING, enum: ["critical", "high", "medium", "low"] },
          title: { type: Type.STRING },
          evidence: { type: Type.STRING },
          fix: { type: Type.STRING },
        },
        required: ["category", "severity", "title", "evidence", "fix"],
        propertyOrdering: ["category", "severity", "title", "evidence", "fix"],
      },
    },
    positives: { type: Type.ARRAY, items: { type: Type.STRING } },
  },
  required: ["score", "verdict", "summary", "findings", "positives"],
  propertyOrdering: ["score", "verdict", "summary", "findings", "positives"],
};

const CRED_SYSTEM = `You are a skeptical consumer-protection analyst evaluating whether a website appears trustworthy to a potential customer or user. You are NOT an SEO auditor. You are not evaluating whether Google would rank this site. You are evaluating whether a careful person would trust it with their money, data, or important life decisions.

Look for these specific red flags:

1. **unverified_claims** — Big claims with no evidence. "Trusted by 2000+ universities" with no list. "98% success rate" with no methodology. Logos of famous companies (Meta, Amazon, etc.) without explaining the relationship.
2. **vague_metrics** — Numbers that sound impressive but aren't tied to anything verifiable. "Helped thousands of students" with no breakdown. "Years of experience" without saying whose experience.
3. **missing_team** — No named founders, no leadership team, no photos of real people, no LinkedIn links. An "About Us" page with stock photos and generic copy.
4. **no_third_party_validation** — No Trustpilot link, no Google Reviews, no industry association memberships (e.g., AIRC/ICEF for education, BBB for US businesses, FCA for UK finance), no press coverage, no certifications.
5. **pricing_opacity** — Every service requires "contact us" with no published pricing. For B2C especially, this is a red flag.
6. **thin_about** — About page missing company registration number, founding year, headquarters address, mission beyond marketing copy.
7. **no_credentials** — For regulated industries (finance, health, education, legal), missing licenses, registrations, or professional credentials.
8. **weasel_language** — "Industry leading", "world class", "premium", "elite" without specifics. Marketing prose where concrete claims should be.
9. **contact_depth** — Only a form, no phone, no physical address, no named contact person.

You will receive the page's title, meta, headings, body excerpt, and a list of any verbatim-duplicated text blocks our preprocessor detected on the page.

DUPLICATED CONTENT is a critical signal. If the same testimonial appears twice with the same name, that's evidence of fabrication or carelessness — flag it as "unverified_claims" with severity "high" or "critical".

SCORING:
- 90-100: Multiple credentials shown, named team, third-party validation, transparent pricing, no red flags.
- 70-89: Mostly trustworthy with some gaps (e.g., no team photos but everything else solid).
- 50-69: Notable concerns — vague claims, missing validation, opaque pricing.
- 30-49: Multiple red flags. Duplicate testimonials, big unverified claims, no team, no validation.
- under 30: Looks deceptive or scammy. Avoid.

verdict:
- "high" = score 75+
- "moderate" = 50-74
- "low" = 30-49
- "very-low" = under 30

Be honest, not generous. The default should be skepticism. A site has to earn trust by *showing* its credentials, not by *claiming* trustworthiness.

summary: 2-3 sentences a consumer could read to make a decision.
positives: 1-3 specific things the site does well (or empty array).
findings: be specific about WHAT you saw. Quote actual text from the page in the "evidence" field. Each finding needs a concrete fix.`;

async function fetchHtml(url) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      signal: ctrl.signal,
      redirect: "follow",
      headers: { "User-Agent": "Mozilla/5.0 (compatible; ASOGEO-Cred/1.0)", Accept: "text/html" },
    });
    if (!res.ok) return null;
    return await res.text();
  } catch {
    return null;
  } finally {
    clearTimeout(t);
  }
}

function normalize(text) {
  return text.toLowerCase().replace(/\s+/g, " ").replace(/[^\w\s]/g, "").trim();
}

function findDuplicateBlocks($) {
  $("script, style, noscript, svg, iframe, nav, header, footer, aside, form, button").remove();
  const blocks = [];
  $("p, blockquote, li, div").each((_, el) => {
    const text = $(el).text().replace(/\s+/g, " ").trim();
    if (text.length >= 80 && text.length <= 800) {
      blocks.push(text);
    }
  });

  const hashes = new Map();
  for (const text of blocks) {
    const key = crypto.createHash("sha1").update(normalize(text)).digest("hex").slice(0, 16);
    if (!hashes.has(key)) hashes.set(key, { sample: text, count: 0 });
    hashes.get(key).count += 1;
  }

  const duplicates = [];
  for (const [key, v] of hashes) {
    if (v.count >= 2) duplicates.push({ key, count: v.count, sample: v.sample.slice(0, 300) });
  }
  duplicates.sort((a, b) => b.count - a.count);
  return duplicates.slice(0, 8);
}

function extractAboutSignals($) {
  const signals = {
    hasTeamPage: false,
    hasAboutPage: false,
    hasPricingPage: false,
    hasContactPage: false,
    hasNamedPeople: false,
    hasPhoneNumber: false,
    hasPhysicalAddress: false,
    hasLinkedInLinks: 0,
    hasReviewSiteLinks: [],
  };

  $("a[href]").each((_, el) => {
    const href = ($(el).attr("href") || "").toLowerCase();
    const text = $(el).text().toLowerCase().trim();
    if (/\/(team|leadership|founders|people)/.test(href) || /(meet the team|our team|leadership)/.test(text)) signals.hasTeamPage = true;
    if (/\/about/.test(href)) signals.hasAboutPage = true;
    if (/\/pricing|\/plans/.test(href) || /\bpricing\b|\bplans\b/.test(text)) signals.hasPricingPage = true;
    if (/\/contact/.test(href)) signals.hasContactPage = true;
    if (/linkedin\.com\/in\//.test(href)) signals.hasLinkedInLinks += 1;
    if (/trustpilot\.com/.test(href)) signals.hasReviewSiteLinks.push("Trustpilot");
    if (/g\.page\/|google\.com\/maps\/place/.test(href)) signals.hasReviewSiteLinks.push("Google Reviews");
    if (/bbb\.org/.test(href)) signals.hasReviewSiteLinks.push("BBB");
    if (/glassdoor\.com/.test(href)) signals.hasReviewSiteLinks.push("Glassdoor");
  });

  const bodyText = $("body").text();
  signals.hasPhoneNumber = /\+?\d[\d\s\-().]{7,}\d/.test(bodyText);
  signals.hasPhysicalAddress = /\b\d{1,5}\s+[A-Z][a-zA-Z]+\s+(Street|St|Road|Rd|Avenue|Ave|Boulevard|Blvd)\b/.test(bodyText);

  return signals;
}

export async function runCredibilityAudit(url, { signal } = {}) {
  const html = await fetchHtml(url);
  if (!html) return { ok: false, error: "Could not fetch page for credibility analysis" };

  const $ = cheerio.load(html);
  const duplicates = findDuplicateBlocks($);
  const aboutSignals = extractAboutSignals($);

  const title = $("title").first().text().trim();
  const metaDesc = $('meta[name="description"]').attr("content") || "";

  $("script, style, noscript, svg, iframe").remove();
  const bodyText = $("body").text().replace(/\s+/g, " ").trim().slice(0, 4000);

  const headings = {};
  ["h1", "h2", "h3"].forEach((tag) => {
    headings[tag] = [];
    $(tag).each((_, el) => {
      const t = $(el).text().trim().slice(0, 200);
      if (t && headings[tag].length < 8) headings[tag].push(t);
    });
  });

  const digest = {
    url,
    title,
    meta_description: metaDesc,
    headings,
    body_excerpt: bodyText,
    duplicated_blocks: duplicates,
    deterministic_signals: aboutSignals,
  };

  const model = process.env.GEMINI_MODEL || "gemini-2.5-flash";
  try {
    const result = await generateWithRetry({
      model,
      contents: `Evaluate the credibility of this page for a careful consumer. Here is the digest:\n\n${JSON.stringify(digest, null, 2)}`,
      config: {
        systemInstruction: CRED_SYSTEM,
        temperature: 0.2,
        maxOutputTokens: 5000,
        responseMimeType: "application/json",
        responseSchema: CRED_SCHEMA,
        abortSignal: signal,
      },
    }, { label: "credibility" });

    const raw = result.text;
    if (!raw) return { ok: false, error: "Empty credibility response" };
    const parsed = JSON.parse(raw);
    return {
      ok: true,
      url,
      ...parsed,
      duplicated_blocks: duplicates,
      deterministic_signals: aboutSignals,
    };
  } catch (e) {
    return { ok: false, error: e.message };
  }
}

const SEVERITY_TO_TRUST_DROP = { critical: 12, high: 8, medium: 4, low: 1 };

export function credibilityTrustDrop(credibility) {
  if (!credibility || !credibility.ok) return 0;
  let drop = 0;
  for (const f of credibility.findings || []) {
    drop += SEVERITY_TO_TRUST_DROP[f.severity] || 0;
  }
  return Math.min(40, drop);
}
