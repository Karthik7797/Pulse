import * as cheerio from "cheerio";

const FETCH_TIMEOUT_MS = 15000;
const MAX_HTML_BYTES = 2_000_000;

async function fetchWithTimeout(url, opts = {}) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      ...opts,
      signal: ctrl.signal,
      redirect: "follow",
      headers: {
        "User-Agent":
          "Mozilla/5.0 (compatible; ASOGEO-Audit/1.0; +https://asogeo.local)",
        Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        ...(opts.headers || {}),
      },
    });
    return res;
  } finally {
    clearTimeout(t);
  }
}

async function fetchText(url) {
  try {
    const res = await fetchWithTimeout(url);
    if (!res.ok) return { ok: false, status: res.status, text: "" };
    const buf = await res.arrayBuffer();
    const sliced = buf.byteLength > MAX_HTML_BYTES ? buf.slice(0, MAX_HTML_BYTES) : buf;
    const text = new TextDecoder("utf-8", { fatal: false }).decode(sliced);
    return {
      ok: true,
      status: res.status,
      text,
      finalUrl: res.url,
      lastModified: res.headers.get("last-modified"),
    };
  } catch (e) {
    return { ok: false, status: 0, text: "", error: e.message };
  }
}

function safeOrigin(rawUrl) {
  try {
    const u = new URL(rawUrl);
    return `${u.protocol}//${u.host}`;
  } catch {
    return null;
  }
}

function extractJsonLd($) {
  const out = [];
  $('script[type="application/ld+json"]').each((_, el) => {
    const raw = $(el).contents().text();
    if (!raw) return;
    try {
      const parsed = JSON.parse(raw);
      out.push(parsed);
    } catch {
      out.push({ _parse_error: true, _raw: raw.slice(0, 400) });
    }
  });
  return out;
}

function summarizeLinks($, origin) {
  let internal = 0;
  let external = 0;
  const externalSamples = new Set();
  const internalHrefs = new Set();
  $("a[href]").each((_, el) => {
    const href = $(el).attr("href") || "";
    if (!href || href.startsWith("#") || href.startsWith("mailto:") || href.startsWith("tel:")) return;
    try {
      const u = new URL(href, origin || "https://x.invalid");
      if (origin && u.origin === origin) {
        internal += 1;
        u.hash = "";
        if (internalHrefs.size < 100) internalHrefs.add(u.toString());
      } else {
        external += 1;
        if (externalSamples.size < 20) externalSamples.add(u.hostname);
      }
    } catch {
      /* ignore */
    }
  });
  return { internal, external, externalHosts: [...externalSamples], internalHrefs: [...internalHrefs] };
}

function summarizeImages($) {
  let total = 0;
  let withAlt = 0;
  $("img").each((_, el) => {
    total += 1;
    const alt = $(el).attr("alt");
    if (alt && alt.trim()) withAlt += 1;
  });
  return { total, withAlt, missingAlt: total - withAlt };
}

function summarizeHeadings($) {
  const counts = { h1: 0, h2: 0, h3: 0, h4: 0, h5: 0, h6: 0 };
  const samples = { h1: [], h2: [], h3: [] };
  const sequence = [];
  $("h1, h2, h3, h4, h5, h6").each((_, el) => {
    const tag = (el.tagName || el.name || "").toLowerCase();
    const level = parseInt(tag.replace("h", ""), 10);
    if (!level) return;
    const text = $(el).text().trim().slice(0, 120);
    if (sequence.length < 60) sequence.push({ level, text });
  });
  for (const tag of Object.keys(counts)) {
    $(tag).each((_, el) => {
      counts[tag] += 1;
      if (samples[tag] && samples[tag].length < 5) {
        const t = $(el).text().trim().slice(0, 120);
        if (t) samples[tag].push(t);
      }
    });
  }
  return { counts, samples, sequence };
}

function extractMeta($) {
  const meta = {};
  $("meta").each((_, el) => {
    const name = ($(el).attr("name") || $(el).attr("property") || "").toLowerCase();
    const content = $(el).attr("content");
    if (name && content && !meta[name]) meta[name] = content.slice(0, 500);
  });
  return meta;
}

function extractBodyExcerpt($, maxChars = 3000) {
  $("script, style, noscript, svg, iframe").remove();
  const text = $("body").text().replace(/\s+/g, " ").trim();
  return text.slice(0, maxChars);
}

export async function fetchSiteDigest(rawUrl) {
  const origin = safeOrigin(rawUrl);
  if (!origin) throw new Error("Invalid URL");

  const [pageRes, robotsRes, sitemapRes] = await Promise.all([
    fetchText(rawUrl),
    fetchText(`${origin}/robots.txt`),
    fetchText(`${origin}/sitemap.xml`),
  ]);

  if (!pageRes.ok) {
    throw new Error(
      `Failed to fetch ${rawUrl} (status ${pageRes.status}${pageRes.error ? `, ${pageRes.error}` : ""})`,
    );
  }

  const $ = cheerio.load(pageRes.text);
  const meta = extractMeta($);
  const jsonLd = extractJsonLd($);
  const headings = summarizeHeadings($);
  const images = summarizeImages($);
  const links = summarizeLinks($, origin);
  const canonical = $('link[rel="canonical"]').attr("href") || null;
  const lang = $("html").attr("lang") || null;
  const title = $("title").first().text().trim() || null;
  const hasViewport = !!meta["viewport"];

  const bodyExcerpt = extractBodyExcerpt($);

  const robotsSummary = robotsRes.ok
    ? {
        found: true,
        excerpt: robotsRes.text.slice(0, 1500),
        hasSitemapDirective: /^\s*sitemap:/im.test(robotsRes.text),
        disallowCount: (robotsRes.text.match(/^\s*disallow:/gim) || []).length,
      }
    : { found: false, status: robotsRes.status };

  const sitemapSummary = sitemapRes.ok
    ? {
        found: true,
        excerpt: sitemapRes.text.slice(0, 1500),
        urlCount: (sitemapRes.text.match(/<loc>/g) || []).length,
      }
    : { found: false, status: sitemapRes.status };

  return {
    url: rawUrl,
    finalUrl: pageRes.finalUrl || rawUrl,
    origin,
    title,
    lang,
    canonical,
    hasViewport,
    lastModifiedHeader: pageRes.lastModified || null,
    meta: {
      description: meta["description"] || null,
      keywords: meta["keywords"] || null,
      robots: meta["robots"] || null,
      ogTitle: meta["og:title"] || null,
      ogDescription: meta["og:description"] || null,
      ogImage: meta["og:image"] || null,
      ogType: meta["og:type"] || null,
      twitterCard: meta["twitter:card"] || null,
      twitterTitle: meta["twitter:title"] || null,
      themeColor: meta["theme-color"] || null,
      author: meta["author"] || null,
    },
    headings,
    images,
    links,
    jsonLd: jsonLd.slice(0, 10),
    jsonLdCount: jsonLd.length,
    bodyExcerpt,
    robots: robotsSummary,
    sitemap: sitemapSummary,
    htmlBytes: pageRes.text.length,
  };
}
