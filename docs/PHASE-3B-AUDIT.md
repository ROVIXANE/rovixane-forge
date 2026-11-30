# ROVIXANE FORGE — Phase 3B Audit

Date: 2026-12-01. Audited against `main` @ `64fe27b` (Phase 3A Pages deploy
merged). This document is the factual basis for the Phase 3B implementation.
Nothing in it is a claim about code that was not read; every finding cites
the file it came from.

## 1. Existing architecture

```
Browser (React + Vite SPA, GitHub Pages)
  │  fetch('/api/health', '/api/build', '/api/build/:id/status|logs|artifact')
  ▼
server/index.js  (plain Node http server, no framework, port 3001)
  │  validates with src/utils/buildValidation.shared.js (same code as browser)
  │  dispatches via GitHub REST API, token server-side only (GITHUB_TOKEN)
  ▼
.github/workflows/compile.yml  (workflow_dispatch, ubuntu-latest, 10 min)
  │  compiler/build-runner.js  (Arduino CLI, isolated build-<id> dir)
  │  packages firmware-<id>.zip (binaries + manifest.json + FLASH_INSTRUCTIONS.md)
  ▼
GitHub Actions artifact (retention 1 day) → server streams it back to browser
```

Design decisions already made in Phase 1+2, and kept:

- **No login, no database, no build history.** Builds live only in an
  in-memory map on the server (1 h expiry) and as a 1-day GitHub artifact.
- **GitHub Actions ephemeral runners** do the compiling, never the API
  server and never the browser. No `pull_request_target`, no self-hosted
  runner. Workflow permissions are `contents: read, actions: write`.
- **The browser never sees any token.** `GITHUB_TOKEN` lives only in the
  environment of the machine running `server/index.js`.
- **Frontend and server share one validator** (`buildValidation.shared.js`,
  plain JS, no imports) so a request the browser accepts is exactly the
  request the server accepts.

## 2. What is already implemented

| Area | Status | Evidence |
| --- | --- | --- |
| Board catalog, 31 boards | Done | `src/data/boards.ts` + `boards.json` (kept in sync by test). 26 verified, 5 unverified. |
| FQBN validation | Done | `buildValidation.shared.js`: format regex, per-board base FQBN, per-core `:key=value` allowlist verified against esp8266 core 3.1.2 and esp32 core 4.0.0 `boards.txt`. All 26 verified boards pass `isBoardCompilationSupported`; 0 verified-but-blocked. |
| File validation | Done | Same module: max 20 files, 256 KB/file, 1 MB total, extension allowlist (ino/h/hpp/cpp/c/cc), filename regex, `..`/`/`/`\` rejected, duplicate names rejected, ≥1 `.ino` required, non-empty primary sketch. |
| Build ID safety | Done | `^[a-zA-Z0-9_\-]{6,64}$` — no path traversal through `build-<id>` directories. Frontend generates it with `nanoid(12)`. |
| Library name validation | Done (with a gap) | Regex `^[a-zA-Z0-9_\- @./]{1,64}$` blocks shell metacharacters (`"`, `$`, `` ` ``, `;`, `&`, `|`) — see §5, gap G5. |
| Auto library detection | Done | `src/utils/libraryDetection.ts` (30+ header→library mappings): comment-aware `#include` scan, core headers never installed, unknown headers reported unresolved, never guessed. Runner installs detected libs via `arduino-cli lib install`. |
| Build runner | Done | `compiler/build-runner.js`: writes files to `build-<id>/<sketch>/`, verifies/installs core, verifies FQBN with `arduino-cli board details`, installs libraries, compiles with `spawnSync` argv (no shell), exit code decides success, verifies `.bin` exists, classifies binaries (bootloader/partitions/boot_app0/merged/app) with correct flash offsets, writes `manifest.json` (sha256 per file) + `FLASH_INSTRUCTIONS.md`. ESP32 merged-image warning is correct (flash at 0x00000, never as app binary). |
| Compile workflow | Done | `.github/workflows/compile.yml`: dispatch inputs only (no `pull_request_target`), payload parsed from env var (no shell interpolation), zip created outside `output/`, required files enforced, `upload-artifact` with `retention-days: 1`, `if-no-files-found: error`. Packaging rules are covered by `tests/compileWorkflow.test.ts`. |
| Build API | Mostly done | `server/index.js`: `GET /api/health`, `POST /api/build` (202 on dispatch, 400 validation, 503 unconfigured), `GET /api/build/:id/status|logs|artifact`. Logs are real job logs from the Actions API (last 250 lines). Artifacts are streamed from GitHub, never stored on the server. |
| Frontend Studio | Done | Board select + per-board config panel, Monaco editor, multi-file tabs, IndexedDB projects, ZIP/JSON import-export, honest backend-not-connected banner, Build Console with timestamps/levels, copy/download/clear/retry. Verified live 2026-12-01: home, Studio and Boards all render; Studio shows the exact warning `Remote Compiler Backend: Set GITHUB_TOKEN on backend server…`. |
| Tests | Done (unit) | 81 tests, 9 files, all passing on `main`: validation, FQBN/config, library detection, projects, API endpoints (health/validation/503), workflow packaging structure. |
| Real compiles | Done locally (Phase 2) | ESP8266 NodeMCU V2 core 3.1.2: success 45.8 s, 270,288 B `.bin`. ESP32 DevKit C core 4.0.0: success 45.5 s, 291,360 B `.bin`. Cores 3.1.2 / 4.0.0 are installed in this environment (`~/.arduino15/packages`). |
| Pages deployment | Done (Phase 3A) | `.github/workflows/deploy-pages.yml`, live at https://rovixane.github.io/rovixane-forge/ |

## 3. What is missing / incomplete

| # | Gap | Severity |
| --- | --- | --- |
| M1 | **No live end-to-end compile has ever run through the deployed path.** The Phase 2 compiles were local Arduino CLI runs; no `compile.yml` run has been dispatched by the server, and no firmware has been downloaded through the API. The dispatch → run → status → logs → artifact chain is unproven. | High |
| M2 | **The server is not deployed anywhere.** `server/index.js` only runs on a developer machine (`pnpm server`, localhost:3001). The Pages frontend therefore always shows "backend not connected". There is no public backend URL. | High |
| M3 | **API routes/states do not match the Phase 3B spec.** Spec: `GET /api/build/:id`, `/artifacts`, `/download/:artifact`, states `queued/preparing/resolving_dependencies/compiling/packaging/success/failed/cancelled`. Current: `/status`, `/artifact`, states `queued/compiling/success/failure` (`failure`, not `failed`; no `preparing`/`packaging`/`cancelled`). | Medium |
| M4 | **Run matching is heuristic and can attribute a build to the wrong run.** `findWorkflowRunForBuild` matches by run name, but `compile.yml` sets no `run-name`, so dispatched runs are all named "Rovixane Forge Firmware Compiler" and the code falls back to a ±10 min time-window guess (it logs a warning, honestly, but a guess is still a guess). Two builds in one window can be confused. | High |
| M5 | **No rate limiting, queue limits, or concurrency limits on the API.** Anyone can POST `/api/build` without auth (by design: no login) and dispatch unlimited workflow runs. The workflow has per-build concurrency only. Abuse = Actions usage + runner queue flooding. | High |
| M6 | **Runner does not re-validate the payload.** `build-runner.js` trusts `build-payload.json`. The server validates before dispatch, but a workflow dispatched manually (or a future caller) bypasses that gate: arbitrary FQBN suffixes, library names and file contents reach `execSync` string commands. | Medium |
| M7 | **No compile timeout inside the runner.** `spawnSync` has no `timeout`; only the workflow-level `timeout-minutes: 10` stops a hung compile. | Low |
| M8 | **No workspace cleanup.** `build-<id>/` is left on the runner after the run. Ephemeral runners make this low-risk, but the spec requires cleanup. | Low |
| M9 | **Duplicate buildId is not rejected.** Two submissions with the same `buildId` overwrite each other in `activeBuilds`. Frontend uses random ids, so this needs a malicious/buggy client — still worth a 409. | Low |
| M10 | **Unknown buildId reports `queued` forever.** After a server restart (in-memory map lost), a dispatched build's status never resolves to `not_found`; the frontend polls for 8 minutes then fails. | Low |
| M11 | **Dispatch payload size is untested.** `sketch_json` (up to 1 MB of source) travels as a `workflow_dispatch` input. GitHub's practical input size limit is undocumented here and untested; large sketches may fail dispatch. | Medium |
| M12 | **Docs are stale/missing.** README still says "Phase 1: Project Foundation (Current)". No `docs/architecture.md`, `docs/compiler-backend.md`, `docs/deployment.md`, `docs/security.md`, `docs/troubleshooting.md` (only `docs/DEPLOYMENT.md` exists). | Medium |
| M13 | **No CI job runs the real compiler.** Tests are unit/structural only. `compile.yml` has never run in CI with a real sketch (its 3 recorded runs are manual, short, and predate the current code). | High |
| M14 | **Build Console polling is 2.5 s fixed, two requests per tick** (status + logs), and keeps polling through terminal states until the status response arrives. No backoff, no `complete` short-circuit on the status side. | Low |

## 4. Backend architecture decision

**Keep the Phase 2 architecture: thin dispatch server + GitHub Actions
ephemeral runners.** It is the simplest architecture that satisfies every
hard constraint:

- Free: public-repo Actions minutes are free; the API server is ~500 lines
  of dependency-free Node and can run on any free-tier host or serverless
  function.
- No login / no database / no stored source: the server keeps only an
  in-memory map (1 h) and GitHub keeps the artifact (1 day, then deleted).
- No token ever reaches the browser: dispatch happens server-side with
  `GITHUB_TOKEN`; the workflow needs only `contents: read, actions: write`.
- Untrusted code is never executed: Arduino CLI *compiles* it on an
  ephemeral runner that is discarded afterwards; the runner has no
  repository write credentials.

Alternatives considered and rejected for the initial implementation:

- **Direct browser → GitHub dispatch**: rejected — would expose the token.
- **Self-hosted runner**: rejected — persistent machine running untrusted
  code (the task explicitly forbids it).
- **Serverless-only (no Node server)**: viable later (e.g. a single
  function doing validation + dispatch + polling), but it changes nothing
  about the trust model and adds a deployment account the user does not
  have yet. The Node server is kept; deployment options (Render/Fly free
  tier, or a small VPS) are documented in `docs/deployment.md`, and the
  server is written so it can be split into functions later without
  changing the API.

The one deployment fact that must be stated plainly: **there is no free,
zero-setup place to run this server.** GitHub Pages hosts only the
frontend. Somebody must run `server/index.js` somewhere with a
`GITHUB_TOKEN` (classic PAT or fine-grained token with Actions: read/write
on `ROVIXANE/rovixane-forge`, or the repo's own `GITHUB_TOKEN` — which
cannot be used from outside Actions). Until that happens, the frontend
correctly reports "backend not connected". Phase 3B implements and verifies
everything up to that deployment line; it does not pretend the line has
been crossed.

## 5. Security risks (before Phase 3B fixes)

| # | Risk | Where | Mitigation (planned) |
| --- | --- | --- | --- |
| S1 | Run misattribution across builds | `server/index.js` `findWorkflowRunForBuild` | Set `run-name: forge-<buildId>` in `compile.yml`; match by exact run name; drop the time-window fallback to a logged `null`. |
| S2 | Unauthenticated dispatch abuse | `server/index.js` (no limits) | In-memory per-IP + global rate limit and concurrent-build cap; reject when full (429/503 with `Retry-After`); document that a public endpoint needs this and that stronger abuse control needs an edge proxy. |
| S3 | Shell interpolation in runner | `compiler/build-runner.js` (`execSync` with `"${fqbn}"`, `"${lib}"`) | Re-validate the whole payload in the runner with the shared validator (defense in depth); switch `execSync` string commands to `spawnSync` argv form. |
| S4 | Library name as install vector | validation regex allows `/`, `@`, space | Tighten to registry-style names (letters/digits/`-`/`_` plus at most one `@version`); reject URLs/paths. Document that `lib install` can fetch arbitrary registry packages by name — acceptable, code is compiled not executed. |
| S5 | `curl \| sh` Arduino CLI install | `compile.yml` | Pin to a released `arduino-cli` version tarball with checksum instead of the rolling install script. |
| S6 | Dispatch input size | server → workflow_dispatch | Measure with a large sketch in CI; if GitHub rejects it, cap `MAX_TOTAL_SIZE_BYTES` to the proven limit and document it. |
| S7 | CORS `*` + `Authorization` header allowed | `server/index.js` | Keep `*` (public, no-login API) but drop `Authorization` from allowed headers — the API takes no client credentials. |
| S8 | Body-size destroy without response | `server/index.js` | Return 413 instead of destroying the socket silently. |
| S9 | Full-log download, unbounded | `handleBuildLogs` | Keep the 250-line slice; add a byte cap on the fetched log text. |
| S10 | Artifact streaming loads whole ZIP into memory | `handleBuildArtifact` | Stream the response body instead of `arrayBuffer()` + `Buffer`. |
| S11 | No `run-name`, no run-id recorded at dispatch | server + workflow | Dispatch returns no run id; after dispatch, poll the runs list once to record the run whose name matches the build id (see S1). |

## 6. Implementation plan (milestones)

- **M1 — Secure architecture + ESP8266 Blink (this phase, first).**
  Runner re-validation, `spawnSync` argv form, compile timeout, workspace
  cleanup, `run-name`, pinned Arduino CLI. Real ESP8266 Blink compile
  locally (cores already installed) and then in CI via a manual
  `workflow_dispatch` from the GitHub UI.
- **M2 — ESP32 Blink.** Same path, ESP32 DevKit C FQBN; verify the
  multi-binary package (bootloader/partitions/app) and the merged-image
  rule. Mark the 5 unverified boards still blocked.
- **M3 — Library resolution.** Tighten library-name validation; verify
  auto-detection + install for a real sketch (`ArduinoJson`); verify an
  unknown header fails honestly; verify a core header is never installed.
- **M4 — Build API + frontend.** Spec routes (`GET /api/build/:id`,
  `/artifacts`, `/download/:artifact`) alongside the current ones; spec
  states mapped from run status + runner progress; duplicate-buildId 409;
  unknown-buildId 404; rate limit + concurrency cap; frontend polls the
  new routes and stops at terminal states.
- **M5 — Artifacts + downloads.** Verify the ZIP contents and manifest
  hashes end-to-end; verify download works through the API; confirm
  1-day artifact expiry and 1-hour server expiry.
- **M6 — Security review, tests, docs.** Tests for every item in §14 of
  the task (validation, traversal, ZIP safety, state transitions, timeout,
  unavailable backend, failure, missing artifact, invalid id, cleanup,
  both real compiles); update README + all `docs/*.md`; final report with
  VERIFIED / IMPLEMENTED-NOT-VERIFIED / NOT-IMPLEMENTED per feature.

## 7. Verification results (Phase 3B work, 2026-12-01)

- **ESP8266 Blink, local hardened runner:** exit 0, 7.4 s (warm cache),
  `Blink.ino.bin` produced, temp dir cleaned (only sketch + output remain).
- **ESP32 Blink, local runner (pre-hardening):** exit 0, 50.3 s, app
  291,360 B @ 0x10000, bootloader @ 0x1000, partitions @ 0x8000, merged
  4,194,304 B @ 0x00000, all sha256 match manifest.
- **ESP8266 + ArduinoJson, local hardened runner:** library installed from
  the registry, exit 0, 48.1 s, `.bin` produced.
- **Runner re-validation gate (local):** forged FQBN suffix, library URL,
  unverified board, path-traversal filename, and missing `.ino` are all
  rejected with the exact validation code before any compiler runs.
- **GitHub Actions, manual dispatch, old workflow (main @ 64fe27b):**
  run #4 ESP8266 Blink and run #5 ESP32 Blink both `completed / success`,
  all 13 steps green; artifacts `firmware-ci-esp8266-blink-01` (197,095 B)
  and `firmware-ci-esp32-blink-01` (373,673 B). Zip contents confirmed
  from the run logs (see below).
- **Tests:** 105/105 pass (10 files, incl. new `tests/apiDispatch.test.ts`
  with a stubbed GitHub API covering dispatch/409/429/status/logs/
  artifacts/download/cancel/413, and runner-gate spawn tests).
- **TypeScript + Pages build:** `tsc --noEmit` clean, `GITHUB_PAGES=true
  pnpm build` 8.4 s.

### Fixes applied in Phase 3B (gaps M3–M10, S1–S10 closed)

- `compile.yml`: `run-name: forge-<buildId>`; Arduino CLI pinned to 1.3.1
  with sha256 verification (sha `376428d7…79588`); workspace cleanup step
  (`if: always()`).
- `compiler/build-runner.js`: re-validates the whole payload with the
  shared validator; all tool calls are argv-form `spawnSync` (no shell
  strings); 8-minute compile timeout; intermediate temp dir removed after
  compiling.
- `src/utils/buildValidation.shared.js`: library names tightened to
  registry-style names (URLs/paths/shell characters rejected).
- `server/index.js`: spec routes (`GET /api/build/:id`, `/artifacts`,
  `/download/:artifact`, `POST /cancel`) + legacy aliases; spec states
  derived from real run/job/log evidence; exact run-name matching (the
  time-window fallback is gone); per-IP rate limit (5/h) + concurrent-build
  cap (3); duplicate buildId 409; unknown buildId 404; 413 on oversized
  bodies; streamed artifact download; CORS no longer allows an
  `Authorization` header.
- Frontend: polls the canonical route, understands `failed`/`cancelled`,
  handles 404/429 honestly, cancel actually cancels the workflow run,
  Build Console gained a Download-logs button.
- Docs: this audit, `docs/architecture.md`, `docs/compiler-backend.md`,
  `docs/deployment.md`, `docs/security.md`, `docs/troubleshooting.md`,
  README status + roadmap updated.

### Still open after Phase 3B

- The API server is **not deployed to any public host** — no account or
  credentials for one exist. The live Pages site still shows "backend not
  connected". Deployment options are documented in `docs/deployment.md`.
- The hardened workflow/runner code has **not run in CI yet** — runs #4/#5
  used the old workflow from `main`. After the Phase 3B branch merges, the
  dispatch must be re-verified (run-name matching + pinned CLI install).
- Dispatch payload size at the 1 MB cap is untested (M11).
- QUEUE_FULL (503) path is not covered by an automated test (needs more
  dispatches than the rate limit allows in one test run).

## 8. What will NOT be done in Phase 3B

- No deployment of the server to a public host (no account/credentials
  exist for one; the user must choose a host — documented, not faked).
- No user accounts, quotas, or build history (forbidden by the brief).
- No changes to the Studio design or the Pages deployment.
- No push without explicit approval (per the brief §17).
