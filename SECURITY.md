# Security Policy

## Supported versions

Rovixane Forge is under active development on the `main` branch. Security
fixes are applied to `main`; there are currently no separate maintained
release branches.

## No secrets in the frontend or in pull requests

- **Never put secrets, tokens, passwords, or API keys in frontend code,
  committed config files, test fixtures, or pull requests.** Anything
  shipped to the browser is public by definition.
- The GitHub token that powers the compilation backend (`GITHUB_TOKEN`)
  is **server-side only**. It lives in the environment of the machine
  running `server/index.js` and is never sent to the browser, embedded
  in the frontend bundle, or committed to the repository.
- If you accidentally commit a secret, report it immediately (see below)
  so it can be revoked. Deleting it in a later commit does not remove it
  from Git history.

## Threat model: submitted source is treated as hostile

Users submit arbitrary Arduino C/C++ source code for compilation. The
project assumes that submitted code may be malicious and must never be
trusted:

- Source is compiled only on **isolated GitHub Actions runners**
  (`ubuntu-latest`, via `.github/workflows/compile.yml`), never on the
  server that accepts the request and never in the user's browser.
- The backend server (`server/index.js`) only validates the request and
  dispatches the workflow through the GitHub API; it does not execute
  submitted code.
- Compilation runs are capped by the workflow's `timeout-minutes: 10`,
  and concurrent builds for the same build ID are cancelled
  (`cancel-in-progress: true`).

## Input validation and injection protections

Build requests are strictly validated before dispatch
(`src/utils/buildValidation.ts`, enforced by `server/index.js`):

- **Path traversal:** filenames must match a strict whitelist pattern
  (`/^[a-zA-Z0-9_\-\.]+$/`) and are rejected if they contain `..`, `/`,
  or `\`. The build runner re-checks filenames before writing any file.
- **File types and sizes:** only `.ino`, `.h`, `.hpp`, `.cpp`, `.c`, and
  `.cc` files are accepted; at most 20 files, 256 KB per file, 1 MB
  total. The server also rejects request bodies over 2 MB.
- **Command injection:** FQBNs and library names are validated against
  the board catalog and an allowlist before they reach any shell command.
  The build runner verifies the FQBN against the installed Arduino core
  definitions (`arduino-cli board details`) before compiling, and the
  compile step itself uses argument-array execution (`spawnSync`) rather
  than shell string interpolation.
- **Board verification:** unverified boards (marked `verified: false` in
  `src/data/boards.ts`) are blocked from compilation until their FQBN is
  confirmed.

## Data handling and retention

- **No permanent storage of source code.** The backend keeps build state
  only in an in-memory map (`activeBuilds`) that is purged for entries
  older than 1 hour, and it uses no database.
- **Firmware artifacts expire after 1 day.** The compile workflow
  uploads build output with `retention-days: 1`
  (`actions/upload-artifact@v4`), after which GitHub deletes it.
- **Logs are real, not fabricated.** Build logs streamed to the UI come
  from the actual GitHub Actions run. When the backend is not configured,
  the API reports `backendConfigured: false` and the UI shows an honest
  not-connected state — it never invents compiler output.

## How to report a vulnerability

**Do not open a public GitHub Issue for a security vulnerability.**

Instead, report it privately through one of these channels:

- **GitHub Security Advisories** — use the "Report a vulnerability"
  option on the repository's Security tab
  (`https://github.com/rovixane/rovixane-forge/security/advisories/new`),
  or
- **GitHub Issues** — only if the issue is not sensitive; if you are
  unsure whether it is sensitive, use a Security Advisory.

Please include a description of the vulnerability, steps to reproduce it,
and the impact you believe it has. We will acknowledge the report,
investigate, and fix confirmed issues on `main`. There is no bug bounty
program.

> Note: no security contact email address is published for this project.
> Do not invent or guess one — use the GitHub channels above.
