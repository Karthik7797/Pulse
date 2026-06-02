# ASOGEO → Okara-style product: architecture & phased roadmap

> **TL;DR.** ASOGEO today is a one-shot, read-only **audit engine**. Okara.ai is a
> 24/7 **multi-agent SaaS** with accounts, persistence, scheduling, and write-access to
> external platforms. About **30%** of Okara overlaps with what you already have (the
> SEO/GEO/AEO analysis brain — and it's genuinely strong); the other **70%** is product
> infrastructure that does not exist yet. This doc maps the gap and gives a phased plan
> so you can stop at any phase and still have shipped something coherent.

---

## 1. Where ASOGEO is today (honest inventory)

**What exists and is reusable:**

- A modular **audit engine** — each concern is its own module with a consistent
  `runX(url)` shape: `audit.js`, `seoChecks.js`, `geoAudit.js`, `aeoAudit.js`,
  `contentAudit.js`, `credibilityAudit.js`, `reachAudit.js`, `security.js`,
  `techHealth.js`, `topicalMap.js`, `freshness.js`, `psi.js`.
- A **crawler** (`crawler.js`) + **site-level aggregation** (`aggregator.js`).
- A **streaming job runner** (`jobs.js` + SSE in `index.js`) with a **concurrency pool**
  (`concurrency.js`) and per-page progress events.
- **Structured LLM output** via Gemini `responseSchema` — JSON is guaranteed valid.
- A React tabbed UI that already renders SEO / GEO / AEO / External / Content / Trust.

**What this means architecturally:**
The "produce a structured analysis with an LLM, fan out across many pages, stream
progress" pattern is *exactly* the pattern an agent platform needs. The audit modules
are effectively **read-only agents** already. The missing pieces are everything that
turns a tool into a product.

**What does NOT exist (the 70%):**

| Missing capability | Why Okara needs it |
|---|---|
| User accounts / auth | Per-user data, free vs paid tiers |
| Persistent database | Jobs/results today live in an in-memory `Map` with a 1-hr TTL |
| Scheduling / recurring jobs | Okara runs agents "24/7", daily + weekly |
| A "project / workspace" model | One user → one site → many agent runs over time |
| Draft + review-queue model | Okara's whole pitch: "agents draft, you approve" |
| External platform integrations | Reddit, X, LinkedIn, HN, GSC, GA4 |
| Billing | The $99/mo business model |
| Brand-voice profile | Agents write "in your voice" |

---

## 2. Feature-by-feature mapping (Okara → ASOGEO)

| Okara agent / feature | ASOGEO today | Gap / what's needed | Lift |
|---|---|---|---|
| **SEO Agent** (keyword gaps, blog drafts) | `seoChecks.js`, `topicalMap.js` audit SEO | Add keyword-gap finder + content-draft generator | **S–M** |
| **GEO Agent** (cited in ChatGPT / AI Overviews) | `geoAudit.js`, `aeoAudit.js` already audit GEO/AEO readiness | You *audit*; Okara *acts*. Turn findings → drafted fixes | **M** |
| **Writer Agent** (long-form content) | none, but trivial given the Gemini plumbing | One schema + one prompt + a UI panel | **S** |
| **Coding Agent** (auto technical-SEO fixes) | you generate *paste-ready* fixes | To *apply*, need site write-access (CMS API / GitHub PRs) | **L** |
| **Reddit / X / LinkedIn / HN agents** | none | Each = platform API + OAuth + draft store + review queue | **L each** |
| **UGC Video agent** | none | Video-gen pipeline — entirely separate | **XL** |
| **GSC + GA4 integrations** | none | Google OAuth + data sync + storage | **L** |
| **24/7 orchestration (daily/weekly)** | request/response only | Scheduler + queue + DB-backed jobs | **L** |
| **Accounts / tiers / $99 billing** | none | Auth + DB + Stripe | **L** |
| **"Review & approve" workflow** | none | Draft model + queue UI + approve/reject/edit | **M** |

Legend: **S** ≈ days, **M** ≈ 1–2 weeks, **L** ≈ several weeks, **XL** ≈ its own project.

---

## 3. The key architectural shift

Today's flow is **stateless and synchronous-ish**:

```
URL ──▶ /api/audit ──▶ run all audits in parallel ──▶ JSON back ──▶ render ──▶ forget
```

An Okara-style flow is **stateful and continuous**:

```
User ─▶ Account ─▶ Project(site) ─┬─▶ scheduled agent runs ─▶ Drafts ─▶ Review queue ─▶ Approve
                                  ├─▶ GSC/GA4 data sync ────────────────┘
                                  └─▶ persisted history / trends over time
```

So the real work is introducing **four primitives** ASOGEO lacks:

1. **Identity** — `User`
2. **Workspace** — `Project` (a site a user owns) + `BrandProfile` (voice/niche)
3. **Persistence** — a database replacing the in-memory `Map`
4. **Scheduler** — recurring jobs that produce **Drafts** into a **review queue**

Everything else (the agents) you mostly already have or can clone from the audit pattern.

---

## 4. Proposed target architecture

```
┌─────────────────────────────────────────────────────────────┐
│  React app  (existing UI + new: Auth, Dashboard, Review Queue) │
└───────────────┬─────────────────────────────────────────────┘
                │ REST + SSE
┌───────────────▼─────────────────────────────────────────────┐
│  Express API (existing) + new routers:                        │
│   /auth   /projects   /agents   /drafts   /integrations       │
├───────────────────────────────────────────────────────────────┤
│  Agent layer  (existing audit modules, reframed as agents)     │
│   read-only: seo, geo, aeo, content, credibility, security…    │
│   generative (new): writer, keyword-gap, reddit-draft, x-draft │
├───────────────────────────────────────────────────────────────┤
│  Scheduler / queue  (NEW)  — node-cron or BullMQ               │
│      emits jobs ─▶ runs agents ─▶ writes Drafts                │
├───────────────────────────────────────────────────────────────┤
│  Persistence  (NEW)  — SQLite/Postgres via Prisma             │
│      User · Project · BrandProfile · AgentRun · Draft · Token  │
├───────────────────────────────────────────────────────────────┤
│  Integrations (NEW, incremental)                              │
│      Google OAuth → GSC + GA4   ·   Reddit/X/LinkedIn read     │
└───────────────────────────────────────────────────────────────┘
```

Suggested data model (minimal):

```
User(id, email, passwordHash, tier)
Project(id, userId, url, niche)
BrandProfile(id, projectId, voiceSummary, audience, doNotSay[])   # built by "Growth Agent"
AgentRun(id, projectId, agentType, status, startedAt, finishedAt, resultJson)
Draft(id, projectId, agentType, channel, title, body, status[pending|approved|rejected], createdAt)
OAuthToken(id, userId, provider, accessToken, refreshToken, scope, expiresAt)
```

---

## 5. Phased roadmap (stop anywhere and still ship)

### Phase 0 — Foundation (no new product surface, enables everything)
- Add a database (start with **SQLite + Prisma**; trivially upgrades to Postgres).
- Move job state out of the in-memory `Map` into the DB (`AgentRun`).
- Add **auth** (email+password or magic link) and a `User`/`Project` model.
- Persist audit history per project (you can already produce the reports — just keep them).
- **Outcome:** logged-in users, saved projects, audit history. Still a tool, but now a *product shell*.

### Phase 1 — The content brain (highest ROI, lowest integration risk)
*This is the "Extend the audit brain" path and overlaps Okara's strongest, least-spammy agents.*
- **Writer Agent**: new module `writerAgent.js` (Gemini + schema), drafts long-form in brand voice.
- **SEO Agent v2**: extend `topicalMap.js`/`seoChecks.js` into a **keyword-gap finder** that proposes blog topics.
- **GEO/AEO action mode**: turn existing `geoAudit.js`/`aeoAudit.js` *findings* into *drafted fixes* (FAQ blocks, schema, citation-friendly rewrites).
- **BrandProfile / "Growth Agent"**: one crawl that summarizes niche + voice, stored on the Project, fed into every generative agent.
- **Outcome:** a real "AI SEO/content assistant." Defensible because it builds on your existing GEO/AEO edge. **No social OAuth needed.**

### Phase 2 — The agent + review layer (makes it feel like Okara)
- **Draft model + Review Queue UI**: every generative agent writes `Draft`s; user approves/edits/rejects. This is Okara's signature "human-in-the-loop."
- **Scheduler**: `node-cron` (single box) or **BullMQ + Redis** (scalable) to run agents on a daily/weekly cadence per project.
- **Dashboard**: "your agents did X drafts this week," trends from saved audit history.
- **Outcome:** the "AI CMO dashboard" feel — agents working on a schedule, you reviewing. Still no external posting.

### Phase 3 — Data integrations (sharpen recommendations)
- **Google OAuth → GSC + GA4** read-only sync. Feed real query/traffic data into the SEO + GEO agents (this is what Okara does to refine recs).
- **Read-only social monitors**: Reddit/HN search APIs to *find* relevant threads → Reddit/HN **draft** agents (draft only, never auto-post — matches Okara).
- **Outcome:** recommendations grounded in real performance data; the Reddit/HN "find a moment, draft a reply" agents.

### Phase 4 — Distribution agents + billing (full SaaS)
- **X / LinkedIn draft agents** (+ optional OAuth to post *after approval*).
- **Coding Agent that applies fixes** via GitHub PR or CMS API (big trust/security surface — gate carefully).
- **Stripe billing**, free vs $99 tiers, usage limits.
- *(Skip/punt: UGC Video, Influencer Marketplace, Link Broker — each is its own product.)*
- **Outcome:** a genuine Okara competitor in the SEO/GEO/content + light-social niche.

---

## 5b. What the real Okara UI confirms (from a screenshot of the live product)

A screenshot of the actual "AI CMO Terminal" sharpens the plan. It's a **4-column dashboard**
for a single project (`thestudentid.com`, "Running Daily", user has "5 Credits"):

1. **Company column = the BrandProfile, made concrete.** A brand-voice text box, plus the
   line *"Checks your last 10 public posts weekly to match your writing style"* (the voice
   learner). Below it, a **Documents** list of *generated, persisted* artifacts:
   `llms.txt`, Product Information, Competitor Analysis, **Brand Voice**, **Marketing
   Strategy**, Articles — and a **Competitors** list (IDP Education, Beyond The States).
2. **Analytics column** = SEO / Links / Technical / **GEO** tabs + **Connect Google
   Analytics & Search Console** (greyed until paid). AI-mentions / competitor-visibility
   sit behind a **"Locked feature — Hire your AI CMO"** paywall.
3. **Agents Feed column** = each agent shows a *count* ("Reddit Agent — 2 opportunities
   ready", "SEO Agent — 2 recommendations; SEO fixes queued") with a **View** button.
   This column **is the review queue.**
4. **Talk to AI CMO column** = a chat panel where the CMO states the **daily deliverable
   contract**: *"every day I'll send you: 2 seo/geo issues, 1 article, 2 reddit
   opportunities, 1 tweet, 1 linkedin post."* + "$99/month" upsell.

**Three concrete adjustments this forces on the plan:**

- **`llms.txt` generation is a first-class, high-fit feature.** The terminal literally
  shows *"Generating llms.txt for 21 URLs..."*. You already crawl (`crawler.js`) and have
  GEO/AEO modules — generating an `llms.txt` is a small, differentiated Phase-1 win. **Add it.**
- **Agents produce persisted "Documents", not just ephemeral Drafts.** Model a
  `Document(projectId, type, title, body, updatedAt)` alongside `Draft`. Brand Voice,
  Marketing Strategy, Competitor Analysis are *living documents* an agent regenerates.
- **The free tier is a teaser by design.** Counts are visible; content + analytics are
  paywalled. Whatever you build, separate "show that work exists" from "reveal the work."

**One terminology trap to fix early:** your current `geoAudit.js` treats **GEO = geographic/
local SEO** (location signals, service-area clarity). Okara's **GEO = Generative Engine
Optimization** (getting cited in ChatGPT / Google AI Overviews) — which is closer to your
`aeoAudit.js`. Decide deliberately: keep local-SEO as its own axis, and either rename your
AEO module to own the "GEO = AI-citation" meaning, or add a distinct AI-citation agent.
Don't let the two senses of "GEO" silently collide in the UI.

---

## 6. Honest recommendation

Don't try to clone all of Okara — most of its surface area (UGC video, influencer
marketplace, 9 social agents, billing) is breadth that dilutes your one real advantage:
**you already have a serious GEO/AEO/SEO analysis engine, which most marketing tools lack.**

The highest-leverage move is **Phase 0 + Phase 1**: give the tool memory (accounts +
persistence) and turn your *audit findings* into *drafted content/fixes* in the user's
brand voice. That converts "a report you read once" into "an assistant that produces work
you approve" — Okara's core value — **without** taking on OAuth integrations, billing, or
the social-spam reputation risk. You can decide at the end of Phase 1 whether the agent
dashboard (Phase 2) and integrations (Phase 3+) are worth it based on real usage.

**Suggested first concrete step:** Phase 0 — add SQLite+Prisma, a `User`/`Project` model,
and persist audit runs. Everything else builds on that.
