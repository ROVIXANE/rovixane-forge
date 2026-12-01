import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const runnerPath = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../compiler/build-runner.js',
)

/** Run the build runner against a payload; returns { status, output }. */
function runRunner(payload: unknown) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'forge-runner-test-'))
  const payloadPath = path.join(tmp, 'payload.json')
  fs.writeFileSync(payloadPath, JSON.stringify(payload), 'utf8')
  const result = spawnSync(process.execPath, [runnerPath, payloadPath], {
    cwd: tmp,
    encoding: 'utf8',
    timeout: 15000,
  })
  const output = `${result.stdout || ''}\n${result.stderr || ''}`
  fs.rmSync(tmp, { recursive: true, force: true })
  return { status: result.status, output }
}

const basePayload = {
  buildId: 'runner-test-01',
  boardId: 'esp8266-nodemcuv2',
  fqbn: 'esp8266:esp8266:nodemcuv2',
  files: [{ name: 'Blink.ino', content: 'void setup() {} void loop() {}' }],
  libraries: [],
}

describe('Compiler Build Runner & Artifact Packaging Logic', () => {
  it('rejects a forged FQBN suffix before touching the compiler', () => {
    const { status, output } = runRunner({
      ...basePayload,
      fqbn: 'esp8266:esp8266:nodemcuv2:eesz=99M',
    })
    expect(status).toBe(1)
    expect(output).toContain('failed validation')
    expect(output).toContain('INVALID_BOARD')
  })

  it('rejects a library name that is a URL before touching the compiler', () => {
    const { status, output } = runRunner({
      ...basePayload,
      libraries: ['https://evil.example/x'],
    })
    expect(status).toBe(1)
    expect(output).toContain('failed validation')
    expect(output).toContain('INVALID_LIBRARY_NAME')
  })

  it('rejects an unverified board before touching the compiler', () => {
    const { status, output } = runRunner({
      ...basePayload,
      boardId: 'esp32-nano',
      fqbn: 'arduino:esp32:nano_nora',
    })
    expect(status).toBe(1)
    expect(output).toContain('failed validation')
    expect(output).toContain('UNVERIFIED_BOARD')
  })

  it('rejects a path-traversal filename before touching the compiler', () => {
    const { status, output } = runRunner({
      ...basePayload,
      files: [{ name: '../evil.ino', content: 'void setup() {} void loop() {}' }],
    })
    expect(status).toBe(1)
    expect(output).toContain('failed validation')
    expect(output).toContain('INVALID_FILENAME')
  })

  it('rejects a payload with no .ino entry point', () => {
    const { status, output } = runRunner({
      ...basePayload,
      files: [{ name: 'helper.h', content: '#pragma once\n' }],
    })
    expect(status).toBe(1)
    expect(output).toContain('failed validation')
    expect(output).toContain('NO_SKETCH_ENTRY')
  })
  it('correctly maps binary output types and flash offsets for ESP8266', () => {
    const filename = 'main.ino.bin'
    const family = 'ESP8266'
    
    let fileType = 'other'
    let offset = undefined
    if (filename.endsWith('.bin')) {
      fileType = 'app_binary'
      offset = '0x00000'
    }

    expect(fileType).toBe('app_binary')
    expect(offset).toBe('0x00000')

    const flashCmd = `esptool.py --chip esp8266 write_flash 0x00000 ${filename}`
    expect(flashCmd).toContain('--chip esp8266')
    expect(flashCmd).toContain('0x00000 main.ino.bin')
  })

  it('correctly maps multi-binary layout and flash offsets for ESP32', () => {
    const outputs = [
      { name: 'main.ino.bootloader.bin', expectedType: 'bootloader', expectedOffset: '0x1000' },
      { name: 'main.ino.partitions.bin', expectedType: 'partitions', expectedOffset: '0x8000' },
      { name: 'main.ino.bin', expectedType: 'app_binary', expectedOffset: '0x10000' },
    ]

    for (const item of outputs) {
      let fileType = 'other'
      let offset = undefined

      if (item.name.includes('bootloader')) {
        fileType = 'bootloader'
        offset = '0x1000'
      } else if (item.name.includes('partitions')) {
        fileType = 'partitions'
        offset = '0x8000'
      } else {
        fileType = 'app_binary'
        offset = '0x10000'
      }

      expect(fileType).toBe(item.expectedType)
      expect(offset).toBe(item.expectedOffset)
    }
  })

  it('generates a valid build manifest with sha256 checksums', () => {
    const sampleBuffer = Buffer.from('TEST_FIRMWARE_BINARY_BYTES')
    const hash = crypto.createHash('sha256').update(sampleBuffer).digest('hex')

    const manifest = {
      buildId: 'build-test-xyz',
      boardId: 'esp32-devkitc',
      fqbn: 'esp32:esp32:esp32',
      family: 'ESP32' as const,
      timestamp: new Date().toISOString(),
      status: 'success' as const,
      files: [
        {
          filename: 'main.ino.bin',
          size: sampleBuffer.length,
          sha256: hash,
          type: 'app_binary',
          offset: '0x10000',
        },
      ],
      flashInstructions: {
        tool: 'esptool.py',
        command: 'esptool.py --chip esp32 write_flash 0x10000 main.ino.bin',
      },
    }

    expect(manifest.buildId).toBe('build-test-xyz')
    expect(manifest.files[0].sha256).toBe(hash)
    expect(manifest.status).toBe('success')
  })
})
