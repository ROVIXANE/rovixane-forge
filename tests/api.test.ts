import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { server } from '../server/index.js'

describe('Backend API Dispatch Endpoints', () => {
  const TEST_PORT = 3999
  let baseUrl = `http://localhost:${TEST_PORT}`

  beforeAll(async () => {
    await new Promise<void>((resolve) => {
      server.listen(TEST_PORT, () => resolve())
    })
  })

  afterAll(async () => {
    await new Promise<void>((resolve) => {
      server.close(() => resolve())
    })
  })

  it('GET /api/health returns health status', async () => {
    const res = await fetch(`${baseUrl}/api/health`)
    expect(res.status).toBe(200)
    const data = await res.json()
    expect(data.status).toBeDefined()
    expect(data.runner).toBe('github-actions')
    expect(data.version).toContain('phase3b')
  })

  it('POST /api/build rejects malformed JSON', async () => {
    const res = await fetch(`${baseUrl}/api/build`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: 'bad-json{',
    })
    expect(res.status).toBe(400)
    const data = await res.json()
    expect(data.success).toBe(false)
  })

  it('POST /api/build rejects invalid board requests with 400', async () => {
    const res = await fetch(`${baseUrl}/api/build`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        buildId: 'test-12345',
        boardId: 'non-existent-board',
        fqbn: 'foo:bar:baz',
        files: [{ name: 'main.ino', content: 'void setup() {} void loop() {}' }],
      }),
    })
    expect(res.status).toBe(400)
    const data = await res.json()
    expect(data.success).toBe(false)
    expect(data.error).toContain('Unknown board')
  })

  it('GET /api/build/:id/status returns 200 with status info', async () => {
    const res = await fetch(`${baseUrl}/api/build/test-build-id/status`)
    expect(res.status).toBe(200)
    const data = await res.json()
    expect(data.buildId).toBe('test-build-id')
    expect(data.status).toBeDefined()
  })

  it('GET /api/build/:id/logs returns 200 with log array', async () => {
    const res = await fetch(`${baseUrl}/api/build/test-build-id/logs`)
    expect(res.status).toBe(200)
    const data = await res.json()
    expect(data.buildId).toBe('test-build-id')
    expect(Array.isArray(data.logs)).toBe(true)
  })

  it('POST /api/build rejects the Arduino Nano ESP32 as unverified with 400', async () => {
    const res = await fetch(`${baseUrl}/api/build`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        buildId: 'test-12345',
        boardId: 'esp32-nano',
        fqbn: 'arduino:esp32:nano_nora',
        files: [{ name: 'main.ino', content: 'void setup() {} void loop() {}' }],
      }),
    })
    expect(res.status).toBe(400)
    const data = await res.json()
    expect(data.success).toBe(false)
    expect(data.code).toBe('UNVERIFIED_BOARD')
    expect(data.error).toContain('arduino:esp32')
  })

  it('POST /api/build passes server-side validation for a verified board (503 without token)', async () => {
    // Without GITHUB_TOKEN the request must get past validation and fail at
    // dispatch with 503 — proving the server resolves the real board catalog.
    const res = await fetch(`${baseUrl}/api/build`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        buildId: 'test-12345',
        boardId: 'esp8266-nodemcuv2',
        fqbn: 'esp8266:esp8266:nodemcuv2',
        files: [{ name: 'main.ino', content: 'void setup() {} void loop() {}' }],
      }),
    })
    expect(res.status).toBe(503)
    const data = await res.json()
    expect(data.code).toBe('BACKEND_NOT_CONFIGURED')
  })
})
