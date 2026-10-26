import "dotenv/config";
import express from "express";
import cors from "cors";
import path from "node:path";
import { fileURLToPath } from "node:url";
import fs from "node:fs";
import { runAudit } from "./audit.js";
import { discoverPages } from "./crawler.js";
import { createJob, getJob, cancelJob, broadcast } from "./jobs.js";
import { runPool } from "./concurrency.js";
import { aggregateSiteReport } from "./aggregator.js";
import { fetchPsi } from "./psi.js";
import { fetchSecurityProfile, securityFindingsAsTrustIssues } from "./security.js";
import { runTechHealth } from "./techHealth.js";
import { runReachAudit } from "./reachAudit.js";
import { runAeoAudit, runAeoForSite } from "./aeoAudit.js";
import { runGeoAudit, runGeoForSite } from "./geoAudit.js";
import { runSeoChecks } from "./seoChecks.js";
import { runCredibilityAudit, credibilityTrustDrop } from "./credibilityAudit.js";
import { generateLlmsTxt, generateGeoFixes } from "./generator.js";

const SEVERITY_TO_TRUST_DROP = { critical: 8, high: 4, medium: 2, low: 0 };

async function applySeoChecks(auditResult, url) {
  if (!auditResult || !auditResult.report || !auditResult.fullDigest) return auditResult;
  try {
    const fd = auditResult.fullDigest;
    const findings = await runSeoChecks({
      url,
      digest: fd,
      robotsText: fd.robots?.excerpt || "",
      origin: fd.origin,
    });
    if (findings.length > 0) {
      auditResult.report.issues = [...(auditResult.report.issues || []), ...findings];
      const drop = findings.reduce((acc, f) => acc + (SEVERITY_TO_TRUST_DROP[f.severity] || 0), 0);
      if (drop > 0 && typeof auditResult.report.scores?.seo === "number") {
        auditResult.report.scores.seo = Math.max(0, auditResult.report.scores.seo - Math.min(20, drop));
        const s = auditResult.report.scores;
        s.overall = Math.round(s.seo * 0.30 + s.aeo * 0.25 + s.trust * 0.25 + s.geo * 0.20);
      }
      auditResult.deterministicSeoChecks = findings;
    } else {
      auditResult.deterministicSeoChecks = [];
    }
  } catch (e) {
    console.error("[asogeo] seoChecks error:", e.message);
  }
  return auditResult;
}
import { runContentAuditForPage, runContentAuditForSite } from "./contentAudit.js";
import { buildTopicalMap } from "./topicalMap.js";
import { runFreshnessAudit } from "./freshness.js";
import { prepareSeoWork, createSeoPullRequest, seoCapability, verifySeoWork } from "./seoWorkflow.js";
import githubConnection, { getGithubSession } from "./githubConnection.js";

const app = express();
app.use(cors());
app.use(express.json({ limit: "1mb" }));
app.use("/api/github", githubConnection);

const PORT = process.env.PORT || 8787;
const MODEL = process.env.GEMINI_MODEL || "gemini-2.5-flash";

if (!process.env.GEMINI_API_KEY) {
  console.warn(
    "[asogeo] GEMINI_API_KEY is not set. Copy .env.example to .env and add your key. " +
      "The server will boot, but audit endpoints will return 500.",
  );
}

function normalizeUrl(input) {
  if (!input || typeof input !== "string") return null;
  let u = input.trim();
  if (!u) return null;
  if (!/^https?:\/\//i.test(u)) u = "https://" + u;
  try {
    const parsed = new URL(u);
    if (!parsed.hostname.includes(".")) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

app.get("/api/health", (_req, res) => {
  res.json({ ok: true, model: MODEL, hasKey: !!process.env.GEMINI_API_KEY });
});

app.post("/api/seo/plan", async (req, res) => {
  const url = normalizeUrl(req.body?.url);
  if (!url) return res.status(400).json({ error: "Provide a valid URL." });
  try {
    res.json({ ok: true, proposal: await prepareSeoWork(url, getGithubSession(req)) });
  } catch (e) {
    res.status(400).json({ error: e.message || "Could not prepare SEO work." });
  }
});

app.get("/api/seo/capability", (req, res) => {
  res.json(seoCapability(req.query.url, getGithubSession(req)));
});

app.post("/api/seo/verify", async (req, res) => {
  try {
    res.json({ ok: true, result: await verifySeoWork(req.body?.proposal || {}, getGithubSession(req)) });
  } catch (e) {
    res.status(400).json({ error: e.message || "Could not verify SEO work." });
  }
});

app.post("/api/seo/pull-request", async (req, res) => {
  try {
    res.json({ ok: true, pullRequest: await createSeoPullRequest(req.body?.proposal || {}, getGithubSession(req)) });
  } catch (e) {
    res.status(400).json({ error: e.message || "Could not create the pull request." });
  }
});

app.post("/api/audit", async (req, res) => {
  const url = normalizeUrl(req.body?.url);
  if (!url) return res.status(400).json({ error: "Provide a valid URL." });
  if (!process.env.GEMINI_API_KEY) return res.status(500).json({ error: "Server is missing GEMINI_API_KEY." });

  try {
    const [auditResult, psiResult, securityResult, reachResult, aeoResult, geoResult, contentResult, credibilityResult] = await Promise.all([
      runAudit(url),
      fetchPsi(url).catch((e) => ({ ok: false, error: e.message })),
      fetchSecurityProfile(url).catch((e) => ({ ok: false, error: e.message })),
      runReachAudit(url).catch((e) => ({ ok: false, error: e.message })),
      runAeoAudit(url).catch((e) => ({ ok: false, error: e.message })),
      runGeoAudit(url).catch((e) => ({ ok: false, error: e.message })),
      runContentAuditForPage(url).catch((e) => ({ error: e.message })),
      runCredibilityAudit(url).catch((e) => ({ ok: false, error: e.message })),
    ]);

    const trustIssues = securityFindingsAsTrustIssues(securityResult);
    if (trustIssues.length > 0 && auditResult.report) {
      auditResult.report.issues = [...(auditResult.report.issues || []), ...trustIssues];
      const drop = Math.min(20, trustIssues.length * 5);
      if (typeof auditResult.report.scores?.trust === "number") {
        auditResult.report.scores.trust = Math.max(0, auditResult.report.scores.trust - drop);
        const s = auditResult.report.scores;
        s.overall = Math.round(s.seo * 0.30 + s.aeo * 0.25 + s.trust * 0.25 + s.geo * 0.20);
      }
    }

    const credDrop = credibilityTrustDrop(credibilityResult);
    if (credDrop > 0 && typeof auditResult.report?.scores?.trust === "number") {
      auditResult.report.scores.trust = Math.max(0, auditResult.report.scores.trust - credDrop);
      const s = auditResult.report.scores;
      s.overall = Math.round(s.seo * 0.30 + s.aeo * 0.25 + s.trust * 0.25 + s.geo * 0.20);
    }

    await applySeoChecks(auditResult, url);
    const { fullDigest, ...auditForClient } = auditResult;

    res.json({ ok: true, ...auditForClient, psi: psiResult, security: securityResult, reach: reachResult, aeo: aeoResult, geo: geoResult, content: contentResult, credibility: credibilityResult });
  } catch (e) {
    console.error("[asogeo] /api/audit error:", e.message);
    res.status(502).json({ error: e.message || "Audit failed." });
  }
});

app.post("/api/discover", async (req, res) => {
  const url = normalizeUrl(req.body?.url);
  if (!url) return res.status(400).json({ error: "Provide a valid URL." });

  try {
    const result = await discoverPages(url);
    res.json({ ok: true, ...result });
  } catch (e) {
    console.error("[asogeo] /api/discover error:", e.message);
    res.status(502).json({ error: e.message || "Discovery failed." });
  }
});

app.post("/api/generate/llms-txt", async (req, res) => {
  const url = normalizeUrl(req.body?.url);
  if (!url) return res.status(400).json({ error: "Provide a valid URL." });
  if (!process.env.GEMINI_API_KEY) return res.status(500).json({ error: "Server is missing GEMINI_API_KEY." });

  const pages = Array.isArray(req.body?.pages) ? req.body.pages.map(normalizeUrl).filter(Boolean) : null;

  try {
    const result = await generateLlmsTxt(url, { pages: pages && pages.length ? pages : undefined });
    res.json(result);
  } catch (e) {
    console.error("[asogeo] /api/generate/llms-txt error:", e.message);
    res.status(502).json({ error: e.message || "llms.txt generation failed." });
  }
});

app.post("/api/generate/geo-fixes", async (req, res) => {
  const url = normalizeUrl(req.body?.url);
  if (!url) return res.status(400).json({ error: "Provide a valid URL." });
  if (!process.env.GEMINI_API_KEY) return res.status(500).json({ error: "Server is missing GEMINI_API_KEY." });

  try {
    const result = await generateGeoFixes(url);
    res.json(result);
  } catch (e) {
    console.error("[asogeo] /api/generate/geo-fixes error:", e.message);
    res.status(502).json({ error: e.message || "GEO fix generation failed." });
  }
});

app.post("/api/audit-site", async (req, res) => {
  if (!process.env.GEMINI_API_KEY) return res.status(500).json({ error: "Server is missing GEMINI_API_KEY." });

  const pages = Array.isArray(req.body?.pages) ? req.body.pages : null;
  if (!pages || pages.length === 0) {
    return res.status(400).json({ error: "Provide a non-empty 'pages' array." });
  }
  if (pages.length > 200) {
    return res.status(400).json({ error: "Maximum 200 pages per job." });
  }

  const normalized = pages.map(normalizeUrl).filter(Boolean);
  if (normalized.length === 0) {
    return res.status(400).json({ error: "No valid URLs in 'pages'." });
  }

  const lastmodMap = req.body?.lastmodMap || {};
  const job = createJob(normalized);
  job.lastmodMap = lastmodMap;
  res.json({ ok: true, jobId: job.id, pageCount: normalized.length });

  runSiteAudit(job).catch((e) => {
    console.error("[asogeo] site audit job crashed:", e);
    job.status = "error";
    broadcast(job, { type: "error", error: e.message });
  });
});

async function runSiteAudit(job) {
  job.status = "running";
  broadcast(job, { type: "start", total: job.pages.length });

  const homepageUrl = job.pages[0]?.url;
  const psiPromise = homepageUrl
    ? fetchPsi(homepageUrl).catch((e) => ({ ok: false, error: e.message }))
    : Promise.resolve(null);
  const securityPromise = homepageUrl
    ? fetchSecurityProfile(homepageUrl).catch((e) => ({ ok: false, error: e.message }))
    : Promise.resolve(null);
  const reachPromise = homepageUrl
    ? runReachAudit(homepageUrl).catch((e) => ({ ok: false, error: e.message }))
    : Promise.resolve(null);
  const credibilityPromise = homepageUrl
    ? runCredibilityAudit(homepageUrl).catch((e) => ({ ok: false, error: e.message }))
    : Promise.resolve(null);

  const perPageResults = await runPool(
    job.pages,
    async (pageMeta, i, signal) => {
      if (job.cancelled) return null;
      const url = pageMeta.url;
      job.pages[i].status = "auditing";
      broadcast(job, { type: "page-start", index: i, url });

      try {
        const out = await runAudit(url, { signal });
        await applySeoChecks(out, url);
        job.pages[i].status = "done";
        job.results[url] = out;
        job.completed += 1;
        if (out.spa?.isSpa) {
          job.spaWarnings.push({ url, reason: out.spa.reason });
        }
        broadcast(job, {
          type: "page-done",
          index: i,
          url,
          completed: job.completed,
          total: job.pages.length,
          scores: out.report.scores,
          title: out.report.site?.title,
          issueCount: (out.report.issues || []).length,
        });
        return { url, report: out.report, digest: out.digest };
      } catch (e) {
        job.pages[i].status = "error";
        job.errors[url] = e.message;
        broadcast(job, {
          type: "page-error",
          index: i,
          url,
          completed: job.completed,
          total: job.pages.length,
          error: e.message,
        });
        return null;
      }
    },
    { concurrency: 5, signal: job.abortController.signal },
  );

  if (job.cancelled) {
    job.status = "cancelled";
    return;
  }

  const successful = perPageResults.filter((r) => r && r.ok && r.value).map((r) => r.value);
  if (successful.length === 0) {
    job.status = "error";
    broadcast(job, { type: "error", error: "All page audits failed." });
    return;
  }

  broadcast(job, { type: "aggregating", successful: successful.length });

  try {
    const origin = (() => {
      try { return new URL(successful[0].url).origin; } catch { return null; }
    })();
    const [siteReport, psi, security, reach, techHealth, aeo, geo, content, topical, credibility] = await Promise.all([
      aggregateSiteReport(successful, { signal: job.abortController.signal }).catch((e) => ({ error: e.message })),
      psiPromise,
      securityPromise,
      reachPromise,
      runTechHealth(successful, { signal: job.abortController.signal }).catch((e) => ({ ok: false, error: e.message })),
      origin ? runAeoForSite(successful, origin, { signal: job.abortController.signal }).catch((e) => ({ ok: false, error: e.message })) : Promise.resolve(null),
      runGeoForSite(successful, { signal: job.abortController.signal }).catch((e) => ({ ok: false, error: e.message })),
      runContentAuditForSite(successful, { signal: job.abortController.signal }).catch((e) => ({ ok: false, error: e.message })),
      buildTopicalMap(successful, { signal: job.abortController.signal }).catch((e) => ({ ok: false, error: e.message })),
      credibilityPromise,
    ]);
    const freshness = (() => {
      try { return runFreshnessAudit(successful, job.lastmodMap || {}); }
      catch (e) { return { ok: false, error: e.message }; }
    })();
    if (siteReport && !siteReport.error && typeof siteReport.site_scores?.trust === "number") {
      const credDrop = credibilityTrustDrop(credibility);
      if (credDrop > 0) {
        siteReport.site_scores.trust = Math.max(0, siteReport.site_scores.trust - credDrop);
        const s = siteReport.site_scores;
        s.overall = Math.round(s.seo * 0.30 + s.aeo * 0.25 + s.trust * 0.25 + s.geo * 0.20);
      }
    }

    job.siteReport = siteReport;
    job.psi = psi;
    job.security = security;
    job.reach = reach;
    job.techHealth = techHealth;
    job.aeo = aeo;
    job.geo = geo;
    job.content = content;
    job.topical = topical;
    job.freshness = freshness;
    job.credibility = credibility;
    job.status = "done";
    broadcast(job, {
      type: "done",
      siteReport,
      pageResults: successful,
      spaWarnings: job.spaWarnings,
      errors: job.errors,
      psi,
      security,
      reach,
      techHealth,
      aeo,
      geo,
      content,
      topical,
      freshness,
      credibility,
    });
  } catch (e) {
    console.error("[asogeo] aggregator failed:", e.message);
    job.status = "error";
    broadcast(job, { type: "error", error: `Aggregation failed: ${e.message}` });
  }
}

app.get("/api/audit-site/:jobId/stream", (req, res) => {
  const job = getJob(req.params.jobId);
  if (!job) return res.status(404).json({ error: "Job not found." });

  res.writeHead(200, {
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache, no-transform",
    Connection: "keep-alive",
    "X-Accel-Buffering": "no",
  });
  res.write(`: connected\n\n`);

  const send = (event) => {
    res.write(`data: ${JSON.stringify(event)}\n\n`);
  };

  send({ type: "snapshot", status: job.status, completed: job.completed, total: job.pages.length, pages: job.pages });

  if (job.status === "done") {
    send({
      type: "done",
      siteReport: job.siteReport,
      pageResults: Object.entries(job.results).map(([url, v]) => ({ url, report: v.report, digest: v.digest })),
      spaWarnings: job.spaWarnings,
      errors: job.errors,
      psi: job.psi,
      security: job.security,
      reach: job.reach,
      techHealth: job.techHealth,
      aeo: job.aeo,
      geo: job.geo,
      content: job.content,
      topical: job.topical,
      freshness: job.freshness,
      credibility: job.credibility,
    });
    res.end();
    return;
  }
  if (job.status === "cancelled" || job.status === "error") {
    send({ type: job.status });
    res.end();
    return;
  }

  job.subscribers.add(send);

  const heartbeat = setInterval(() => {
    res.write(`: heartbeat\n\n`);
  }, 20000);

  req.on("close", () => {
    clearInterval(heartbeat);
    job.subscribers.delete(send);
  });
});

app.post("/api/audit-site/:jobId/cancel", (req, res) => {
  const ok = cancelJob(req.params.jobId);
  if (!ok) return res.status(404).json({ error: "Job not found or already finished." });
  res.json({ ok: true });
});

// ---------------------------------------------------------------------------
// Serve the built frontend (production). In dev, Vite serves the UI on 5173
// and proxies /api here, so this block is only active when dist/ exists.
// ---------------------------------------------------------------------------
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const distDir = path.resolve(__dirname, "..", "dist");

if (fs.existsSync(distDir)) {
  app.use(express.static(distDir));
  // SPA fallback: any non-/api GET returns index.html so client routing works.
  app.get(/^(?!\/api).*/, (req, res) => {
    res.sendFile(path.join(distDir, "index.html"));
  });
  console.log(`[asogeo] Serving static frontend from ${distDir}`);
} else {
  console.log(`[asogeo] No dist/ found — API-only mode (run 'npm run build' for production).`);
}

app.listen(PORT, "0.0.0.0", () => {
  console.log(`[asogeo] API listening on http://0.0.0.0:${PORT} (model: ${MODEL})`);
});
