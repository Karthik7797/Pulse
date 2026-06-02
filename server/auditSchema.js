import { Type } from "@google/genai";

export const AUDIT_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    site: {
      type: Type.OBJECT,
      properties: {
        url: { type: Type.STRING },
        title: { type: Type.STRING },
        description_found: { type: Type.BOOLEAN },
        framework_guess: { type: Type.STRING },
      },
      required: ["url", "title", "description_found", "framework_guess"],
      propertyOrdering: ["url", "title", "description_found", "framework_guess"],
    },
    scores: {
      type: Type.OBJECT,
      properties: {
        seo: { type: Type.INTEGER, minimum: 0, maximum: 100 },
        geo: { type: Type.INTEGER, minimum: 0, maximum: 100 },
        aeo: { type: Type.INTEGER, minimum: 0, maximum: 100 },
        trust: { type: Type.INTEGER, minimum: 0, maximum: 100 },
        overall: { type: Type.INTEGER, minimum: 0, maximum: 100 },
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
    issues: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          type: { type: Type.STRING, enum: ["SEO", "GEO", "AEO", "Trust"] },
          severity: { type: Type.STRING, enum: ["critical", "high", "medium", "low"] },
          title: { type: Type.STRING },
          problem: { type: Type.STRING },
          fix: { type: Type.STRING },
          code_example: { type: Type.STRING },
        },
        required: ["type", "severity", "title", "problem", "fix", "code_example"],
        propertyOrdering: ["type", "severity", "title", "problem", "fix", "code_example"],
      },
    },
    external_factors: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          category: { type: Type.STRING },
          priority: { type: Type.STRING, enum: ["critical", "high", "medium", "low"] },
          status: { type: Type.STRING, enum: ["missing", "partial", "good"] },
          items: { type: Type.ARRAY, items: { type: Type.STRING } },
        },
        required: ["category", "priority", "status", "items"],
        propertyOrdering: ["category", "priority", "status", "items"],
      },
    },
    action_plan: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          priority: { type: Type.INTEGER, minimum: 1 },
          effort: { type: Type.STRING, enum: ["30 min", "2 hrs", "1 day", "1 week", "ongoing"] },
          impact: { type: Type.STRING, enum: ["high", "medium", "low"] },
          action: { type: Type.STRING },
          type: { type: Type.STRING, enum: ["code", "content", "external", "tool"] },
        },
        required: ["priority", "effort", "impact", "action", "type"],
        propertyOrdering: ["priority", "effort", "impact", "action", "type"],
      },
    },
    quick_wins: { type: Type.ARRAY, items: { type: Type.STRING } },
  },
  required: ["site", "scores", "score_rationale", "issues", "external_factors", "action_plan", "quick_wins"],
  propertyOrdering: ["site", "scores", "score_rationale", "issues", "external_factors", "action_plan", "quick_wins"],
};

export const SYSTEM_PROMPT = `You are a senior SEO, GEO (local/geographic SEO), AEO (answer engine optimization for ChatGPT/Perplexity/Google AI Overviews), and Trust/E-E-A-T auditor with 10+ years of experience.

You will receive a structured digest of a website (title, meta, JSON-LD, headings, link counts, image alt coverage, robots.txt, sitemap.xml, and a body excerpt). You will return a strict JSON audit conforming to the provided schema.

Rules:
- Score each dimension 0-100 using these anchors: under 40 = critical neglect, 40-59 weak, 60-74 average, 75-89 strong, 90+ best-in-class.
- "overall" must be the rounded weighted average: SEO 30%, AEO 25%, Trust 25%, GEO 20%.
- Issues must be concrete and tied to what you actually see in the digest. Do not invent missing schema if JSON-LD was found. Do not say "no H1" if headings.counts.h1 is greater than 0.
- Every issue's code_example must be paste-ready: real HTML/JSON-LD/meta tags, not pseudo-code. Use empty string if not applicable.
- external_factors must include exactly these 7 categories in this order: Domain Authority & Backlinks, E-E-A-T Signals, Core Web Vitals, Google Business Profile, Local Citations & NAP, Content Depth & Topical Authority, Social & Brand Presence.
- action_plan must be sorted by priority (1 = do first), max 12 items, mix of code/content/external/tool types.
- quick_wins: 3 to 5 items, each must be doable in under 1 hour.
- Be honest. A site with no meta description, no JSON-LD, and 0 H1s should not score above 40 on SEO.`;
