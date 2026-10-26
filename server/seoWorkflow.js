import { randomBytes, timingSafeEqual } from "node:crypto";
import { Type } from "@google/genai";
import { fetchSiteDigest } from "./siteFetcher.js";
import { generateWithRetry } from "./audit.js";

const PROPOSAL_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    title: { type: Type.STRING },
    description: { type: Type.STRING },
    reason: { type: Type.STRING },
  },
  required: ["title", "description", "reason"],
};

function config() {
  const origin = process.env.SEO_SITE_ORIGIN || "https://crygo-kk49.vercel.app";
  const repo = process.env.SEO_GITHUB_REPO || "Karthik7797/crygo";
  const file = process.env.SEO_GITHUB_PAGE_FILE || "src/app/page.tsx";
  const branch = process.env.SEO_GITHUB_BASE_BRANCH || "main";
  if (!origin || !repo || !/^[\w.-]+\/[\w.-]+$/.test(repo) || !/^[\w./()-]+\.(tsx|ts|jsx|js)$/.test(file)) {
    throw new Error("SEO GitHub site is not configured.");
  }
  return { origin: new URL(origin).origin, repo, file, branch };
}

function assertSite(url, cfg) {
  const parsed = new URL(url);
  if (parsed.origin !== cfg.origin || parsed.pathname !== "/") {
    throw new Error("This first SEO workflow is configured for the connected site's homepage.");
  }
}

function assertCopy(title, description) {
  if (typeof title !== "string" || title.trim().length < 15 || title.length > 90) throw new Error("Title must be 15–90 characters.");
  if (typeof description !== "string" || description.trim().length < 50 || description.length > 200) throw new Error("Description must be 50–200 characters.");
}

export function updateMetadata(source, title, description) {
  if (!/export const metadata\s*:\s*Metadata\s*=\s*\{/.test(source)) {
    throw new Error("Next.js page metadata block not found. No change was made.");
  }
  const start = source.indexOf("export const metadata");
  const end = source.indexOf("};", start);
  if (end < 0) throw new Error("Could not locate the end of the metadata block.");
  let block = source.slice(start, end + 2);
  if (!/\btitle\s*:/.test(block)) throw new Error("Metadata title field not found.");
  block = block.replace(/\btitle\s*:\s*(?:"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')\s*,?/, `title: ${JSON.stringify(title)},`);
  if (/\bdescription\s*:/.test(block)) {
    block = block.replace(/\bdescription\s*:\s*(?:"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')\s*,?/, `description: ${JSON.stringify(description)},`);
  } else {
    block = block.replace(/};$/, `  description: ${JSON.stringify(description)},\n};`);
  }
  return source.slice(0, start) + block + source.slice(end + 2);
}

async function github(path, { method = "GET", body } = {}) {
  const token = process.env.SEO_GITHUB_TOKEN;
  if (!token && method !== "GET") throw new Error("SEO_GITHUB_TOKEN is not configured on the server.");
  const response = await fetch(`https://api.github.com${path}`, {
    method,
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      "Content-Type": "application/json",
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(`GitHub ${response.status}: ${data.message || "request failed"}`);
  return data;
}

async function getFile(cfg) {
  const data = await github(`/repos/${cfg.repo}/contents/${cfg.file}?ref=${encodeURIComponent(cfg.branch)}`);
  if (data.type !== "file" || data.encoding !== "base64") throw new Error("GitHub did not return a source file.");
  return { sha: data.sha, source: Buffer.from(data.content.replace(/\s/g, ""), "base64").toString("utf8") };
}

export async function prepareSeoWork(url) {
  const cfg = config();
  assertSite(url, cfg);
  const [digest, file] = await Promise.all([fetchSiteDigest(url), getFile(cfg)]);
  const result = await generateWithRetry({
    model: process.env.GEMINI_MODEL || "gemini-2.5-flash",
    contents: JSON.stringify({ url, title: digest.title, description: digest.meta.description, headings: digest.headings.samples, bodyExcerpt: digest.bodyExcerpt }),
    config: {
      systemInstruction: "Write an accurate homepage SEO title and meta description using only the supplied page evidence. Do not claim capabilities not shown. Return a short reason. No keyword stuffing.",
      responseMimeType: "application/json",
      responseSchema: PROPOSAL_SCHEMA,
      temperature: 0.2,
    },
  }, { label: "seo-proposal" });
  const proposal = JSON.parse(result.text);
  assertCopy(proposal.title, proposal.description);
  const updated = updateMetadata(file.source, proposal.title, proposal.description);
  if (updated === file.source) throw new Error("The proposed metadata already matches the repository.");
  return { url, repo: cfg.repo, file: cfg.file, baseBranch: cfg.branch, fileSha: file.sha, currentTitle: digest.title, currentDescription: digest.meta.description, ...proposal };
}

export function seoCapability(url) {
  try {
    const cfg = config();
    assertSite(url, cfg);
    return { available: true, canCreatePr: !!(process.env.SEO_GITHUB_TOKEN && process.env.SEO_WORKFLOW_KEY), provider: "github", repo: cfg.repo };
  } catch {
    return { available: false };
  }
}

export async function verifySeoWork(proposal) {
  const cfg = config();
  assertSite(proposal.url, cfg);
  assertCopy(proposal.title, proposal.description);
  const digest = await fetchSiteDigest(proposal.url);
  return {
    verified: digest.title === proposal.title && digest.meta.description === proposal.description,
    liveTitle: digest.title,
    liveDescription: digest.meta.description,
  };
}

export async function createSeoPullRequest(proposal, accessKey) {
  const expected = process.env.SEO_WORKFLOW_KEY;
  if (!expected || typeof accessKey !== "string" || accessKey.length !== expected.length ||
      !timingSafeEqual(Buffer.from(accessKey), Buffer.from(expected))) {
    throw new Error("SEO workflow access key is missing or invalid.");
  }
  const cfg = config();
  assertSite(proposal.url, cfg);
  assertCopy(proposal.title, proposal.description);
  if (proposal.repo !== cfg.repo || proposal.file !== cfg.file || proposal.baseBranch !== cfg.branch) {
    throw new Error("Proposal does not match the connected site.");
  }
  const file = await getFile(cfg);
  if (proposal.fileSha !== file.sha) throw new Error("The repository file changed. Prepare a new proposal.");
  const updated = updateMetadata(file.source, proposal.title, proposal.description);
  if (updated === file.source) throw new Error("There is no metadata change to propose.");
  const ref = await github(`/repos/${cfg.repo}/git/ref/heads/${encodeURIComponent(cfg.branch)}`);
  const branch = `pulse/seo-homepage-${randomBytes(4).toString("hex")}`;
  await github(`/repos/${cfg.repo}/git/refs`, { method: "POST", body: { ref: `refs/heads/${branch}`, sha: ref.object.sha } });
  await github(`/repos/${cfg.repo}/contents/${cfg.file}`, {
    method: "PUT",
    body: { message: "Improve homepage SEO metadata", content: Buffer.from(updated).toString("base64"), sha: file.sha, branch },
  });
  const pr = await github(`/repos/${cfg.repo}/pulls`, {
    method: "POST",
    body: {
      title: "Improve homepage SEO metadata",
      head: branch,
      base: cfg.branch,
      draft: true,
      body: `Pulse proposed a homepage title and description based on the audited page.\n\nReason: ${String(proposal.reason || "Metadata improvement").slice(0, 500)}\n\nReview the wording before merging. After deployment, re-audit the live URL to verify the result.`,
    },
  });
  return { url: pr.html_url, number: pr.number, branch };
}
