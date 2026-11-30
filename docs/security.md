# Security

## Threat model

User-submitted Arduino source code is **untrusted**. It may be malicious.
The system assumes an attacker will try to: run code on our machines, steal
the GitHub token, read or overwrite other users' builds, flood the service,
and smuggle commands through filenames, FQBNs, and library names.

## What protects what

| Threat | Protection |
| --- | --- |
| Token theft | `GITHUB_TOKEN` lives only in the API server's environment. It is never sent to the browser, never embedded in the frontend bundle, never committed, and never appears in a workflow input. The frontend calls only the API server. |
| Code execution on our machines | Submitted code is **compiled, never executed**. Compilation happens on an ephemeral GitHub Actions runner (`ubuntu-latest`) that is discarded after the run. There is no self-hosted runner and no `pull_request_target` anywhere. |
| Command injection via FQBN / library / filename | All three are validated against allowlists in `buildValidation.shared.js` (shared by browser, server, and runner). The runner invokes Arduino CLI with argv arrays, never shell strings. Library names must be registry-style (`^[A-Za-z0-9][A-Za-z0-9 _\-]*(@version)?$`) — no `/`, `:`, `$`, backticks, `;`, `&`, `\|`. |
| Path traversal | Filenames may not contain `/`, `\`, or `..`; build ids match `^[a-zA-Z0-9_\-]{6,64}$`; the runner writes only inside `build-<id>/`. ZIP import on the frontend is validated the same way (`src/utils/projects.ts`). |
| Workflow injection | Dispatch inputs are parsed from an environment variable in the workflow (`node -e` reading `process.env`), never interpolated into shell. The workflow file itself can only change via a push to `main` — the API server cannot modify workflows. |
| Cross-build access | Artifact download only serves `firmware-<yourBuildId>.zip` for the build id in the URL; any other name is a 404. Run matching is by exact `run-name: forge-<buildId>`, never by time window. |
| Abuse / flooding | Per-IP dispatch rate limit (5/hour, env-configurable) and a global concurrent-build cap (3). The workflow caps each job at 10 minutes and the runner caps compilation at 8 minutes. Input caps: 20 files, 256 KB/file, 1 MB total. |
| Stale / leaked data | Builds expire from server memory after 1 hour; GitHub artifacts expire after 1 day; the runner deletes its whole workspace (`if: always()`) after upload; the runner also removes its intermediate temp dir after compiling. No database, no build history, no stored source. |
| Supply chain | Arduino CLI is installed from a pinned release (1.3.1) with its sha256 verified in the workflow — never `curl \| sh` of a rolling script. Actions are pinned to major versions (`actions/checkout@v4`, etc.). |
| Log flooding | Job logs are capped at 2 MB before parsing; only the last 250 lines are returned to the browser. |

## What is NOT protected (known limits)

- **The public API has no authentication** (by design: no login). Anyone
  can dispatch builds up to the rate limit. The rate limit and concurrency
  cap are the whole defence. If abuse grows, put the API behind an edge
  proxy with stronger throttling, CAPTCHA, or API keys — do not add user
  accounts to the product to fix this.
- **Rate limiting is per-process, in-memory.** Two server instances do not
  share limits, and a restart resets them. Fine for one small server;
  revisit if the API is ever scaled out.
- **`arduino-cli lib install` fetches arbitrary registry packages by name.**
  A malicious library name that exists in the registry would be compiled
  into the requester's own firmware — it runs on their board, not on our
  machines. The registry lookup is the trust boundary; we do not audit
  library contents.
- **The GitHub token's blast radius** is whatever the token can do. Use a
  fine-grained PAT scoped to this repo with Actions: Read and write only,
  and rotate it if it ever leaks. A classic PAT with `repo` scope can do
  far more — avoid it.
- **Dispatch payload size** (up to 1 MB of source in a `workflow_dispatch`
  input) is untested at the top end; see `docs/compiler-backend.md`.

## Reporting a vulnerability

Do not open a public issue with exploit details. Contact the maintainer
(Imran Rafi, https://github.com/ROVIXANE) privately with a description and,
if possible, a minimal reproduction. Rotate any exposed token immediately;
deleting a commit does not remove it from Git history.

## Secrets hygiene

- Never put secrets in frontend code, committed config, test fixtures, or
  pull requests. Anything shipped to the browser is public by definition.
- `.env` files are gitignored. The server reads its token from the
  environment only.
- If a secret is ever committed, revoke it first, then rewrite history —
  in that order.
