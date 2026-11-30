import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest'

/**
 * Phase 3B server tests: the dispatch/status/logs/artifacts/download/cancel
 * chain against a stubbed GitHub API (no real token, no network).
 *
 * The server module reads its env at import time, so the token and limits
 * are set before a dynamic import, and fetch is stubbed before it too.
 * Each test file runs in its own worker, so this env does not leak into
 * tests/api.test.ts (which tests the no-token behaviour).
 */

process.env.GITHUB_TOKEN = 'test-token-for-phase3b'
process.env.FORGE_RATE_LIMIT_PER_HOUR = '3'
process.env.FORGE_MAX_CONCURRENT_BUILDS = '10'
process.env.FORGE_RUN_CACHE_MS = '0'

const TEST_PORT = 3998
const baseUrl = `http://localhost:${TEST_PORT}`

// ---- Fake GitHub API state -------------------------------------------------
interface FakeRun {
  id: number
  name: string
  status: 'queued' | 'in_progress' | 'completed'
  conclusion: string | null
  created_at: string
  run_started_at: string
  updated_at: string
  html_url: string
}

const fakeRuns: FakeRun[] = []
let nextRunId = 1000

const RUNNER_LOG = [
  '2026-12-01T02:00:00.0000000Z [INFO] Build payload re-validated against board catalog and FQBN allowlist.',
  '2026-12-01T02:00:01.0000000Z [INFO] Resolving 1 requested library dependencies...',
  '2026-12-01T02:00:02.0000000Z [INFO] Installed library: "ArduinoJson"',
  '2026-12-01T02:00:03.0000000Z [INFO] Compiling sketch for esp8266:esp8266:nodemcuv2...',
].join('\n')

function fakeJob() {
  return {
    id: 555,
    status: 'completed',
    steps: [
      { name: 'Execute Firmware Compilation', status: 'completed', conclusion: 'success', started_at: '2026-12-01T02:00:03Z' },
      { name: 'Package Firmware Artifact', status: 'completed', conclusion: 'success', started_at: '2026-12-01T02:00:51Z' },
    ],
  }
}

function installFetchStub() {
  // Keep a reference to the real fetch: the tests' own HTTP calls to the
  // local test server must pass through, only api.github.com is stubbed.
  const realFetch = globalThis.fetch.bind(globalThis)
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, options: any = {}) => {
      if (typeof url === 'string' && !url.startsWith('https://api.github.com')) {
        return realFetch(url, options)
      }
      const method = (options.method || 'GET').toUpperCase()

      // Dispatch a workflow run.
      if (url.includes('/actions/workflows/compile.yml/dispatches') && method === 'POST') {
        const body = JSON.parse(options.body)
        const buildId = body.inputs.build_id
        fakeRuns.unshift({
          id: nextRunId++,
          name: `forge-${buildId}`,
          status: 'in_progress',
          conclusion: null,
          created_at: new Date().toISOString(),
          run_started_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
          html_url: `https://github.com/ROVIXANE/rovixane-forge/actions/runs/${nextRunId}`,
        })
        return new Response(null, { status: 204 })
      }

      // List workflow runs.
      if (url.includes('/actions/workflows/compile.yml/runs')) {
        return new Response(JSON.stringify({ workflow_runs: fakeRuns }), { status: 200 })
      }

      // Cancel a run.
      const cancelMatch = url.match(/\/actions\/runs\/(\d+)\/cancel$/)
      if (cancelMatch && method === 'POST') {
        const run = fakeRuns.find((r) => r.id === Number(cancelMatch[1]))
        if (run) {
          run.status = 'completed'
          run.conclusion = 'cancelled'
        }
        return new Response(null, { status: 202 })
      }

      // List jobs for a run.
      const jobsMatch = url.match(/\/actions\/runs\/(\d+)\/jobs/)
      if (jobsMatch) {
        return new Response(JSON.stringify({ jobs: [fakeJob()] }), { status: 200 })
      }

      // Job logs.
      if (url.includes('/actions/jobs/') && url.endsWith('/logs')) {
        return new Response(RUNNER_LOG, { status: 200 })
      }

      // List artifacts for a run.
      const artListMatch = url.match(/\/actions\/runs\/(\d+)\/artifacts/)
      if (artListMatch) {
        const run = fakeRuns.find((r) => r.id === Number(artListMatch[1]))
        const buildId = run ? run.name.replace(/^forge-/, '') : 'unknown'
        return new Response(
          JSON.stringify({
            artifacts: [{ id: 99, name: `firmware-${buildId}`, size_in_bytes: 197095, expired: false }],
          }),
          { status: 200 },
        )
      }

      // Download an artifact zip.
      if (url.includes('/actions/artifacts/') && url.endsWith('/zip')) {
        return new Response('FAKEZIP', {
          status: 200,
          headers: { 'Content-Type': 'application/zip' },
        })
      }

      return new Response('not found', { status: 404 })
    }),
  )
}

let server: any

const validBuild = (buildId: string) => ({
  buildId,
  boardId: 'esp8266-nodemcuv2',
  fqbn: 'esp8266:esp8266:nodemcuv2',
  files: [{ name: 'Blink.ino', content: 'void setup() {} void loop() {}' }],
  libraries: [],
})

describe('Phase 3B Build API (stubbed GitHub)', () => {
  beforeAll(async () => {
    installFetchStub()
    const mod = await import('../server/index.js')
    server = mod.server
    await new Promise<void>((resolve) => {
      server.listen(TEST_PORT, () => resolve())
    })
  })

  afterAll(async () => {
    await new Promise<void>((resolve) => {
      server.close(() => resolve())
    })
    vi.unstubAllGlobals()
  })

  it('GET /api/health reports phase3b and the configured limits', async () => {
    const res = await fetch(`${baseUrl}/api/health`)
    expect(res.status).toBe(200)
    const data = await res.json()
    expect(data.version).toContain('phase3b')
    expect(data.backendConfigured).toBe(true)
    expect(data.limits.maxBuildsPerHourPerIp).toBe(3)
    expect(data.limits.maxConcurrentBuilds).toBe(10)
  })

  it('POST /api/build dispatches a valid build with 202', async () => {
    const res = await fetch(`${baseUrl}/api/build`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(validBuild('dispatch-a-0001')),
    })
    expect(res.status).toBe(202)
    const data = await res.json()
    expect(data.buildId).toBe('dispatch-a-0001')
    expect(data.status).toBe('queued')
  })

  it('POST /api/build rejects a duplicate active buildId with 409', async () => {
    const res = await fetch(`${baseUrl}/api/build`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(validBuild('dispatch-a-0001')),
    })
    expect(res.status).toBe(409)
    const data = await res.json()
    expect(data.code).toBe('DUPLICATE_BUILD_ID')
  })

  it('POST /api/build dispatches two more builds, then rate-limits the 4th with 429', async () => {
    for (const id of ['dispatch-b-0002', 'dispatch-c-0003']) {
      const res = await fetch(`${baseUrl}/api/build`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(validBuild(id)),
      })
      expect(res.status).toBe(202)
    }
    const limited = await fetch(`${baseUrl}/api/build`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(validBuild('dispatch-d-0004')),
    })
    expect(limited.status).toBe(429)
    const data = await limited.json()
    expect(data.code).toBe('RATE_LIMITED')
    expect(data.retryAfterSeconds).toBeGreaterThan(0)
  })

  it('GET /api/build/:id returns the live stage derived from real run evidence', async () => {
    const res = await fetch(`${baseUrl}/api/build/dispatch-a-0001`)
    expect(res.status).toBe(200)
    const data = await res.json()
    expect(data.buildId).toBe('dispatch-a-0001')
    // The stubbed runner log contains "Compiling sketch for" and the job is
    // in progress, so the stage must be 'compiling' — derived, not invented.
    expect(data.status).toBe('compiling')
    expect(data.stage).toBe('compiling')
    expect(data.runId).toBeDefined()
  })

  it('GET /api/build/:id/status (legacy alias) returns the same status', async () => {
    const res = await fetch(`${baseUrl}/api/build/dispatch-a-0001/status`)
    expect(res.status).toBe(200)
    const data = await res.json()
    expect(data.status).toBe('compiling')
  })

  it('GET /api/build/:id/logs returns real runner log lines', async () => {
    const res = await fetch(`${baseUrl}/api/build/dispatch-a-0001/logs`)
    expect(res.status).toBe(200)
    const data = await res.json()
    expect(Array.isArray(data.logs)).toBe(true)
    const messages = data.logs.map((l: any) => l.message).join('\n')
    expect(messages).toContain('Compiling sketch for')
    expect(messages).toContain('Installed library: "ArduinoJson"')
    expect(data.complete).toBe(true)
  })

  it('GET /api/build/:id/artifacts is empty while the build is not successful', async () => {
    const res = await fetch(`${baseUrl}/api/build/dispatch-a-0001/artifacts`)
    expect(res.status).toBe(200)
    const data = await res.json()
    expect(data.artifacts).toEqual([])
  })

  it('GET /api/build/:id reports success + artifact once the run completes', async () => {
    const run = fakeRuns.find((r) => r.name === 'forge-dispatch-a-0001')
    run!.status = 'completed'
    run!.conclusion = 'success'
    const res = await fetch(`${baseUrl}/api/build/dispatch-a-0001`)
    expect(res.status).toBe(200)
    const data = await res.json()
    expect(data.status).toBe('success')
    expect(data.artifacts).toHaveLength(1)
    expect(data.artifacts[0].name).toBe('firmware-dispatch-a-0001')
    expect(data.artifacts[0].downloadUrl).toBe(
      '/api/build/dispatch-a-0001/download/firmware-dispatch-a-0001.zip',
    )
  })

  it('GET /api/build/:id/download/:artifact streams the firmware zip', async () => {
    const res = await fetch(`${baseUrl}/api/build/dispatch-a-0001/download/firmware-dispatch-a-0001.zip`)
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toContain('application/zip')
    expect(await res.text()).toBe('FAKEZIP')
  })

  it('GET /api/build/:id/download/:artifact rejects another build\'s artifact with 404', async () => {
    const res = await fetch(`${baseUrl}/api/build/dispatch-a-0001/download/firmware-dispatch-b-0002.zip`)
    expect(res.status).toBe(404)
    const data = await res.json()
    expect(data.code).toBe('ARTIFACT_NOT_FOUND')
  })

  it('GET /api/build/:unknown returns 404 BUILD_NOT_FOUND instead of eternal queued', async () => {
    const res = await fetch(`${baseUrl}/api/build/no-such-build-9999`)
    expect(res.status).toBe(404)
    const data = await res.json()
    expect(data.code).toBe('BUILD_NOT_FOUND')
  })

  it('POST /api/build/:id/cancel cancels an in-progress run', async () => {
    const res = await fetch(`${baseUrl}/api/build/dispatch-b-0002/cancel`, { method: 'POST' })
    expect(res.status).toBe(200)
    const data = await res.json()
    expect(data.status).toBe('cancelled')
    const status = await fetch(`${baseUrl}/api/build/dispatch-b-0002`)
    expect((await status.json()).status).toBe('cancelled')
  })

  it('POST /api/build rejects an oversized body with 413', async () => {
    const big = JSON.stringify(validBuild('dispatch-big-0005')).padEnd(2_100_000, ' ')
    const res = await fetch(`${baseUrl}/api/build`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: big,
    })
    expect(res.status).toBe(413)
  })
})
