import * as cheerio from "cheerio";

const FETCH_TIMEOUT_MS = 15000;
const MAX_PAGES = 200;
const POLITE_DELAY_MS = 250;

const JUNK_PATH_PATTERNS = [
  /\/wp-admin/i,
  /\/wp-login\.php/i,
  /\/wp-json/i,
  /\/feed\/?$/i,
  /\/comments\/feed/i,
  /\/page\/\d+\/?$/i,
  /\/tag\//i,
  /\/category\/.*\/page\//i,
  /\/author\//i,
  /\/cart\/?$/i,
  /\/checkout/i,
  /\/my-account/i,
  /\/search\b/i,
];

const JUNK_EXTENSIONS = /\.(jpg|jpeg|png|gif|webp|svg|ico|css|js|pdf|zip|xml|woff2?|ttf|mp4|webm)(\?|$)/i;

async function fetchWithTimeout(url, opts = {}) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), FETCH_TIMEOUT_MS);
  try {
    return await fetch(url, {
      ...opts,
      signal: ctrl.signal,
      redirect: "follow",
      headers: {
        "User-Agent":
          "Mozilla/5.0 (compatible; ASOGEO-Crawler/1.0; +https://asogeo.local)",
        Accept: "text/html,application/xml;q=0.9,*/*;q=0.8",
      },
    });
  } finally {
    clearTimeout(t);
  }
}

function normalizeUrl(raw, base) {
  try {
    const u = new URL(raw, base);
    u.hash = "";
    const trackingParams = ["utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content", "fbclid", "gclid", "ref"];
    for (const p of trackingParams) u.searchParams.delete(p);
    if (u.pathname !== "/" && u.pathname.endsWith("/")) {
      u.pathname = u.pathname.slice(0, -1);
    }
    return u.toString();
  } catch {
    return null;
  }
}

function parseRobotsDisallows(robotsText) {
  if (!robotsText) return [];
  const lines = robotsText.split(/\r?\n/);
  const disallows = [];
  let inStarAgent = false;
  for (const lineRaw of lines) {
    const line = lineRaw.replace(/#.*$/, "").trim();
    if (!line) continue;
    const [keyRaw, ...rest] = line.split(":");
    if (!rest.length) continue;
    const key = keyRaw.trim().toLowerCase();
    const value = rest.join(":").trim();
    if (key === "user-agent") {
      inStarAgent = value === "*";
    } else if (key === "disallow" && inStarAgent && value) {
      disallows.push(value);
    }
  }
  return disallows;
}

function isAllowedByRobots(pathname, disallows) {
  for (const rule of disallows) {
    if (rule === "/") return false;
    if (pathname.startsWith(rule)) return false;
  }
  return true;
}

function isJunkUrl(urlStr) {
  try {
    const u = new URL(urlStr);
    if (JUNK_EXTENSIONS.test(u.pathname)) return true;
    for (const p of JUNK_PATH_PATTERNS) if (p.test(u.pathname)) return true;
    return false;
  } catch {
    return true;
  }
}

async function parseSitemap(sitemapUrl, origin, seen = new Set(), lastmodMap = new Map()) {
  if (seen.has(sitemapUrl)) return [];
  seen.add(sitemapUrl);
  try {
    const res = await fetchWithTimeout(sitemapUrl);
    if (!res.ok) return [];
    const text = await res.text();
    const $ = cheerio.load(text, { xmlMode: true });

    const childSitemaps = [];
    $("sitemap > loc").each((_, el) => {
      const loc = $(el).text().trim();
      if (loc) childSitemaps.push(loc);
    });
    if (childSitemaps.length > 0) {
      const all = [];
      for (const child of childSitemaps.slice(0, 50)) {
        const nested = await parseSitemap(child, origin, seen, lastmodMap);
        all.push(...nested);
        if (all.length >= MAX_PAGES * 3) break;
      }
      return all;
    }

    const urls = [];
    $("url").each((_, el) => {
      const loc = $(el).find("loc").first().text().trim();
      if (!loc) return;
      const lastmod = $(el).find("lastmod").first().text().trim() || null;
      const normalized = normalizeUrl(loc, origin);
      if (!normalized) return;
      try {
        const u = new URL(normalized);
        if (u.origin === origin) {
          urls.push(normalized);
          if (lastmod) lastmodMap.set(normalized, lastmod);
        }
      } catch {
        /* skip */
      }
    });
    return urls;
  } catch {
    return [];
  }
}

async function bfsLinks(startUrl, origin, disallows, alreadyHave) {
  const queue = [startUrl];
  const visited = new Set();
  const discovered = new Set(alreadyHave);
  let crawled = 0;

  while (queue.length > 0 && discovered.size < MAX_PAGES && crawled < 60) {
    const current = queue.shift();
    if (visited.has(current)) continue;
    visited.add(current);

    let html;
    try {
      const res = await fetchWithTimeout(current);
      if (!res.ok) continue;
      const ct = res.headers.get("content-type") || "";
      if (!ct.includes("html")) continue;
      html = await res.text();
    } catch {
      continue;
    }
    crawled += 1;

    const $ = cheerio.load(html);
    $("a[href]").each((_, el) => {
      const href = $(el).attr("href");
      if (!href) return;
      const normalized = normalizeUrl(href, current);
      if (!normalized) return;
      let u;
      try {
        u = new URL(normalized);
      } catch {
        return;
      }
      if (u.origin !== origin) return;
      if (isJunkUrl(normalized)) return;
      if (!isAllowedByRobots(u.pathname, disallows)) return;
      if (!discovered.has(normalized)) {
        discovered.add(normalized);
        if (discovered.size < MAX_PAGES && !visited.has(normalized)) {
          queue.push(normalized);
        }
      }
    });

    await new Promise((r) => setTimeout(r, POLITE_DELAY_MS));
  }

  return [...discovered];
}

export async function discoverPages(rawUrl, onProgress) {
  const u = new URL(rawUrl);
  const origin = `${u.protocol}//${u.host}`;
  const homepage = normalizeUrl(rawUrl, origin);

  onProgress?.({ phase: "robots" });
  let disallows = [];
  try {
    const r = await fetchWithTimeout(`${origin}/robots.txt`);
    if (r.ok) disallows = parseRobotsDisallows(await r.text());
  } catch {
    /* ignore */
  }

  onProgress?.({ phase: "sitemap" });
  const lastmodMap = new Map();
  const sitemapUrls = await parseSitemap(`${origin}/sitemap.xml`, origin, new Set(), lastmodMap);
  const sitemapFiltered = sitemapUrls.filter(
    (urlStr) => !isJunkUrl(urlStr) && isAllowedByRobots(new URL(urlStr).pathname, disallows),
  );

  onProgress?.({ phase: "crawl", sitemapCount: sitemapFiltered.length });
  let pages = [...new Set([homepage, ...sitemapFiltered])];

  if (pages.length < 10) {
    pages = await bfsLinks(homepage, origin, disallows, pages);
  }

  pages = [...new Set(pages)].slice(0, MAX_PAGES);
  const capped = sitemapUrls.length > MAX_PAGES;

  return {
    pages,
    origin,
    sitemapFound: sitemapUrls.length > 0,
    sitemapCount: sitemapUrls.length,
    robotsDisallowCount: disallows.length,
    capped,
    maxPages: MAX_PAGES,
    lastmodMap: Object.fromEntries(lastmodMap),
  };
}
