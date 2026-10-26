# Pulse

SEO · GEO · AEO · Trust audit tool. Paste a URL, get a structured report with paste-ready code fixes, off-page checklist, and a prioritized action plan.

## Stack

- **Frontend:** React 18 + Vite
- **Backend:** Express (Node 18+)
- **Site reader:** server-side `fetch` + Cheerio (extracts title, meta, JSON-LD, headings, links, robots.txt, sitemap.xml)
- **LLM:** Google Gemini 2.5 Flash via `@google/genai`, using `responseSchema` so the audit JSON is guaranteed valid

## Setup

1. Get a free Gemini API key at https://aistudio.google.com/apikey
2. Install dependencies:
   ```
   npm install
   ```
3. Copy `.env.example` to `.env` and add your key:
   ```
   GEMINI_API_KEY=your-key-here
   ```
4. Run both servers:
   ```
   npm run dev
   ```
   - Frontend: http://localhost:5173
   - API:      http://localhost:8787

## How it works

1. The browser POSTs the URL to `/api/audit`.
2. The Express server fetches the page, `/robots.txt`, and `/sitemap.xml`.
3. Cheerio extracts title, meta description, canonical, OG/Twitter cards, JSON-LD, headings, image alt coverage, internal/external link counts, and a content excerpt.
4. The digest is sent to Gemini 2.5 Flash with a strict response schema covering scores, issues, external factors, action plan, and quick wins.
5. The frontend renders four tabs: Overview, Code Fixes, External Factors, Action Plan.

## Notes

## SEO work workflow (first GitHub connector)

After a single-page audit, the user can authorize the Pulse GitHub App, select an installed repository, and map the site's homepage to its Next.js App Router source file. Pulse can then propose a title and meta description, create a draft GitHub pull request, and verify the metadata on the live page after deployment. It does not merge or publish changes.

Register a GitHub App with user authorization enabled, set its callback URL to `<APP_BASE_URL>/api/github/callback`, and grant repository Contents and Pull requests write permissions. Set `APP_BASE_URL`, `GITHUB_APP_CLIENT_ID`, `GITHUB_APP_CLIENT_SECRET`, `GITHUB_APP_SLUG`, and `SESSION_ENCRYPTION_KEY` on the server as shown in `.env.example`. Install the App on the repositories users choose. The linked homepage file must export a `Metadata` object with a string `title`.

GitHub connection data currently lives in an encrypted browser session cookie, so the connection expires and only one site can be linked per session. Persistent accounts, projects, token refresh, audit history, additional SEO tasks, and CMS adapters are required before a public SaaS rollout.

- The Gemini key never touches the browser.
- The site fetch has a 15-second timeout and follows redirects.
- Gemini 2.5 Flash audits cost roughly $0.005 per run, and the free tier covers around 250 audits/day.
- To switch models, set `GEMINI_MODEL=gemini-2.5-pro` in `.env`.
