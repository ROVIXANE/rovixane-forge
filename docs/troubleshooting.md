# Troubleshooting

## "Backend not connected" / "Could not connect to Rovixane Build API"

The frontend cannot reach the build API. The compiler is not deployed yet
(see `docs/deployment.md`) — this is the expected state until somebody runs
`server/index.js` with a `GITHUB_TOKEN`. The Studio is not broken; it is
telling the truth. Check:

1. Is the API server running? `curl http://localhost:3001/api/health`
2. Does health say `backendConfigured: true`? If not, `GITHUB_TOKEN` is
   missing or empty in the server's environment.
3. Is the frontend pointed at the API? The store uses relative `/api/...`
   URLs — the API must share the frontend's origin (or a proxy).

## "Build Backend Not Configured (GITHUB_TOKEN Missing)"

The API server received your sketch and validated it, but has no token to
dispatch with. Set `GITHUB_TOKEN` on the server host and restart it. Your
code and board target were verified and are ready — nothing is lost.

## "Build dispatch error: GitHub dispatch failed: …"

- **404**: the token cannot see the workflow — check the repo name
  (`GITHUB_REPO`, default `ROVIXANE/rovixane-forge`) and that the token has
  Actions access to it.
- **401/403**: the token is invalid, expired, or lacks Actions: Read and
  write on this repo. A fine-grained PAT must select this repo and grant
  Actions write. A classic PAT needs `repo` scope.
- **422**: the dispatch payload was rejected — usually the sketch is too
  large for a `workflow_dispatch` input. Shrink the project and retry
  (see `docs/compiler-backend.md` limitations).

## "Too many build requests" (429) / "The build queue is full" (503)

- **429**: this IP dispatched 5 builds in the last hour (default limit).
  Wait for the hour to roll over. The limit is `FORGE_RATE_LIMIT_PER_HOUR`.
- **503 QUEUE_FULL**: 3 builds are already running (default cap). Wait a
  few minutes and retry. The cap is `FORGE_MAX_CONCURRENT_BUILDS`.

## "Compilation Blocked: …" (before dispatch)

- **No board selected** — pick a board first.
- **Board not verified** — the board is in the catalog but its FQBN is not
  verified against the installed core (e.g. Arduino Nano ESP32, ESP32-P4).
  It is blocked on purpose; pick a verified board.
- **Board configuration invalid** — a config option (flash size, partition
  scheme, …) is not valid for that board. Reset the board config in the
  Board Configuration panel.

## "Sketch Validation Failed"

The exact reason is printed in the console: bad filename, too many files,
a file over 256 KB, a project over 1 MB, a duplicate filename, a missing
`.ino`, or an empty primary sketch. Fix the named problem and retry.

## Compilation failed on the runner

Read the console — the real compiler output is there:

- **`fatal error: SomeHeader.h: No such file or directory`** — the library
  was not detected or not installed. Check the "Unresolved headers" warning
  at the top of the log; add the library by name in the Library panel.
- **`All N requested libraries failed to install`** — the registry could
  not provide them (wrong name, or a transient network failure). Check the
  name on the Arduino Library Registry and retry.
- **`error: 'LED_BUILTIN' was not declared`** — ESP32 core 4.x does not
  define `LED_BUILTIN` for generic boards. Use a GPIO number (e.g. `2` on
  DevKit boards) or guard it with `#ifndef LED_BUILTIN`.
- **Timeout after 8 minutes** — the build exceeded the runner's compile
  cap. Split the sketch or remove heavy libraries.
- **"Build polling timed out after 8 minutes"** — the frontend stopped
  polling. Open the "Runner Log" link (the GitHub Actions run) to see the
  real state; the run may still be queued behind other runs.

## Download button missing after a success

The artifact only exists for 1 day on GitHub and 1 hour in the API
server's memory. If you waited too long, rebuild. If the build just
succeeded and there is still no button, open the "Runner Log" link and
check the "Upload Firmware Artifacts" step.

## Build not found (404) when polling

The API server restarted (its in-memory map is empty) or the build id
expired. Rebuild — the run itself is unaffected, and its artifact is still
on the Actions run page for 1 day.

## Pages deploy failed with "Get Pages site failed"

GitHub Pages was never enabled for the repo. Settings → Pages → Build and
deployment → Source: **GitHub Actions**, then re-run the failed workflow.
