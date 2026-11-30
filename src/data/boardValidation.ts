import { BOARDS } from './boards'
import type { BoardSpec } from '../types'

/**
 * Valid FQBN pattern according to Arduino CLI specification:
 * vendor:architecture:boardId[:menu_option1=val1,menu_option2=val2...]
 */
export const FQBN_REGEX = /^[a-zA-Z0-9_-]+:[a-zA-Z0-9_-]+:[a-zA-Z0-9_.-]+(:[a-zA-Z0-9_=,-]+)?$/

/**
 * Verified Core Targets supported by installed Arduino Core packages:
 * - esp8266:esp8266 (ESP8266 Community Core >= 3.1.2)
 * - esp32:esp32 (Espressif Systems Core >= 3.0.0)
 */
export const VERIFIED_CORES = {
  ESP8266: {
    package: 'esp8266',
    architecture: 'esp8266',
    indexUrl: 'https://arduino.esp8266.com/stable/package_esp8266com_index.json',
    verifiedFQBNs: new Set([
      'esp8266:esp8266:generic',
      'esp8266:esp8266:nodemcuv2',
      'esp8266:esp8266:d1_mini',
      'esp8266:esp8266:d1_mini_pro',
      'esp8266:esp8266:huzzah',
      'esp8266:esp8266:witty',
      'esp8266:esp8266:thing',
    ]),
  },
  ESP32: {
    package: 'esp32',
    architecture: 'esp32',
    indexUrl: 'https://espressif.github.io/arduino-esp32/package_esp32_index.json',
    verifiedFQBNs: new Set([
      'esp32:esp32:esp32',
      'esp32:esp32:esp32wrover',
      'esp32:esp32:featheresp32',
      'esp32:esp32:lolin32',
      'esp32:esp32:esp32s2',
      'esp32:esp32:adafruit_feather_esp32s2',
      'esp32:esp32:esp32s3',
      'esp32:esp32:adafruit_feather_esp32s3',
      'esp32:esp32:XIAO_ESP32S3',
      'esp32:esp32:esp32c3',
      'esp32:esp32:XIAO_ESP32C3',
      'esp32:esp32:esp32c6',
      'esp32:esp32:esp32h2',
    ]),
  },
} as const

/**
 * Checks if an FQBN has a valid syntactic structure.
 */
export function isValidFQBNFormat(fqbn: string): boolean {
  if (!fqbn || typeof fqbn !== 'string') return false
  return FQBN_REGEX.test(fqbn.trim())
}

/**
 * Checks if a board is verified and safe for remote compilation.
 */
export function isBoardCompilationSupported(boardOrId: string | BoardSpec | null | undefined): boolean {
  if (!boardOrId) return false
  const board = typeof boardOrId === 'string'
    ? BOARDS.find((b) => b.id === boardOrId)
    : boardOrId

  if (!board) return false
  if (!board.verified) return false
  if (!isValidFQBNFormat(board.fqbn)) return false

  // Verify against core allowlist
  if (board.family === 'ESP8266') {
    return VERIFIED_CORES.ESP8266.verifiedFQBNs.has(board.fqbn)
  }
  if (board.family === 'ESP32') {
    // Note: arduino:esp32:nano_nora requires separate arduino core, marked for verification
    if (board.fqbn.startsWith('arduino:')) return false
    return VERIFIED_CORES.ESP32.verifiedFQBNs.has(board.fqbn)
  }

  return false
}

/**
 * Returns a human-readable explanation if a board cannot be compiled.
 */
export function getCompilationBlockReason(boardOrId: string | BoardSpec | null | undefined): string | null {
  if (!boardOrId) return 'No board selected.'
  const board = typeof boardOrId === 'string'
    ? BOARDS.find((b) => b.id === boardOrId)
    : boardOrId

  if (!board) return `Board identifier "${boardOrId}" was not found in catalog.`
  if (!isValidFQBNFormat(board.fqbn)) {
    return `Invalid FQBN format: "${board.fqbn}". Must be vendor:arch:board.`
  }
  if (!board.verified) {
    return board.verificationNote || `Board "${board.name}" is not yet verified against the installed compiler core.`
  }
  if (board.fqbn.startsWith('arduino:')) {
    return 'Board requires the Arduino Core for ESP32 (arduino:esp32) which is currently unverified.'
  }
  if (board.family === 'ESP8266' && !VERIFIED_CORES.ESP8266.verifiedFQBNs.has(board.fqbn)) {
    return `FQBN "${board.fqbn}" is not in the verified ESP8266 core definitions.`
  }
  if (board.family === 'ESP32' && !VERIFIED_CORES.ESP32.verifiedFQBNs.has(board.fqbn)) {
    return `FQBN "${board.fqbn}" is not in the verified ESP32 core definitions.`
  }

  return null
}

export interface CatalogAuditResult {
  valid: boolean
  totalBoards: number
  verifiedBoards: number
  unverifiedBoards: number
  compilableBoards: number
  duplicates: string[]
  formatErrors: { id: string; fqbn: string; error: string }[]
  boards: {
    id: string
    name: string
    family: string
    fqbn: string
    verified: boolean
    compilable: boolean
    reason?: string | null
  }[]
}

/**
 * Performs a comprehensive audit of the board catalog.
 */
export function auditBoardCatalog(): CatalogAuditResult {
  const seenIds = new Set<string>()
  const duplicates: string[] = []
  const formatErrors: { id: string; fqbn: string; error: string }[] = []

  let verifiedCount = 0
  let unverifiedCount = 0
  let compilableCount = 0

  const auditedBoards = BOARDS.map((board) => {
    // Check duplicates
    if (seenIds.has(board.id)) {
      duplicates.push(board.id)
    }
    seenIds.add(board.id)

    // Check format
    if (!isValidFQBNFormat(board.fqbn)) {
      formatErrors.push({
        id: board.id,
        fqbn: board.fqbn,
        error: 'Does not match vendor:arch:board pattern',
      })
    }

    if (board.verified) {
      verifiedCount++
    } else {
      unverifiedCount++
    }

    const compilable = isBoardCompilationSupported(board)
    if (compilable) compilableCount++

    const reason = compilable ? null : getCompilationBlockReason(board)

    return {
      id: board.id,
      name: board.name,
      family: board.family,
      fqbn: board.fqbn,
      verified: board.verified,
      compilable,
      reason,
    }
  })

  return {
    valid: duplicates.length === 0 && formatErrors.length === 0,
    totalBoards: BOARDS.length,
    verifiedBoards: verifiedCount,
    unverifiedBoards: unverifiedCount,
    compilableBoards: compilableCount,
    duplicates,
    formatErrors,
    boards: auditedBoards,
  }
}
