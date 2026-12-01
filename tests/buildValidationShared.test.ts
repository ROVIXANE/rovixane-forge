import { describe, it, expect } from 'vitest'
import {
  utf8ByteLength,
  validateFilename,
  validateBuildRequest,
  createBoardResolver,
  isBoardCompilationSupported,
  getCompilationBlockReason,
  isFqbnForBoard,
} from '../src/utils/buildValidation.shared.js'

// Tests the plain-JS shared validation module directly — the same code the
// server (`server/index.js`) imports. It must work with no Node-only APIs
// and no TypeScript, with board lookup injected via a resolver.
describe('Shared build validation module (plain JS, server + browser)', () => {
  const stubBoards = [
    {
      id: 'esp8266-nodemcuv2',
      name: 'NodeMCU 1.0 (ESP-12E)',
      fqbn: 'esp8266:esp8266:nodemcuv2',
      family: 'ESP8266',
      verified: true,
    },
    {
      id: 'esp32-nano',
      name: 'Arduino Nano ESP32',
      fqbn: 'arduino:esp32:nano_nora',
      family: 'ESP32',
      verified: false,
      verificationNote:
        'Unverified: requires the Arduino Core for ESP32 (arduino:esp32) for FQBN arduino:esp32:nano_nora, which has not been verified against an installed core.',
    },
  ]
  const resolveBoard = createBoardResolver(stubBoards)

  it('computes UTF-8 byte length without Buffer', () => {
    expect(utf8ByteLength('hello')).toBe(5)
    expect(utf8ByteLength('é')).toBe(2)
    expect(utf8ByteLength('😀')).toBe(4)
    expect(utf8ByteLength('')).toBe(0)
  })

  it('validates filenames', () => {
    expect(validateFilename('main.ino').valid).toBe(true)
    expect(validateFilename('../main.ino').valid).toBe(false)
    expect(validateFilename('payload.exe').valid).toBe(false)
  })

  it('accepts a valid request through an injected resolver', () => {
    const result = validateBuildRequest(
      {
        buildId: 'build-123456',
        boardId: 'esp8266-nodemcuv2',
        fqbn: 'esp8266:esp8266:nodemcuv2',
        files: [{ name: 'main.ino', content: 'void setup() {} void loop() {}' }],
      },
      resolveBoard,
    )
    expect(result.valid).toBe(true)
  })

  it('rejects unknown boards through an injected resolver', () => {
    const result = validateBuildRequest(
      {
        buildId: 'build-123456',
        boardId: 'no-such-board',
        fqbn: 'foo:bar:baz',
        files: [{ name: 'main.ino', content: 'void setup() {}' }],
      },
      resolveBoard,
    )
    expect(result.valid).toBe(false)
    if (!result.valid) {
      expect(result.code).toBe('INVALID_BOARD')
      expect(result.error).toContain('Unknown board')
    }
  })

  it('rejects FQBN mismatch', () => {
    const result = validateBuildRequest(
      {
        buildId: 'build-123456',
        boardId: 'esp8266-nodemcuv2',
        fqbn: 'esp32:esp32:esp32',
        files: [{ name: 'main.ino', content: 'void setup() {}' }],
      },
      resolveBoard,
    )
    expect(result.valid).toBe(false)
    if (!result.valid) {
      expect(result.code).toBe('INVALID_BOARD')
      expect(result.error).toContain('mismatch')
    }
  })

  it('accepts a verified board-config FQBN suffix and rejects forged ones', () => {
    const board = resolveBoard('esp8266-nodemcuv2')!
    // Real ESP8266 menu keys (core 3.1.2 boards.txt): eesz / baud / dbg.
    expect(isFqbnForBoard('esp8266:esp8266:nodemcuv2:eesz=4M,baud=921600', board)).toBe(true)
    // Regression: the exact FQBN the Studio sent in the failed live
    // end-to-end test (run #7) — FlashFreq/FlashMode are not ESP8266
    // menus, so the runner rejected it. The fixed suffix is accepted.
    expect(
      isFqbnForBoard(
        'esp8266:esp8266:nodemcuv2:eesz=4M,FlashFreq=40,FlashMode=dio,baud=115200,dbg=Disabled',
        board,
      ),
    ).toBe(false)
    expect(
      isFqbnForBoard('esp8266:esp8266:nodemcuv2:eesz=4M,baud=115200,dbg=Disabled', board),
    ).toBe(true)
    expect(isFqbnForBoard('esp8266:esp8266:nodemcuv2:FlashSize=4M', board)).toBe(false)
    expect(isFqbnForBoard('esp8266:esp8266:nodemcuv2:CpuFreq=160', board)).toBe(false)
    expect(isFqbnForBoard('esp8266:esp8266:nodemcuv2:PartitionScheme=default', board)).toBe(false)
    expect(isFqbnForBoard('esp8266:esp8266:nodemcuv2:eesz=4M,eesz=4M', board)).toBe(false)
    const result = validateBuildRequest(
      {
        buildId: 'build-123456',
        boardId: 'esp8266-nodemcuv2',
        fqbn: 'esp8266:esp8266:nodemcuv2:eesz=4M,baud=921600',
        files: [{ name: 'main.ino', content: 'void setup() {} void loop() {}' }],
      },
      resolveBoard,
    )
    expect(result.valid).toBe(true)
  })

  it('blocks the Arduino Nano ESP32 as unverified', () => {
    const nano = resolveBoard('esp32-nano')!
    expect(isBoardCompilationSupported(nano)).toBe(false)
    expect(getCompilationBlockReason(nano)).toContain('arduino:esp32')

    const result = validateBuildRequest(
      {
        buildId: 'build-123456',
        boardId: 'esp32-nano',
        fqbn: 'arduino:esp32:nano_nora',
        files: [{ name: 'main.ino', content: 'void setup() {}' }],
      },
      resolveBoard,
    )
    expect(result.valid).toBe(false)
    if (!result.valid) {
      expect(result.code).toBe('UNVERIFIED_BOARD')
    }
  })
})
