import { createCipheriv, createDecipheriv, randomBytes, timingSafeEqual } from "node:crypto";
import express from "express";

const router = express.Router();
const COOKIE = "pulse_github_session";
const STATE_COOKIE = "pulse_github_state";

function settings() {
  const appUrl = process.env.APP_BASE_URL;
  const clientId = process.env.GITHUB_APP_CLIENT_ID;
  const clientSecret = process.env.GITHUB_APP_CLIENT_SECRET;
  const rawKey = process.env.SESSION_ENCRYPTION_KEY;
  if (!appUrl || !clientId || !clientSecret || !/^[a-f\d]{64}$/i.test(rawKey || "")) return null;
  return { appUrl: new URL(appUrl).origin, clientId, clientSecret, key: Buffer.from(rawKey, "hex") };
}

function cookieOptions(req, maxAge) {
  return { httpOnly: true, sameSite: "lax", secure: req.secure || req.get("x-forwarded-proto") === "https", path: "/", maxAge };
}

function readCookie(req, name) {
  const cookies = (req.get("cookie") || "").split(";");
  const match = cookies.map((v) => v.trim()).find((v) => v.startsWith(`${name}=`));
  return match ? decodeURIComponent(match.slice(name.length + 1)) : null;
}

function seal(value, key) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(JSON.stringify(value)), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString("base64url");
}

function unseal(value, key) {
  try {
    const buf = Buffer.from(value, "base64url");
    const decipher = createDecipheriv("aes-256-gcm", key, buf.subarray(0, 12));
    decipher.setAuthTag(buf.subarray(12, 28));
    return JSON.parse(Buffer.concat([decipher.update(buf.subarray(28)), decipher.final()]).toString());
  } catch { return null; }
}

export function getGithubSession(req) {
  const cfg = settings();
  if (!cfg) return null;
  const value = readCookie(req, COOKIE);
  const result = value ? unseal(value, cfg.key) : null;
  return result?.expiresAt > Date.now() ? result : null;
}

function saveSession(req, res, value) {
  const cfg = settings();
  if (!cfg) throw new Error("GitHub App connection is not configured.");
  res.cookie(COOKIE, seal(value, cfg.key), cookieOptions(req, Math.max(0, value.expiresAt - Date.now())));
}

async function api(path, token) {
  const response = await fetch(`https://api.github.com${path}`, {
    headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28" },
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(`GitHub ${response.status}: ${data.message || "request failed"}`);
  return data;
}

router.get("/status", (req, res) => {
  const current = getGithubSession(req);
  const slug = process.env.GITHUB_APP_SLUG;
  res.json({ configured: !!settings(), connected: !!current, user: current ? { login: current.login, avatarUrl: current.avatarUrl } : null, linkedSite: current?.linkedSite || null, installUrl: slug && /^[a-z\d-]+$/.test(slug) ? `https://github.com/apps/${slug}/installations/new` : null });
});

router.get("/start", (req, res) => {
  const cfg = settings();
  if (!cfg) return res.status(503).json({ error: "GitHub App connection is not configured." });
  const state = randomBytes(24).toString("base64url");
  res.cookie(STATE_COOKIE, state, cookieOptions(req, 10 * 60 * 1000));
  const authorize = new URL("https://github.com/login/oauth/authorize");
  authorize.searchParams.set("client_id", cfg.clientId);
  authorize.searchParams.set("redirect_uri", `${cfg.appUrl}/api/github/callback`);
  authorize.searchParams.set("state", state);
  res.redirect(authorize.toString());
});

router.get("/callback", async (req, res) => {
  const cfg = settings();
  const expected = readCookie(req, STATE_COOKIE);
  res.clearCookie(STATE_COOKIE, { path: "/" });
  const received = typeof req.query.state === "string" ? req.query.state : "";
  if (!cfg || !expected || expected.length !== received.length || !timingSafeEqual(Buffer.from(expected), Buffer.from(received))) {
    return res.status(400).send("GitHub authorization state was invalid. Please start again from Pulse.");
  }
  if (typeof req.query.code !== "string") return res.status(400).send("GitHub did not provide an authorization code.");
  try {
    const response = await fetch("https://github.com/login/oauth/access_token", {
      method: "POST",
      headers: { Accept: "application/json", "Content-Type": "application/json" },
      body: JSON.stringify({ client_id: cfg.clientId, client_secret: cfg.clientSecret, code: req.query.code, redirect_uri: `${cfg.appUrl}/api/github/callback` }),
    });
    const tokens = await response.json();
    if (!response.ok || !tokens.access_token) throw new Error(tokens.error_description || "GitHub token exchange failed.");
    const user = await api("/user", tokens.access_token);
    const expiresAt = Date.now() + Math.min(Number(tokens.expires_in || 7 * 24 * 3600) * 1000, 7 * 24 * 3600 * 1000);
    saveSession(req, res, { token: tokens.access_token, login: user.login, avatarUrl: user.avatar_url, expiresAt });
    res.redirect(`${cfg.appUrl}/?github=connected`);
  } catch (e) {
    console.error("[pulse] GitHub OAuth callback:", e.message);
    res.status(502).send("GitHub connection failed. Please try again from Pulse.");
  }
});

router.post("/disconnect", (req, res) => {
  res.clearCookie(COOKIE, { path: "/" });
  res.json({ ok: true });
});

router.get("/installations", async (req, res) => {
  const current = getGithubSession(req);
  if (!current) return res.status(401).json({ error: "Connect GitHub first." });
  try {
    const data = await api("/user/installations?per_page=100", current.token);
    res.json({ installations: (data.installations || []).map((item) => ({ id: item.id, account: item.account?.login, permissions: item.permissions })) });
  } catch (e) { res.status(502).json({ error: e.message }); }
});

router.get("/installations/:id/repositories", async (req, res) => {
  const current = getGithubSession(req);
  if (!current) return res.status(401).json({ error: "Connect GitHub first." });
  if (!/^\d+$/.test(req.params.id)) return res.status(400).json({ error: "Invalid installation." });
  try {
    const data = await api(`/user/installations/${req.params.id}/repositories?per_page=100`, current.token);
    res.json({ repositories: (data.repositories || []).map((repo) => ({ fullName: repo.full_name, defaultBranch: repo.default_branch, private: repo.private })) });
  } catch (e) { res.status(502).json({ error: e.message }); }
});

router.post("/link", async (req, res) => {
  const current = getGithubSession(req);
  if (!current) return res.status(401).json({ error: "Connect GitHub first." });
  const { url, installationId, repository, pageFile } = req.body || {};
  let origin;
  try {
    const parsed = new URL(url);
    if (!["http:", "https:"].includes(parsed.protocol)) throw new Error();
    origin = parsed.origin;
  } catch { return res.status(400).json({ error: "Provide a valid site URL." }); }
  if (!/^\d+$/.test(String(installationId)) || typeof repository !== "string") return res.status(400).json({ error: "Select a repository." });
  if (typeof pageFile !== "string" || !/^[\w./()-]+\.(tsx|ts|jsx|js)$/.test(pageFile) || pageFile.includes("..")) return res.status(400).json({ error: "Provide a valid source file path." });
  try {
    const data = await api(`/user/installations/${installationId}/repositories?per_page=100`, current.token);
    const selected = (data.repositories || []).find((repo) => repo.full_name === repository);
    if (!selected) return res.status(403).json({ error: "That repository is not available to your GitHub App installation." });
    const linkedSite = { origin, repository: selected.full_name, branch: selected.default_branch, installationId: Number(installationId), pageFile };
    saveSession(req, res, { ...current, linkedSite });
    res.json({ ok: true, linkedSite });
  } catch (e) { res.status(502).json({ error: e.message }); }
});

export default router;
