import * as cheerio from "cheerio";

const FETCH_TIMEOUT_MS = 15000;
const MOBILE_UA =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";

const VALID_LANG_CODES = new Set([
  "x-default",
  "aa","ab","af","ak","am","ar","an","as","av","ae","ay","az","ba","bm","be","bg","bh","bi","bn","bo","br","bs","ca","ce","ch","co","cr","cs","cu","cv","cy","da","de","dv","dz","ee","el","en","eo","es","et","eu","fa","ff","fi","fj","fo","fr","fy","ga","gd","gl","gn","gu","gv","ha","he","hi","ho","hr","ht","hu","hy","hz","ia","id","ie","ig","ii","ik","io","is","it","iu","ja","jv","ka","kg","ki","kj","kk","kl","km","kn","ko","kr","ks","ku","kv","kw","ky","la","lb","lg","li","ln","lo","lt","lu","lv","mg","mh","mi","mk","ml","mn","mr","ms","mt","my","na","nb","nd","ne","ng","nl","nn","no","nr","nv","ny","oc","oj","om","or","os","pa","pi","pl","ps","pt","qu","rm","rn","ro","ru","rw","sa","sc","sd","se","sg","si","sk","sl","sm","sn","so","sq","sr","ss","st","su","sv","sw","ta","te","tg","th","ti","tk","tl","tn","to","tr","ts","tt","tw","ty","ug","uk","ur","uz","ve","vi","vo","wa","wo","xh","yi","yo","za","zh","zu",
]);

async function fetchAsMobile(url) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      signal: ctrl.signal,
      redirect: "follow",
      headers: { "User-Agent": MOBILE_UA, Accept: "text/html,*/*;q=0.8" },
    });
    if (!res.ok) return { ok: false, status: res.status };
    const text = await res.text();
    return { ok: true, status: res.status, text };
  } catch (e) {
    return { ok: false, error: e.message };
  } finally {
    clearTimeout(t);
  }
}

function analyzeMobile($, html) {
  const viewport = $('meta[name="viewport"]').attr("content") || null;
  const hasViewport = !!viewport;
  const viewportHasWidthDevice = viewport ? /width\s*=\s*device-width/i.test(viewport) : false;
  const viewportHasInitialScale = viewport ? /initial-scale\s*=\s*1/i.test(viewport) : false;
  const viewportDisablesZoom = viewport
    ? /user-scalable\s*=\s*no/i.test(viewport) || /maximum-scale\s*=\s*1(\.0)?(?!\d)/i.test(viewport)
    : false;

  let smallTextHits = 0;
  let smallTextSamples = [];
  const styleRegex = /font-size\s*:\s*([\d.]+)\s*(px|pt)/gi;
  let match;
  while ((match = styleRegex.exec(html)) && smallTextHits < 50) {
    const size = parseFloat(match[1]);
    if (match[2].toLowerCase() === "pt" ? size < 9 : size < 11) {
      smallTextHits += 1;
      if (smallTextSamples.length < 3) smallTextSamples.push(`${size}${match[2]}`);
    }
  }

  let fixedWidthHits = 0;
  let fixedWidthSamples = [];
  const widthRegex = /\bwidth\s*:\s*(\d+)\s*px/gi;
  while ((match = widthRegex.exec(html)) && fixedWidthHits < 50) {
    const w = parseInt(match[1], 10);
    if (w > 600) {
      fixedWidthHits += 1;
      if (fixedWidthSamples.length < 3) fixedWidthSamples.push(`${w}px`);
    }
  }

  const flashTags = $("object[type*='flash'], embed[type*='flash']").length;
  const hasFlash = flashTags > 0;

  const findings = [];
  if (!hasViewport) {
    findings.push({
      severity: "critical",
      title: "Missing viewport meta tag",
      detail: "Without a viewport meta tag, mobile browsers render the page at desktop width, forcing users to pinch-zoom.",
      fix: 'Add `<meta name="viewport" content="width=device-width, initial-scale=1">` inside `<head>`.',
    });
  } else {
    if (!viewportHasWidthDevice) {
      findings.push({
        severity: "high",
        title: "Viewport doesn't use device-width",
        detail: `Current viewport: ${viewport}`,
        fix: 'Use `<meta name="viewport" content="width=device-width, initial-scale=1">`.',
      });
    }
    if (viewportDisablesZoom) {
      findings.push({
        severity: "medium",
        title: "Viewport disables user zoom",
        detail: "Disabling zoom (user-scalable=no or maximum-scale=1) is an accessibility violation under WCAG 2.x.",
        fix: "Remove `user-scalable=no` and any `maximum-scale` constraint from the viewport tag.",
      });
    }
  }
  if (smallTextHits > 5) {
    findings.push({
      severity: "medium",
      title: `${smallTextHits} inline font-size declarations under mobile minimum`,
      detail: `Samples: ${smallTextSamples.join(", ")}. Google recommends at least 16px (12pt) for body text on mobile.`,
      fix: "Raise base font-size to 16px or use clamp(14px, 2.5vw, 18px) for fluid scaling.",
    });
  }
  if (fixedWidthHits > 3) {
    findings.push({
      severity: "medium",
      title: `${fixedWidthHits} elements with fixed pixel widths over 600px`,
      detail: `Samples: ${fixedWidthSamples.join(", ")}. Fixed widths cause horizontal scrolling on mobile.`,
      fix: "Replace `width: 800px` style declarations with `max-width: 800px; width: 100%` so the layout adapts.",
    });
  }
  if (hasFlash) {
    findings.push({
      severity: "critical",
      title: "Adobe Flash content detected",
      detail: "Flash has been unsupported since 2020 and does not run on any modern device.",
      fix: "Replace Flash content with HTML5 video, canvas, or SVG.",
    });
  }

  return {
    hasViewport,
    viewport,
    viewportHasWidthDevice,
    viewportHasInitialScale,
    viewportDisablesZoom,
    smallTextHits,
    fixedWidthHits,
    hasFlash,
    findings,
  };
}

function analyzeHreflang($, currentUrl) {
  const entries = [];
  $('link[rel="alternate"][hreflang]').each((_, el) => {
    const lang = ($(el).attr("hreflang") || "").trim();
    const href = ($(el).attr("href") || "").trim();
    if (!lang || !href) return;
    entries.push({ lang, href });
  });

  if (entries.length === 0) {
    return { present: false, count: 0, findings: [] };
  }

  const findings = [];
  const invalidCodes = [];
  for (const e of entries) {
    const primary = e.lang.split("-")[0].toLowerCase();
    if (e.lang.toLowerCase() === "x-default") continue;
    if (!VALID_LANG_CODES.has(primary)) invalidCodes.push(e.lang);
  }
  if (invalidCodes.length > 0) {
    findings.push({
      severity: "high",
      title: `Invalid hreflang language code${invalidCodes.length === 1 ? "" : "s"}: ${invalidCodes.slice(0, 5).join(", ")}`,
      detail: "Hreflang must use ISO 639-1 language codes (optionally with ISO 3166-1 country, e.g. en-US).",
      fix: "Replace invalid codes with valid two-letter codes. Use https://www.iana.org/assignments/language-subtag-registry to verify.",
    });
  }

  const seen = new Map();
  for (const e of entries) {
    const key = e.lang.toLowerCase();
    if (seen.has(key) && seen.get(key) !== e.href) {
      findings.push({
        severity: "medium",
        title: `Duplicate hreflang "${e.lang}" with different URLs`,
        detail: `Pointing to both ${seen.get(key)} and ${e.href}.`,
        fix: "Each language tag must map to exactly one URL on each page.",
      });
    } else {
      seen.set(key, e.href);
    }
  }

  const hasXDefault = entries.some((e) => e.lang.toLowerCase() === "x-default");
  if (entries.length >= 3 && !hasXDefault) {
    findings.push({
      severity: "low",
      title: "Missing x-default hreflang",
      detail: "For sites with multiple languages, x-default tells search engines which URL to show when no specific locale matches.",
      fix: 'Add `<link rel="alternate" hreflang="x-default" href="https://example.com/">` pointing to your primary/default version.',
    });
  }

  const selfReference = entries.find((e) => {
    try {
      return new URL(e.href).toString() === new URL(currentUrl).toString();
    } catch {
      return false;
    }
  });
  if (entries.length > 0 && !selfReference) {
    findings.push({
      severity: "medium",
      title: "Hreflang set doesn't reference this page",
      detail: "Every page should include a self-referential hreflang entry pointing to its own URL.",
      fix: "Add a `<link rel=\"alternate\">` with this page's language and its own URL.",
    });
  }

  return {
    present: true,
    count: entries.length,
    entries: entries.slice(0, 20),
    hasXDefault,
    findings,
  };
}

export async function runReachAudit(url) {
  const fetched = await fetchAsMobile(url);
  if (!fetched.ok) {
    return { ok: false, error: fetched.error || `Mobile fetch returned ${fetched.status}` };
  }
  const $ = cheerio.load(fetched.text);
  const mobile = analyzeMobile($, fetched.text);
  const hreflang = analyzeHreflang($, url);
  const findings = [...mobile.findings, ...hreflang.findings];
  return { ok: true, url, mobile, hreflang, findings };
}
