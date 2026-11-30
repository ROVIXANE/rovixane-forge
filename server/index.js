/**
 * Rovixane Forge — Secure Dispatch & Build API Server
 * 
 * Responsibilities:
 * - Validate build requests before dispatch.
 * - Authenticate with GitHub API using server-side GITHUB_TOKEN (never exposed to browser).
 * - Trigger GitHub Actions compilation workflow on isolated runners.
 * - Query workflow status, parse real compiler logs, and stream firmware artifacts.
 * - Ephemeral in-memory tracking (no permanent database, no auth required).
 */

import http from 'node:http'
import { URL } from 'node:url'
import { execSync } from 'node:child_process'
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

// In-memory cache for ephemeral build tracking (expires after 1 hour)
const activeBuilds = new Map()

// Clean up old builds every 15 minutes
setInterval(() => {
  const oneHourAgo = Date.now() - 60 * 60 * 1000
  for (const [id, build] of activeBuilds.entries()) {
    if (build.createdAt < oneHourAgo) {
      activeBuilds.delete(id)
    }
  }
}, 15 * 60 * 1000)

function getGitHubHeaders() {
  const headers = {
    'Accept': 'application/vnd.github+json',
    'User-Agent': 'Rovixane-Forge-Build-API/1.0',
  }
  if (GITHUB_TOKEN) {
    headers['Authorization'] = `Bearer ${GITHUB_TOKEN}`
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
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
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

async function handleHealth(req, res) {
  const isConfigured = Boolean(GITHUB_TOKEN)
  sendJson(res, 200, {
    status: isConfigured ? 'ok' : 'unconfigured',
    backendConfigured: isConfigured,
    runner: 'github-actions',
    repo: GITHUB_REPO,
    branch: GITHUB_BRANCH,
    version: '1.0.0-phase2',
  })
}

async function handleBuildSubmit(req, res) {
  let rawBody = ''
  req.on('data', (chunk) => {
    rawBody += chunk
    if (rawBody.length > 2 * 1024 * 1024) {
      req.destroy()
    }
  })

  req.on('end', async () => {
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

    // 2. Check if GitHub backend is configured
    if (!GITHUB_TOKEN) {
      return sendError(res, 503, 'GitHub Actions dispatch backend is not configured on the server. Set GITHUB_TOKEN environment variable.', {
        code: 'BACKEND_NOT_CONFIGURED',
        backendConfigured: false,
      })
    }

    // 3. Dispatch workflow on GitHub Actions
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

async function findWorkflowRunForBuild(buildId) {
  // Query recent runs
  const res = await githubFetch(`/repos/${GITHUB_REPO}/actions/workflows/compile.yml/runs?per_page=15`)
  if (!res.ok) return null

  const data = await res.json()
  const runs = data.workflow_runs || []

  // Match run by checking stored runId or finding run created shortly after dispatch
  const cached = activeBuilds.get(buildId)
  if (cached && cached.runId) {
    const matched = runs.find((r) => r.id === cached.runId)
    if (matched) return matched
  }

  // Preferred match: the workflow run name contains the build id. The
  // workflow run is named after the build, so this is the only reliable
  // identifier when the run id was never recorded.
  for (const run of runs) {
    if (run.name && run.name.includes(buildId)) return run
  }

  // Fallback: match a run created shortly after dispatch. This is heuristic —
  // another build dispatched in the same window could be picked — so log it
  // loudly instead of silently returning a possibly-wrong run.
  if (cached) {
    for (const run of runs) {
      const runTime = new Date(run.created_at).getTime()
      if (Math.abs(runTime - cached.createdAt) < 10 * 60 * 1000) {
        console.warn(
          `[Rovixane Forge] findWorkflowRunForBuild(${buildId}): no run name matched; ` +
            `falling back to time-window match (run ${run.id}, created ${run.created_at}). ` +
            `This is a guess — prefer recording the run id at dispatch time.`,
        )
        cached.runId = run.id
        return run
      }
    }
  }

  // No match at all: return null (callers report "queued / waiting") rather
  // than silently returning runs[0], which could belong to another build.
  if (runs.length > 0) {
    console.warn(
      `[Rovixane Forge] findWorkflowRunForBuild(${buildId}): no run matched by name, ` +
        `run id, or dispatch time window; returning null instead of runs[0] (id ${runs[0].id}).`,
    )
  }
  return null
}

async function handleBuildStatus(req, res, buildId) {
  const cached = activeBuilds.get(buildId) || { buildId, createdAt: Date.now() }

  if (!GITHUB_TOKEN) {
    return sendJson(res, 200, {
      buildId,
      status: cached.status || 'idle',
      stage: cached.stage || 'idle',
      backendConfigured: false,
      message: 'Backend not configured',
    })
  }

  try {
    const run = await findWorkflowRunForBuild(buildId)
    if (!run) {
      return sendJson(res, 200, {
        buildId,
        status: 'queued',
        stage: 'queued',
        message: 'Waiting for GitHub Actions runner to initialize...',
      })
    }

    cached.runId = run.id
    cached.htmlUrl = run.html_url

    let status = 'queued'
    let stage = 'queued'

    if (run.status === 'in_progress') {
      status = 'compiling'
      stage = 'compiling'
    } else if (run.status === 'completed') {
      if (run.conclusion === 'success') {
        status = 'success'
        stage = 'success'
      } else {
        status = 'failure'
        stage = 'failure'
      }
    }

    cached.status = status
    cached.stage = stage

    // Check for artifacts if completed
    let artifacts = []
    if (status === 'success') {
      const artRes = await githubFetch(`/repos/${GITHUB_REPO}/actions/runs/${run.id}/artifacts`)
      if (artRes.ok) {
        const artData = await artRes.json()
        const targetArt = (artData.artifacts || []).find((a) => a.name.includes(buildId) || a.name.startsWith('firmware-'))
        if (targetArt) {
          cached.artifactId = targetArt.id
          artifacts.push({
            name: targetArt.name,
            filename: `${targetArt.name}.zip`,
            size: targetArt.size_in_bytes,
            downloadUrl: `/api/build/${buildId}/artifact`,
            type: 'zip',
          })
        }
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
    const run = await findWorkflowRunForBuild(buildId)
    if (!run) {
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

    // Get jobs for the run
    const jobsRes = await githubFetch(`/repos/${GITHUB_REPO}/actions/runs/${run.id}/jobs`)
    if (!jobsRes.ok) {
      return sendJson(res, 200, { buildId, logs: [], complete: false })
    }

    const jobsData = await jobsRes.json()
    const compileJob = (jobsData.jobs || [])[0]
    if (!compileJob) {
      return sendJson(res, 200, { buildId, logs: [], complete: false })
    }

    // Fetch step logs
    const logsRes = await githubFetch(`/repos/${GITHUB_REPO}/actions/jobs/${compileJob.id}/logs`)
    if (!logsRes.ok) {
      // Step logs may not be available yet if running
      const stepLogs = (compileJob.steps || []).map((step, idx) => ({
        id: String(idx),
        timestamp: step.started_at || new Date().toISOString(),
        level: step.conclusion === 'failure' ? 'error' : step.status === 'completed' ? 'success' : 'info',
        message: `Step: ${step.name} (${step.status}${step.conclusion ? ` - ${step.conclusion}` : ''})`,
      }))
      return sendJson(res, 200, {
        buildId,
        logs: stepLogs,
        complete: compileJob.status === 'completed',
      })
    }

    const fullLogText = await logsRes.text()
    // Parse raw log lines and format
    const lines = fullLogText.split('\n')
    const formattedLogs = []

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim()
      if (!line) continue

      // Filter out noisy setup-node or github runner internal wrapper lines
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

      // Extract ISO timestamp if present at beginning of line
      let ts = new Date().toISOString()
      let msg = line
      const tsMatch = line.match(/^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d+Z)\s+(.*)$/)
      if (tsMatch) {
        ts = tsMatch[1]
        msg = tsMatch[2]
      }

      formattedLogs.push({
        id: String(i),
        timestamp: ts,
        level,
        message: msg,
      })
    }

    return sendJson(res, 200, {
      buildId,
      logs: formattedLogs.slice(-250), // Send the most relevant lines
      complete: compileJob.status === 'completed',
    })
  } catch (err) {
    return sendError(res, 500, `Log retrieval error: ${err.message}`)
  }
}

async function handleBuildArtifact(req, res, buildId) {
  if (!GITHUB_TOKEN) {
    return sendError(res, 503, 'GitHub backend not configured')
  }

  try {
    const cached = activeBuilds.get(buildId)
    let artifactId = cached?.artifactId

    if (!artifactId) {
      const run = await findWorkflowRunForBuild(buildId)
      if (run) {
        const artRes = await githubFetch(`/repos/${GITHUB_REPO}/actions/runs/${run.id}/artifacts`)
        if (artRes.ok) {
          const artData = await artRes.json()
          const target = (artData.artifacts || []).find((a) => a.name.includes(buildId) || a.name.startsWith('firmware-'))
          if (target) artifactId = target.id
        }
      }
    }

    if (!artifactId) {
      return sendError(res, 404, 'Artifact not found for this build.')
    }

    // Stream artifact ZIP from GitHub API
    const downloadRes = await githubFetch(`/repos/${GITHUB_REPO}/actions/artifacts/${artifactId}/zip`)
    if (!downloadRes.ok) {
      return sendError(res, downloadRes.status, 'Failed to download artifact from GitHub.')
    }

    res.writeHead(200, {
      'Content-Type': 'application/zip',
      'Content-Disposition': `attachment; filename="firmware-${buildId}.zip"`,
      'Access-Control-Allow-Origin': '*',
    })

    const arrayBuffer = await downloadRes.arrayBuffer()
    res.end(Buffer.from(arrayBuffer))
  } catch (err) {
    return sendError(res, 500, `Artifact streaming failed: ${err.message}`)
  }
}

const server = http.createServer(async (req, res) => {
  // Handle CORS preflight
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization',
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

  const statusMatch = pathname.match(/^\/api\/build\/([a-zA-Z0-9_\-]+)\/status$/)
  if (req.method === 'GET' && statusMatch) {
    return handleBuildStatus(req, res, statusMatch[1])
  }

  const logsMatch = pathname.match(/^\/api\/build\/([a-zA-Z0-9_\-]+)\/logs$/)
  if (req.method === 'GET' && logsMatch) {
    return handleBuildLogs(req, res, logsMatch[1])
  }

  const artifactMatch = pathname.match(/^\/api\/build\/([a-zA-Z0-9_\-]+)\/artifact$/)
  if (req.method === 'GET' && artifactMatch) {
    return handleBuildArtifact(req, res, artifactMatch[1])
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
