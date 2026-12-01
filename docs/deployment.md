# Deployment

## Frontend (done — live)

The frontend deploys automatically to GitHub Pages on every push to `main`
(`.github/workflows/deploy-pages.yml`): install, tests, TypeScript check,
production build with base `/rovixane-forge/`, SPA fallback, artifact-based
Pages deploy.

Live: **https://rovixane.github.io/rovixane-forge/**

GitHub Pages must be enabled for the repo with **Source: GitHub Actions**
(Settings → Pages). If the first deploy fails with "Get Pages site failed",
that setting is the cause.

## Backend (not deployed yet — read this first)

The build API (`server/index.js`) is a plain Node.js server with **zero
dependencies**. It runs anywhere Node 20+ runs. It is NOT hosted by GitHub
Pages — Pages serves static files only. Somebody must run it on a host with
a `GITHUB_TOKEN`.

### What the server needs

| Variable | Required | Value |
| --- | --- | --- |
| `GITHUB_TOKEN` (or `GH_TOKEN`) | Yes | A token that can dispatch `compile.yml` on `ROVIXANE/rovixane-forge`. A **fine-grained PAT** with Actions: Read and write on this repo only is the least-privilege choice. A classic PAT with `repo` scope also works but can do far more — prefer fine-grained. Never put the token in the frontend, in the repo, or in a URL. |
| `GITHUB_REPO` | No | Default `ROVIXANE/rovixane-forge`. |
| `GITHUB_BRANCH` | No | Default `main`. |
| `PORT` | No | Default `3001`. |
| `FORGE_RATE_LIMIT_PER_HOUR` | No | Default `5` dispatches per IP per hour. |
| `FORGE_MAX_CONCURRENT_BUILDS` | No | Default `3` active builds at once. |
| `FORGE_RUN_CACHE_MS` | No | Default `10000` ms cache for run/job/log lookups. |

### Run it

```bash
pnpm install
GITHUB_TOKEN=ghp_... pnpm server   # listens on http://localhost:3001
```

Health check: `curl http://localhost:3001/api/health` — `backendConfigured`
must be `true`.

### Frontend ↔ backend wiring

The Pages frontend calls the build API through `VITE_API_URL` (see
`src/stores/studioStore.ts`: `API_BASE` + `api()`). With it unset, calls stay
relative `/api/...` — that works only when the frontend and the API share an
origin (local dev with the Vite proxy, or a host that serves both). For a
separately hosted API, set `VITE_API_URL=https://<api-host>` when building
the Pages site (no trailing slash); health, submit, status, logs, cancel and
the firmware download link all follow it. Until the API is reachable, the
Studio shows the honest "backend not connected" banner and Compile explains
what is missing.

### Free hosting options (unverified — pick one and verify)

- **Render free tier / Fly.io free allowance / Railway trial:** run
  `node server/index.js` as a web service, set the env vars above. Note
  free tiers sleep or have monthly hour caps; a sleeping backend shows the
  same "not connected" state until it wakes.
- **A small VPS:** `node server/index.js` behind a process manager
  (systemd/pm2) and a reverse proxy with HTTPS.
- **Serverless function:** the server is small enough to split into
  functions later, but the in-memory build map and the rate limiter would
  need an external store — not done in Phase 3B.

Whatever you choose, keep the token server-side only, serve the API over
HTTPS, and do not expose any other port.

## Verifying a deployment

1. `GET /api/health` → `backendConfigured: true`.
2. In the Studio, select NodeMCU V2, press Compile. The console should show
   the dispatch message, then real runner logs, then `success` and a
   Download button.
3. Check the Actions tab: a run named `forge-<buildId>` should exist, with
   all steps green and a `firmware-<buildId>` artifact.

## Repository secrets (GitHub Actions)

The compile workflow needs no repository secret: it runs on the public
runner with the default `GITHUB_TOKEN` (permissions `contents: read,
actions: write`). The deploy workflow needs no secret either (OIDC Pages
deploy). The only secret in this system is the API server's dispatch token,
and it lives on the server host, never in GitHub.
