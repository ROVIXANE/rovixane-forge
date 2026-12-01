/**
 * Rovixane Forge — Secure Dispatch & Build API Server
 *
 * Responsibilities:
 * - Validate build requests before dispatch.
 * - Authenticate with GitHub API using server-side GITHUB_TOKEN (never exposed to browser).
 * - Trigger GitHub Actions compilation workflow on isolated runners.
 * - Query workflow status, parse real compiler logs, and stream firmware artifacts.
 * - Ephemeral in-memory tracking (no permanent database, no auth required).
 *
 * Build states (canonical, per the Phase 3B spec):
 *   queued, preparing, resolving_dependencies, compiling, packaging,
 *   success, failed, cancelled
 * The stage is derived from the real workflow run + job steps + runner log
 * markers — never invented. See deriveStage().
 *
 * Abuse control (public, no-login endpoint — see docs/security.md):
 * - Per-IP dispatch rate limit (FORGE_RATE_LIMIT_PER_HOUR, default 5/h).
 * - Global concurrent-build cap (FORGE_MAX_CONCURRENT_BUILDS, default 3).
 * - Duplicate active buildId rejected with 409.
 */

import http from 'node:http'
import { URL } from 'node:url'
import { Readable } from 'node:stream'
import { readFileSync } from 'node:fs'
// Shared plain-JS validation (same implementation the browser bundle uses).
// Plain Node cannot import the `.ts` frontend module, so the server loads
// this `.js` module plus the board catalog snapshot in `src/data/boards.json`
// (generated from `src/data/boards.ts`; kept in sync by a test).
import { validateBuildRequest, createBoardResolver } from '../src/utils/buildValidation.shared.js'

const BOARDS_CATALOG = JSON.parse(
  readFileSync(new URL('../src/data/boards.json', import.meta.url), 'utf8'),
)
const resolveBoard = createBoardResolver(BOARDS_CATALOG)

const PORT = parseInt(process.env.PORT || '3001', 10)
const GITHUB_REPO = process.env.GITHUB_REPO || 'ROVIXANE/rovixane-forge'
const GITHUB_TOKEN = process.env.GITHUB_TOKEN || process.env.GH_TOKEN || ''
const GITHUB_BRANCH = process.env.GITHUB_BRANCH || 'main'

// Abuse-control knobs (env-overridable for self-hosters).
const RATE_LIMIT_PER_HOUR = parseInt(process.env.FORGE_RATE_LIMIT_PER_HOUR || '5', 10)
const MAX_CONCURRENT_BUILDS = parseInt(process.env.FORGE_MAX_CONCURRENT_BUILDS || '3', 10)
// How long a fetched run/jobs/logs bundle is reused (ms). The frontend polls
// every ~2.5 s; without this cache each poll would cost 3 GitHub API calls.
const RUN_BUNDLE_TTL_MS = parseInt(process.env.FORGE_RUN_CACHE_MS || '10000', 10)
const LOG_MAX_BYTES = 2 * 1024 * 1024 // cap on downloaded job-log text
const MAX_BODY_BYTES = 2 * 1024 * 1024

const TERMINAL_STATES = new Set(['success', 'failed', 'cancelled'])
const ACTIVE_STATES = new Set([
  'queued',
  'preparing',
  'resolving_dependencies',
  'compiling',
  'packaging',
])

// In-memory cache for ephemeral build tracking (expires after 1 hour)
const activeBuilds = new Map()

// Per-IP dispatch timestamps for rate limiting (pruned on each check).
const dispatchLogByIp = new Map()

// Cached GitHub run/job/log bundles, keyed by buildId.
const runBundleCache = new Map()

// Clean up old builds every 15 minutes
setInterval(() => {
  const oneHourAgo = Date.now() - 60 * 60 * 1000
  for (const [id, build] of activeBuilds.entries()) {
    if (build.createdAt < oneHourAgo) {
      activeBuilds.delete(id)
      runBundleCache.delete(id)
    }
  }
}, 15 * 60 * 1000)

function getGitHubHeaders() {
  const headers = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'Rovixane-Forge-Build-API/1.0',
  }
  if (GITHUB_TOKEN) {
    headers.Authorization = `Bearer ${GITHUB_TOKEN}`
  }
  return headers
}

async function githubFetch(endpoint, options = {}) {
  const url = endpoint.startsWith('http') ? endpoint : `https://api.github.com${endpoint}`
  const res = await fetch(url, {
    ...options,
    headers: {
      ...getGitHubHeaders(),
      ...(options.headers || {}),
    },
  })
  return res
}

function sendJson(res, statusCode, data) {
  res.writeHead(statusCode, {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
  })
  res.end(JSON.stringify(data))
}

function sendError(res, statusCode, message, details = {}) {
  sendJson(res, statusCode, {
    success: false,
    error: message,
    ...details,
  })
}

function clientIp(req) {
  return req.socket?.remoteAddress || 'unknown'
}

function activeBuildCount() {
  let count = 0
  for (const build of activeBuilds.values()) {
    if (build.status && ACTIVE_STATES.has(build.status)) count++
  }
  return count
}

/** True when this IP may dispatch another build within the hourly window. */
function checkRateLimit(ip) {
  const now = Date.now()
  const windowStart = now - 60 * 60 * 1000
  const stamps = (dispatchLogByIp.get(ip) || []).filter((t) => t > windowStart)
  if (stamps.length >= RATE_LIMIT_PER_HOUR) {
    dispatchLogByIp.set(ip, stamps)
    const oldest = stamps[0]
    const retryAfter = Math.max(1, Math.ceil((oldest + 60 * 60 * 1000 - now) / 1000))
    return { allowed: false, retryAfter }
  }
  stamps.push(now)
  dispatchLogByIp.set(ip, stamps)
  return { allowed: true, retryAfter: 0 }
}

async function handleHealth(req, res) {
  const isConfigured = Boolean(GITHUB_TOKEN)
  sendJson(res, 200, {
    status: isConfigured ? 'ok' : 'unconfigured',
    backendConfigured: isConfigured,
    runner: 'github-actions',
    repo: GITHUB_REPO,
    branch: GITHUB_BRANCH,
    version: '1.0.0-phase3b',
    limits: {
      maxBuildsPerHourPerIp: RATE_LIMIT_PER_HOUR,
      maxConcurrentBuilds: MAX_CONCURRENT_BUILDS,
      activeBuilds: activeBuildCount(),
    },
  })
}

async function handleBuildSubmit(req, res) {
  let rawBody = ''
  let tooLarge = false
  req.on('data', (chunk) => {
    rawBody += chunk
    if (rawBody.length > MAX_BODY_BYTES) {
      tooLarge = true
      // Answer 413 instead of silently destroying the socket.
      if (!res.writableEnded) {
        sendError(res, 413, 'Request body exceeds the 2 MB limit.', { code: 'BODY_TOO_LARGE' })
      }
      req.destroy()
    }
  })

  req.on('end', async () => {
    if (tooLarge) return
    let payload
    try {
      payload = JSON.parse(rawBody)
    } catch {
      return sendError(res, 400, 'Invalid JSON payload.')
    }

    // 1. Strict input validation
    const validation = validateBuildRequest(payload, resolveBoard)
    if (!validation.valid) {
      return sendError(res, 400, validation.error, { code: validation.code })
    }

    const { sanitizedRequest } = validation
    const { buildId, boardId, fqbn, files, libraries } = sanitizedRequest

    // 2. Duplicate active buildId — a replayed or colliding id must not
    // silently overwrite another build's tracking entry.
    const existing = activeBuilds.get(buildId)
    if (existing && existing.status && ACTIVE_STATES.has(existing.status)) {
      return sendError(res, 409, `Build "${buildId}" is already in progress.`, {
        code: 'DUPLICATE_BUILD_ID',
      })
    }

    // 3. Abuse control: per-IP rate limit, then the global concurrency cap.
    const ip = clientIp(req)
    const rate = checkRateLimit(ip)
    if (!rate.allowed) {
      res.setHeader('Retry-After', String(rate.retryAfter))
      return sendError(res, 429, 'Too many build requests from this address. Try again later.', {
        code: 'RATE_LIMITED',
        retryAfterSeconds: rate.retryAfter,
      })
    }
    if (activeBuildCount() >= MAX_CONCURRENT_BUILDS) {
      return sendError(res, 503, 'The build queue is full. Try again in a few minutes.', {
        code: 'QUEUE_FULL',
      })
    }

    // 4. Check if GitHub backend is configured
    if (!GITHUB_TOKEN) {
      return sendError(res, 503, 'GitHub Actions dispatch backend is not configured on the server. Set GITHUB_TOKEN environment variable.', {
        code: 'BACKEND_NOT_CONFIGURED',
        backendConfigured: false,
      })
    }

    // 5. Dispatch workflow on GitHub Actions
    try {
      const sketchPayload = JSON.stringify({
        buildId,
        boardId,
        fqbn,
        files,
        libraries: libraries || [],
      })

      const dispatchRes = await githubFetch(`/repos/${GITHUB_REPO}/actions/workflows/compile.yml/dispatches`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ref: GITHUB_BRANCH,
          inputs: {
            build_id: buildId,
            board_id: boardId,
            fqbn,
            sketch_json: sketchPayload,
          },
        }),
      })

      if (!dispatchRes.ok) {
        const errText = await dispatchRes.text()
        return sendError(res, dispatchRes.status, `GitHub dispatch failed: ${errText}`)
      }

      // Record in ephemeral map
      activeBuilds.set(buildId, {
        buildId,
        boardId,
        fqbn,
        status: 'queued',
        stage: 'queued',
        createdAt: Date.now(),
        dispatchedAt: new Date().toISOString(),
      })

      return sendJson(res, 202, {
        success: true,
        buildId,
        status: 'queued',
        stage: 'queued',
        message: 'Compilation job dispatched to GitHub Actions isolated runner.',
      })
    } catch (err) {
      return sendError(res, 500, `Dispatch exception: ${err.message}`)
    }
  })
}

/**
 * Fetch (and briefly cache) the workflow run + its first job + the job's log
 * text for a build. The workflow sets `run-name: forge-<buildId>`, so the
 * run is matched by exact name — never by time window, which could pick
 * another user's build. Returns { run, job, logText } with nulls when
 * nothing matches (callers report "queued / waiting" or 404, never a guess).
 */
async function getRunBundle(buildId) {
  const now = Date.now()
  const cached = runBundleCache.get(buildId)
  if (cached && now - cached.fetchedAt < RUN_BUNDLE_TTL_MS) return cached

  const bundle = { run: null, job: null, logText: null, fetchedAt: now }

  const res = await githubFetch(`/repos/${GITHUB_REPO}/actions/workflows/compile.yml/runs?per_page=15`)
  if (!res.ok) {
    runBundleCache.set(buildId, bundle)
    return bundle
  }
  const data = await res.json()
  const runs = data.workflow_runs || []

  const expectedName = `forge-${buildId}`
  const known = activeBuilds.get(buildId)
  let run = runs.find((r) => r.name === expectedName)
  if (!run && known?.runId) {
    run = runs.find((r) => r.id === known.runId) || null
  }
  if (!run) {
    runBundleCache.set(buildId, bundle)
    return bundle
  }
  bundle.run = run
  if (known) known.runId = run.id

  const jobsRes = await githubFetch(`/repos/${GITHUB_REPO}/actions/runs/${run.id}/jobs?per_page=5`)
  if (jobsRes.ok) {
    const jobsData = await jobsRes.json()
    bundle.job = (jobsData.jobs || [])[0] || null
  }

  if (bundle.job) {
    const logsRes = await githubFetch(`/repos/${GITHUB_REPO}/actions/jobs/${bundle.job.id}/logs`)
    if (logsRes.ok) {
      let text = await logsRes.text()
      if (text.length > LOG_MAX_BYTES) text = text.slice(-LOG_MAX_BYTES)
      bundle.logText = text
    }
  }

  runBundleCache.set(buildId, bundle)
  return bundle
}

/**
 * Derive the spec build stage from real evidence only: the run status, the
 * job's step states, and markers in the runner's own log output. Nothing
 * here is a fabricated progress percentage — a stage is reported only when
 * its evidence is present.
 */
function deriveStage(bundle) {
  const { run, job, logText } = bundle
  if (!run) return 'queued'
  if (run.status === 'queued' || run.status === 'waiting' || run.status === 'requested') {
    return 'queued'
  }
  if (run.status === 'completed') {
    if (run.conclusion === 'success') return 'success'
    if (run.conclusion === 'cancelled') return 'cancelled'
    return 'failed'
  }
  // In progress: refine from the log markers the runner writes.
  if (logText) {
    if (logText.includes('Inspecting generated binaries') || logText.includes('Saved manifest.json')) {
      return 'packaging'
    }
    if (logText.includes('Compiling sketch for')) return 'compiling'
    if (logText.includes('Resolving') && logText.includes('requested library')) {
      return 'resolving_dependencies'
    }
  }
  if (job && Array.isArray(job.steps)) {
    const step = (name) => job.steps.find((s) => s.name === name)
    const compiling = step('Execute Firmware Compilation')
    if (compiling?.status === 'in_progress') return 'compiling'
    const packaging = step('Package Firmware Artifact')
    if (packaging?.status === 'in_progress') return 'packaging'
    const uploading = step('Upload Firmware Artifacts')
    if (uploading?.status === 'in_progress') return 'packaging'
  }
  return 'preparing'
}

function mapRunToStatus(bundle) {
  const { run } = bundle
  if (!run) return { status: 'queued', stage: 'queued' }
  const stage = deriveStage(bundle)
  if (run.status === 'completed') {
    if (run.conclusion === 'success') return { status: 'success', stage: 'success' }
    if (run.conclusion === 'cancelled') return { status: 'cancelled', stage: 'cancelled' }
    return { status: 'failed', stage: 'failed' }
  }
  if (run.status === 'in_progress') return { status: stage, stage }
  return { status: 'queued', stage: 'queued' }
}

async function listArtifactsForRun(runId) {
  const artRes = await githubFetch(`/repos/${GITHUB_REPO}/actions/runs/${runId}/artifacts`)
  if (!artRes.ok) return []
  const artData = await artRes.json()
  return artData.artifacts || []
}

function artifactItems(buildId, artifacts) {
  return artifacts.map((a) => ({
    name: a.name,
    filename: `${a.name}.zip`,
    size: a.size_in_bytes,
    downloadUrl: `/api/build/${buildId}/download/${a.name}.zip`,
    type: 'zip',
  }))
}

async function handleBuildStatus(req, res, buildId) {
  const cached = activeBuilds.get(buildId)

  if (!GITHUB_TOKEN) {
    return sendJson(res, 200, {
      buildId,
      status: cached?.status || 'idle',
      stage: cached?.stage || 'idle',
      backendConfigured: false,
      message: 'Backend not configured',
    })
  }

  try {
    const bundle = await getRunBundle(buildId)
    if (!bundle.run && !cached) {
      return sendError(res, 404, `No build found with id "${buildId}".`, {
        code: 'BUILD_NOT_FOUND',
      })
    }
    if (!bundle.run) {
      return sendJson(res, 200, {
        buildId,
        status: 'queued',
        stage: 'queued',
        message: 'Waiting for GitHub Actions runner to initialize...',
      })
    }

    const { status, stage } = mapRunToStatus(bundle)
    const run = bundle.run
    if (cached) {
      cached.runId = run.id
      cached.htmlUrl = run.html_url
      cached.status = status
      cached.stage = stage
    }

    let artifacts = []
    if (status === 'success') {
      const all = await listArtifactsForRun(run.id)
      const target = all.find((a) => a.name === `firmware-${buildId}` || a.name.startsWith('firmware-'))
      if (target) {
        if (cached) cached.artifactId = target.id
        artifacts = artifactItems(buildId, [target])
      }
    }

    return sendJson(res, 200, {
      buildId,
      status,
      stage,
      runId: run.id,
      htmlUrl: run.html_url,
      startedAt: run.run_started_at || run.created_at,
      completedAt: run.conclusion ? run.updated_at : undefined,
      artifacts,
      backendConfigured: true,
    })
  } catch (err) {
    return sendError(res, 500, `Failed to retrieve build status: ${err.message}`)
  }
}

function parseLogLines(fullLogText) {
  const lines = fullLogText.split('\n')
  const formattedLogs = []
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim()
    if (!line) continue
    if (line.includes('##[group]') || line.includes('##[endgroup]')) continue
    let level = 'info'
    if (line.includes('[ERROR]') || line.includes('error:') || line.includes('fatal error:')) {
      level = 'error'
    } else if (line.includes('[WARN]') || line.includes('warning:')) {
      level = 'warn'
    } else if (line.includes('[SUCCESS]') || line.includes('succeeded')) {
      level = 'success'
    } else if (line.includes('[DEBUG]')) {
      level = 'debug'
    }
    let ts = new Date().toISOString()
    let msg = line
    const tsMatch = line.match(/^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d+Z)\s+(.*)$/)
    if (tsMatch) {
      ts = tsMatch[1]
      msg = tsMatch[2]
    }
    formattedLogs.push({ id: String(i), timestamp: ts, level, message: msg })
  }
  return formattedLogs
}

async function handleBuildLogs(req, res, buildId) {
  const cached = activeBuilds.get(buildId)
  if (!GITHUB_TOKEN) {
    return sendJson(res, 200, {
      buildId,
      logs: [],
      complete: true,
      backendConfigured: false,
    })
  }

  try {
    const bundle = await getRunBundle(buildId)
    if (!bundle.run && !cached) {
      return sendError(res, 404, `No build found with id "${buildId}".`, {
        code: 'BUILD_NOT_FOUND',
      })
    }
    if (!bundle.run) {
      return sendJson(res, 200, {
        buildId,
        logs: [
          {
            id: '1',
            timestamp: new Date().toISOString(),
            level: 'info',
            message: 'Queued on GitHub Actions runner...',
          },
        ],
        complete: false,
      })
    }

    const job = bundle.job
    if (!job) {
      return sendJson(res, 200, { buildId, logs: [], complete: false })
    }

    if (bundle.logText) {
      return sendJson(res, 200, {
        buildId,
        logs: parseLogLines(bundle.logText).slice(-250),
        complete: job.status === 'completed',
      })
    }

    // Step logs may not be available yet if running — report step states.
    const stepLogs = (job.steps || []).map((step, idx) => ({
      id: String(idx),
      timestamp: step.started_at || new Date().toISOString(),
      level: step.conclusion === 'failure' ? 'error' : step.status === 'completed' ? 'success' : 'info',
      message: `Step: ${step.name} (${step.status}${step.conclusion ? ` - ${step.conclusion}` : ''})`,
    }))
    return sendJson(res, 200, {
      buildId,
      logs: stepLogs,
      complete: job.status === 'completed',
    })
  } catch (err) {
    return sendError(res, 500, `Log retrieval error: ${err.message}`)
  }
}

async function handleBuildArtifacts(req, res, buildId) {
  if (!GITHUB_TOKEN) {
    return sendError(res, 503, 'GitHub backend not configured')
  }
  try {
    const bundle = await getRunBundle(buildId)
    if (!bundle.run && !activeBuilds.get(buildId)) {
      return sendError(res, 404, `No build found with id "${buildId}".`, {
        code: 'BUILD_NOT_FOUND',
      })
    }
    if (!bundle.run) {
      return sendJson(res, 200, { buildId, artifacts: [] })
    }
    const { status } = mapRunToStatus(bundle)
    if (status !== 'success') {
      return sendJson(res, 200, { buildId, artifacts: [], status })
    }
    const all = await listArtifactsForRun(bundle.run.id)
    const target = all.find((a) => a.name === `firmware-${buildId}` || a.name.startsWith('firmware-'))
    return sendJson(res, 200, {
      buildId,
      artifacts: target ? artifactItems(buildId, [target]) : [],
    })
  } catch (err) {
    return sendError(res, 500, `Artifact listing failed: ${err.message}`)
  }
}

async function resolveArtifactId(buildId, artifactName) {
  // Only the firmware zip for this exact build may be downloaded. Anything
  // else — another build's artifact, an arbitrary id — is a 404.
  if (artifactName !== `firmware-${buildId}.zip`) return null
  const cached = activeBuilds.get(buildId)
  if (cached?.artifactId) return cached.artifactId
  const bundle = await getRunBundle(buildId)
  if (!bundle.run) return null
  const all = await listArtifactsForRun(bundle.run.id)
  const target = all.find((a) => a.name === `firmware-${buildId}`)
  if (target && cached) cached.artifactId = target.id
  return target ? target.id : null
}

async function handleBuildDownload(req, res, buildId, artifactName) {
  if (!GITHUB_TOKEN) {
    return sendError(res, 503, 'GitHub backend not configured')
  }
  try {
    const artifactId = await resolveArtifactId(buildId, artifactName)
    if (!artifactId) {
      return sendError(res, 404, 'Artifact not found for this build.', {
        code: 'ARTIFACT_NOT_FOUND',
      })
    }
    const downloadRes = await githubFetch(`/repos/${GITHUB_REPO}/actions/artifacts/${artifactId}/zip`)
    if (!downloadRes.ok) {
      return sendError(res, downloadRes.status, 'Failed to download artifact from GitHub.')
    }
    res.writeHead(200, {
      'Content-Type': 'application/zip',
      'Content-Disposition': `attachment; filename="firmware-${buildId}.zip"`,
      'Access-Control-Allow-Origin': '*',
    })
    // Stream the body through instead of buffering the whole ZIP in memory.
    if (downloadRes.body) {
      Readable.fromWeb(downloadRes.body).pipe(res)
    } else {
      const arrayBuffer = await downloadRes.arrayBuffer()
      res.end(Buffer.from(arrayBuffer))
    }
  } catch (err) {
    return sendError(res, 500, `Artifact streaming failed: ${err.message}`)
  }
}

async function handleBuildCancel(req, res, buildId) {
  if (!GITHUB_TOKEN) {
    return sendError(res, 503, 'GitHub backend not configured')
  }
  try {
    const cached = activeBuilds.get(buildId)
    const bundle = await getRunBundle(buildId)
    if (!bundle.run && !cached) {
      return sendError(res, 404, `No build found with id "${buildId}".`, {
        code: 'BUILD_NOT_FOUND',
      })
    }
    if (bundle.run && bundle.run.status !== 'completed') {
      const cancelRes = await githubFetch(
        `/repos/${GITHUB_REPO}/actions/runs/${bundle.run.id}/cancel`,
        { method: 'POST' },
      )
      if (!cancelRes.ok && cancelRes.status !== 409) {
        return sendError(res, cancelRes.status, 'Failed to cancel the workflow run.')
      }
    }
    runBundleCache.delete(buildId)
    if (cached) {
      cached.status = 'cancelled'
      cached.stage = 'cancelled'
    }
    return sendJson(res, 200, { buildId, status: 'cancelled', stage: 'cancelled' })
  } catch (err) {
    return sendError(res, 500, `Cancel failed: ${err.message}`)
  }
}

const server = http.createServer(async (req, res) => {
  // Handle CORS preflight
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
    })
    return res.end()
  }

  const parsedUrl = new URL(req.url, `http://${req.headers.host || 'localhost'}`)
  const pathname = parsedUrl.pathname

  if (req.method === 'GET' && pathname === '/api/health') {
    return handleHealth(req, res)
  }

  if (req.method === 'POST' && pathname === '/api/build') {
    return handleBuildSubmit(req, res)
  }

  const buildIdPattern = '[a-zA-Z0-9_\\-]+'

  const statusMatch = pathname.match(new RegExp(`^/api/build/(${buildIdPattern})/status$`))
  const canonicalMatch = pathname.match(new RegExp(`^/api/build/(${buildIdPattern})$`))
  if (req.method === 'GET' && (statusMatch || canonicalMatch)) {
    return handleBuildStatus(req, res, (statusMatch || canonicalMatch)[1])
  }

  const logsMatch = pathname.match(new RegExp(`^/api/build/(${buildIdPattern})/logs$`))
  if (req.method === 'GET' && logsMatch) {
    return handleBuildLogs(req, res, logsMatch[1])
  }

  const artifactsMatch = pathname.match(new RegExp(`^/api/build/(${buildIdPattern})/artifacts$`))
  if (req.method === 'GET' && artifactsMatch) {
    return handleBuildArtifacts(req, res, artifactsMatch[1])
  }

  const downloadMatch = pathname.match(new RegExp(`^/api/build/(${buildIdPattern})/download/(.+)$`))
  if (req.method === 'GET' && downloadMatch) {
    return handleBuildDownload(req, res, downloadMatch[1], decodeURIComponent(downloadMatch[2]))
  }

  // Legacy alias: GET /api/build/:id/artifact → the firmware zip download.
  const artifactMatch = pathname.match(new RegExp(`^/api/build/(${buildIdPattern})/artifact$`))
  if (req.method === 'GET' && artifactMatch) {
    return handleBuildDownload(req, res, artifactMatch[1], `firmware-${artifactMatch[1]}.zip`)
  }

  const cancelMatch = pathname.match(new RegExp(`^/api/build/(${buildIdPattern})/cancel$`))
  if (req.method === 'POST' && cancelMatch) {
    return handleBuildCancel(req, res, cancelMatch[1])
  }

  return sendError(res, 404, 'Not Found')
})

if (!process.env.VITEST && process.env.NODE_ENV !== 'test') {
  server.listen(PORT, () => {
    console.log(`[Rovixane Forge] Build API server listening on http://localhost:${PORT}`)
    console.log(`[Rovixane Forge] Target GitHub Repository: ${GITHUB_REPO}`)
    console.log(`[Rovixane Forge] GITHUB_TOKEN configured: ${Boolean(GITHUB_TOKEN)}`)
  })
}

export { server }
