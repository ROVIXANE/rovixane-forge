/**
 * ROVIXANE FORGE — Build API as a Supabase Edge Function (Deno).
 *
 * A faithful port of `server/index.js` (plain Node, zero dependencies) to
 * Deno for the user's free Supabase account — same routes, same JSON
 * shapes, same error codes, same states, same GitHub run matching by exact
 * run name `forge-<buildId>`, same stage derivation from job steps + runner
 * log markers, same CORS, same limits. See docs/supabase-backend.md for
 * the architecture and the (few) deliberate differences:
 *
 *   - State lives in Postgres (forge_builds / forge_rate_limits) instead
 *     of in-memory maps, because Edge Functions are stateless.
 *   - No 10 s run-bundle cache: GitHub is queried directly on every call.
 *   - Rate limiting is a fixed hourly window (date_trunc('hour')) via the
 *     forge_check_rate_limit() RPC, instead of the Node sliding window.
 *     The observable behaviour is the same: 429 + Retry-After.
 *
 * The browser never sees any token: GITHUB_TOKEN comes from Deno.env
 * (a Supabase secret) and is only used for server-side GitHub API calls.
 *
 * Routing: this ONE function serves every /api/* route. Supabase exposes
 * it at https://<ref>.supabase.co/functions/v1/api — the frontend calls
 * it with VITE_API_URL set to that origin, so paths stay /api/... .
 *
 * Testability: the handler is built by `createHandler(deps)`; tests inject
 * a stub GitHub fetch and an in-memory store. The `Deno.serve` entrypoint
 * at the bottom only runs when this file is the main module.
 */

import type { BoardLike } from "../_shared/buildValidation.shared.d.ts";
// @deno-types="../_shared/buildValidation.shared.d.ts"
import {
  createBoardResolver,
  validateBuildRequest,
} from "../_shared/buildValidation.shared.js";
import boardsData from "../_shared/boards.json" with { type: "json" };
import { ACTIVE_STATES, type BuildStore, PostgrestStore } from "./store.ts";

const BOARDS = boardsData as unknown as BoardLike[];
const resolveBoard = createBoardResolver(BOARDS);

const LOG_MAX_BYTES = 2 * 1024 * 1024; // cap on downloaded job-log text
const MAX_BODY_BYTES = 2 * 1024 * 1024;

const ACTIVE_STATE_SET = new Set<string>(ACTIVE_STATES);

export interface EdgeConfig {
  githubToken: string;
  githubRepo: string;
  githubBranch: string;
  rateLimitPerHour: number;
  maxConcurrentBuilds: number;
}

export interface HandlerDeps {
  /** Fetch used for GitHub API calls. Defaults to global fetch. */
  fetchFn?: typeof fetch;
  /** Postgres-backed store (production) or a fake (tests). */
  store: BuildStore;
  config: EdgeConfig;
}

export const DEFAULT_VERSION = "1.0.0-phase3b-edge";

export function configFromEnv(
  env: Record<string, string | undefined>,
): EdgeConfig {
  return {
    githubToken: env.GITHUB_TOKEN ?? env.GH_TOKEN ?? "",
    githubRepo: env.GITHUB_REPO ?? "ROVIXANE/rovixane-forge",
    githubBranch: env.GITHUB_BRANCH ?? "main",
    rateLimitPerHour: parseInt(env.FORGE_RATE_LIMIT_PER_HOUR ?? "5", 10),
    maxConcurrentBuilds: parseInt(env.FORGE_MAX_CONCURRENT_BUILDS ?? "3", 10),
  };
}

// ---------------------------------------------------------------------------
// Small response helpers (same shapes / headers as the Node server)
// ---------------------------------------------------------------------------

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

function jsonResponse(
  status: number,
  data: unknown,
  extraHeaders: Record<string, string> = {},
): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json",
      ...CORS_HEADERS,
      ...extraHeaders,
    },
  });
}

function errorResponse(
  status: number,
  message: string,
  details: Record<string, unknown> = {},
): Response {
  return jsonResponse(status, { success: false, error: message, ...details });
}

function clientIp(req: Request): string {
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0].trim();
  return req.headers.get("cf-connecting-ip") ?? "unknown";
}

// ---------------------------------------------------------------------------
// GitHub API
// ---------------------------------------------------------------------------

interface GitHubRun {
  id: number;
  name: string;
  status: string;
  conclusion: string | null;
  created_at: string;
  run_started_at: string;
  updated_at: string;
  html_url: string;
}

interface GitHubJob {
  id: number;
  status: string;
  steps?: Array<
    {
      name: string;
      status: string;
      conclusion: string | null;
      started_at?: string;
    }
  >;
}

interface RunBundle {
  run: GitHubRun | null;
  job: GitHubJob | null;
  logText: string | null;
}

export function createHandler(
  deps: HandlerDeps,
): (req: Request) => Promise<Response> {
  const { store, config } = deps;
  const fetchFn = deps.fetchFn ?? globalThis.fetch.bind(globalThis);
  const { githubToken, githubRepo, githubBranch } = config;

  function githubHeaders(): Record<string, string> {
    const headers: Record<string, string> = {
      Accept: "application/vnd.github+json",
      "User-Agent": "Rovixane-Forge-Build-API/1.0",
    };
    if (githubToken) headers.Authorization = `Bearer ${githubToken}`;
    return headers;
  }

  async function githubFetch(
    endpoint: string,
    options: RequestInit = {},
  ): Promise<Response> {
    const url = endpoint.startsWith("http")
      ? endpoint
      : `https://api.github.com${endpoint}`;
    return await fetchFn(url, {
      ...options,
      headers: {
        ...githubHeaders(),
        ...((options.headers as Record<string, string>) ?? {}),
      },
    });
  }

  /**
   * Fetch the workflow run + its first job + the job's log text for a build.
   * The workflow sets `run-name: forge-<buildId>`, so the run is matched by
   * exact name — never by time window. Returns nulls when nothing matches.
   */
  async function getRunBundle(
    buildId: string,
    knownRunId: number | null,
  ): Promise<RunBundle> {
    const bundle: RunBundle = { run: null, job: null, logText: null };

    const res = await githubFetch(
      `/repos/${githubRepo}/actions/workflows/compile.yml/runs?per_page=15`,
    );
    if (!res.ok) return bundle;
    const data = (await res.json()) as { workflow_runs?: GitHubRun[] };
    const runs = data.workflow_runs ?? [];

    const expectedName = `forge-${buildId}`;
    let run = runs.find((r) => r.name === expectedName) ?? null;
    if (!run && knownRunId) {
      run = runs.find((r) => r.id === knownRunId) ?? null;
    }
    if (!run) return bundle;
    bundle.run = run;

    const jobsRes = await githubFetch(
      `/repos/${githubRepo}/actions/runs/${run.id}/jobs?per_page=5`,
    );
    if (jobsRes.ok) {
      const jobsData = (await jobsRes.json()) as { jobs?: GitHubJob[] };
      bundle.job = (jobsData.jobs ?? [])[0] ?? null;
    }

    if (bundle.job) {
      const logsRes = await githubFetch(
        `/repos/${githubRepo}/actions/jobs/${bundle.job.id}/logs`,
      );
      if (logsRes.ok) {
        let text = await logsRes.text();
        if (text.length > LOG_MAX_BYTES) text = text.slice(-LOG_MAX_BYTES);
        bundle.logText = text;
      }
    }

    return bundle;
  }

  /**
   * Derive the spec build stage from real evidence only: the run status,
   * the job's step states, and markers in the runner's own log output.
   * Nothing here is a fabricated progress percentage.
   */
  function deriveStage(bundle: RunBundle): string {
    const { run, job, logText } = bundle;
    if (!run) return "queued";
    if (
      run.status === "queued" || run.status === "waiting" ||
      run.status === "requested"
    ) {
      return "queued";
    }
    if (run.status === "completed") {
      if (run.conclusion === "success") return "success";
      if (run.conclusion === "cancelled") return "cancelled";
      return "failed";
    }
    // In progress: refine from the log markers the runner writes.
    if (logText) {
      if (
        logText.includes("Inspecting generated binaries") ||
        logText.includes("Saved manifest.json")
      ) {
        return "packaging";
      }
      if (logText.includes("Compiling sketch for")) return "compiling";
      if (
        logText.includes("Resolving") && logText.includes("requested library")
      ) {
        return "resolving_dependencies";
      }
    }
    if (job && Array.isArray(job.steps)) {
      const step = (name: string) => job.steps!.find((s) => s.name === name);
      const compiling = step("Execute Firmware Compilation");
      if (compiling?.status === "in_progress") return "compiling";
      const packaging = step("Package Firmware Artifact");
      if (packaging?.status === "in_progress") return "packaging";
      const uploading = step("Upload Firmware Artifacts");
      if (uploading?.status === "in_progress") return "packaging";
    }
    return "preparing";
  }

  function mapRunToStatus(
    bundle: RunBundle,
  ): { status: string; stage: string } {
    const { run } = bundle;
    if (!run) return { status: "queued", stage: "queued" };
    const stage = deriveStage(bundle);
    if (run.status === "completed") {
      if (run.conclusion === "success") {
        return { status: "success", stage: "success" };
      }
      if (run.conclusion === "cancelled") {
        return { status: "cancelled", stage: "cancelled" };
      }
      return { status: "failed", stage: "failed" };
    }
    if (run.status === "in_progress") return { status: stage, stage };
    return { status: "queued", stage: "queued" };
  }

  async function listArtifactsForRun(
    runId: number,
  ): Promise<Array<{ id: number; name: string; size_in_bytes: number }>> {
    const artRes = await githubFetch(
      `/repos/${githubRepo}/actions/runs/${runId}/artifacts`,
    );
    if (!artRes.ok) return [];
    const artData = (await artRes.json()) as {
      artifacts?: Array<{ id: number; name: string; size_in_bytes: number }>;
    };
    return artData.artifacts ?? [];
  }

  function artifactItems(
    buildId: string,
    artifacts: Array<{ name: string; size_in_bytes: number }>,
  ) {
    return artifacts.map((a) => ({
      name: a.name,
      filename: `${a.name}.zip`,
      size: a.size_in_bytes,
      downloadUrl: `/api/build/${buildId}/download/${a.name}.zip`,
      type: "zip",
    }));
  }

  function parseLogLines(fullLogText: string) {
    const lines = fullLogText.split("\n");
    const formattedLogs: Array<
      { id: string; timestamp: string; level: string; message: string }
    > = [];
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();
      if (!line) continue;
      if (line.includes("##[group]") || line.includes("##[endgroup]")) continue;
      let level = "info";
      if (
        line.includes("[ERROR]") || line.includes("error:") ||
        line.includes("fatal error:")
      ) {
        level = "error";
      } else if (line.includes("[WARN]") || line.includes("warning:")) {
        level = "warn";
      } else if (line.includes("[SUCCESS]") || line.includes("succeeded")) {
        level = "success";
      } else if (line.includes("[DEBUG]")) {
        level = "debug";
      }
      let ts = new Date().toISOString();
      let msg = line;
      const tsMatch = line.match(
        /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d+Z)\s+(.*)$/,
      );
      if (tsMatch) {
        ts = tsMatch[1];
        msg = tsMatch[2];
      }
      formattedLogs.push({ id: String(i), timestamp: ts, level, message: msg });
    }
    return formattedLogs;
  }

  // -------------------------------------------------------------------------
  // Route handlers
  // -------------------------------------------------------------------------

  async function handleHealth(): Promise<Response> {
    const isConfigured = Boolean(githubToken);
    let activeBuilds = 0;
    try {
      activeBuilds = await store.countActiveBuilds();
    } catch {
      // Health must answer even if Postgres is briefly unreachable.
      activeBuilds = 0;
    }
    return jsonResponse(200, {
      status: isConfigured ? "ok" : "unconfigured",
      backendConfigured: isConfigured,
      runner: "github-actions",
      repo: githubRepo,
      branch: githubBranch,
      version: DEFAULT_VERSION,
      limits: {
        maxBuildsPerHourPerIp: config.rateLimitPerHour,
        maxConcurrentBuilds: config.maxConcurrentBuilds,
        activeBuilds,
      },
    });
  }

  async function handleBuildSubmit(req: Request): Promise<Response> {
    // 413 early when the declared length already exceeds the cap.
    const contentLength = parseInt(
      req.headers.get("content-length") ?? "0",
      10,
    );
    if (contentLength > MAX_BODY_BYTES) {
      return errorResponse(413, "Request body exceeds the 2 MB limit.", {
        code: "BODY_TOO_LARGE",
      });
    }
    let rawBody: string;
    try {
      rawBody = await req.text();
    } catch {
      return errorResponse(400, "Invalid JSON payload.");
    }
    if (new TextEncoder().encode(rawBody).length > MAX_BODY_BYTES) {
      return errorResponse(413, "Request body exceeds the 2 MB limit.", {
        code: "BODY_TOO_LARGE",
      });
    }

    let payload: unknown;
    try {
      payload = JSON.parse(rawBody);
    } catch {
      return errorResponse(400, "Invalid JSON payload.");
    }

    // 1. Strict input validation (same rules as the browser + Node server).
    const validation = validateBuildRequest(payload, resolveBoard);
    if (!validation.valid) {
      return errorResponse(400, validation.error, { code: validation.code });
    }

    const { sanitizedRequest } = validation;
    const { buildId, boardId, fqbn, files, libraries } = sanitizedRequest;

    // 2. Duplicate active buildId — a replayed or colliding id must not
    // silently overwrite another build's tracking row.
    const existing = await store.getBuild(buildId);
    if (existing && existing.status && ACTIVE_STATE_SET.has(existing.status)) {
      return errorResponse(409, `Build "${buildId}" is already in progress.`, {
        code: "DUPLICATE_BUILD_ID",
      });
    }

    // 3. Abuse control: per-IP rate limit, then the global concurrency cap.
    const ip = clientIp(req);
    const rate = await store.checkRateLimit(ip, config.rateLimitPerHour);
    if (!rate.allowed) {
      return jsonResponse(
        429,
        {
          success: false,
          error: "Too many build requests from this address. Try again later.",
          code: "RATE_LIMITED",
          retryAfterSeconds: rate.retryAfter,
        },
        { "Retry-After": String(rate.retryAfter) },
      );
    }
    if ((await store.countActiveBuilds()) >= config.maxConcurrentBuilds) {
      return errorResponse(
        503,
        "The build queue is full. Try again in a few minutes.",
        {
          code: "QUEUE_FULL",
        },
      );
    }

    // 4. Check if GitHub backend is configured.
    if (!githubToken) {
      return errorResponse(
        503,
        "GitHub Actions dispatch backend is not configured on the server. Set GITHUB_TOKEN environment variable.",
        { code: "BACKEND_NOT_CONFIGURED", backendConfigured: false },
      );
    }

    // 5. Dispatch workflow on GitHub Actions.
    try {
      const sketchPayload = JSON.stringify({
        buildId,
        boardId,
        fqbn,
        files,
        libraries: libraries || [],
      });

      const dispatchRes = await githubFetch(
        `/repos/${githubRepo}/actions/workflows/compile.yml/dispatches`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            ref: githubBranch,
            inputs: {
              build_id: buildId,
              board_id: boardId,
              fqbn,
              sketch_json: sketchPayload,
            },
          }),
        },
      );

      if (!dispatchRes.ok) {
        const errText = await dispatchRes.text();
        return errorResponse(
          dispatchRes.status,
          `GitHub dispatch failed: ${errText}`,
        );
      }

      await store.createBuild({
        build_id: buildId,
        board_id: boardId,
        fqbn,
        status: "queued",
        stage: "queued",
        run_id: null,
        artifact_id: null,
        html_url: null,
      });

      return jsonResponse(202, {
        success: true,
        buildId,
        status: "queued",
        stage: "queued",
        message:
          "Compilation job dispatched to GitHub Actions isolated runner.",
      });
    } catch (err) {
      return errorResponse(
        500,
        `Dispatch exception: ${(err as Error).message}`,
      );
    }
  }

  async function handleBuildStatus(buildId: string): Promise<Response> {
    const record = await store.getBuild(buildId);

    if (!githubToken) {
      return jsonResponse(200, {
        buildId,
        status: record?.status ?? "idle",
        stage: record?.stage ?? "idle",
        backendConfigured: false,
        message: "Backend not configured",
      });
    }

    try {
      const bundle = await getRunBundle(buildId, record?.run_id ?? null);
      if (!bundle.run && !record) {
        return errorResponse(404, `No build found with id "${buildId}".`, {
          code: "BUILD_NOT_FOUND",
        });
      }
      if (!bundle.run) {
        return jsonResponse(200, {
          buildId,
          status: "queued",
          stage: "queued",
          message: "Waiting for GitHub Actions runner to initialize...",
        });
      }

      const { status, stage } = mapRunToStatus(bundle);
      const run = bundle.run;
      if (record) {
        await store.updateBuild(buildId, {
          run_id: run.id,
          html_url: run.html_url,
          status,
          stage,
        });
      }

      let artifacts: ReturnType<typeof artifactItems> = [];
      if (status === "success") {
        const all = await listArtifactsForRun(run.id);
        const target = all.find((a) =>
          a.name === `firmware-${buildId}` || a.name.startsWith("firmware-")
        );
        if (target) {
          if (record) {
            await store.updateBuild(buildId, { artifact_id: target.id });
          }
          artifacts = artifactItems(buildId, [target]);
        }
      }

      return jsonResponse(200, {
        buildId,
        status,
        stage,
        runId: run.id,
        htmlUrl: run.html_url,
        startedAt: run.run_started_at || run.created_at,
        completedAt: run.conclusion ? run.updated_at : undefined,
        artifacts,
        backendConfigured: true,
      });
    } catch (err) {
      return errorResponse(
        500,
        `Failed to retrieve build status: ${(err as Error).message}`,
      );
    }
  }

  async function handleBuildLogs(buildId: string): Promise<Response> {
    const record = await store.getBuild(buildId);
    if (!githubToken) {
      return jsonResponse(200, {
        buildId,
        logs: [],
        complete: true,
        backendConfigured: false,
      });
    }

    try {
      const bundle = await getRunBundle(buildId, record?.run_id ?? null);
      if (!bundle.run && !record) {
        return errorResponse(404, `No build found with id "${buildId}".`, {
          code: "BUILD_NOT_FOUND",
        });
      }
      if (!bundle.run) {
        return jsonResponse(200, {
          buildId,
          logs: [
            {
              id: "1",
              timestamp: new Date().toISOString(),
              level: "info",
              message: "Queued on GitHub Actions runner...",
            },
          ],
          complete: false,
        });
      }

      const job = bundle.job;
      if (!job) {
        return jsonResponse(200, { buildId, logs: [], complete: false });
      }

      if (bundle.logText) {
        return jsonResponse(200, {
          buildId,
          logs: parseLogLines(bundle.logText).slice(-250),
          complete: job.status === "completed",
        });
      }

      // Step logs may not be available yet if running — report step states.
      const stepLogs = (job.steps ?? []).map((step, idx) => ({
        id: String(idx),
        timestamp: step.started_at ?? new Date().toISOString(),
        level: step.conclusion === "failure"
          ? "error"
          : step.status === "completed"
          ? "success"
          : "info",
        message: `Step: ${step.name} (${step.status}${
          step.conclusion ? ` - ${step.conclusion}` : ""
        })`,
      }));
      return jsonResponse(200, {
        buildId,
        logs: stepLogs,
        complete: job.status === "completed",
      });
    } catch (err) {
      return errorResponse(
        500,
        `Log retrieval error: ${(err as Error).message}`,
      );
    }
  }

  async function handleBuildArtifacts(buildId: string): Promise<Response> {
    if (!githubToken) {
      return errorResponse(503, "GitHub backend not configured");
    }
    try {
      const record = await store.getBuild(buildId);
      const bundle = await getRunBundle(buildId, record?.run_id ?? null);
      if (!bundle.run && !record) {
        return errorResponse(404, `No build found with id "${buildId}".`, {
          code: "BUILD_NOT_FOUND",
        });
      }
      if (!bundle.run) {
        return jsonResponse(200, { buildId, artifacts: [] });
      }
      const { status } = mapRunToStatus(bundle);
      if (status !== "success") {
        return jsonResponse(200, { buildId, artifacts: [], status });
      }
      const all = await listArtifactsForRun(bundle.run.id);
      const target = all.find((a) =>
        a.name === `firmware-${buildId}` || a.name.startsWith("firmware-")
      );
      return jsonResponse(200, {
        buildId,
        artifacts: target ? artifactItems(buildId, [target]) : [],
      });
    } catch (err) {
      return errorResponse(
        500,
        `Artifact listing failed: ${(err as Error).message}`,
      );
    }
  }

  async function resolveArtifactId(
    buildId: string,
    artifactName: string,
  ): Promise<number | null> {
    // Only the firmware zip for this exact build may be downloaded. Anything
    // else — another build's artifact, an arbitrary id — is a 404.
    if (artifactName !== `firmware-${buildId}.zip`) return null;
    const record = await store.getBuild(buildId);
    if (record?.artifact_id) return record.artifact_id;
    const bundle = await getRunBundle(buildId, record?.run_id ?? null);
    if (!bundle.run) return null;
    const all = await listArtifactsForRun(bundle.run.id);
    const target = all.find((a) => a.name === `firmware-${buildId}`);
    if (target && record) {
      await store.updateBuild(buildId, { artifact_id: target.id });
    }
    return target ? target.id : null;
  }

  async function handleBuildDownload(
    buildId: string,
    artifactName: string,
  ): Promise<Response> {
    if (!githubToken) {
      return errorResponse(503, "GitHub backend not configured");
    }
    try {
      const artifactId = await resolveArtifactId(buildId, artifactName);
      if (!artifactId) {
        return errorResponse(404, "Artifact not found for this build.", {
          code: "ARTIFACT_NOT_FOUND",
        });
      }
      const downloadRes = await githubFetch(
        `/repos/${githubRepo}/actions/artifacts/${artifactId}/zip`,
      );
      if (!downloadRes.ok) {
        return errorResponse(
          downloadRes.status,
          "Failed to download artifact from GitHub.",
        );
      }
      // Stream the body through instead of buffering the whole ZIP in memory.
      if (downloadRes.body) {
        return new Response(downloadRes.body, {
          status: 200,
          headers: {
            "Content-Type": "application/zip",
            "Content-Disposition":
              `attachment; filename="firmware-${buildId}.zip"`,
            ...CORS_HEADERS,
          },
        });
      }
      const arrayBuffer = await downloadRes.arrayBuffer();
      return new Response(arrayBuffer, {
        status: 200,
        headers: {
          "Content-Type": "application/zip",
          "Content-Disposition":
            `attachment; filename="firmware-${buildId}.zip"`,
          ...CORS_HEADERS,
        },
      });
    } catch (err) {
      return errorResponse(
        500,
        `Artifact streaming failed: ${(err as Error).message}`,
      );
    }
  }

  async function handleBuildCancel(buildId: string): Promise<Response> {
    if (!githubToken) {
      return errorResponse(503, "GitHub backend not configured");
    }
    try {
      const record = await store.getBuild(buildId);
      const bundle = await getRunBundle(buildId, record?.run_id ?? null);
      if (!bundle.run && !record) {
        return errorResponse(404, `No build found with id "${buildId}".`, {
          code: "BUILD_NOT_FOUND",
        });
      }
      if (bundle.run && bundle.run.status !== "completed") {
        const cancelRes = await githubFetch(
          `/repos/${githubRepo}/actions/runs/${bundle.run.id}/cancel`,
          { method: "POST" },
        );
        if (!cancelRes.ok && cancelRes.status !== 409) {
          return errorResponse(
            cancelRes.status,
            "Failed to cancel the workflow run.",
          );
        }
      }
      if (record) {
        await store.updateBuild(buildId, {
          status: "cancelled",
          stage: "cancelled",
        });
      }
      return jsonResponse(200, {
        buildId,
        status: "cancelled",
        stage: "cancelled",
      });
    } catch (err) {
      return errorResponse(500, `Cancel failed: ${(err as Error).message}`);
    }
  }

  // -------------------------------------------------------------------------
  // Router
  // -------------------------------------------------------------------------

  const buildIdPattern = "[a-zA-Z0-9_\\-]+";

  // The branches return promises (or a plain Response for preflight/404),
  // which async wraps uniformly.
  // deno-lint-ignore require-await
  const dispatch = async (req: Request): Promise<Response> => {
    // Handle CORS preflight
    if (req.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: { ...CORS_HEADERS } });
    }

    const url = new URL(req.url);
    // Supabase serves this function at /functions/v1/<name>/..., so the
    // live pathname is e.g. /functions/v1/api/api/health while local
    // `deno run` and the tests call /api/health directly. Strip the
    // platform prefix so both shapes route the same way.
    const pathname = url.pathname.replace(/^\/functions\/v1\/[^/]+/, "") || "/";

    if (req.method === "GET" && pathname === "/api/health") {
      return handleHealth();
    }

    if (req.method === "POST" && pathname === "/api/build") {
      return handleBuildSubmit(req);
    }

    const statusMatch = pathname.match(
      new RegExp(`^/api/build/(${buildIdPattern})/status$`),
    );
    const canonicalMatch = pathname.match(
      new RegExp(`^/api/build/(${buildIdPattern})$`),
    );
    if (req.method === "GET" && (statusMatch || canonicalMatch)) {
      return handleBuildStatus((statusMatch ?? canonicalMatch)![1]);
    }

    const logsMatch = pathname.match(
      new RegExp(`^/api/build/(${buildIdPattern})/logs$`),
    );
    if (req.method === "GET" && logsMatch) {
      return handleBuildLogs(logsMatch[1]);
    }

    const artifactsMatch = pathname.match(
      new RegExp(`^/api/build/(${buildIdPattern})/artifacts$`),
    );
    if (req.method === "GET" && artifactsMatch) {
      return handleBuildArtifacts(artifactsMatch[1]);
    }

    const downloadMatch = pathname.match(
      new RegExp(`^/api/build/(${buildIdPattern})/download/(.+)$`),
    );
    if (req.method === "GET" && downloadMatch) {
      return handleBuildDownload(
        downloadMatch[1],
        decodeURIComponent(downloadMatch[2]),
      );
    }

    // Legacy alias: GET /api/build/:id/artifact → the firmware zip download.
    const artifactMatch = pathname.match(
      new RegExp(`^/api/build/(${buildIdPattern})/artifact$`),
    );
    if (req.method === "GET" && artifactMatch) {
      return handleBuildDownload(
        artifactMatch[1],
        `firmware-${artifactMatch[1]}.zip`,
      );
    }

    const cancelMatch = pathname.match(
      new RegExp(`^/api/build/(${buildIdPattern})/cancel$`),
    );
    if (req.method === "POST" && cancelMatch) {
      return handleBuildCancel(cancelMatch[1]);
    }

    return errorResponse(404, "Not Found");
  };

  // Safety net: a store or GitHub failure that escapes a handler must still
  // answer with a JSON error, never a bare "Internal Server Error" from the
  // runtime (e.g. PostgREST unreachable, or the Supabase secrets unset).
  return async (req: Request): Promise<Response> => {
    try {
      return await dispatch(req);
    } catch (err) {
      console.error("[Rovixane Forge] Unhandled handler error:", err);
      return errorResponse(500, `Request failed: ${(err as Error).message}`);
    }
  };
}

// ---------------------------------------------------------------------------
// Entrypoint — only when run by `supabase functions serve` / Deno Deploy.
// Importing this module from tests does not start a server.
// ---------------------------------------------------------------------------

if (import.meta.main) {
  const env: Record<string, string | undefined> = {};
  for (
    const key of [
      "GITHUB_TOKEN",
      "GH_TOKEN",
      "GITHUB_REPO",
      "GITHUB_BRANCH",
      "FORGE_RATE_LIMIT_PER_HOUR",
      "FORGE_MAX_CONCURRENT_BUILDS",
      "SUPABASE_URL",
      "SUPABASE_SERVICE_ROLE_KEY",
    ]
  ) {
    env[key] = Deno.env.get(key);
  }
  const supabaseUrl = env.SUPABASE_URL ?? "";
  const serviceRoleKey = env.SUPABASE_SERVICE_ROLE_KEY ?? "";
  if (!supabaseUrl || !serviceRoleKey) {
    console.error(
      "[Rovixane Forge] SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY are not set; " +
        "Postgres-backed state is unavailable (health still answers, builds will fail).",
    );
  }
  const handler = createHandler({
    store: new PostgrestStore(supabaseUrl, serviceRoleKey),
    config: configFromEnv(env),
  });
  Deno.serve(handler);
}
