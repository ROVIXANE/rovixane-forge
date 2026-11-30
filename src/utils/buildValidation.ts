import { isBoardCompilationSupported, getCompilationBlockReason } from '../data/boardValidation'
import { getBoardById } from '../data/boards'
import type { BuildRequest, BuildFilePayload } from '../types/build'

export const ALLOWED_EXTENSIONS = new Set(['ino', 'h', 'hpp', 'cpp', 'c', 'cc'])

export const MAX_FILES = 20
export const MAX_FILE_SIZE_BYTES = 256 * 1024 // 256 KB
export const MAX_TOTAL_SIZE_BYTES = 1024 * 1024 // 1 MB
export const MAX_FILENAME_LENGTH = 64
export const MAX_LIBRARIES = 25
export const FILENAME_REGEX = /^[a-zA-Z0-9_\-\.]+$/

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
  if (!name || typeof name !== 'string') {
    return { valid: false, error: 'Filename is required' }
  }

  const trimmed = name.trim()

  if (trimmed.length === 0 || trimmed.length > MAX_FILENAME_LENGTH) {
    return { valid: false, error: `Filename must be 1–${MAX_FILENAME_LENGTH} characters.` }
  }

  // Path traversal check
  if (trimmed.includes('..') || trimmed.includes('/') || trimmed.includes('\\')) {
    return { valid: false, error: 'Filename cannot contain path separators or relative references.' }
  }

  // Whitelist pattern
  if (!FILENAME_REGEX.test(trimmed)) {
    return { valid: false, error: 'Filename can only contain letters, numbers, dots, hyphens, and underscores.' }
  }

  const parts = trimmed.split('.')
  if (parts.length < 2) {
    return { valid: false, error: 'Filename must include an extension (e.g., .ino, .h, .cpp).' }
  }

  const ext = parts[parts.length - 1].toLowerCase()
  if (!ALLOWED_EXTENSIONS.has(ext)) {
    return {
      valid: false,
      error: `Unsupported extension ".${ext}". Allowed extensions: ${Array.from(ALLOWED_EXTENSIONS).join(', ')}.`,
    }
  }

  return { valid: true }
}

/**
 * Validates the complete build request payload.
 */
export function validateBuildRequest(request: unknown): ValidationResult {
  if (!request || typeof request !== 'object') {
    return { valid: false, error: 'Request body must be a valid JSON object.', code: 'EMPTY_REQUEST' }
  }

  const req = request as Partial<BuildRequest>

  // 1. Build ID validation
  if (!req.buildId || typeof req.buildId !== 'string' || !/^[a-zA-Z0-9_\-]{6,64}$/.test(req.buildId)) {
    return {
      valid: false,
      error: 'Invalid buildId. Must be a 6–64 character alphanumeric/hyphen/underscore identifier.',
      code: 'INVALID_BUILD_ID',
    }
  }

  // 2. Board validation
  if (!req.boardId || typeof req.boardId !== 'string') {
    return { valid: false, error: 'Target boardId is required.', code: 'INVALID_BOARD' }
  }

  const board = getBoardById(req.boardId)
  if (!board) {
    return { valid: false, error: `Unknown board "${req.boardId}".`, code: 'INVALID_BOARD' }
  }

  if (!isBoardCompilationSupported(board)) {
    const reason = getCompilationBlockReason(board) || 'Board is not supported for compilation.'
    return { valid: false, error: reason, code: 'UNVERIFIED_BOARD' }
  }

  // 3. FQBN match check
  if (!req.fqbn || req.fqbn !== board.fqbn) {
    return {
      valid: false,
      error: `FQBN mismatch: provided "${req.fqbn}", board expected "${board.fqbn}".`,
      code: 'INVALID_BOARD',
    }
  }

  // 4. File array validation
  if (!Array.isArray(req.files) || req.files.length === 0) {
    return { valid: false, error: 'Sketch files array is required and cannot be empty.', code: 'NO_FILES' }
  }

  if (req.files.length > MAX_FILES) {
    return {
      valid: false,
      error: `Too many files (${req.files.length}). Maximum allowed is ${MAX_FILES}.`,
      code: 'TOO_MANY_FILES',
    }
  }

  const seenNames = new Set<string>()
  let totalBytes = 0
  let hasIno = false
  const sanitizedFiles: BuildFilePayload[] = []

  for (const file of req.files) {
    if (!file || typeof file !== 'object') {
      return { valid: false, error: 'Each file entry must be an object with name and content.', code: 'EMPTY_SKETCH' }
    }

    const { name, content } = file
    const fileValidation = validateFilename(name)
    if (!fileValidation.valid) {
      return { valid: false, error: fileValidation.error!, code: 'INVALID_FILENAME' }
    }

    const lowerName = name.toLowerCase()
    if (seenNames.has(lowerName)) {
      return { valid: false, error: `Duplicate filename "${name}".`, code: 'INVALID_FILENAME' }
    }
    seenNames.add(lowerName)

    if (typeof content !== 'string') {
      return { valid: false, error: `Content for file "${name}" must be a string.`, code: 'EMPTY_SKETCH' }
    }

    const byteLength = Buffer.byteLength(content, 'utf8')
    if (byteLength > MAX_FILE_SIZE_BYTES) {
      return {
        valid: false,
        error: `File "${name}" exceeds size limit of ${MAX_FILE_SIZE_BYTES / 1024} KB.`,
        code: 'FILE_TOO_LARGE',
      }
    }

    totalBytes += byteLength
    if (totalBytes > MAX_TOTAL_SIZE_BYTES) {
      return {
        valid: false,
        error: `Total project size exceeds maximum limit of ${MAX_TOTAL_SIZE_BYTES / 1024} KB.`,
        code: 'TOTAL_SIZE_TOO_LARGE',
      }
    }

    if (name.endsWith('.ino')) {
      hasIno = true
      if (content.trim().length === 0) {
        return {
          valid: false,
          error: `Primary sketch file "${name}" cannot be empty.`,
          code: 'EMPTY_SKETCH',
        }
      }
    }

    sanitizedFiles.push({
      name: name.trim(),
      content,
    })
  }

  if (!hasIno) {
    return {
      valid: false,
      error: 'Arduino project must contain at least one entry point file with a ".ino" extension.',
      code: 'NO_SKETCH_ENTRY',
    }
  }

  // 5. Libraries validation
  let sanitizedLibraries: string[] | undefined = undefined
  if (req.libraries) {
    if (!Array.isArray(req.libraries)) {
      return { valid: false, error: 'libraries must be an array of strings.', code: 'INVALID_LIBRARY_NAME' }
    }
    if (req.libraries.length > MAX_LIBRARIES) {
      return { valid: false, error: `Too many libraries (max ${MAX_LIBRARIES}).`, code: 'TOO_MANY_LIBRARIES' }
    }
    sanitizedLibraries = []
    for (const lib of req.libraries) {
      if (typeof lib !== 'string' || !/^[a-zA-Z0-9_\- @./]{1,64}$/.test(lib.trim())) {
        return { valid: false, error: `Invalid library name "${lib}".`, code: 'INVALID_LIBRARY_NAME' }
      }
      sanitizedLibraries.push(lib.trim())
    }
  }

  return {
    valid: true,
    sanitizedRequest: {
      buildId: req.buildId,
      boardId: req.boardId,
      fqbn: req.fqbn,
      files: sanitizedFiles,
      libraries: sanitizedLibraries,
    },
  }
}
