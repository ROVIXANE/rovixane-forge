import { describe, it, expect } from 'vitest'
import {
  validateFilename,
  validateBuildRequest,
  MAX_FILES,
  MAX_FILE_SIZE_BYTES,
  MAX_TOTAL_SIZE_BYTES,
} from '../src/utils/buildValidation'
import { utf8ByteLength } from '../src/utils/buildValidation.shared.js'
import { BOARDS, getBoardById } from '../src/data/boards'
import boardsJson from '../src/data/boards.json'

describe('Build Request & Filename Safety Validation', () => {
  it('accepts valid Arduino sketch and source filenames', () => {
    expect(validateFilename('main.ino').valid).toBe(true)
    expect(validateFilename('sketch.ino').valid).toBe(true)
    expect(validateFilename('config.h').valid).toBe(true)
    expect(validateFilename('helpers.cpp').valid).toBe(true)
    expect(validateFilename('utils.hpp').valid).toBe(true)
    expect(validateFilename('c_module.c').valid).toBe(true)
  })

  it('rejects path traversal attempts in filenames', () => {
    expect(validateFilename('../main.ino').valid).toBe(false)
    expect(validateFilename('../../etc/passwd').valid).toBe(false)
    expect(validateFilename('subdir/main.ino').valid).toBe(false)
    expect(validateFilename('..\\windows.ino').valid).toBe(false)
  })

  it('rejects unsupported file extensions', () => {
    expect(validateFilename('payload.exe').valid).toBe(false)
    expect(validateFilename('script.sh').valid).toBe(false)
    expect(validateFilename('malicious.js').valid).toBe(false)
    expect(validateFilename('sketch').valid).toBe(false)
  })

  it('rejects invalid or dangerous characters in filenames', () => {
    expect(validateFilename('file;rm -rf.ino').valid).toBe(false)
    expect(validateFilename('test`cat`.ino').valid).toBe(false)
    expect(validateFilename('test$(whoami).ino').valid).toBe(false)
    expect(validateFilename('test space.ino').valid).toBe(false)
  })

  it('accepts a fully valid build request', () => {
    const validPayload = {
      buildId: 'build-123456',
      boardId: 'esp8266-nodemcuv2',
      fqbn: 'esp8266:esp8266:nodemcuv2',
      files: [
        {
          name: 'main.ino',
          content: 'void setup() {} void loop() {}',
        },
      ],
      libraries: ['ArduinoJson'],
    }

    const result = validateBuildRequest(validPayload)
    expect(result.valid).toBe(true)
    if (result.valid) {
      expect(result.sanitizedRequest.boardId).toBe('esp8266-nodemcuv2')
      expect(result.sanitizedRequest.files).toHaveLength(1)
    }
  })

  it('accepts registry-style library names, with spaces and @version', () => {
    const base = {
      buildId: 'build-123456',
      boardId: 'esp8266-nodemcuv2',
      fqbn: 'esp8266:esp8266:nodemcuv2',
      files: [{ name: 'main.ino', content: 'void setup() {} void loop() {}' }],
    }
    for (const libraries of [
      ['ArduinoJson'],
      ['Adafruit Unified Sensor'],
      ['Servo@1.2.0'],
      ['WiFiManager', 'PubSubClient@2.8'],
    ]) {
      const result = validateBuildRequest({ ...base, libraries })
      expect(result.valid).toBe(true)
    }
  })

  it('rejects library names that are URLs, paths, or shell injections', () => {
    const base = {
      buildId: 'build-123456',
      boardId: 'esp8266-nodemcuv2',
      fqbn: 'esp8266:esp8266:nodemcuv2',
      files: [{ name: 'main.ino', content: 'void setup() {} void loop() {}' }],
    }
    for (const libraries of [
      ['https://evil.example/x'],
      ['../../etc/passwd'],
      ['ArduinoJson"; rm -rf /; echo "'],
      ['lib$(whoami)'],
      ['lib`id`'],
      ['lib;id'],
      ['lib|id'],
      ['.hidden'],
      [''],
    ]) {
      const result = validateBuildRequest({ ...base, libraries })
      expect(result.valid).toBe(false)
      if (!result.valid) expect(result.code).toBe('INVALID_LIBRARY_NAME')
    }
  })

  it('rejects empty sketch or whitespace-only ino files', () => {
    const emptyPayload = {
      buildId: 'build-123456',
      boardId: 'esp8266-nodemcuv2',
      fqbn: 'esp8266:esp8266:nodemcuv2',
      files: [
        {
          name: 'main.ino',
          content: '   \n\t  ',
        },
      ],
    }

    const result = validateBuildRequest(emptyPayload)
    expect(result.valid).toBe(false)
    if (!result.valid) {
      expect(result.code).toBe('EMPTY_SKETCH')
    }
  })

  it('rejects requests without at least one .ino file', () => {
    const noInoPayload = {
      buildId: 'build-123456',
      boardId: 'esp8266-nodemcuv2',
      fqbn: 'esp8266:esp8266:nodemcuv2',
      files: [
        {
          name: 'helper.cpp',
          content: 'int x = 1;',
        },
      ],
    }

    const result = validateBuildRequest(noInoPayload)
    expect(result.valid).toBe(false)
    if (!result.valid) {
      expect(result.code).toBe('NO_SKETCH_ENTRY')
    }
  })

  it('rejects unverified board targets', () => {
    const unverifiedPayload = {
      buildId: 'build-123456',
      boardId: 'esp32p4-devkit',
      fqbn: 'esp32:esp32:esp32p4',
      files: [
        {
          name: 'main.ino',
          content: 'void setup() {} void loop() {}',
        },
      ],
    }

    const result = validateBuildRequest(unverifiedPayload)
    expect(result.valid).toBe(false)
    if (!result.valid) {
      expect(result.code).toBe('UNVERIFIED_BOARD')
    }
  })

  it('rejects FQBN mismatch', () => {
    const mismatchPayload = {
      buildId: 'build-123456',
      boardId: 'esp8266-nodemcuv2',
      fqbn: 'esp32:esp32:esp32', // Mismatched FQBN
      files: [
        {
          name: 'main.ino',
          content: 'void setup() {} void loop() {}',
        },
      ],
    }

    const result = validateBuildRequest(mismatchPayload)
    expect(result.valid).toBe(false)
    if (!result.valid) {
      expect(result.code).toBe('INVALID_BOARD')
      expect(result.error).toContain('mismatch')
    }
  })

  it('rejects duplicate filenames', () => {
    const duplicatePayload = {
      buildId: 'build-123456',
      boardId: 'esp8266-nodemcuv2',
      fqbn: 'esp8266:esp8266:nodemcuv2',
      files: [
        { name: 'main.ino', content: 'void setup() {}' },
        { name: 'MAIN.ino', content: 'void loop() {}' },
      ],
    }

    const result = validateBuildRequest(duplicatePayload)
    expect(result.valid).toBe(false)
    if (!result.valid) {
      expect(result.code).toBe('INVALID_FILENAME')
    }
  })

  it('rejects the Arduino Nano ESP32 as unverified', () => {
    const nano = getBoardById('esp32-nano')
    expect(nano).toBeDefined()
    expect(nano!.verified).toBe(false)

    const result = validateBuildRequest({
      buildId: 'build-123456',
      boardId: 'esp32-nano',
      fqbn: 'arduino:esp32:nano_nora',
      files: [{ name: 'main.ino', content: 'void setup() {} void loop() {}' }],
    })
    expect(result.valid).toBe(false)
    if (!result.valid) {
      expect(result.code).toBe('UNVERIFIED_BOARD')
      expect(result.error).toContain('arduino:esp32')
    }
  })

  it('measures file size in UTF-8 bytes, not characters (browser-safe)', () => {
    // 'é' is 1 char but 2 UTF-8 bytes; '😀' is 2 chars but 4 bytes.
    expect(utf8ByteLength('a')).toBe(1)
    expect(utf8ByteLength('é')).toBe(2)
    expect(utf8ByteLength('😀')).toBe(4)
    expect(utf8ByteLength('void setup() {}')).toBe(15)

    // 200_000 'é' chars = 400_000 bytes > 256 KB limit, even though the
    // character count is under the limit — a `.length` check would pass this.
    const multibytePayload = {
      buildId: 'build-123456',
      boardId: 'esp8266-nodemcuv2',
      fqbn: 'esp8266:esp8266:nodemcuv2',
      files: [{ name: 'main.ino', content: 'é'.repeat(200_000) }],
    }
    const result = validateBuildRequest(multibytePayload)
    expect(result.valid).toBe(false)
    if (!result.valid) {
      expect(result.code).toBe('FILE_TOO_LARGE')
    }

    // Multibyte content under the byte limit is accepted.
    const okPayload = {
      buildId: 'build-123456',
      boardId: 'esp8266-nodemcuv2',
      fqbn: 'esp8266:esp8266:nodemcuv2',
      files: [{ name: 'main.ino', content: '// café 😀\nvoid setup() {} void loop() {}' }],
    }
    expect(validateBuildRequest(okPayload).valid).toBe(true)
  })

  it('keeps the server board catalog JSON in sync with boards.ts', () => {
    // The server (plain Node) reads src/data/boards.json because it cannot
    // import the .ts catalog. If boards.ts changes, regenerate boards.json
    // from it; this test fails loudly if they drift apart.
    expect(boardsJson).toEqual(BOARDS)
    const nanoJson = (boardsJson as unknown as typeof BOARDS).find((b) => b.id === 'esp32-nano')
    expect(nanoJson?.verified).toBe(false)
  })
})
