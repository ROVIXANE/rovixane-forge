# Compiler Backend

How a sketch becomes firmware, step by step. See `docs/architecture.md`
for the big picture and `docs/security.md` for the threat model.

## The short version

1. You pick a verified board, write code, press **Compile Firmware**.
2. The frontend validates the request locally (same rules as the server)
   and POSTs it to the build API (`POST /api/build`).
3. The API server validates again, checks the rate limit, and dispatches
   `.github/workflows/compile.yml` on GitHub Actions with your sketch as
   `workflow_dispatch` inputs. Your code is never stored on the server.
4. An ephemeral Ubuntu runner installs Arduino CLI (pinned 1.3.1,
   checksum-verified), installs the ESP8266 or ESP32 core, installs the
   libraries your sketch needs, and runs a real `arduino-cli compile`.
5. The runner packages the firmware (`.bin` files + `manifest.json` +
   `FLASH_INSTRUCTIONS.md`) as `firmware-<buildId>.zip`, uploads it as a
   GitHub artifact (1-day retention), and deletes its workspace.
6. The frontend polls `GET /api/build/:id` and `/logs` until the build is
   `success`, `failed`, or `cancelled`, then offers the firmware download.

## Supported boards

31 boards in the catalog (`src/data/boards.ts`); **26 verified** and
compilable. A board is verified only when its FQBN exists in the installed
Arduino core (ESP8266 core 3.1.2, ESP32 core 4.0.0) and its config options
were checked against the core's `boards.txt`. The 5 unverified boards
(Arduino Nano ESP32, ESP32-C6 XIAO, ESP32-P4 DevKit, ESP32-S3 Super Mini,
ESP32-C6 Super Mini) are shown with a reason and cannot compile — the
server rejects them with `UNVERIFIED_BOARD`.

Verified FQBNs are listed in `VERIFIED_FQBNS`
(`src/utils/buildValidation.shared.js`). Board config suffixes
(`:eesz=4M`, `:CPUFreq=240`, `:PartitionScheme=…`, …) are allowed only
from the per-core allowlist in the same file — anything else is rejected
as `INVALID_BOARD`.

## Real compilation results (verified)

| Test | Result |
| --- | --- |
| ESP8266 NodeMCU V2 Blink, local runner | Exit 0, 46.1 s, `Blink.ino.bin` 265,616 B, sha256 matches manifest |
| ESP32 DevKit C Blink, local runner | Exit 0, 50.3 s, app 291,360 B @ 0x10000, bootloader @ 0x1000, partitions @ 0x8000, merged 4,194,304 B @ 0x00000 |
| ESP8266 + ArduinoJson sketch, local runner | Library installed from the registry, exit 0, 48.1 s |
| ESP8266 Blink, GitHub Actions run #4 | `success`, all 13 steps green, artifact `firmware-ci-esp8266-blink-01` (197,095 B) |
| ESP32 Blink, GitHub Actions run #5 | `success`, all 13 steps green, artifact `firmware-ci-esp32-blink-01` (373,673 B) |

## Library resolution

`src/utils/libraryDetection.ts` scans your files for `#include` directives
(comment-aware, so commented-out includes and URLs in strings are ignored):

1. **Project-local header** (`#include "config.h"` matching one of your
   files) — part of the sketch, not a library.
2. **Core header** (`Arduino.h`, `Wire.h`, `ESP8266WiFi.h`, …) — shipped
   with the core, never installed.
3. **Known third-party header** — mapped to its Arduino Library Registry
   name (30+ mappings, e.g. `ArduinoJson.h` → `ArduinoJson`) and installed
   by the runner with `arduino-cli lib install`.
4. **Anything else** — reported as unresolved in the console. It is never
   guessed: a wrong install is worse than asking you.

You can also add libraries manually in the Library panel. Library names
are validated to registry-style names (letters/digits/space/`-`/`_` plus an
optional `@version`); URLs, paths and shell characters are rejected. If a
library fails to install, the runner logs it, continues, and reports it
again if compilation then fails — a failed install is never silent.

## Artifacts

- **ESP8266:** the application binary (`.bin`, flashed at `0x00000`).
- **ESP32:** bootloader (`0x1000`), partitions (`0x8000`), application
  (`0x10000`), plus the merged full-flash image (`0x00000`). The merged
  image is a complete flash image — it must be flashed as a whole, never
  as the app binary.
- Every artifact zip contains `manifest.json` (filename, size, sha256,
  type, flash offset per file) and `FLASH_INSTRUCTIONS.md` with the exact
  `esptool.py` command for your board.

Artifacts expire: 1 hour in the API server's memory, 1 day as a GitHub
artifact. Download links are per-build — you cannot download another
build's firmware (the server only serves `firmware-<yourBuildId>.zip`).

## Build limitations

- Max 20 files, 256 KB per file, 1 MB total per build.
- Only `.ino`, `.h`, `.hpp`, `.cpp`, `.c`, `.cc` files.
- One `.ino` entry point is required; the sketch folder must match its name.
- Compile timeout: 8 minutes in the runner, 10 minutes for the workflow.
- The public API limits dispatches to 5/hour per IP and 3 concurrent builds
  (env-configurable; see `docs/deployment.md`).
- `workflow_dispatch` inputs carry the sketch JSON; very large sketches
  (near the 1 MB cap) have not been proven to dispatch — if a large build
  fails at dispatch, try a smaller project. (Known open item, see
  `docs/PHASE-3B-AUDIT.md` M11.)
- The API server must be running somewhere with a `GITHUB_TOKEN` for
  compilation to work at all. Until then the Studio honestly shows
  "backend not connected" — it never fakes a compile.
