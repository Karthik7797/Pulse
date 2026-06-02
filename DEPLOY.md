# Deploying Pulse (GitHub + Railway)

Everything is committed locally and production-ready. Two steps remain that need **you** (they require your GitHub/Railway login): push to GitHub, then deploy on Railway.

---

## Step 1 — Push to GitHub

The repo is already initialized, committed on `main`, and the remote is set to
`https://github.com/Karthik7797/Pulse.git`. Just push:

```bash
git push -u origin main
```

- If prompted for credentials, use your GitHub username and a **Personal Access Token** as the password (GitHub no longer accepts your account password over HTTPS). Create one at: GitHub → Settings → Developer settings → Personal access tokens → *Tokens (classic)* → generate with the `repo` scope.
- Or, if you have GitHub Desktop / a credential helper set up, it may just work.

After pushing, refresh `https://github.com/Karthik7797/Pulse` — your code should be there.

---

## Step 2 — Deploy on Railway

1. Go to **https://railway.app** and sign in with GitHub.
2. Click **New Project → Deploy from GitHub repo**.
3. Authorize Railway to access your repos (first time only), then pick **Karthik7797/Pulse**.
4. Railway reads `railway.json` automatically:
   - Build: `npm run build`
   - Start: `npm start`
   - Health check: `/api/health`
5. **Add your environment variable** (critical — the app needs this):
   - Open the service → **Variables** tab → **New Variable**:
     - `GEMINI_API_KEY` = *your real Gemini key* (the one in your local `.env`)
   - Optional: `GEMINI_MODEL=gemini-2.5-flash`, `PSI_API_KEY=...`
   - **Do NOT set `PORT`** — Railway injects it automatically and the server reads it.
6. Click **Deploy** (or it auto-deploys). Watch the build logs.
7. Once green, open **Settings → Networking → Generate Domain** to get your public URL
   (e.g. `pulse-production.up.railway.app`). That's your live site.

---

## How this works (why it deploys cleanly)

- **Single process:** in production, Express serves the built React app from `dist/`
  *and* the `/api` routes on one port (see the static-serving block at the bottom of
  `server/index.js`). No separate frontend server needed.
- **Relative API calls:** the frontend calls `/api/...` (not `localhost:8787`), so they
  hit the same server on whatever domain Railway gives you.
- **Build deps:** `vite` + `@vitejs/plugin-react` are in `dependencies` (not devDeps) so
  the build works even when Railway sets `NODE_ENV=production`.
- **Port binding:** the server binds `0.0.0.0:$PORT` as Railway requires.

---

## The development loop from here

Once deployed, your workflow for new features is:

```bash
# make changes locally, test with:
npm run dev            # http://localhost:5173 (hot reload)

# when happy:
git add -A
git commit -m "feat: <what you added>"
git push               # Railway auto-deploys the new commit
```

Every push to `main` triggers a fresh Railway build + deploy. You'll have a live URL that
always reflects `main`.

---

## Security note

Your `.env` (with the real Gemini key) is **git-ignored and was never committed** —
verified before the first commit. The key lives only on your machine and in Railway's
Variables. Never paste it into a tracked file.
