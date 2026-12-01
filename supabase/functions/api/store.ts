/**
 * ROVIXANE FORGE — Supabase Edge Function: Postgres-backed build store.
 *
 * The Node server (server/index.js) keeps builds, rate-limit timestamps and
 * run bundles in process memory. Edge Functions are stateless — every
 * invocation may run on a fresh isolate — so that state lives in Postgres
 * instead (see supabase/migrations/001_forge.sql):
 *
 *   - forge_builds: one row per dispatched build (build_id PK).
 *   - forge_rate_limits: fixed hourly window counters, bumped atomically by
 *     the forge_check_rate_limit() RPC.
 *
 * Access goes through PostgREST with the SERVICE_ROLE key (never the anon
 * key): RLS is enabled on both tables with no public policies, so only the
 * service role can read/write. This module uses plain fetch — no npm
 * dependency — so `deno check` works offline and the function stays small.
 *
 * The `BuildStore` interface is what the HTTP handler depends on. Tests
 * inject an in-memory fake; production uses `PostgrestStore`.
 */

export interface BuildRecord {
  build_id: string;
  board_id: string;
  fqbn: string;
  /** Canonical state: queued/preparing/resolving_dependencies/compiling/
   *  packaging/success/failed/cancelled (or 'idle' only in the
   *  no-token health/status fallback, which never reaches the DB). */
  status: string;
  stage: string;
  run_id: number | null;
  artifact_id: number | null;
  html_url: string | null;
  created_at: string;
  updated_at: string;
}

export interface RateLimitResult {
  allowed: boolean;
  /** Seconds until the current window ends; 0 when allowed. */
  retryAfter: number;
}

export interface BuildStore {
  getBuild(buildId: string): Promise<BuildRecord | null>;
  createBuild(
    rec: Omit<BuildRecord, "created_at" | "updated_at">,
  ): Promise<void>;
  updateBuild(buildId: string, patch: Partial<BuildRecord>): Promise<void>;
  /** Builds whose last-known status is still in progress. */
  countActiveBuilds(): Promise<number>;
  /** Fixed hourly window per IP; see forge_check_rate_limit() in the migration. */
  checkRateLimit(ip: string, limitPerHour: number): Promise<RateLimitResult>;
}

export const ACTIVE_STATES = [
  "queued",
  "preparing",
  "resolving_dependencies",
  "compiling",
  "packaging",
] as const;

const ACTIVE_FILTER = `status=in.(${ACTIVE_STATES.join(",")})`;

function postgrestHeaders(serviceRoleKey: string): Record<string, string> {
  return {
    apikey: serviceRoleKey,
    Authorization: `Bearer ${serviceRoleKey}`,
    "Content-Type": "application/json",
  };
}

export class PostgrestStore implements BuildStore {
  readonly #base: string;
  readonly #key: string;

  constructor(supabaseUrl: string, serviceRoleKey: string) {
    this.#base = supabaseUrl.replace(/\/$/, "");
    this.#key = serviceRoleKey;
  }

  #assertConfigured(): void {
    if (!this.#base || !this.#key) {
      throw new Error(
        "Supabase is not configured: SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY are missing.",
      );
    }
  }

  async getBuild(buildId: string): Promise<BuildRecord | null> {
    this.#assertConfigured();
    const url = `${this.#base}/rest/v1/forge_builds?build_id=eq.${
      encodeURIComponent(buildId)
    }&select=*`;
    const res = await fetch(url, { headers: postgrestHeaders(this.#key) });
    if (!res.ok) {
      throw new Error(`PostgREST getBuild failed: ${res.status}`);
    }
    const rows = (await res.json()) as BuildRecord[];
    return rows[0] ?? null;
  }

  async createBuild(
    rec: Omit<BuildRecord, "created_at" | "updated_at">,
  ): Promise<void> {
    this.#assertConfigured();
    const res = await fetch(`${this.#base}/rest/v1/forge_builds`, {
      method: "POST",
      headers: {
        ...postgrestHeaders(this.#key),
        Prefer: "return=representation",
      },
      body: JSON.stringify(rec),
    });
    if (!res.ok) {
      throw new Error(
        `PostgREST createBuild failed: ${res.status} ${await res.text()}`,
      );
    }
  }

  async updateBuild(
    buildId: string,
    patch: Partial<BuildRecord>,
  ): Promise<void> {
    this.#assertConfigured();
    const url = `${this.#base}/rest/v1/forge_builds?build_id=eq.${
      encodeURIComponent(buildId)
    }`;
    const res = await fetch(url, {
      method: "PATCH",
      headers: postgrestHeaders(this.#key),
      body: JSON.stringify({ ...patch, updated_at: new Date().toISOString() }),
    });
    if (!res.ok) {
      throw new Error(
        `PostgREST updateBuild failed: ${res.status} ${await res.text()}`,
      );
    }
  }

  async countActiveBuilds(): Promise<number> {
    this.#assertConfigured();
    const url =
      `${this.#base}/rest/v1/forge_builds?${ACTIVE_FILTER}&select=build_id`;
    const res = await fetch(url, { headers: postgrestHeaders(this.#key) });
    if (!res.ok) {
      throw new Error(`PostgREST countActiveBuilds failed: ${res.status}`);
    }
    const rows = (await res.json()) as unknown[];
    return rows.length;
  }

  async checkRateLimit(
    ip: string,
    limitPerHour: number,
  ): Promise<RateLimitResult> {
    this.#assertConfigured();
    const res = await fetch(
      `${this.#base}/rest/v1/rpc/forge_check_rate_limit`,
      {
        method: "POST",
        headers: postgrestHeaders(this.#key),
        body: JSON.stringify({ p_ip: ip, p_limit: limitPerHour }),
      },
    );
    if (!res.ok) {
      throw new Error(
        `PostgREST checkRateLimit failed: ${res.status} ${await res.text()}`,
      );
    }
    const data = (await res.json()) as {
      allowed: boolean;
      retry_after: number;
    };
    return { allowed: data.allowed, retryAfter: data.retry_after };
  }
}
