# Architecture

## Overview

Rovixane Forge is two deployments that talk over one small HTTP API:

```
GitHub Pages (static frontend)            Any small host (Node server)
┌─────────────────────────────┐           ┌─────────────────────────────┐
│ React + Vite SPA            │  fetch    │ server/index.js (no deps) │
│ Studio, Boards, Docs, About │ ───────▶  │  • validates every request │
│ Build Console               │  /api/*   │  • dispatches compile.yml │
│ IndexedDB projects (local)  │           │  • polls run status/logs   │
└─────────────────────────────┘           │  • streams firmware zips   │
                                          └──────────────┬──────────────┘
                                                         │ workflow_dispatch
                                                         ▼
                                          ┌─────────────────────────────┐
                                          │ GitHub Actions runner       │
                                          │ (ubuntu-latest, ephemeral)  │
                                          │ compiler/build-runner.js    │
                                          │ Arduino CLI + ESP cores     │
                                          │ → firmware-<id>.zip (1 day) │
                                          └─────────────────────────────┘
```

## Why this shape

- **The frontend is static** (GitHub Pages). It can never hold a secret, so
  it never talks to GitHub directly. All GitHub access goes through the API
  server, which holds `GITHUB_TOKEN` in its own environment.
- **The API server is thin and stateless-ish.** It validates, dispatches,
  polls, and streams. It keeps builds only in memory (1 h expiry). There is
  no database, no user account, no build history.
- **Compilation happens on ephemeral GitHub Actions runners.** Untrusted
  source code is compiled — never executed — on a machine that is thrown
  away after the run. The workflow needs only `contents: read` and
  `actions: write`.
- **The same validation runs in three places** (`src/utils/buildValidation.shared.js`,
  plain JS, no imports): the browser (fail fast), the API server (gate), and
  the build runner (last gate, in case a workflow is dispatched manually).
  A request the browser accepts is exactly the request the server accepts.

## Frontend

- `src/pages/` — Home, Studio, Boards, Docs, About (React Router, basename
  `/rovixane-forge/` on Pages).
- `src/stores/studioStore.ts` — board selection + config, editor files,
  IndexedDB projects, library detection, the build state machine, and
  polling (`GET /api/build/:id` + `/logs` every 2.5 s, stopped at terminal
  states, 8-minute cap).
- `src/components/studio/BuildConsole.tsx` — timestamped, level-based logs
  with copy / download / clear / retry.
- `src/data/boards.ts` (+ `boards.json` snapshot for the server) — the
  31-board catalog. 26 boards are verified against the installed Arduino
  cores and may compile; 5 are marked unverified and are blocked with a
  reason shown in the UI.
- `src/data/boardConfig.ts` — per-board config options (flash size, CPU
  frequency, partition scheme, PSRAM, …) as a data-driven allowlist,
  verified against the cores' `boards.txt`.
- `src/utils/libraryDetection.ts` — comment-aware `#include` scan → Arduino
  Library Registry names. Core headers are never installed; unknown headers
  are reported, never guessed.
- `src/components/forge/ForgeEngine.tsx` — the Forge Engine, the signature
  cinematic microchip/circuit animation in the Build Console, driven ONLY by
  genuine compiler events (the store's `animationState`, which mirrors the
  backend's live stage). States: idle, power-activation (traces light
  sequentially, energy pulses travel into the chip), source-analysis (radar
  sweep during local validation), dependency-resolution (nodes light in turn;
  the sublabel shows only the real detected-library count), compilation
  (harder core glow, faster particles), packaging (only when the backend
  reports it), success (one lime pulse, `BUILD SUCCESS` + the real artifact
  name/size), failure (motion stops, the actual failed stage + Retry). No
  fake percentages, no invented activity. Reduced motion (system or app
  setting) and off-screen/hidden-tab render a static frame; no infinite
  loops when idle, failed, or done. On phones the Studio toolbar wraps so
  the board selector gets its own full-width row. Power-up adds a shockwave
  ring, success adds a one-shot particle burst, compilation has an orbiting
  dot, and packaging gently bobs. Build sounds (`src/utils/forgeSound.ts`,
  synthesized WebAudio — no audio files) play on state changes after BUILD
  is pressed; the speaker toggle in the console toolbar flips the persisted
  `soundEnabled` setting. The console toolbar also offers a direct
  "Download .bin" button (`src/utils/firmwareDownload.ts`): it unpacks the
  nested artifact zip in the browser and saves the primary firmware binary
  (merged image first, then the app binary) — no unzipping twice by hand.

## Build API (`server/index.js`)

Dependency-free Node `http` server, port 3001 by default (`PORT`).

| Route | Purpose |
| --- | --- |
| `GET /api/health` | `backendConfigured`, runner, limits |
| `POST /api/build` | Validate → rate-limit → dispatch (202) |
| `GET /api/build/:id` | Status + stage + artifacts (canonical) |
| `GET /api/build/:id/status` | Legacy alias of the above |
| `GET /api/build/:id/logs` | Real runner log lines (last 250) |
| `GET /api/build/:id/artifacts` | Artifact metadata list |
| `GET /api/build/:id/download/:artifact` | Streams the firmware zip |
| `GET /api/build/:id/artifact` | Legacy alias (firmware zip) |
| `POST /api/build/:id/cancel` | Cancels the workflow run |

Build states: `queued, preparing, resolving_dependencies, compiling,
packaging, success, failed, cancelled`. The stage is derived from the real
workflow run status, the job's step states, and markers in the runner's own
log output — never a fabricated percentage. The workflow sets
`run-name: forge-<buildId>` so a run is matched to its build by exact name;
there is no time-window guessing.

Abuse control: per-IP dispatch rate limit (`FORGE_RATE_LIMIT_PER_HOUR`,
default 5/h) and a global concurrent-build cap (`FORGE_MAX_CONCURRENT_BUILDS`,
default 3). Duplicate active build ids are rejected with 409; unknown build
ids return 404 instead of an eternal "queued".

## Compiler (`compiler/build-runner.js` + `.github/workflows/compile.yml`)

1. The workflow receives `build_id`, `board_id`, `fqbn`, `sketch_json` as
   dispatch inputs (parsed from an env var, never shell-interpolated).
2. The runner re-validates the payload, writes files into
   `build-<id>/<sketch>/`, verifies/installs the Arduino core, verifies the
   FQBN with `arduino-cli board details`, installs libraries, and compiles
   with `arduino-cli compile --fqbn … --output-dir … --build-path …`.
   All tool invocations use argv form — no shell strings. Compile has an
   8-minute cap (the workflow caps the whole job at 10 minutes).
3. On success the runner verifies `.bin` files exist, classifies them
   (bootloader/partitions/boot_app0/merged/app) with correct flash offsets,
   and writes `manifest.json` (sha256 per file) + `FLASH_INSTRUCTIONS.md`.
4. The workflow zips `.bin` + manifest + instructions (never the whole
   `output/`), uploads it as `firmware-<id>.zip` with 1-day retention, then
   deletes the whole build workspace (`if: always()`).

## What the system does NOT do

- No login, no accounts, no database, no build history.
- No permanent storage of source code or firmware (1 h in server memory,
  1 day as a GitHub artifact, then gone).
- No fake success: a build is `success` only when the compiler exited 0
  AND the expected `.bin` files exist AND the package step verified them.
- No quotas on legitimate use beyond the abuse controls above (rate limit
  + concurrency cap, both env-configurable).
