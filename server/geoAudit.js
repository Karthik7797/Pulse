import { Type } from "@google/genai";
import { generateWithRetry } from "./audit.js";
import { fetchSiteDigest } from "./siteFetcher.js";
import { runPool } from "./concurrency.js";

const GEO_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    intent: {
      type: Type.OBJECT,
      properties: {
        classification: { type: Type.STRING, enum: ["local", "regional", "national", "global", "unclear"] },
        confidence: { type: Type.STRING, enum: ["high", "medium", "low"] },
        rationale: { type: Type.STRING },
        detected_locations: { type: Type.ARRAY, items: { type: Type.STRING } },
      },
      required: ["classification", "confidence", "rationale", "detected_locations"],
      propertyOrdering: ["classification", "confidence", "rationale", "detected_locations"],
    },
    scores: {
      type: Type.OBJECT,
      properties: {
        location_signals: { type: Type.INTEGER, minimum: 0, maximum: 100 },
        service_area_clarity: { type: Type.INTEGER, minimum: 0, maximum: 100 },
        local_proof: { type: Type.INTEGER, minimum: 0, maximum: 100 },
        local_content_depth: { type: Type.INTEGER, minimum: 0, maximum: 100 },
        overall: { type: Type.INTEGER, minimum: 0, maximum: 100 },
      },
      required: ["location_signals", "service_area_clarity", "local_proof", "local_content_depth", "overall"],
      propertyOrdering: ["location_signals", "service_area_clarity", "local_proof", "local_content_depth", "overall"],
    },
    findings: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          axis: { type: Type.STRING, enum: ["location_signals", "service_area_clarity", "local_proof", "local_content_depth", "schema"] },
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
  },
  required: ["intent", "scores", "findings", "strengths"],
  propertyOrdering: ["intent", "scores", "findings", "strengths"],
};

const GEO_SYSTEM = `You are a local SEO and GEO (Geographic SEO) auditor.

You will receive a page's title, meta, headings, body excerpt, and existing JSON-LD. First, classify the site's geographic intent. Then score it on 4 axes.

INTENT CLASSIFICATION — be honest:
- "local": Operates in one or a few specific cities/regions. Examples: dentist, restaurant, plumber, regional services agency.
- "regional": Operates across a state/province or country region. Example: a Pacific Northwest law firm.
- "national": Operates across an entire country but not globally. Example: US-only insurance.
- "global": Operates worldwide with no specific local intent. Examples: SaaS, AI companies, global news, consumer apps.
- "unclear": Cannot determine from the digest alone.

If intent is "global" or "national": score gently. A global SaaS does not need LocalBusiness schema. Findings should focus on opportunities (e.g., "if you have offices, mark them up") not failures.

If intent is "local" or "regional": score strictly. Missing LocalBusiness schema, no NAP (Name/Address/Phone), or no service-area definition are critical issues.

SCORING AXES (0-100):
1. **location_signals** — Is there explicit, structured location data (LocalBusiness/Organization schema with address, geo coordinates, opening hours, telephone)? Are addresses present in marked-up format, not just plain text?
2. **service_area_clarity** — Is it clear WHERE the business operates? For local: city/region. For multi-location: service-area polygons or location-specific landing pages. For global: clear statement of "we work globally" with markets named.
3. **local_proof** — Local reviews, testimonials with locations, case studies tied to places, awards from local organizations, press from local media.
4. **local_content_depth** — Neighborhood/city pages, local resources, content specific to where the business operates. For non-local sites: depth of market-specific content (e.g., separate UK/US content).

overall = simple average of the 4 axes, rounded.

For a global SaaS with no local content, expect: location_signals 30-50, service_area_clarity 40-60, local_proof 20-40, local_content_depth 30-50. Don't punish global sites for not being local.

Output findings only for axes scoring under 70 (or critical issues for local sites). Each finding's fix must be concrete. detected_locations: list any specific cities/countries you found mentioned (max 8).

strengths: 1-3 genuine wins (or empty array).`;

const ADDRESS_REGEX = /\b\d{1,5}\s+([A-Z][a-z]+\s+){1,4}(Street|St|Road|Rd|Avenue|Ave|Boulevard|Blvd|Drive|Dr|Lane|Ln|Way|Court|Ct|Place|Pl|Plaza|Square|Sq|Suite|Ste)\b\.?/g;
const US_ZIP = /\b\d{5}(-\d{4})?\b/g;
const UK_POSTCODE = /\b[A-Z]{1,2}\d[A-Z\d]?\s?\d[A-Z]{2}\b/g;
const PHONE_INTL = /\+\d{1,3}[\s-]?\(?\d{1,4}\)?[\s-]?\d{3,4}[\s-]?\d{3,4}/g;
const MAP_EMBED = /(google\.com\/maps\/embed|maps\.googleapis|openstreetmap|mapbox|here\.com\/maps)/i;

function deterministicGeoCheck(digest) {
  const jsonLd = digest.jsonLd || [];
  const body = (digest.bodyExcerpt || "") + " " + JSON.stringify(jsonLd);

  let localBusinessSchemas = 0;
  let organizationSchemas = 0;
  let addressInSchema = false;
  let phoneInSchema = false;
  let geoCoordsInSchema = false;
  let openingHoursInSchema = false;
  let areaServedInSchema = false;

  const walk = (node) => {
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node)) {
      node.forEach(walk);
      return;
    }
    const types = node["@type"];
    const typeList = Array.isArray(types) ? types : [types];
    for (const t of typeList) {
      if (typeof t !== "string") continue;
      if (/LocalBusiness|Restaurant|Store|MedicalBusiness|FinancialService|ProfessionalService|HomeAndConstructionBusiness|LegalService|AutomotiveBusiness/i.test(t)) {
        localBusinessSchemas += 1;
      }
      if (/^Organization$/i.test(t)) organizationSchemas += 1;
    }
    if (node.address) addressInSchema = true;
    if (node.telephone) phoneInSchema = true;
    if (node.geo) geoCoordsInSchema = true;
    if (node.openingHours || node.openingHoursSpecification) openingHoursInSchema = true;
    if (node.areaServed) areaServedInSchema = true;
    for (const v of Object.values(node)) walk(v);
  };
  jsonLd.forEach(walk);

  const addressMatches = (digest.bodyExcerpt || "").match(ADDRESS_REGEX) || [];
  const zipMatches = (digest.bodyExcerpt || "").match(US_ZIP) || [];
  const ukPostcodeMatches = (digest.bodyExcerpt || "").match(UK_POSTCODE) || [];
  const phoneMatches = (digest.bodyExcerpt || "").match(PHONE_INTL) || [];
  const hasMapEmbed = MAP_EMBED.test(body);

  const addressTextButNoSchema = (addressMatches.length > 0 || zipMatches.length > 2 || ukPostcodeMatches.length > 0) && !addressInSchema;

  return {
    schema: {
      localBusinessCount: localBusinessSchemas,
      organizationCount: organizationSchemas,
      addressInSchema,
      phoneInSchema,
      geoCoordsInSchema,
      openingHoursInSchema,
      areaServedInSchema,
    },
    bodySignals: {
      addressMatches: addressMatches.slice(0, 5),
      zipMatchCount: zipMatches.length,
      ukPostcodeMatchCount: ukPostcodeMatches.length,
      phoneMatches: phoneMatches.slice(0, 3),
      hasMapEmbed,
    },
    flags: {
      addressTextButNoSchema,
      hasAnyLocalIntent: localBusinessSchemas > 0 || addressMatches.length > 0 || hasMapEmbed,
    },
  };
}

async function scoreGeoForDigest(digest, signal) {
  const deterministic = deterministicGeoCheck(digest);
  const compact = {
    url: digest.url,
    title: digest.title,
    meta: digest.meta,
    headings: digest.headings?.samples,
    headingCounts: digest.headings?.counts,
    bodyExcerpt: (digest.bodyExcerpt || "").slice(0, 2000),
    deterministicSignals: deterministic,
    canonical: digest.canonical,
    lang: digest.lang,
  };

  const model = process.env.GEMINI_MODEL || "gemini-2.5-flash";
  const result = await generateWithRetry({
    model,
    contents: `Score this page for GEO (geographic / local SEO). Here is the structured digest:\n\n${JSON.stringify(compact, null, 2)}`,
    config: {
      systemInstruction: GEO_SYSTEM,
      temperature: 0.2,
      maxOutputTokens: 6000,
      responseMimeType: "application/json",
      responseSchema: GEO_SCHEMA,
      abortSignal: signal,
    },
  }, { label: "geo" });

  const raw = result.text;
  if (!raw) throw new Error("Empty GEO response");
  const parsed = JSON.parse(raw);
  parsed.deterministic = deterministic;
  return parsed;
}

export async function runGeoAudit(url, { signal } = {}) {
  const digest = await fetchSiteDigest(url);
  const scored = await scoreGeoForDigest({ ...digest, url }, signal);
  return { ok: true, url, perPage: { url, ...scored } };
}

export async function runGeoForSite(perPageResults, { signal } = {}) {
  const limited = perPageResults.slice(0, 12);

  const results = await runPool(
    limited,
    async (page, _i, sig) => {
      try {
        const digest = await fetchSiteDigest(page.url);
        const scored = await scoreGeoForDigest({ ...digest, url: page.url }, sig);
        return { url: page.url, ...scored };
      } catch (e) {
        return { url: page.url, error: e.message };
      }
    },
    { concurrency: 4, signal },
  );

  const perPage = results.map((r) => (r.ok ? r.value : { error: r.error?.message || "failed" }));
  const valid = perPage.filter((p) => p.scores);

  let intentVote = "unclear";
  if (valid.length > 0) {
    const tally = {};
    for (const p of valid) {
      const c = p.intent?.classification || "unclear";
      tally[c] = (tally[c] || 0) + 1;
    }
    intentVote = Object.entries(tally).sort((a, b) => b[1] - a[1])[0][0];
  }

  const siteScores = valid.length === 0 ? null : {
    location_signals: median(valid.map((p) => p.scores.location_signals)),
    service_area_clarity: median(valid.map((p) => p.scores.service_area_clarity)),
    local_proof: median(valid.map((p) => p.scores.local_proof)),
    local_content_depth: median(valid.map((p) => p.scores.local_content_depth)),
    overall: median(valid.map((p) => p.scores.overall)),
  };

  return {
    ok: true,
    siteIntent: intentVote,
    siteScores,
    perPage,
    perPageCovered: limited.length,
    perPageTotal: perPageResults.length,
  };
}

function median(arr) {
  if (arr.length === 0) return 0;
  const s = [...arr].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 === 0 ? Math.round((s[mid - 1] + s[mid]) / 2) : s[mid];
}
