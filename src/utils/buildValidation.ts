import { getBoardById } from '../data/boards'
import type { BuildRequest } from '../types/build'
import {
  ALLOWED_EXTENSIONS,
  MAX_FILES,
  MAX_FILE_SIZE_BYTES,
  MAX_TOTAL_SIZE_BYTES,
  MAX_FILENAME_LENGTH,
  MAX_LIBRARIES,
  FILENAME_REGEX,
  utf8ByteLength,
  validateFilename as validateFilenameShared,
  validateBuildRequest as validateBuildRequestShared,
} from './buildValidation.shared.js'

// Re-export the shared constants so existing imports keep working. The
// validation logic itself lives in `./buildValidation.shared.js` (plain JS,
// no Node-only APIs) so the server can use the exact same implementation.
export {
  ALLOWED_EXTENSIONS,
  MAX_FILES,
  MAX_FILE_SIZE_BYTES,
  MAX_TOTAL_SIZE_BYTES,
  MAX_FILENAME_LENGTH,
  MAX_LIBRARIES,
  FILENAME_REGEX,
  utf8ByteLength,
}

export interface ValidationSuccess {
  valid: true
  sanitizedRequest: BuildRequest
}

export interface ValidationFailure {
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

export type ValidationResult = ValidationSuccess | ValidationFailure

/**
 * Validates a single sketch/source filename for safety and supported extension.
 */
export function validateFilename(name: string): { valid: boolean; error?: string } {
  return validateFilenameShared(name)
}

/**
 * Validates the complete build request payload. Board lookup is resolved
 * against the frontend catalog (`getBoardById`); the server uses the same
 * shared implementation with a resolver built from `src/data/boards.json`.
 */
export function validateBuildRequest(request: unknown): ValidationResult {
  // The shared result type is structurally identical to ValidationResult;
  // BuildFilePayload in sanitizedRequest matches BuildRequest.files.
  return validateBuildRequestShared(request, getBoardById) as ValidationResult
}
