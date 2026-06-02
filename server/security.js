import tls from "node:tls";
import * as cheerio from "cheerio";

const TLS_TIMEOUT_MS = 8000;
const FETCH_TIMEOUT_MS = 15000;

function inspectTlsCert(hostname, port = 443) {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (value) => {
      if (settled) return;
      settled = true;
      try { socket.destroy(); } catch { /* ignore */ }
      resolve(value);
    };

    const socket = tls.connect(
      {
        host: hostname,
        port,
        servername: hostname,
        rejectUnauthorized: false,
        timeout: TLS_TIMEOUT_MS,
      },
      () => {
        try {
          const cert = socket.getPeerCertificate(true);
          const proto = socket.getProtocol();
          const authorized = socket.authorized;
          const authError = socket.authorizationError ? String(socket.authorizationError) : null;

          if (!cert || Object.keys(cert).length === 0) {
            finish({ ok: false, error: "No certificate returned." });
            return;
          }

          const validTo = cert.valid_to ? new Date(cert.valid_to) : null;
          const validFrom = cert.valid_from ? new Date(cert.valid_from) : null;
          const now = new Date();
          const daysToExpiry = validTo ? Math.floor((validTo - now) / 86400000) : null;

          finish({
            ok: true,
            subject: cert.subject?.CN || null,
            issuer: cert.issuer?.O || cert.issuer?.CN || null,
            validFrom: validFrom ? validFrom.toISOString() : null,
            validTo: validTo ? validTo.toISOString() : null,
            daysToExpiry,
            tlsProtocol: proto,
            authorized,
            authError,
            subjectAltNames: cert.subjectaltname || null,
          });
        } catch (e) {
          finish({ ok: false, error: e.message });
        }
      },
    );

    socket.on("error", (e) => finish({ ok: false, error: e.message }));
    socket.on("timeout", () => finish({ ok: false, error: "TLS connection timed out" }));
  });
}

async function fetchHead(url) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), FETCH_TIMEOUT_MS);
  try {
    let res = await fetch(url, {
      method: "HEAD",
      signal: ctrl.signal,
      redirect: "follow",
      headers: { "User-Agent": "Mozilla/5.0 (compatible; ASOGEO-Security/1.0)" },
    });
    if (res.status === 405 || res.status === 501) {
      res = await fetch(url, {
        method: "GET",
        signal: ctrl.signal,
        redirect: "follow",
        headers: { "User-Agent": "Mozilla/5.0 (compatible; ASOGEO-Security/1.0)" },
      });
    }
    return res;
  } finally {
    clearTimeout(t);
  }
}

function analyzeHeaders(headers) {
  const get = (k) => headers.get(k) || null;
  const out = {};

  const hsts = get("strict-transport-security");
  out.hsts = {
    present: !!hsts,
    value: hsts,
    maxAge: hsts ? parseInt((hsts.match(/max-age=(\d+)/i) || [])[1] || "0", 10) : 0,
    includeSubDomains: hsts ? /includeSubDomains/i.test(hsts) : false,
    preload: hsts ? /preload/i.test(hsts) : false,
  };

  const csp = get("content-security-policy");
  out.csp = {
    present: !!csp,
    value: csp ? csp.slice(0, 300) : null,
    hasUnsafeInline: csp ? /'unsafe-inline'/.test(csp) : false,
    hasUnsafeEval: csp ? /'unsafe-eval'/.test(csp) : false,
  };

  const xfo = get("x-frame-options");
  out.xFrameOptions = { present: !!xfo, value: xfo };

  const xcto = get("x-content-type-options");
  out.xContentTypeOptions = {
    present: !!xcto,
    value: xcto,
    isNosniff: xcto ? /nosniff/i.test(xcto) : false,
  };

  const ref = get("referrer-policy");
  out.referrerPolicy = { present: !!ref, value: ref };

  const perm = get("permissions-policy");
  out.permissionsPolicy = { present: !!perm, value: perm ? perm.slice(0, 200) : null };

  const server = get("server");
  out.server = server;

  const xpb = get("x-powered-by");
  out.xPoweredBy = xpb;

  return out;
}

function analyzeCookies(headers) {
  const setCookieRaw = headers.getSetCookie ? headers.getSetCookie() : [];
  const setCookie = Array.isArray(setCookieRaw) ? setCookieRaw : [];
  const cookies = setCookie.map((c) => {
    const parts = c.split(";").map((p) => p.trim());
    const [nv] = parts;
    const name = (nv.split("=")[0] || "").trim();
    return {
      name,
      secure: parts.some((p) => /^secure$/i.test(p)),
      httpOnly: parts.some((p) => /^httponly$/i.test(p)),
      sameSite: (parts.find((p) => /^samesite=/i.test(p)) || "").split("=")[1] || null,
    };
  });
  return {
    total: cookies.length,
    insecure: cookies.filter((c) => !c.secure).map((c) => c.name),
    notHttpOnly: cookies.filter((c) => !c.httpOnly).map((c) => c.name),
    missingSameSite: cookies.filter((c) => !c.sameSite).map((c) => c.name),
  };
}

async function scanMixedContent(url) {
  if (!url.startsWith("https://")) return { applicable: false };
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      signal: ctrl.signal,
      redirect: "follow",
      headers: { "User-Agent": "Mozilla/5.0 (compatible; ASOGEO-Security/1.0)" },
    });
    if (!res.ok) return { applicable: true, ok: false, error: `fetch ${res.status}` };
    const html = await res.text();
    const $ = cheerio.load(html);
    const insecure = [];
    const attrTargets = [
      ["script", "src"], ["link", "href"], ["img", "src"], ["iframe", "src"],
      ["audio", "src"], ["video", "src"], ["source", "src"], ["form", "action"],
    ];
    for (const [tag, attr] of attrTargets) {
      $(`${tag}[${attr}^="http://"]`).each((_, el) => {
        const v = $(el).attr(attr);
        if (v && insecure.length < 25) insecure.push({ tag, attr, url: v });
      });
    }
    return {
      applicable: true,
      ok: true,
      count: insecure.length,
      samples: insecure.slice(0, 8),
    };
  } catch (e) {
    return { applicable: true, ok: false, error: e.message };
  } finally {
    clearTimeout(t);
  }
}

export async function fetchSecurityProfile(url) {
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return { ok: false, error: "Invalid URL" };
  }
  const isHttps = parsed.protocol === "https:";

  const [certResult, headResult, mixedResult] = await Promise.all([
    isHttps ? inspectTlsCert(parsed.hostname, parsed.port ? Number(parsed.port) : 443) : Promise.resolve({ ok: false, error: "Site is not HTTPS." }),
    fetchHead(url).then((r) => ({ ok: true, headers: r.headers, status: r.status, finalUrl: r.url })).catch((e) => ({ ok: false, error: e.message })),
    scanMixedContent(url),
  ]);

  const headers = headResult.ok ? analyzeHeaders(headResult.headers) : null;
  const cookies = headResult.ok ? analyzeCookies(headResult.headers) : null;

  const findings = deriveFindings({ isHttps, cert: certResult, headers, cookies, mixed: mixedResult });
  const score = computeSecurityScore({ cert: certResult, headers, cookies, mixed: mixedResult, isHttps });

  return {
    ok: true,
    url,
    isHttps,
    cert: certResult,
    headers,
    cookies,
    mixedContent: mixedResult,
    findings,
    score,
  };
}

function deriveFindings({ isHttps, cert, headers, cookies, mixed }) {
  const out = [];

  if (!isHttps) {
    out.push({
      severity: "critical",
      title: "Site is not served over HTTPS",
      detail: "All modern browsers warn users on plain HTTP. Google uses HTTPS as a ranking signal.",
      fix: "Issue a free certificate via Let's Encrypt or your host's automatic HTTPS feature, then 301-redirect HTTP → HTTPS.",
    });
  }

  if (cert?.ok) {
    if (cert.daysToExpiry != null && cert.daysToExpiry < 0) {
      out.push({
        severity: "critical",
        title: "SSL certificate has expired",
        detail: `Certificate expired ${Math.abs(cert.daysToExpiry)} day${Math.abs(cert.daysToExpiry) === 1 ? "" : "s"} ago. Browsers will block access.`,
        fix: "Renew the certificate immediately. If you use Let's Encrypt with certbot, run `certbot renew`.",
      });
    } else if (cert.daysToExpiry != null && cert.daysToExpiry < 14) {
      out.push({
        severity: "high",
        title: `SSL certificate expires in ${cert.daysToExpiry} days`,
        detail: "Cert will stop working soon. Most users won't be able to reach the site once it expires.",
        fix: "Set up auto-renewal (Let's Encrypt with certbot --auto, Cloudflare automatic SSL, or your host's panel).",
      });
    } else if (cert.daysToExpiry != null && cert.daysToExpiry < 30) {
      out.push({
        severity: "medium",
        title: `SSL certificate expires in ${cert.daysToExpiry} days`,
        detail: "Renewal window approaching.",
        fix: "Confirm auto-renewal is enabled or schedule a manual renewal.",
      });
    }
    if (cert.authorized === false) {
      out.push({
        severity: "critical",
        title: "SSL certificate is not trusted",
        detail: cert.authError || "Certificate failed standard validation.",
        fix: "Replace with a certificate from a recognized CA (Let's Encrypt, DigiCert, etc.). Self-signed certs trigger browser warnings.",
      });
    }
    if (cert.tlsProtocol && /TLSv1$|TLSv1\.1/i.test(cert.tlsProtocol)) {
      out.push({
        severity: "high",
        title: `Outdated TLS protocol: ${cert.tlsProtocol}`,
        detail: "TLS 1.0 and 1.1 are deprecated and disabled in modern browsers.",
        fix: "Configure your server to require TLS 1.2 or 1.3 only.",
      });
    }
  }

  if (headers) {
    if (!headers.hsts.present) {
      out.push({
        severity: "medium",
        title: "Missing HSTS header",
        detail: "Without HSTS, a man-in-the-middle could downgrade users to HTTP on their first visit.",
        fix: "Add this header: `Strict-Transport-Security: max-age=31536000; includeSubDomains`. Once stable, consider adding `preload` and submitting to https://hstspreload.org.",
      });
    } else if (headers.hsts.maxAge < 15768000) {
      out.push({
        severity: "low",
        title: "HSTS max-age is short",
        detail: `Current max-age is ${headers.hsts.maxAge}s (~${Math.round(headers.hsts.maxAge / 86400)} days). HSTS preload requires at least 1 year.`,
        fix: "Raise max-age to 31536000 (1 year) once you've verified HTTPS works site-wide.",
      });
    }

    if (!headers.csp.present) {
      out.push({
        severity: "medium",
        title: "No Content-Security-Policy header",
        detail: "CSP is the primary defense against XSS. Without it, any injected script runs.",
        fix: "Start with a report-only CSP, observe violations, then enforce. Minimum starting point: `default-src 'self'; img-src 'self' data: https:; script-src 'self'`.",
      });
    } else if (headers.csp.hasUnsafeInline || headers.csp.hasUnsafeEval) {
      out.push({
        severity: "low",
        title: "CSP allows 'unsafe-inline' or 'unsafe-eval'",
        detail: "These directives weaken CSP significantly — XSS protections are minimal.",
        fix: "Migrate inline scripts to external files with nonces or hashes, then remove 'unsafe-inline'.",
      });
    }

    if (!headers.xFrameOptions.present) {
      out.push({
        severity: "low",
        title: "Missing X-Frame-Options header",
        detail: "Without it, your site can be embedded in another site's iframe — enabling clickjacking attacks.",
        fix: "Add `X-Frame-Options: SAMEORIGIN` (or use the CSP `frame-ancestors` directive for finer control).",
      });
    }

    if (!headers.xContentTypeOptions.isNosniff) {
      out.push({
        severity: "low",
        title: "Missing X-Content-Type-Options: nosniff",
        detail: "Browsers may guess content types, which can be exploited to execute non-script files as scripts.",
        fix: "Add header `X-Content-Type-Options: nosniff` to every response.",
      });
    }

    if (!headers.referrerPolicy.present) {
      out.push({
        severity: "low",
        title: "Missing Referrer-Policy header",
        detail: "Sensitive URLs may leak to third-party sites via the Referer header.",
        fix: "Add `Referrer-Policy: strict-origin-when-cross-origin` for a sensible default.",
      });
    }

    if (headers.xPoweredBy) {
      out.push({
        severity: "low",
        title: `X-Powered-By header exposes server tech: ${headers.xPoweredBy}`,
        detail: "Revealing your stack helps attackers target known vulnerabilities.",
        fix: "Remove the `X-Powered-By` header from your reverse proxy / framework config.",
      });
    }
  }

  if (cookies && cookies.total > 0) {
    if (cookies.insecure.length > 0) {
      out.push({
        severity: "medium",
        title: `${cookies.insecure.length} cookie${cookies.insecure.length === 1 ? "" : "s"} missing Secure flag`,
        detail: `Cookies without Secure can be sent over HTTP: ${cookies.insecure.slice(0, 4).join(", ")}${cookies.insecure.length > 4 ? "..." : ""}`,
        fix: "Add the `Secure` attribute to all cookies set over HTTPS.",
      });
    }
    if (cookies.notHttpOnly.length > 0) {
      out.push({
        severity: "low",
        title: `${cookies.notHttpOnly.length} cookie${cookies.notHttpOnly.length === 1 ? "" : "s"} accessible to JavaScript`,
        detail: `Cookies without HttpOnly can be read by injected scripts (XSS): ${cookies.notHttpOnly.slice(0, 4).join(", ")}${cookies.notHttpOnly.length > 4 ? "..." : ""}`,
        fix: "Add the `HttpOnly` attribute to session and auth cookies that don't need JavaScript access.",
      });
    }
    if (cookies.missingSameSite.length > 0) {
      out.push({
        severity: "low",
        title: `${cookies.missingSameSite.length} cookie${cookies.missingSameSite.length === 1 ? "" : "s"} missing SameSite attribute`,
        detail: "Without SameSite, cookies travel with cross-site requests — a CSRF vector.",
        fix: "Add `SameSite=Lax` (or `Strict` for stricter requirements) to cookies.",
      });
    }
  }

  if (mixed?.ok && mixed.count > 0) {
    out.push({
      severity: "high",
      title: `${mixed.count} insecure (HTTP) resource${mixed.count === 1 ? "" : "s"} loaded on HTTPS page`,
      detail: `Mixed content gets blocked by modern browsers. Examples: ${mixed.samples.slice(0, 3).map((s) => s.url).join(", ")}`,
      fix: "Update every `http://` URL in `<script>`, `<link>`, `<img>` etc. to `https://`. If the source doesn't offer HTTPS, host the asset yourself.",
    });
  }

  return out;
}

function computeSecurityScore({ cert, headers, cookies, mixed, isHttps }) {
  let score = 100;
  if (!isHttps) score -= 60;
  if (cert?.ok === false && isHttps) score -= 30;
  if (cert?.daysToExpiry != null && cert.daysToExpiry < 0) score -= 30;
  else if (cert?.daysToExpiry != null && cert.daysToExpiry < 14) score -= 10;
  if (cert?.authorized === false) score -= 20;
  if (cert?.tlsProtocol && /TLSv1$|TLSv1\.1/i.test(cert.tlsProtocol)) score -= 10;

  if (headers) {
    if (!headers.hsts.present) score -= 6;
    if (!headers.csp.present) score -= 6;
    else if (headers.csp.hasUnsafeInline || headers.csp.hasUnsafeEval) score -= 2;
    if (!headers.xFrameOptions.present) score -= 3;
    if (!headers.xContentTypeOptions.isNosniff) score -= 2;
    if (!headers.referrerPolicy.present) score -= 2;
    if (headers.xPoweredBy) score -= 2;
  }

  if (cookies) {
    if (cookies.insecure.length > 0) score -= Math.min(6, cookies.insecure.length * 2);
    if (cookies.notHttpOnly.length > 0) score -= Math.min(4, cookies.notHttpOnly.length);
    if (cookies.missingSameSite.length > 0) score -= Math.min(3, cookies.missingSameSite.length);
  }

  if (mixed?.ok && mixed.count > 0) score -= Math.min(20, mixed.count * 4);

  return Math.max(0, Math.min(100, score));
}

export function securityFindingsAsTrustIssues(profile) {
  if (!profile || !profile.ok) return [];
  return (profile.findings || [])
    .filter((f) => f.severity === "critical" || f.severity === "high")
    .map((f) => ({
      type: "Trust",
      severity: f.severity,
      title: f.title,
      problem: f.detail,
      fix: f.fix,
      code_example: "",
    }));
}
