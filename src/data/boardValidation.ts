import { BOARDS } from './boards'
import type { BoardSpec } from '../types'
import {
  FQBN_REGEX,
  VERIFIED_FQBNS,
  isValidFQBNFormat as isValidFQBNFormatShared,
  isBoardCompilationSupported as isBoardCompilationSupportedShared,
  getCompilationBlockReason as getCompilationBlockReasonShared,
} from '../utils/buildValidation.shared.js'

// The FQBN allowlists and the compilability checks live in the shared plain-JS
// module (`../utils/buildValidation.shared.js`) so the server uses the exact
// same rules as the frontend. This file keeps the typed wrappers (including
// string-id lookup) and the catalog audit.

export { FQBN_REGEX }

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
    verifiedFQBNs: VERIFIED_FQBNS.ESP8266,
  },
  ESP32: {
    package: 'esp32',
    architecture: 'esp32',
    indexUrl: 'https://espressif.github.io/arduino-esp32/package_esp32_index.json',
    verifiedFQBNs: VERIFIED_FQBNS.ESP32,
  },
} as const

/**
 * Checks if an FQBN has a valid syntactic structure.
 */
export function isValidFQBNFormat(fqbn: string): boolean {
  return isValidFQBNFormatShared(fqbn)
}

function resolveBoard(boardOrId: string | BoardSpec | null | undefined): BoardSpec | undefined {
  if (!boardOrId) return undefined
  return typeof boardOrId === 'string'
    ? BOARDS.find((b) => b.id === boardOrId)
    : boardOrId
}

/**
 * Checks if a board is verified and safe for remote compilation.
 */
export function isBoardCompilationSupported(boardOrId: string | BoardSpec | null | undefined): boolean {
  return isBoardCompilationSupportedShared(resolveBoard(boardOrId))
}

/**
 * Returns a human-readable explanation if a board cannot be compiled.
 */
export function getCompilationBlockReason(boardOrId: string | BoardSpec | null | undefined): string | null {
  if (!boardOrId) return 'No board selected.'
  const board = resolveBoard(boardOrId)
  if (!board) {
    return typeof boardOrId === 'string'
      ? `Board identifier "${boardOrId}" was not found in catalog.`
      : 'No board selected.'
  }
  return getCompilationBlockReasonShared(board)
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
