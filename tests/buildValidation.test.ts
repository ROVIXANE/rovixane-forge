import { describe, it, expect } from 'vitest'
import {
  validateFilename,
  validateBuildRequest,
  MAX_FILES,
  MAX_FILE_SIZE_BYTES,
  MAX_TOTAL_SIZE_BYTES,
} from '../src/utils/buildValidation'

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
})
