# Contributing to Rovixane Forge

Thanks for helping improve Rovixane Forge — a free, open-source online
firmware development and compilation platform for ESP8266 and ESP32
microcontrollers. This guide covers how to set up the project, what we
expect from contributions, and how to add a new board safely.

## Getting started

### Prerequisites

- [Node.js](https://nodejs.org/) v18 or newer
- [pnpm](https://pnpm.io/) v9 or newer

### Clone and install

```bash
git clone https://github.com/rovixane/rovixane-forge.git
cd rovixane-forge
pnpm install
# Approve build scripts for native dependencies (esbuild) if prompted
pnpm approve-builds --all
```

### Development, build, and test

```bash
pnpm dev      # Start the Vite dev server (http://localhost:5173)
pnpm build    # Type check (tsc) and bundle for production
pnpm preview  # Preview the production build locally
pnpm test     # Run the Vitest test suite
pnpm lint     # Run ESLint
```

The backend build API server (see `docs/DEPLOYMENT.md`) runs separately:

```bash
pnpm server   # Runs node server/index.js (default port 3001)
```

In development, Vite proxies `/api` requests to `http://localhost:3001`
(see `vite.config.ts`), so run both `pnpm dev` and `pnpm server` to
exercise the full compile flow locally.

## Coding style

- **TypeScript throughout.** The frontend is React 18 + TypeScript; keep
  new code typed. `pnpm build` runs `tsc`, so type errors fail the build.
- **Follow the existing structure:** pages in `src/pages/`, Build Studio
  components in `src/components/studio/`, shared state in Zustand stores
  under `src/stores/`, and board data in `src/data/`.
- **Honest UI, no fake compiler output.** A core project principle: the
  app must never simulate a build. If the backend is not connected, the UI
  shows a clear coming-soon / backend-not-connected state instead of
  fabricated logs or results. Do not add animations, messages, or fixtures
  that could be mistaken for a real compilation.
- **Keep the Forge animation honest too.** The Forge Engine visualization
  may preview its states in the UI, but it must not be wired to pretend a
  build is running.
- **Respect `prefers-reduced-motion`** in any new animation work.

## How to add a board

Boards live in the data-driven catalog in `src/data/boards.ts`. Each entry
is a `BoardSpec` with an `id`, `name`, `fqbn`, `family`, `category`,
`chip`, flash/RAM/CPU specs, connectivity flags, and a `verified` flag.

1. Add the board to the correct family/category section
   (ESP8266, ESP32 Classic, S2, S3, C3, C6, H2, P4, or Super Mini).
2. **Use a verified FQBN only.** The `fqbn` must be the exact Fully
   Qualified Board Name from the board's Arduino core
   (for example `esp32:esp32:esp32s3`). If you cannot confirm the FQBN
   against the Arduino core's board definitions, do not guess it.
3. **Unverified boards must be marked `verified: false`** and include a
   `verificationNote` explaining what is unconfirmed (for example, the
   required core version, or that the FQBN varies by manufacturer).
   See the existing unverified entries — ESP32-C6 XIAO, ESP32-P4 DevKit,
   ESP32-S3 Super Mini, and ESP32-C6 Super Mini — as examples.
4. Fill in specs only from the manufacturer's datasheet or the board's
   official documentation. Do not copy specs from a marketplace listing
   without cross-checking.
5. Run `pnpm build` and `pnpm test` to make sure the catalog still loads
   and board validation passes.

## How to submit a pull request

1. Fork the repository and create a branch from `main`
   (for example `git checkout -b add-board-esp32-c6-mini`).
2. Make focused changes — one board, feature, or fix per PR.
3. Run `pnpm build`, `pnpm test`, and `pnpm lint` before opening the PR.
4. Describe what changed and why in the PR description. If you added a
   board, say where you verified the FQBN and specs. If you changed build
   behaviour, say how you tested it.
5. Be ready to address review feedback; small follow-up commits on the
   same branch are fine.

## No secrets in PRs

- **Never include secrets, tokens, passwords, or API keys** in code,
  config files, test fixtures, screenshots, or commit messages.
- The GitHub token used by the compilation backend (`GITHUB_TOKEN`) is
  server-side only. Do not put it — or any token — in frontend code,
  `.env` files committed to the repo, or PR descriptions.
- If you accidentally commit a secret, tell a maintainer immediately so
  the secret can be revoked; removing it from a later commit is not
  enough, because it stays in Git history.

## Reporting issues

Open a GitHub Issue with a clear title, steps to reproduce, what you
expected, and what happened. For security problems, see `SECURITY.md`
instead of filing a public issue.
