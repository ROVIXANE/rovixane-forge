# Supabase Backend (Edge Function + Postgres)

An alternative hosting for the ROVIXANE FORGE build API on the user's free
Supabase account — no credit card. It is a port of `server/index.js` (plain
Node, zero dependencies) to a single Deno Edge Function with Postgres-backed
state. The Railway deployment stays live as the fallback until this backend
is verified end-to-end; nothing here changes the Railway setup.

- Supabase project: **rovixane-forge** (created 2026-12-01, Free plan)
  - Project ref: `gqijyhotzsrrdjyaphfd`
  - Region: ap-southeast-1, NANO compute
  - Project URL: https://gqijyhotzsrrdjyaphfd.supabase.co
  - Function URL (after deploy): https://gqijyhotzsrrdjyaphfd.supabase.co/functions/v1/api
- Code: `supabase/functions/api/` on branch `supabase-edge` (local only,
  not pushed).

## Architecture

```
Browser (GitHub Pages, VITE_API_URL = the function URL)
  │  fetch('/api/health', '/api/build', '/api/build/:id', …)
  ▼
supabase/functions/api/index.ts  (ONE Edge Function, Deno.serve)
  │  validates with the shared validator (same rules as browser + Node)
  │  state in Postgres via PostgREST (service_role key only)
  │  dispatches via GitHub REST API, GITHUB_TOKEN server-side only
  ▼
.github/workflows/compile.yml  (unchanged — same Actions runners)
```

One function serves **every** `/api/*` route, so the frontend's relative
paths work unchanged. The function URL is the API origin; the frontend is
built with `VITE_API_URL=https://gqijyhotzsrrdjyaphfd.supabase.co/functions/v1/api`.

### Why Postgres instead of memory

The Node server keeps builds, rate-limit timestamps and run bundles in
process memory. Edge Functions are stateless — each invocation may run on
a fresh isolate — so that state lives in two Postgres tables
(`supabase/migrations/001_forge.sql`):

| Table | Purpose |
| --- | --- |
| `forge_builds` | One row per dispatched build (`build_id` PK): board, FQBN, last-known status/stage, run id, artifact id, html_url. |
| `forge_rate_limits` | Fixed hourly window counters per IP. |

Rate limiting is the atomic `forge_check_rate_limit(ip, limit)` RPC
(`INSERT … ON CONFLICT DO UPDATE … RETURNING count`), so concurrent
dispatches cannot over-allow. The window is the current clock hour
(`date_trunc('hour', now())`); the Node server used a sliding window —
the observable behaviour is identical (429 + `Retry-After` seconds until
the window ends).

Row Level Security is enabled on both tables with **no policies**, so the
anon/authenticated roles see nothing. The function connects with the
`SUPABASE_SERVICE_ROLE_KEY` (auto-injected), which bypasses RLS. The RPC
is additionally revoked from `public` and granted only to `service_role`.

### Deliberate differences from the Node server

| Area | Node (`server/index.js`) | Edge Function |
| --- | --- | --- |
| State | In-memory maps (1 h expiry) | Postgres rows (no expiry; a build row is tiny) |
| Run bundle cache | 10 s per build | None — GitHub is queried directly on every call (one extra list-runs call per poll) |
| Rate-limit window | Sliding 1 h | Fixed clock hour (RPC) |
| Client IP | Socket `remoteAddress` | `x-forwarded-for` (first entry) |
| Health version | `1.0.0-phase3b` | `1.0.0-phase3b-edge` (so you can tell which backend answered) |
| Everything else | — | Identical: routes, JSON shapes, error codes, states, run matching by exact name `forge-<buildId>`, stage derivation from job steps + log markers, CORS (only `Content-Type`, no `Authorization`), 2 MB body limit, 2 MB log cap, streamed ZIP download (only `firmware-<buildId>.zip` for that exact build) |

### Shared validator copies

Supabase deploys only `supabase/functions/`; the function cannot import
`src/` at deploy time. So the two files it needs are copied verbatim into
`supabase/functions/_shared/`:

- `buildValidation.shared.js` ← `src/utils/buildValidation.shared.js`
- `boards.json` ← `src/data/boards.json`

**Never edit the copies by hand.** Re-copy them from the sources after
any change (e.g. the 2026-12-01 fix that dropped `FlashFreq`/`FlashMode`
from the ESP8266 FQBN allowlist — core 3.1.2 has no such menus). A Deno
test (`_shared copies stay identical to the canonical sources`) fails if
they drift. Never run `deno fmt` on `supabase/functions/_shared/` — it
reformats the copy and breaks the sync test; format `supabase/functions/api/`
only.

## Setup (run once)

Prerequisites: Supabase CLI installed (`npm i -g supabase` or the
standalone binary) and the project already created (it is —
`rovixane-forge`, ref `gqijyhotzsrrdjyaphfd`).

### 1. Run the migration (dashboard SQL editor)

Supabase dashboard → the `rovixane-forge` project → SQL Editor → New
query → paste the entire contents of `supabase/migrations/001_forge.sql`
→ Run. It creates `forge_builds`, `forge_rate_limits`,
`forge_check_rate_limit()`, enables RLS with no public access, and is
safe to re-run (`IF NOT EXISTS` / `CREATE OR REPLACE`).

Verify: Table Editor should list `forge_builds` and `forge_rate_limits`;
SQL `select * from forge_builds;` returns zero rows.

### 2. Set the GitHub token secret

The function needs the same fine-grained token the Railway server uses
(`rovixane-forge-api-dispatch`, Actions Read and write on
`ROVIXANE/rovixane-forge`). GitHub only shows a token once, so if the
value is lost, regenerate it first (GitHub → Settings → Developer
settings → Personal access tokens → Fine-grained tokens).

```bash
supabase login
supabase link --project-ref gqijyhotzsrrdjyaphfd
supabase secrets set GITHUB_TOKEN=<the token value>
```

`SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are auto-injected by
Supabase — do not set them. Never put the token in `config.toml`, the
migration, or any committed file.

### 3. Deploy the function

From the repo root, on the `supabase-edge` branch (or `main` after merge):

```bash
supabase functions deploy api
```

`supabase/config.toml` sets `verify_jwt = false` for this function — the
API is public by design (no login), so the browser calls it with no
`Authorization` header. Do not enable JWT verification.

### 4. Verify

```bash
curl https://gqijyhotzsrrdjyaphfd.supabase.co/functions/v1/api/api/health
# expect: {"status":"ok","backendConfigured":true,...,"version":"1.0.0-phase3b-edge"}
```

Then point the frontend at it: in `.github/workflows/deploy-pages.yml`,
set `VITE_API_URL: "https://gqijyhotzsrrdjyaphfd.supabase.co/functions/v1/api"`
in the Build step env (workflow file — edit via the GitHub web UI, not
the connector), and run the end-to-end compile test from the live Studio
exactly as for Railway: NodeMCU V2 Blink → dispatch → run
`forge-<buildId>` → success → firmware ZIP download.

### 5. Roll back to Railway (if needed)

Set `VITE_API_URL` back to `https://rovixane-forge-production.up.railway.app`
in the deploy workflow and redeploy Pages. The Railway service is
untouched by this work.

## Local development and tests

Requires Deno 2 (installed via the official script into `~/.deno/bin`):

```bash
# Type check
deno check supabase/functions/api/index.ts supabase/functions/api/index.test.ts

# Tests (stubbed GitHub API + in-memory fake store; no network, no Supabase)
deno test --allow-read --allow-env --allow-net supabase/functions/api/index.test.ts

# Lint + format (api/ only — never fmt _shared/, see above)
deno lint supabase/functions/api/
deno fmt supabase/functions/api/
```

17 tests, mirroring `tests/apiDispatch.test.ts`: health shape, dispatch
202, duplicate 409, rate limit 429, live stage derived from log markers,
legacy `/status` + `/artifact` aliases, logs, artifacts empty
pre-success, success + artifact, ZIP streaming, another build's artifact
404, unknown build 404, cancel, oversized body 413, failing-store JSON
500, and the `_shared` sync check. No test touches real GitHub or
Supabase.

Smoke-test the entrypoint without any secrets (health answers
`unconfigured`; build calls fail with a JSON 500 naming the missing
Supabase config — never a bare runtime error):

```bash
deno run --allow-env --allow-net supabase/functions/api/index.ts
curl http://localhost:8000/api/health
```

To serve against a real project locally, set the env vars and use the
Supabase CLI instead:

```bash
supabase functions serve api --env-file ./supabase/.env.local
# .env.local (gitignored, never commit): GITHUB_TOKEN, SUPABASE_URL,
# SUPABASE_SERVICE_ROLE_KEY, SUPABASE_ANON_KEY
```

## Honest limitations

- **Free projects pause after 7 days of inactivity** and must be resumed
  manually in the dashboard (Restore button). While paused, the API
  returns errors and the Studio honestly shows "backend not connected".
  Railway's trial has the opposite problem (30-day / $5 credit, then paid
  or migrate) — neither free backend is permanent without attention.
- **Edge Functions are stateless**: there is no 10 s run cache, so each
  status poll costs a few GitHub API calls. GitHub's rate limit (5,000
  req/h for an authenticated token) is far above what the 2.5 s frontend
  polling needs.
- **Build rows are never deleted** by the function (the Node server
  expired them after 1 h). Each row is tiny; if the table ever grows
  large, prune with `delete from forge_builds where created_at < now() -
  interval '7 days';`. Build *source code* is still never stored — only
  the build id, board, FQBN, status and run ids.
- **Rate-limit windows are fixed clock hours**, not sliding windows. A
  burst at 14:59 and another at 15:00 can both pass; the 5/hour cap still
  holds within any single hour.
- **Not yet verified end-to-end**: the function is tested against a
  stubbed GitHub API only. The live deploy + real compile test (step 4
  above) has not run. Until it does, Railway remains the live backend.
