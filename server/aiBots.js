const AI_BOTS = [
  { agent: "GPTBot", label: "GPTBot (OpenAI training)", purpose: "Trains GPT-4 and successors. Block if you don't want your content in training data." },
  { agent: "ChatGPT-User", label: "ChatGPT-User (ChatGPT browsing)", purpose: "Used when ChatGPT browses the web on a user's behalf. Allowing this gets you cited in answers." },
  { agent: "OAI-SearchBot", label: "OAI-SearchBot (ChatGPT search)", purpose: "Indexes pages for ChatGPT's search feature. Allow for visibility in ChatGPT search results." },
  { agent: "ClaudeBot", label: "ClaudeBot (Anthropic training)", purpose: "Trains Claude models. Block to opt out of training, allow if you want training inclusion." },
  { agent: "Claude-User", label: "Claude-User (Claude browsing)", purpose: "Used by claude.ai when fetching URLs for users. Allow for citation in Claude responses." },
  { agent: "Claude-SearchBot", label: "Claude-SearchBot", purpose: "Indexing for Claude's web search. Allow for visibility." },
  { agent: "anthropic-ai", label: "anthropic-ai (legacy)", purpose: "Older Anthropic crawler identifier. Some sites still target this." },
  { agent: "PerplexityBot", label: "PerplexityBot (training)", purpose: "Perplexity's training/indexing crawler." },
  { agent: "Perplexity-User", label: "Perplexity-User (live fetches)", purpose: "Used when Perplexity fetches a URL for a user's query. Allow to be cited." },
  { agent: "Google-Extended", label: "Google-Extended (Gemini training)", purpose: "Controls whether Google can use your content to train Gemini and Bard. Independent of Googlebot." },
  { agent: "CCBot", label: "CCBot (Common Crawl)", purpose: "Common Crawl powers many training datasets and AI tools indirectly." },
  { agent: "FacebookBot", label: "FacebookBot (Meta AI)", purpose: "Used by Meta for AI training and Facebook search." },
  { agent: "Applebot-Extended", label: "Applebot-Extended (Apple Intelligence)", purpose: "Controls Apple Intelligence training. Independent of Applebot used for Spotlight/Siri." },
];

function parseRules(robotsText) {
  const groups = [];
  let current = null;
  const lines = robotsText.split(/\r?\n/);
  for (const lineRaw of lines) {
    const line = lineRaw.replace(/#.*$/, "").trim();
    if (!line) continue;
    const [k, ...rest] = line.split(":");
    if (!rest.length) continue;
    const key = k.trim().toLowerCase();
    const value = rest.join(":").trim();
    if (key === "user-agent") {
      if (!current || current.rules.length > 0) {
        current = { agents: [value.toLowerCase()], rules: [] };
        groups.push(current);
      } else {
        current.agents.push(value.toLowerCase());
      }
    } else if (current && (key === "disallow" || key === "allow")) {
      current.rules.push({ type: key, value });
    }
  }
  return groups;
}

function findGroupFor(agent, groups) {
  const lower = agent.toLowerCase();
  for (const g of groups) {
    if (g.agents.includes(lower)) return g;
  }
  return groups.find((g) => g.agents.includes("*")) || null;
}

function evaluateAgent(agent, groups) {
  const group = findGroupFor(agent, groups);
  if (!group) return { status: "allowed", reason: "No matching robots.txt rule (allowed by default)", matchedAgent: null };

  let blocked = false;
  let blockingRule = null;
  for (const r of group.rules) {
    if (r.type === "disallow" && r.value === "") continue;
    if (r.type === "disallow" && r.value === "/") {
      blocked = true;
      blockingRule = "Disallow: /";
      break;
    }
    if (r.type === "disallow" && r.value) {
      blocked = true;
      blockingRule = `Disallow: ${r.value}`;
      break;
    }
  }
  const matchedAgent = group.agents.includes(agent.toLowerCase())
    ? agent
    : group.agents.includes("*")
      ? "*"
      : group.agents[0];

  return {
    status: blocked ? "blocked" : "allowed",
    reason: blocked ? blockingRule : "Allowed",
    matchedAgent,
  };
}

export async function checkAiBots(origin) {
  let robotsText = "";
  let robotsFound = false;
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 10000);
    const res = await fetch(`${origin}/robots.txt`, {
      signal: ctrl.signal,
      headers: { "User-Agent": "Mozilla/5.0 (compatible; ASOGEO-Bots/1.0)" },
    });
    clearTimeout(t);
    if (res.ok) {
      robotsText = await res.text();
      robotsFound = true;
    }
  } catch {
    /* ignore — treat as no robots.txt */
  }

  const groups = robotsText ? parseRules(robotsText) : [];
  const checks = AI_BOTS.map((b) => {
    const ev = evaluateAgent(b.agent, groups);
    return {
      agent: b.agent,
      label: b.label,
      purpose: b.purpose,
      status: ev.status,
      reason: ev.reason,
      matchedAgent: ev.matchedAgent,
    };
  });

  const blocked = checks.filter((c) => c.status === "blocked");
  const allowed = checks.filter((c) => c.status === "allowed");

  return {
    ok: true,
    robotsFound,
    totalChecked: checks.length,
    allowedCount: allowed.length,
    blockedCount: blocked.length,
    checks,
  };
}
