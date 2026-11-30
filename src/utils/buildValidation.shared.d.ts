/**
 * Type declarations for `./buildValidation.shared.js` (plain JavaScript).
 * The implementation lives in the `.js` file so plain Node.js can import it
 * without a TypeScript loader; this file only gives the typed frontend the
 * same shapes. Keep the two in sync.
 */
import type { BoardSpec } from '../types'
import type { BuildRequest } from '../types/build'

export type BoardLike = Pick<BoardSpec, 'id' | 'name' | 'fqbn' | 'family' | 'verified'> &
  Partial<Pick<BoardSpec, 'verificationNote'>>

export type BoardResolver = (boardId: string) => BoardLike | undefined

export const ALLOWED_EXTENSIONS: Set<string>
export const MAX_FILES: number
export const MAX_FILE_SIZE_BYTES: number
export const MAX_TOTAL_SIZE_BYTES: number
export const MAX_FILENAME_LENGTH: number
export const MAX_LIBRARIES: number
export const FILENAME_REGEX: RegExp
export const FQBN_REGEX: RegExp

export const VERIFIED_FQBNS: {
  ESP8266: ReadonlySet<string>
  ESP32: ReadonlySet<string>
}

export const FQBN_CONFIG_ALLOWLIST: Record<string, Record<string, readonly string[]>>
export function isFqbnForBoard(fqbn: string, board: BoardLike | null | undefined): boolean
export function utf8ByteLength(value: string): number
export function createBoardResolver(boards: readonly BoardLike[]): BoardResolver
export function isValidFQBNFormat(fqbn: string): boolean
export function isBoardCompilationSupported(board: BoardLike | null | undefined): boolean
export function getCompilationBlockReason(board: BoardLike | null | undefined): string | null
export function validateFilename(name: string): { valid: boolean; error?: string }

export interface SharedValidationSuccess {
  valid: true
  sanitizedRequest: BuildRequest
}

export interface SharedValidationFailure {
  valid: false
  error: string
  code:
    | 'EMPTY_REQUEST'
    | 'INVALID_BUILD_ID'
    | 'INVALID_BOARD'
    | 'UNVERIFIED_BOARD'
    | 'NO_FILES'
    | 'TOO_MANY_FILES'
    | 'NO_SKETCH_ENTRY'
    | 'INVALID_FILENAME'
    | 'UNSUPPORTED_EXTENSION'
    | 'PATH_TRAVERSAL'
    | 'FILE_TOO_LARGE'
    | 'TOTAL_SIZE_TOO_LARGE'
    | 'EMPTY_SKETCH'
    | 'TOO_MANY_LIBRARIES'
    | 'INVALID_LIBRARY_NAME'
}

export type SharedValidationResult = SharedValidationSuccess | SharedValidationFailure

export function validateBuildRequest(
  request: unknown,
  resolveBoard: BoardResolver,
): SharedValidationResult
