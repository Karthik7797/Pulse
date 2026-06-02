const DAY_MS = 86400000;

function safeDate(v) {
  if (!v) return null;
  const d = new Date(v);
  if (isNaN(d.getTime())) return null;
  return d;
}

function daysBetween(a, b) {
  return Math.round((a - b) / DAY_MS);
}

function classifyAge(daysOld) {
  if (daysOld == null) return "unknown";
  if (daysOld < 0) return "future";
  if (daysOld <= 90) return "fresh";
  if (daysOld <= 365) return "aging";
  return "stale";
}

export function runFreshnessAudit(perPageResults, lastmodMap = {}) {
  const now = new Date();
  const pages = [];
  let futureDates = 0;
  let missingLastmod = 0;
  let staleAndUnmoved = 0;
  let conflictCount = 0;

  for (const p of perPageResults) {
    const url = p.url;
    const sitemapLastmodRaw = lastmodMap[url] || lastmodMap[url.replace(/\/$/, "")] || null;
    const sitemapLastmod = safeDate(sitemapLastmodRaw);
    const headerLastmod = safeDate(p.digest?.lastModifiedHeader);
    const ldDatePublished = safeDate(p.digest?.jsonLdDates?.datePublished);
    const ldDateModified = safeDate(p.digest?.jsonLdDates?.dateModified);

    const entry = {
      url,
      sitemapLastmod: sitemapLastmod ? sitemapLastmod.toISOString() : null,
      headerLastmod: headerLastmod ? headerLastmod.toISOString() : null,
      ldDatePublished: ldDatePublished ? ldDatePublished.toISOString() : null,
      ldDateModified: ldDateModified ? ldDateModified.toISOString() : null,
      flags: [],
    };

    if (!sitemapLastmod && Object.keys(lastmodMap).length > 0) {
      entry.flags.push({ severity: "low", title: "No <lastmod> in sitemap for this page" });
      missingLastmod += 1;
    }

    if (sitemapLastmod && sitemapLastmod > now) {
      const daysAhead = daysBetween(sitemapLastmod, now);
      entry.flags.push({
        severity: "high",
        title: `Future-dated sitemap lastmod (${daysAhead} day${daysAhead === 1 ? "" : "s"} in the future)`,
      });
      futureDates += 1;
    }

    if (sitemapLastmod && headerLastmod) {
      const diff = Math.abs(daysBetween(sitemapLastmod, headerLastmod));
      if (diff > 30) {
        entry.flags.push({
          severity: "medium",
          title: `Sitemap says updated ${sitemapLastmod.toISOString().slice(0, 10)} but server's Last-Modified is ${headerLastmod.toISOString().slice(0, 10)}`,
        });
        conflictCount += 1;
      }
    }

    const effectiveDate = sitemapLastmod || ldDateModified || headerLastmod || ldDatePublished;
    if (effectiveDate) {
      const daysOld = daysBetween(now, effectiveDate);
      entry.daysOld = daysOld;
      entry.ageBucket = classifyAge(daysOld);
      if (daysOld > 365) {
        entry.flags.push({
          severity: "low",
          title: `Content appears stale (${Math.round(daysOld / 365 * 10) / 10} years old)`,
        });
        staleAndUnmoved += 1;
      }
    } else {
      entry.daysOld = null;
      entry.ageBucket = "unknown";
    }

    pages.push(entry);
  }

  const summary = {
    pagesChecked: pages.length,
    futureDates,
    missingLastmod,
    conflictCount,
    staleCount: staleAndUnmoved,
    sitemapHasDates: Object.keys(lastmodMap).length > 0,
  };

  pages.sort((a, b) => {
    if (b.flags.length !== a.flags.length) return b.flags.length - a.flags.length;
    return (b.daysOld || 0) - (a.daysOld || 0);
  });

  return { ok: true, summary, pages };
}
