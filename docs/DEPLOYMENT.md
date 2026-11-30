# Deployment

This document describes how Rovixane Forge is deployed — and, just as
importantly, what is **not** deployed by default.

Rovixane Forge has two parts that deploy independently:

| Part | What it is | Deployed by default? |
| --- | --- | --- |
| **Frontend** | React + Vite single-page app in `src/` | Yes — GitHub Pages (see below) |
| **Backend** | Node.js build API server in `server/index.js` | **No** — you must run it yourself (see below) |

> **No backend is deployed just because the code exists.** The repository
> contains a backend server and a GitHub Actions compile workflow, but
> nothing in the repo deploys or hosts the backend automatically. Until
> someone runs `server/index.js` somewhere with a `GITHUB_TOKEN`, the
> frontend runs in its honest unconfigured state (see below).

## Frontend: GitHub Pages

### Build

```bash
pnpm install
pnpm build    # runs tsc && vite build; output goes to dist/
```

### Publish

The frontend deploys automatically via
`.github/workflows/deploy-pages.yml` on every push to `main` (and manually
via **Actions → Deploy to GitHub Pages → Run workflow**). The workflow
installs dependencies, runs tests + `tsc --noEmit`, builds with
`GITHUB_PAGES=true` (so Vite uses base `/rovixane-forge/`), and deploys
`dist/` with the official `actions/deploy-pages` flow (artifact upload,
`pages: write` + `id-token: write` permissions, `github-pages`
environment, one deployment at a time).

Live site: **https://rovixane.github.io/rovixane-forge/**

When adding or changing Pages deployment, remember:

- Set the Vite `base` in `vite.config.ts` to match the Pages URL path
  (for example `/rovixane-forge/` for a project site). The config
  currently sets base `/rovixane-forge/` only when `GITHUB_PAGES=true`
  (the deploy workflow sets it); local dev keeps base `/`.
- The app uses React Router (`react-router-dom` v6) with client-side
  routes (`/`, `/studio`, `/boards`, `/docs`, `/about`) and
  `BrowserRouter basename` from `import.meta.env.BASE_URL`. GitHub Pages
  serves static files only and returns 404 for a direct visit or refresh
  on a client-side route, so the SPA fallback is in place: `public/404.html`
  redirects to the app root with the path encoded in the query string,
  and a small script in `index.html` restores the real route. Do not
  remove either half of that pair.

### Frontend ↔ backend connection

The frontend calls the backend with relative URLs (`/api/health`,
`/api/build`, …). In development, Vite proxies `/api` to
`http://localhost:3001` (see `vite.config.ts`). In a Pages deployment
there is no proxy: the static site can only reach a backend if one is
running at a reachable origin and the frontend is pointed at it. If no
backend is reachable, the app shows its unconfigured state — it does not
pretend compilation works.

## Backend: running the server

The backend is a plain Node.js HTTP server (`server/index.js`, no
framework, no database). Run it on any host you control — a VPS, a
container, or your own machine for local development:

```bash
# From the repository root:
node server/index.js
# or, equivalently:
pnpm server
```

### Environment variables

| Variable | Required | Default | Purpose |
| --- | --- | --- | --- |
| `PORT` | No | `3001` | Port the server listens on. |
| `GITHUB_REPO` | No | `ROVIXANE/rovixane-forge` | Repository that owns the `compile.yml` workflow. |
| `GITHUB_BRANCH` | No | `main` | Branch (`ref`) the workflow is dispatched on. |
| `GITHUB_TOKEN` | **Yes, for real builds** | *(empty)* | GitHub personal access token used to dispatch the workflow and read run status, logs, and artifacts. Also accepted as `GH_TOKEN`. |

The token needs permission to dispatch workflows and read Actions runs
and artifacts for `GITHUB_REPO` (the classic `repo` scope, or a
fine-grained token with Actions read/write on that repository). Keep it
in the server's environment only — never commit it, never put it in
frontend code, and never pass it to the browser (see `SECURITY.md`).

### Honest unconfigured state (no token, no fake builds)

If `GITHUB_TOKEN` is not set, the server still starts and answers
requests, but it is explicit about being unconfigured:

- `GET /api/health` returns `status: "unconfigured"` and
  `backendConfigured: false`.
- `POST /api/build` returns HTTP 503 with code
  `BACKEND_NOT_CONFIGURED`.
- `GET /api/build/:id/status` and `/logs` return
  `backendConfigured: false` with empty logs.

The frontend checks `/api/health` and shows a clear
backend-not-connected state in that case. **There is no fake build, no
simulated log stream, and no placeholder binary** — compilation simply
does not happen until a token is configured.

### CORS note

The server sends permissive CORS headers on API responses
(`Access-Control-Allow-Origin: *`, methods `GET, POST, OPTIONS`) and
answers `OPTIONS` preflight requests with 204. That is intentional while
the frontend (GitHub Pages) and the backend (your host) live on different
origins, but it means **any website can call the public endpoints**. The
endpoints are unauthenticated by design — treat the server as a public
build-dispatch service, keep the token server-side, and do not expose
anything else on the same host. If you need to restrict callers, put the
server behind a reverse proxy with an allowlist and tighten the CORS
origin there; do not rely on the `*` header for access control.

### What the server stores

Nothing permanent. Build state lives in an in-memory `Map` and entries
older than 1 hour are purged every 15 minutes. Submitted source is sent
to GitHub as a workflow dispatch payload and is never written to disk or
a database by the server. See `SECURITY.md` for the full data-handling
notes.

## Compilation pipeline: GitHub Actions

When a build is dispatched, the workflow in
`.github/workflows/compile.yml` runs on `ubuntu-latest`:

1. Checks out the repo, sets up Node.js 22, and installs Arduino CLI.
2. Writes the dispatch payload to `build-payload.json` (parsed as JSON,
   never interpolated into a shell command).
3. Runs `compiler/build-runner.js`, which validates the FQBN against the
   installed Arduino core, installs required cores/libraries, and
   compiles with `arduino-cli`.
4. Zips the firmware output and uploads it as an artifact named
   `firmware-<buildId>`.

### Artifact expiry: 1 day

Artifacts are uploaded with `retention-days: 1`. GitHub deletes them
24 hours after upload. **Download firmware promptly** — after expiry the
binary is gone and the build must be re-run. The server streams the
artifact ZIP from the GitHub API
(`GET /api/build/:id/artifact`); it does not keep its own copy.

### Runner limits and timeouts

- The job runs on GitHub-hosted `ubuntu-latest` runners, so it is
  subject to GitHub's runner limits: public repositories get the free
  tier's concurrency and usage quotas, and queued builds wait for a
  runner to become available.
- The job has `timeout-minutes: 10` — a compile that takes longer is
  killed by the runner and reported as a failure.
- Concurrency is grouped per build ID with `cancel-in-progress: true`,
  so re-dispatching the same build ID cancels the earlier run.
- Arduino cores and tools are cached between runs
  (`~/.arduino15/packages`, `staging`, `libraries`); the first run
  after a cache miss is slower while cores download.
- The workflow can be triggered by `workflow_dispatch` or by a
  `repository_dispatch` event of type `rovixane-compile`.

## Endpoints (reference)

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/api/health` | Server status and `backendConfigured` flag. |
| `POST` | `/api/build` | Validate and dispatch a build (max body 2 MB). Returns 202 with a `buildId`, or 503 if unconfigured. |
| `GET` | `/api/build/:id/status` | Build status, run URL, and artifact list. |
| `GET` | `/api/build/:id/logs` | Real compiler logs from the Actions run (last 250 lines). |
| `GET` | `/api/build/:id/artifact` | Stream the firmware ZIP (requires a configured token and an existing artifact). |

## Checklist: going live

1. Build and deploy the frontend to GitHub Pages (add the deploy
   workflow; set Vite `base`; add `public/404.html` for SPA routing).
2. Provision a host for `server/index.js` and set `PORT`,
   `GITHUB_REPO`, `GITHUB_BRANCH`, and `GITHUB_TOKEN`.
3. Point the frontend at the backend origin (or serve both behind one
   reverse proxy so relative `/api` URLs work).
4. Verify `GET /api/health` returns `backendConfigured: true`.
5. Run one real build end-to-end and download the artifact within
   24 hours.
