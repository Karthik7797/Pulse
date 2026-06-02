const FETCH_TIMEOUT_MS = 10000;

async function quickFetch(url, opts = {}) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      ...opts,
      signal: ctrl.signal,
      redirect: "follow",
      headers: { "User-Agent": "Mozilla/5.0 (compatible; ASOGEO-SEO/1.0)", ...(opts.headers || {}) },
    });
    return res;
  } finally {
    clearTimeout(t);
  }
}

function checkTitleLength(title) {
  if (!title) {
    return {
      severity: "high",
      type: "SEO",
      title: "Missing page title",
      problem: "The page has no <title> tag. The title is the single most important on-page SEO element — it appears in search results, browser tabs, and social shares.",
      fix: "Add a descriptive <title> tag in <head>, 50-60 characters, including your primary keyword.",
      code_example: "<title>Your Primary Keyword | Your Brand</title>",
    };
  }
  const len = title.length;
  if (len < 30) {
    return {
      severity: "medium",
      type: "SEO",
      title: `Title is too short (${len} chars)`,
      problem: `Current title: "${title}". Titles under 30 characters waste valuable SERP real estate and often miss target keywords.`,
      fix: "Expand the title to 50-60 characters. Include your primary keyword near the start and your brand name at the end.",
      code_example: "<title>Primary Keyword for Specific Use Case | Your Brand</title>",
    };
  }
  if (len > 65) {
    return {
      severity: "medium",
      type: "SEO",
      title: `Title is too long (${len} chars, will be truncated)`,
      problem: `Current title: "${title}". Google typically truncates titles after ~60 characters in search results, hiding the rest with "…".`,
      fix: "Shorten the title to 50-60 characters. Put the most important keyword first.",
      code_example: "<title>Primary Keyword | Your Brand</title>",
    };
  }
  return null;
}

function checkMetaDescriptionLength(meta) {
  const desc = meta?.description;
  if (!desc) {
    return {
      severity: "high",
      type: "SEO",
      title: "Missing meta description",
      problem: "No <meta name=\"description\"> tag. Without one, Google auto-generates a snippet from page content, which is often poor.",
      fix: "Add a meta description, 140-160 characters, that summarizes the page and includes a call to action.",
      code_example: '<meta name="description" content="Concise summary of the page in 140-160 characters, including primary keywords and value proposition.">',
    };
  }
  const len = desc.length;
  if (len < 70) {
    return {
      severity: "low",
      type: "SEO",
      title: `Meta description is short (${len} chars)`,
      problem: `Current: "${desc}". Short meta descriptions miss the opportunity to convince searchers to click.`,
      fix: "Expand to 140-160 characters. Include keywords and a clear value proposition.",
      code_example: '<meta name="description" content="Longer, more compelling summary with the primary keyword, the benefit, and a soft call to action.">',
    };
  }
  if (len > 165) {
    return {
      severity: "low",
      type: "SEO",
      title: `Meta description is too long (${len} chars, will be truncated)`,
      problem: `Google truncates meta descriptions after ~160 characters on desktop. Current value is ${len} chars.`,
      fix: "Shorten to 140-160 characters. Front-load the most important information.",
      code_example: '<meta name="description" content="Trimmed to under 160 characters while keeping the key value proposition and call to action.">',
    };
  }
  return null;
}

function checkH1Count(headings) {
  const h1Count = headings?.counts?.h1 || 0;
  if (h1Count === 0) {
    return {
      severity: "high",
      type: "SEO",
      title: "No H1 heading",
      problem: "The page has no H1 tag. The H1 is the primary topic signal for both users and search engines.",
      fix: "Add exactly one H1 tag containing the page's primary topic, ideally including the target keyword.",
      code_example: "<h1>Primary Topic of This Page</h1>",
    };
  }
  if (h1Count > 1) {
    const samples = headings.samples?.h1 || [];
    return {
      severity: "medium",
      type: "SEO",
      title: `Multiple H1 tags (${h1Count} found)`,
      problem: `Found ${h1Count} H1 tags. Google's guidance: use one H1 per page to clearly signal the primary topic. Found: ${samples.slice(0, 3).map((s) => `"${s}"`).join(", ")}`,
      fix: "Demote secondary H1s to H2 or H3. Keep only one H1 reflecting the page's main subject.",
      code_example: "<!-- One H1 only -->\n<h1>Primary Topic</h1>\n<h2>Section Heading</h2>",
    };
  }
  return null;
}

function checkHeadingHierarchy(headings) {
  const seq = headings?.sequence;
  if (!Array.isArray(seq) || seq.length < 2) return null;

  let lastLevel = 0;
  const skips = [];
  for (const h of seq) {
    if (lastLevel === 0) {
      lastLevel = h.level;
      continue;
    }
    if (h.level > lastLevel + 1) {
      skips.push({ from: lastLevel, to: h.level, text: h.text });
    }
    lastLevel = h.level;
  }

  if (skips.length === 0) return null;

  const examples = skips.slice(0, 3).map((s) => `H${s.from} → H${s.to} ("${s.text.slice(0, 50)}")`).join(", ");
  return {
    severity: "low",
    type: "SEO",
    title: `Broken heading hierarchy (${skips.length} skip${skips.length === 1 ? "" : "s"})`,
    problem: `Headings should step one level at a time. Found jumps: ${examples}.`,
    fix: "Renumber headings so each one is at most one level deeper than the previous. Use CSS for visual styling, not heading levels.",
    code_example: "<h2>Section</h2>\n  <h3>Subsection</h3>\n  <h3>Another subsection</h3>",
  };
}

function checkUrlQuality(rawUrl) {
  let u;
  try {
    u = new URL(rawUrl);
  } catch {
    return null;
  }
  const findings = [];

  if (u.pathname.length > 100) {
    findings.push({
      severity: "low",
      type: "SEO",
      title: `URL path is long (${u.pathname.length} chars)`,
      problem: "Long URLs are harder to share, get truncated in search results, and may dilute keyword signals.",
      fix: "Shorten the URL slug while keeping it descriptive. Remove redundant words and unnecessary categories.",
      code_example: "/blog/seo-tips  /* good */\n/articles/2024/seo/best-practices-for-getting-traffic-from-google  /* too long */",
    });
  }

  const segments = u.pathname.split("/").filter(Boolean);
  if (segments.length > 5) {
    findings.push({
      severity: "low",
      type: "SEO",
      title: `Deep URL nesting (${segments.length} levels)`,
      problem: "Deep URL structures (more than 4-5 levels) suggest content is buried far from the homepage, weakening internal authority flow.",
      fix: "Flatten the URL structure. Pages 1-2 levels deep tend to rank better than pages 4+ levels deep.",
      code_example: "/products/shoes/running-shoes  /* good */\n/shop/categories/footwear/sport/running/2024/best-sellers  /* too deep */",
    });
  }

  if (u.search && u.searchParams.toString().length > 0) {
    const paramCount = [...u.searchParams.keys()].length;
    if (paramCount > 0) {
      findings.push({
        severity: "low",
        type: "SEO",
        title: `URL contains ${paramCount} query parameter${paramCount === 1 ? "" : "s"}`,
        problem: `Search engines may treat URLs with parameters as separate pages. Current: ${u.pathname}${u.search}`,
        fix: "Use clean URLs without query strings for indexable content. Move parameters into the path or use a canonical tag pointing to the clean URL.",
        code_example: '<link rel="canonical" href="https://example.com/product/widget">',
      });
    }
  }

  const slug = segments[segments.length - 1] || "";
  if (slug && /^\d+$/.test(slug)) {
    findings.push({
      severity: "medium",
      type: "SEO",
      title: "URL slug is just a numeric ID",
      problem: `The slug "${slug}" is purely numeric — no descriptive keywords. Search engines and users get no hint about the page's topic from the URL.`,
      fix: "Replace numeric slugs with descriptive, keyword-rich slugs.",
      code_example: "/article/12345  /* avoid */\n/article/how-to-optimize-page-titles  /* prefer */",
    });
  }

  if (slug && slug.includes("_")) {
    findings.push({
      severity: "low",
      type: "SEO",
      title: "URL slug uses underscores",
      problem: `Slug "${slug}" uses underscores. Google treats hyphens as word separators but underscores as a single word.`,
      fix: "Replace underscores with hyphens in URL slugs.",
      code_example: "/blog/seo_best_practices  /* avoid */\n/blog/seo-best-practices  /* prefer */",
    });
  }

  return findings;
}

async function checkCanonical(canonical, currentUrl) {
  if (!canonical) {
    return {
      severity: "medium",
      type: "SEO",
      title: "No canonical link tag",
      problem: "Without a canonical tag, search engines may pick the wrong URL as the indexable version when duplicates exist.",
      fix: "Add a self-referential canonical tag inside <head>.",
      code_example: `<link rel="canonical" href="${currentUrl}">`,
    };
  }

  let canonicalUrl;
  try {
    canonicalUrl = new URL(canonical, currentUrl).toString();
  } catch {
    return {
      severity: "high",
      type: "SEO",
      title: "Malformed canonical URL",
      problem: `The canonical value "${canonical}" is not a valid URL.`,
      fix: "Use a full, absolute URL in the canonical link.",
      code_example: `<link rel="canonical" href="${currentUrl}">`,
    };
  }

  const normalize = (u) => {
    try {
      const x = new URL(u);
      x.hash = "";
      if (x.pathname !== "/" && x.pathname.endsWith("/")) x.pathname = x.pathname.slice(0, -1);
      return x.toString();
    } catch {
      return u;
    }
  };

  const selfRef = normalize(canonicalUrl) === normalize(currentUrl);
  let crossDomain = false;
  try {
    crossDomain = new URL(canonicalUrl).host !== new URL(currentUrl).host;
  } catch { /* ignore */ }

  if (crossDomain) {
    return {
      severity: "high",
      type: "SEO",
      title: "Canonical points to a different domain",
      problem: `This page's canonical (${canonicalUrl}) points to ${new URL(canonicalUrl).host}, not ${new URL(currentUrl).host}. This tells Google to attribute all ranking signals to the other domain.`,
      fix: "Cross-domain canonicals are intentional only when content is genuinely a copy hosted elsewhere. If this page should rank on its own domain, point the canonical to itself.",
      code_example: `<link rel="canonical" href="${currentUrl}">`,
    };
  }

  if (!selfRef) {
    try {
      const res = await quickFetch(canonicalUrl, { method: "HEAD" });
      if (!res.ok) {
        return {
          severity: "high",
          type: "SEO",
          title: `Canonical target returns ${res.status}`,
          problem: `The canonical (${canonicalUrl}) is not reachable. Search engines may ignore the canonical or fail to index either page.`,
          fix: "Point the canonical to a working URL, or remove the tag if no canonical is needed.",
          code_example: `<link rel="canonical" href="${currentUrl}">`,
        };
      }
    } catch {
      /* network failure — skip; not a definitive finding */
    }
  }

  return null;
}

async function checkOgImage(meta) {
  const ogImage = meta?.ogImage;
  if (!ogImage) return null;
  try {
    const res = await quickFetch(ogImage, { method: "HEAD" });
    if (!res.ok) {
      return {
        severity: "medium",
        type: "SEO",
        title: `Open Graph image returns ${res.status}`,
        problem: `og:image points to ${ogImage} which returned ${res.status}. Social shares (Facebook, LinkedIn, Slack) will render with no preview image.`,
        fix: "Update og:image to a reachable URL. Recommended size: 1200×630, under 5 MB, JPG or PNG.",
        code_example: '<meta property="og:image" content="https://example.com/share-card.jpg">\n<meta property="og:image:width" content="1200">\n<meta property="og:image:height" content="630">',
      };
    }
  } catch (e) {
    return {
      severity: "low",
      type: "SEO",
      title: "Open Graph image not reachable",
      problem: `og:image (${ogImage}) couldn't be fetched: ${e.message}.`,
      fix: "Verify the image URL is publicly accessible. CDN URLs sometimes need cache warming.",
      code_example: '<meta property="og:image" content="https://example.com/share-card.jpg">',
    };
  }
  return null;
}

function checkSitemapInRobots(robotsText, origin) {
  if (!robotsText) return null;
  const hasSitemap = /^\s*sitemap\s*:/im.test(robotsText);
  if (hasSitemap) return null;
  return {
    severity: "low",
    type: "SEO",
    title: "Sitemap not referenced in robots.txt",
    problem: "Search engines look for a Sitemap directive in robots.txt to discover your sitemap. Without it, they rely on submitted sitemaps via Search Console.",
    fix: "Add a Sitemap line to robots.txt pointing to your sitemap URL.",
    code_example: `User-agent: *\nAllow: /\n\nSitemap: ${origin}/sitemap.xml`,
  };
}

function checkRobotsMetaIndexing(meta) {
  const robots = meta?.robots;
  if (!robots) return null;
  const lower = robots.toLowerCase();
  if (lower.includes("noindex")) {
    return {
      severity: "critical",
      type: "SEO",
      title: "Page is marked noindex",
      problem: `The <meta name="robots"> tag contains "noindex" (full value: "${robots}"). This page will not appear in Google search results.`,
      fix: "If this page should be indexed, remove the noindex directive. If it's intentionally hidden (e.g., a thank-you page), no action needed — but confirm.",
      code_example: '<meta name="robots" content="index, follow">',
    };
  }
  if (lower.includes("nofollow")) {
    return {
      severity: "medium",
      type: "SEO",
      title: "Page has nofollow on all links",
      problem: `<meta name="robots" content="${robots}"> tells Google not to follow any links on this page, blocking internal link equity flow.`,
      fix: "Remove the nofollow directive unless this page genuinely should not pass link equity.",
      code_example: '<meta name="robots" content="index, follow">',
    };
  }
  return null;
}

export async function runSeoChecks({ url, digest, robotsText, origin }) {
  const findings = [];
  const push = (f) => { if (f) findings.push(f); };

  push(checkTitleLength(digest.title));
  push(checkMetaDescriptionLength(digest.meta));
  push(checkH1Count(digest.headings));
  push(checkHeadingHierarchy(digest.headings));
  push(checkRobotsMetaIndexing(digest.meta));

  const urlFindings = checkUrlQuality(url);
  if (Array.isArray(urlFindings)) urlFindings.forEach(push);

  const [canonicalFinding, ogFinding] = await Promise.all([
    checkCanonical(digest.canonical, url).catch(() => null),
    checkOgImage(digest.meta).catch(() => null),
  ]);
  push(canonicalFinding);
  push(ogFinding);

  push(checkSitemapInRobots(robotsText, origin));

  return findings;
}
