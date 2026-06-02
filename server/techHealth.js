import { runPool } from "./concurrency.js";

const LINK_TIMEOUT_MS = 8000;
const MAX_LINKS_TO_CHECK = 300;
const HEAVY_HTML_BYTES = 500_000;
const TOO_MANY_IMAGES = 50;

async function checkLink(url, signal) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), LINK_TIMEOUT_MS);
  if (signal) signal.addEventListener("abort", () => ctrl.abort(), { once: true });
  try {
    let res = await fetch(url, {
      method: "HEAD",
      signal: ctrl.signal,
      redirect: "follow",
      headers: { "User-Agent": "Mozilla/5.0 (compatible; ASOGEO-LinkCheck/1.0)" },
    });
    if (res.status === 405 || res.status === 501 || res.status === 403) {
      res = await fetch(url, {
        method: "GET",
        signal: ctrl.signal,
        redirect: "follow",
        headers: { "User-Agent": "Mozilla/5.0 (compatible; ASOGEO-LinkCheck/1.0)" },
      });
    }
    return { url, status: res.status, ok: res.ok };
  } catch (e) {
    return { url, status: 0, ok: false, error: e.name === "AbortError" ? "timeout" : e.message };
  } finally {
    clearTimeout(t);
  }
}

function gatherInternalLinks(perPageResults, origin) {
  const linkUsage = new Map();
  for (const page of perPageResults) {
    const hrefs = page.digest?.internalHrefs || [];
    for (const href of hrefs) {
      try {
        const u = new URL(href);
        u.hash = "";
        if (u.origin !== origin) continue;
        const norm = u.toString();
        if (!linkUsage.has(norm)) linkUsage.set(norm, []);
        linkUsage.get(norm).push(page.url);
      } catch {
        /* skip */
      }
    }
  }
  return linkUsage;
}

function detectOrphans(perPageResults, linkUsage) {
  const auditedUrls = new Set(perPageResults.map((p) => normalize(p.url)));
  const linkedUrls = new Set([...linkUsage.keys()].map(normalize));
  const orphans = [];
  for (const auditedUrl of auditedUrls) {
    if (!linkedUrls.has(auditedUrl)) orphans.push(auditedUrl);
  }
  return orphans;
}

function normalize(u) {
  try {
    const url = new URL(u);
    url.hash = "";
    if (url.pathname !== "/" && url.pathname.endsWith("/")) {
      url.pathname = url.pathname.slice(0, -1);
    }
    return url.toString();
  } catch {
    return u;
  }
}

function pageWeightOutliers(perPageResults) {
  const heavyHtml = [];
  const imageHeavy = [];
  for (const page of perPageResults) {
    const d = page.digest;
    if (!d) continue;
    if (d.htmlBytes > HEAVY_HTML_BYTES) {
      heavyHtml.push({ url: page.url, htmlBytes: d.htmlBytes });
    }
    if (d.imagesTotal > TOO_MANY_IMAGES) {
      imageHeavy.push({ url: page.url, imagesTotal: d.imagesTotal });
    }
  }
  heavyHtml.sort((a, b) => b.htmlBytes - a.htmlBytes);
  imageHeavy.sort((a, b) => b.imagesTotal - a.imagesTotal);
  return { heavyHtml: heavyHtml.slice(0, 8), imageHeavy: imageHeavy.slice(0, 8) };
}

export async function runTechHealth(perPageResults, { signal, origin } = {}) {
  if (!perPageResults || perPageResults.length === 0) {
    return { ok: false, error: "No pages to analyze" };
  }

  let derivedOrigin = origin;
  if (!derivedOrigin) {
    try {
      derivedOrigin = new URL(perPageResults[0].url).origin;
    } catch {
      return { ok: false, error: "Could not determine origin" };
    }
  }

  const linkUsage = gatherInternalLinks(perPageResults, derivedOrigin);
  const auditedSet = new Set(perPageResults.map((p) => normalize(p.url)));

  const linksToCheck = [...linkUsage.keys()].filter((u) => {
    return !auditedSet.has(normalize(u));
  }).slice(0, MAX_LINKS_TO_CHECK);

  const linkResults = await runPool(
    linksToCheck,
    async (url, _i, sig) => checkLink(url, sig),
    { concurrency: 10, signal },
  );

  const broken = [];
  for (let i = 0; i < linkResults.length; i++) {
    const r = linkResults[i];
    if (r?.ok && r.value && (!r.value.ok || r.value.status === 0 || r.value.status >= 400)) {
      broken.push({
        url: r.value.url,
        status: r.value.status,
        error: r.value.error || null,
        referrers: linkUsage.get(r.value.url) || [],
      });
    }
  }

  for (const auditedUrl of auditedSet) {
    if (!linkUsage.has(auditedUrl)) {
      const altered = [...linkUsage.keys()].find((u) => normalize(u) === auditedUrl);
      if (altered) linkUsage.set(auditedUrl, linkUsage.get(altered));
    }
  }
  const orphans = detectOrphans(perPageResults, linkUsage);

  const weights = pageWeightOutliers(perPageResults);

  return {
    ok: true,
    linksChecked: linksToCheck.length,
    totalInternalLinks: linkUsage.size,
    broken: broken.slice(0, 25),
    brokenCount: broken.length,
    orphans: orphans.slice(0, 20),
    orphanCount: orphans.length,
    weight: weights,
  };
}
