/**
 * ROVIXANE FORGE — Supabase Edge Function tests (Deno).
 *
 * Mirrors tests/apiDispatch.test.ts (the Node server's stubbed-GitHub suite)
 * against the Edge Function handler: same fake GitHub API, same cases, same
 * expected status codes and error codes. Differences from the Node suite:
 *
 *   - No HTTP server: the handler is called directly with Request objects.
 *   - No in-memory maps: an in-memory fake BuildStore stands in for
 *     Postgres (the real PostgrestStore is only exercised against a live
 *     project — see docs/supabase-backend.md).
 *   - Rate limit uses the same sliding-window semantics as the Node
 *     server; production Postgres uses a fixed hourly window via the
 *     forge_check_rate_limit() RPC (same observable behaviour: 429 +
 *     Retry-After).
 *
 * Run:  deno test --allow-read --allow-env --allow-net supabase/functions/api/index.test.ts
 * (from the repo root; --allow-net is only for fetching jsr:@std/assert
 * on first run — no test makes a real network call.)
 */

// deno-lint-ignore no-import-prefix
import { assert, assertEquals, assertStringIncludes } from "jsr:@std/assert@1";
import { createHandler } from "./index.ts";
import type { BuildRecord, BuildStore, RateLimitResult } from "./store.ts";

// ---------------------------------------------------------------------------
// In-memory fake store (same semantics as the Node server's maps)
// ---------------------------------------------------------------------------

const ACTIVE = new Set([
  "queued",
  "preparing",
  "resolving_dependencies",
  "compiling",
  "packaging",
]);

class FakeStore implements BuildStore {
  readonly builds = new Map<string, BuildRecord>();
  readonly stampsByIp = new Map<string, number[]>();

  getBuild(buildId: string): Promise<BuildRecord | null> {
    return Promise.resolve(this.builds.get(buildId) ?? null);
  }

  createBuild(
    rec: Omit<BuildRecord, "created_at" | "updated_at">,
  ): Promise<void> {
    const now = new Date().toISOString();
    this.builds.set(rec.build_id, { ...rec, created_at: now, updated_at: now });
    return Promise.resolve();
  }

  updateBuild(buildId: string, patch: Partial<BuildRecord>): Promise<void> {
    const existing = this.builds.get(buildId);
    if (existing) {
      this.builds.set(buildId, {
        ...existing,
        ...patch,
        updated_at: new Date().toISOString(),
      });
    }
    return Promise.resolve();
  }

  countActiveBuilds(): Promise<number> {
    let count = 0;
    for (const b of this.builds.values()) {
      if (ACTIVE.has(b.status)) count++;
    }
    return Promise.resolve(count);
  }

  checkRateLimit(ip: string, limitPerHour: number): Promise<RateLimitResult> {
    const now = Date.now();
    const windowStart = now - 60 * 60 * 1000;
    const stamps = (this.stampsByIp.get(ip) ?? []).filter((t) =>
      t > windowStart
    );
    if (stamps.length >= limitPerHour) {
      this.stampsByIp.set(ip, stamps);
      const retryAfter = Math.max(
        1,
        Math.ceil((stamps[0] + 60 * 60 * 1000 - now) / 1000),
      );
      return Promise.resolve({ allowed: false, retryAfter });
    }
    stamps.push(now);
    this.stampsByIp.set(ip, stamps);
    return Promise.resolve({ allowed: true, retryAfter: 0 });
  }
}

// ---------------------------------------------------------------------------
// Fake GitHub API (same stub as tests/apiDispatch.test.ts)
// ---------------------------------------------------------------------------

interface FakeRun {
  id: number;
  name: string;
  status: "queued" | "in_progress" | "completed";
  conclusion: string | null;
  created_at: string;
  run_started_at: string;
  updated_at: string;
  html_url: string;
}

const fakeRuns: FakeRun[] = [];
let nextRunId = 1000;

const RUNNER_LOG = [
  "2026-12-01T02:00:00.0000000Z [INFO] Build payload re-validated against board catalog and FQBN allowlist.",
  "2026-12-01T02:00:01.0000000Z [INFO] Resolving 1 requested library dependencies...",
  '2026-12-01T02:00:02.0000000Z [INFO] Installed library: "ArduinoJson"',
  "2026-12-01T02:00:03.0000000Z [INFO] Compiling sketch for esp8266:esp8266:nodemcuv2...",
].join("\n");

function fakeJob() {
  return {
    id: 555,
    status: "completed",
    steps: [
      {
        name: "Execute Firmware Compilation",
        status: "completed",
        conclusion: "success",
        started_at: "2026-12-01T02:00:03Z",
      },
      {
        name: "Package Firmware Artifact",
        status: "completed",
        conclusion: "success",
        started_at: "2026-12-01T02:00:51Z",
      },
    ],
  };
}

// The stub is synchronous by nature (no real I/O) but must satisfy the
// async fetch signature the handler awaits.
// deno-lint-ignore require-await
async function fakeGitHubFetch(
  url: string,
  options: RequestInit = {},
): Promise<Response> {
  const method = (options.method ?? "GET").toUpperCase();

  if (
    url.includes("/actions/workflows/compile.yml/dispatches") &&
    method === "POST"
  ) {
    const body = JSON.parse(options.body as string);
    const buildId = body.inputs.build_id as string;
    fakeRuns.unshift({
      id: nextRunId++,
      name: `forge-${buildId}`,
      status: "in_progress",
      conclusion: null,
      created_at: new Date().toISOString(),
      run_started_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      html_url:
        `https://github.com/ROVIXANE/rovixane-forge/actions/runs/${nextRunId}`,
    });
    return new Response(null, { status: 204 });
  }

  if (url.includes("/actions/workflows/compile.yml/runs")) {
    return new Response(JSON.stringify({ workflow_runs: fakeRuns }), {
      status: 200,
    });
  }

  const cancelMatch = url.match(/\/actions\/runs\/(\d+)\/cancel$/);
  if (cancelMatch && method === "POST") {
    const run = fakeRuns.find((r) => r.id === Number(cancelMatch[1]));
    if (run) {
      run.status = "completed";
      run.conclusion = "cancelled";
    }
    return new Response(null, { status: 202 });
  }

  const jobsMatch = url.match(/\/actions\/runs\/(\d+)\/jobs/);
  if (jobsMatch) {
    return new Response(JSON.stringify({ jobs: [fakeJob()] }), { status: 200 });
  }

  if (url.includes("/actions/jobs/") && url.endsWith("/logs")) {
    return new Response(RUNNER_LOG, { status: 200 });
  }

  const artListMatch = url.match(/\/actions\/runs\/(\d+)\/artifacts/);
  if (artListMatch) {
    const run = fakeRuns.find((r) => r.id === Number(artListMatch[1]));
    const buildId = run ? run.name.replace(/^forge-/, "") : "unknown";
    return new Response(
      JSON.stringify({
        artifacts: [{
          id: 99,
          name: `firmware-${buildId}`,
          size_in_bytes: 197095,
          expired: false,
        }],
      }),
      { status: 200 },
    );
  }

  if (url.includes("/actions/artifacts/") && url.endsWith("/zip")) {
    return new Response("FAKEZIP", {
      status: 200,
      headers: { "Content-Type": "application/zip" },
    });
  }

  return new Response("not found", { status: 404 });
}

// ---------------------------------------------------------------------------
// Handler under test
// ---------------------------------------------------------------------------

const store = new FakeStore();
const handler = createHandler({
  fetchFn: fakeGitHubFetch as typeof fetch,
  store,
  config: {
    githubToken: "test-token-for-phase3b",
    githubRepo: "ROVIXANE/rovixane-forge",
    githubBranch: "main",
    rateLimitPerHour: 3,
    maxConcurrentBuilds: 10,
  },
});

const validBuild = (buildId: string) => ({
  buildId,
  boardId: "esp8266-nodemcuv2",
  fqbn: "esp8266:esp8266:nodemcuv2",
  files: [{ name: "Blink.ino", content: "void setup() {} void loop() {}" }],
  libraries: [],
});

async function call(
  path: string,
  init: RequestInit = {},
): Promise<{ res: Response; data: Record<string, unknown> }> {
  const res = await handler(new Request(`https://edge.test${path}`, init));
  const text = await res.text();
  let data: Record<string, unknown> = {};
  try {
    data = JSON.parse(text) as Record<string, unknown>;
  } catch {
    data = { _raw: text };
  }
  return { res, data };
}

Deno.test("GET /api/health reports phase3b and the configured limits", async () => {
  const { res, data } = await call("/api/health");
  assertEquals(res.status, 200);
  assertStringIncludes(data.version as string, "phase3b");
  assertEquals(data.backendConfigured, true);
  const limits = data.limits as Record<string, number>;
  assertEquals(limits.maxBuildsPerHourPerIp, 3);
  assertEquals(limits.maxConcurrentBuilds, 10);
});

Deno.test("routes work under the live Supabase path prefix /functions/v1/api", async () => {
  // Regression: the first live deploy 404'd every route because Supabase
  // serves the function at /functions/v1/api/... while the router only
  // matched bare /api/... paths. Both shapes must route the same way.
  const { res, data } = await call("/functions/v1/api/api/health");
  assertEquals(res.status, 200);
  assertStringIncludes(data.version as string, "phase3b");
  const unknown = await call("/functions/v1/api/api/nope");
  assertEquals(unknown.res.status, 404);
});

Deno.test("POST /api/build dispatches a valid build with 202", async () => {
  const { res, data } = await call("/api/build", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(validBuild("dispatch-a-0001")),
  });
  assertEquals(res.status, 202);
  assertEquals(data.buildId, "dispatch-a-0001");
  assertEquals(data.status, "queued");
});

Deno.test("POST /api/build rejects a duplicate active buildId with 409", async () => {
  const { res, data } = await call("/api/build", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(validBuild("dispatch-a-0001")),
  });
  assertEquals(res.status, 409);
  assertEquals(data.code, "DUPLICATE_BUILD_ID");
});

Deno.test("POST /api/build dispatches two more builds, then rate-limits the 4th with 429", async () => {
  for (const id of ["dispatch-b-0002", "dispatch-c-0003"]) {
    const { res } = await call("/api/build", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(validBuild(id)),
    });
    assertEquals(res.status, 202);
  }
  const { res, data } = await call("/api/build", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(validBuild("dispatch-d-0004")),
  });
  assertEquals(res.status, 429);
  assertEquals(data.code, "RATE_LIMITED");
  assert((data.retryAfterSeconds as number) > 0);
});

Deno.test("POST /api/build rejects an ESP8266 FQBN with FlashFreq/FlashMode (core 3.1.2 has no such menus)", async () => {
  // Regression test for PR #5 (2026-12-01): the e2e run #7 failed because
  // the Studio sent eesz=4M,FlashFreq=40,FlashMode=dio,... and the runner
  // rejected it — ESP8266 core 3.1.2 has no FlashFreq/FlashMode menus.
  // The Edge Function must reject it at validation with INVALID_BOARD.
  // Validation runs before the rate limit, so this is unaffected by the
  // exhausted 3/hour budget from the earlier tests.
  const { res, data } = await call("/api/build", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(
      validBuild("dispatch-flashfreq-01"),
    ).replace(
      "esp8266:esp8266:nodemcuv2",
      "esp8266:esp8266:nodemcuv2:eesz=4M,FlashFreq=40,FlashMode=dio",
    ),
  });
  assertEquals(res.status, 400);
  assertEquals(data.code, "INVALID_BOARD");
  // Positive control: the same board with only a verified suffix passes
  // validation. Proved with a fresh handler whose rate limit is 0, so a
  // request that survives validation stops at the limit (429) instead of
  // being rejected (400) — independent of the shared budget state.
  const strictHandler = createHandler({
    fetchFn: fakeGitHubFetch as typeof fetch,
    store: new FakeStore(),
    config: {
      githubToken: "test-token-for-phase3b",
      githubRepo: "ROVIXANE/rovixane-forge",
      githubBranch: "main",
      rateLimitPerHour: 0,
      maxConcurrentBuilds: 10,
    },
  });
  const okRes = await strictHandler(
    new Request("https://edge.test/api/build", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(
        validBuild("dispatch-eesz-only-02"),
      ).replace(
        "esp8266:esp8266:nodemcuv2",
        "esp8266:esp8266:nodemcuv2:eesz=4M",
      ),
    }),
  );
  assertEquals(okRes.status, 429);
  assertEquals(
    (await okRes.json() as Record<string, unknown>).code,
    "RATE_LIMITED",
  );
});

Deno.test("GET /api/build/:id returns the live stage derived from real run evidence", async () => {
  const { res, data } = await call("/api/build/dispatch-a-0001");
  assertEquals(res.status, 200);
  assertEquals(data.buildId, "dispatch-a-0001");
  // The stubbed runner log contains "Compiling sketch for" and the job is
  // in progress, so the stage must be 'compiling' — derived, not invented.
  assertEquals(data.status, "compiling");
  assertEquals(data.stage, "compiling");
  assert(data.runId !== undefined);
});

Deno.test("GET /api/build/:id/status (legacy alias) returns the same status", async () => {
  const { res, data } = await call("/api/build/dispatch-a-0001/status");
  assertEquals(res.status, 200);
  assertEquals(data.status, "compiling");
});

Deno.test("GET /api/build/:id/logs returns real runner log lines", async () => {
  const { res, data } = await call("/api/build/dispatch-a-0001/logs");
  assertEquals(res.status, 200);
  const logs = data.logs as Array<{ message: string }>;
  assert(Array.isArray(logs));
  const messages = logs.map((l) => l.message).join("\n");
  assertStringIncludes(messages, "Compiling sketch for");
  assertStringIncludes(messages, 'Installed library: "ArduinoJson"');
  assertEquals(data.complete, true);
});

Deno.test("GET /api/build/:id/artifacts is empty while the build is not successful", async () => {
  const { res, data } = await call("/api/build/dispatch-a-0001/artifacts");
  assertEquals(res.status, 200);
  assertEquals(data.artifacts, []);
});

Deno.test("GET /api/build/:id reports success + artifact once the run completes", async () => {
  const run = fakeRuns.find((r) => r.name === "forge-dispatch-a-0001")!;
  run.status = "completed";
  run.conclusion = "success";
  const { res, data } = await call("/api/build/dispatch-a-0001");
  assertEquals(res.status, 200);
  assertEquals(data.status, "success");
  const artifacts = data.artifacts as Array<Record<string, unknown>>;
  assertEquals(artifacts.length, 1);
  assertEquals(artifacts[0].name, "firmware-dispatch-a-0001");
  assertEquals(
    artifacts[0].downloadUrl,
    "/api/build/dispatch-a-0001/download/firmware-dispatch-a-0001.zip",
  );
});

Deno.test("GET /api/build/:id/download/:artifact streams the firmware zip", async () => {
  const res = await handler(
    new Request(
      "https://edge.test/api/build/dispatch-a-0001/download/firmware-dispatch-a-0001.zip",
    ),
  );
  assertEquals(res.status, 200);
  assertStringIncludes(
    res.headers.get("content-type") ?? "",
    "application/zip",
  );
  assertEquals(await res.text(), "FAKEZIP");
});

Deno.test("GET /api/build/:id/download/:artifact rejects another build's artifact with 404", async () => {
  const { res, data } = await call(
    "/api/build/dispatch-a-0001/download/firmware-dispatch-b-0002.zip",
  );
  assertEquals(res.status, 404);
  assertEquals(data.code, "ARTIFACT_NOT_FOUND");
});

Deno.test("GET /api/build/:unknown returns 404 BUILD_NOT_FOUND instead of eternal queued", async () => {
  const { res, data } = await call("/api/build/no-such-build-9999");
  assertEquals(res.status, 404);
  assertEquals(data.code, "BUILD_NOT_FOUND");
});

Deno.test("POST /api/build/:id/cancel cancels an in-progress run", async () => {
  const { res, data } = await call("/api/build/dispatch-b-0002/cancel", {
    method: "POST",
  });
  assertEquals(res.status, 200);
  assertEquals(data.status, "cancelled");
  const status = await call("/api/build/dispatch-b-0002");
  assertEquals(status.data.status, "cancelled");
});

Deno.test("POST /api/build rejects an oversized body with 413", async () => {
  const big = JSON.stringify(validBuild("dispatch-big-0005")).padEnd(
    2_100_000,
    " ",
  );
  const { res } = await call("/api/build", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: big,
  });
  assertEquals(res.status, 413);
});

Deno.test("a failing store answers with a JSON 500 instead of crashing", async () => {
  const throwingStore: BuildStore = {
    getBuild: () =>
      Promise.reject(
        new Error(
          "Supabase is not configured: SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY are missing.",
        ),
      ),
    createBuild: () => Promise.reject(new Error("boom")),
    updateBuild: () => Promise.reject(new Error("boom")),
    countActiveBuilds: () => Promise.reject(new Error("boom")),
    checkRateLimit: () => Promise.reject(new Error("boom")),
  };
  const broken = createHandler({
    fetchFn: fakeGitHubFetch as typeof fetch,
    store: throwingStore,
    config: {
      githubToken: "test-token-for-phase3b",
      githubRepo: "ROVIXANE/rovixane-forge",
      githubBranch: "main",
      rateLimitPerHour: 3,
      maxConcurrentBuilds: 10,
    },
  });
  // Status path: the store throw escapes the handler's own try/catch, so
  // the router safety net must turn it into a JSON 500.
  const res = await broken(
    new Request("https://edge.test/api/build/no-such-build-9999"),
  );
  assertEquals(res.status, 500);
  const data = await res.json() as Record<string, unknown>;
  assertEquals(data.success, false);
  assertStringIncludes(data.error as string, "Supabase is not configured");
  // Health still answers 200 (it tolerates a briefly unreachable store).
  const health = await broken(new Request("https://edge.test/api/health"));
  assertEquals(health.status, 200);
});

Deno.test("GET /api/build/:id/artifact (legacy alias) streams the firmware zip", async () => {
  const res = await handler(
    new Request("https://edge.test/api/build/dispatch-a-0001/artifact"),
  );
  assertEquals(res.status, 200);
  assertEquals(await res.text(), "FAKEZIP");
});

Deno.test("_shared copies stay identical to the canonical sources", async () => {
  const root = new URL("../../..", import.meta.url).pathname;
  const jsCopy = await Deno.readTextFile(
    `${root}supabase/functions/_shared/buildValidation.shared.js`,
  );
  const jsOrig = await Deno.readTextFile(
    `${root}src/utils/buildValidation.shared.js`,
  );
  assertEquals(jsCopy, jsOrig);
  const jsonCopy = await Deno.readTextFile(
    `${root}supabase/functions/_shared/boards.json`,
  );
  const jsonOrig = await Deno.readTextFile(`${root}src/data/boards.json`);
  assertEquals(jsonCopy, jsonOrig);
});
