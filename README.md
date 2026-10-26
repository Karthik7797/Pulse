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

After a single-page audit of the configured homepage, Pulse can propose a title and meta description, create a draft GitHub pull request, and verify the metadata on the live page after deployment. This first connector supports one configured Next.js App Router homepage. It does not merge or publish changes.

The default read-only example points to Crygo. Set `SEO_SITE_ORIGIN`, `SEO_GITHUB_REPO`, `SEO_GITHUB_BASE_BRANCH`, and `SEO_GITHUB_PAGE_FILE` to connect a different site. A public repository can generate a proposal without a token. To create draft PRs, set `SEO_GITHUB_TOKEN` to a dedicated server-side GitHub token with Contents and Pull requests write permissions for that repository. Set a long random `SEO_WORKFLOW_KEY`; the operator enters it when creating a PR. Keep both values on the server. The configured homepage must export a `Metadata` object with a string `title` in its page file.

The GitHub connector is isolated in `server/seoWorkflow.js`. Additional CMS or repository providers will need their own credentials, mapping from public URL to editable page, and publish/verification steps. The current server-side key is an operator gate for this first integration; multi-user connections need accounts and per-user authorization before public rollout.

- The Gemini key never touches the browser.
- The site fetch has a 15-second timeout and follows redirects.
- Gemini 2.5 Flash audits cost roughly $0.005 per run, and the free tier covers around 250 audits/day.
- To switch models, set `GEMINI_MODEL=gemini-2.5-pro` in `.env`.
