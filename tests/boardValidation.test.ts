import { describe, it, expect } from 'vitest'
import {
  isValidFQBNFormat,
  isBoardCompilationSupported,
  getCompilationBlockReason,
  auditBoardCatalog,
  VERIFIED_CORES,
} from '../src/data/boardValidation'
import { BOARDS, getBoardById } from '../src/data/boards'

describe('Board Catalog & FQBN Validation', () => {
  it('validates standard FQBN format syntax', () => {
    expect(isValidFQBNFormat('esp8266:esp8266:nodemcuv2')).toBe(true)
    expect(isValidFQBNFormat('esp32:esp32:esp32')).toBe(true)
    expect(isValidFQBNFormat('esp32:esp32:esp32s3:CDCOnBoot=default')).toBe(true)

    // Invalid formats
    expect(isValidFQBNFormat('')).toBe(false)
    expect(isValidFQBNFormat('invalid')).toBe(false)
    expect(isValidFQBNFormat('esp32')).toBe(false)
    expect(isValidFQBNFormat('esp32:esp32')).toBe(false)
    expect(isValidFQBNFormat('esp32:esp32:esp32:bad option with spaces')).toBe(false)
  })

  it('verifies compilation support for verified ESP8266 boards', () => {
    const nodemcu = getBoardById('esp8266-nodemcuv2')
    expect(nodemcu).toBeDefined()
    expect(isBoardCompilationSupported(nodemcu)).toBe(true)
    expect(getCompilationBlockReason(nodemcu)).toBeNull()

    const d1mini = getBoardById('esp8266-d1mini')
    expect(isBoardCompilationSupported(d1mini)).toBe(true)

    const generic = getBoardById('esp8266-generic')
    expect(isBoardCompilationSupported(generic)).toBe(true)
  })

  it('verifies compilation support for verified ESP32 boards', () => {
    const devkitc = getBoardById('esp32-devkitc')
    expect(devkitc).toBeDefined()
    expect(isBoardCompilationSupported(devkitc)).toBe(true)
    expect(getCompilationBlockReason(devkitc)).toBeNull()

    const s3 = getBoardById('esp32s3-devkit')
    expect(isBoardCompilationSupported(s3)).toBe(true)

    const c3 = getBoardById('esp32c3-devkit')
    expect(isBoardCompilationSupported(c3)).toBe(true)
  })

  it('correctly blocks unverified or unsupported boards', () => {
    // Unverified board targets
    const p4 = getBoardById('esp32p4-devkit')
    expect(p4).toBeDefined()
    expect(isBoardCompilationSupported(p4)).toBe(false)
    expect(getCompilationBlockReason(p4)).toContain('verify')

    const nano = getBoardById('esp32-nano')
    expect(nano).toBeDefined()
    expect(isBoardCompilationSupported(nano)).toBe(false)
    expect(getCompilationBlockReason(nano)).toContain('arduino:esp32')

    const fakeBoard = {
      id: 'fake-board',
      name: 'Fake',
      fqbn: 'custom:arch:fake',
      family: 'ESP32' as const,
      category: 'ESP32 Classic' as const,
      chip: 'ESP32',
      flashMB: 4,
      ramKB: 520,
      cpuMHz: 240,
      cores: 2 as const,
      wifi: true,
      bluetooth: true,
      usb: true,
      verified: true,
      description: 'Fake',
    }
    expect(isBoardCompilationSupported(fakeBoard)).toBe(false)
    expect(getCompilationBlockReason(fakeBoard)).toContain('not in the verified')
  })

  it('runs catalog audit with zero duplicates and valid FQBN syntax across all boards', () => {
    const audit = auditBoardCatalog()
    expect(audit.valid).toBe(true)
    expect(audit.duplicates).toHaveLength(0)
    expect(audit.formatErrors).toHaveLength(0)
    expect(audit.totalBoards).toBeGreaterThan(15)
    expect(audit.compilableBoards).toBeGreaterThan(10)
    expect(audit.unverifiedBoards).toBeGreaterThan(0)
  })
})
