/**
 * Rovixane Forge — Shared Build Validation (plain JavaScript)
 *
 * Canonical, environment-agnostic implementation of build-request validation.
 * This file intentionally has NO imports and uses NO Node-only APIs (no
 * `Buffer`, no `fs`) so it can run unchanged in:
 *   - the browser bundle (via `src/utils/buildValidation.ts`, the typed
 *     frontend wrapper), and
 *   - plain Node.js (via `server/index.js`, which cannot import `.ts`).
 *
 * The typed frontend wrapper in `buildValidation.ts` and the board helpers in
 * `src/data/boardValidation.ts` both delegate to this module, so validation
 * behaviour is identical on the client and the server. Do not change the
 * validation rules here without updating the tests in
 * `tests/buildValidation.test.ts` and `tests/buildValidationShared.test.ts`.
 *
 * Board lookup is injected: `validateBuildRequest(request, resolveBoard)`
 * where `resolveBoard(boardId)` returns a board-like object
 * `{ id, name, fqbn, family, verified, verificationNote? }` or `undefined`.
 * Use `createBoardResolver(boards)` to build a resolver from a board array
 * (the server loads its copy from `src/data/boards.json`, which is kept in
 * sync with `src/data/boards.ts` by a test).
 */

export const ALLOWED_EXTENSIONS = new Set(['ino', 'h', 'hpp', 'cpp', 'c', 'cc'])

export const MAX_FILES = 20
export const MAX_FILE_SIZE_BYTES = 256 * 1024 // 256 KB
export const MAX_TOTAL_SIZE_BYTES = 1024 * 1024 // 1 MB
export const MAX_FILENAME_LENGTH = 64
export const MAX_LIBRARIES = 25
export const FILENAME_REGEX = /^[a-zA-Z0-9_\-\.]+$/

/**
 * Valid FQBN pattern according to Arduino CLI specification:
 * vendor:architecture:boardId[:menu_option1=val1,menu_option2=val2...]
 */
export const FQBN_REGEX = /^[a-zA-Z0-9_-]+:[a-zA-Z0-9_-]+:[a-zA-Z0-9_.-]+(:[a-zA-Z0-9_=,-]+)?$/

/**
 * FQBNs verified against the installed Arduino core packages:
 * - esp8266:esp8266 (ESP8266 Community Core >= 3.1.2)
 * - esp32:esp32 (Espressif Systems Core >= 3.0.0)
 * `src/data/boardValidation.ts` re-exports these as VERIFIED_CORES with the
 * package metadata attached; keep the lists in sync there, not here.
 */
export const VERIFIED_FQBNS = {
  ESP8266: new Set([
    'esp8266:esp8266:generic',
    'esp8266:esp8266:nodemcuv2',
    'esp8266:esp8266:d1_mini',
    'esp8266:esp8266:d1_mini_pro',
    'esp8266:esp8266:huzzah',
    'esp8266:esp8266:witty',
    'esp8266:esp8266:thing',
  ]),
  ESP32: new Set([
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
}

/**
 * Browser-safe UTF-8 byte length (no Node `Buffer`).
 * `TextEncoder` is available in browsers and in Node >= 11.
 */
export function utf8ByteLength(value) {
  return new TextEncoder().encode(value).length
}

/**
 * Builds a board resolver from a board array (e.g. the parsed
 * `src/data/boards.json`). Returns a function `(boardId) => board | undefined`.
 */
export function createBoardResolver(boards) {
  const byId = new Map((boards || []).map((board) => [board.id, board]))
  return (boardId) => byId.get(boardId)
}

/**
 * Checks if an FQBN has a valid syntactic structure.
 */
export function isValidFQBNFormat(fqbn) {
  if (!fqbn || typeof fqbn !== 'string') return false
  return FQBN_REGEX.test(fqbn.trim())
}

/**
 * Verified `:key=value` config suffixes, per core. Keep in sync with
 * `src/data/boardConfig.ts` CORE_ALLOWLIST — this is the server-side copy
 * (plain JS, no imports) so the backend rejects forged/invalid suffixes
 * even though the frontend generates them from the same allowlist.
 */
export const FQBN_CONFIG_ALLOWLIST = {
  // Verified against esp8266 core 3.1.2 boards.txt: `eesz`/`baud`/`dbg`,
  // no CpuFreq menu, no 1M0. Keep in sync with boardConfig.ts.
  'esp8266:esp8266': {
    eesz: ['4M', '4M1M', '4M2M', '4M3M', '1M', '1M64', '1M128', '1M144', '1M192', '1M256', '1M512'],
    FlashFreq: ['20', '26', '40', '80'],
    FlashMode: ['dio', 'dout', 'qio', 'qout'],
    baud: ['115200', '230400', '460800', '921600'],
    dbg: ['Disabled', 'Serial', 'Serial1'],
  },
  // Verified against esp32 core 4.0.0 boards.txt: `CPUFreq`, dio/qio only.
  'esp32:esp32': {
    FlashSize: ['2M', '4M', '8M', '16M'],
    FlashFreq: ['40', '80'],
    FlashMode: ['qio', 'dio'],
    CPUFreq: ['240', '160', '120', '80', '40', '26', '20', '13', '10'],
    UploadSpeed: ['115200', '230400', '460800', '921600'],
    PartitionScheme: ['default', 'no_ota', 'minimal', 'huge_app', 'large_spiffs'],
    PSRAM: ['disabled', 'enabled'],
    CDCOnBoot: ['default', 'cdc'],
    USBMode: ['default', 'hwcdc'],
    DebugLevel: ['none', 'error', 'warn', 'info', 'debug', 'verbose'],
  },
}

/**
 * True when `fqbn` is exactly the board's base FQBN, or the base FQBN plus
 * a `:key=value,...` suffix where every key/value is on the core allowlist
 * above (no duplicates). This is what lets board-config options reach the
 * compiler without opening the door to arbitrary FQBN injection.
 */
export function isFqbnForBoard(fqbn, board) {
  if (!fqbn || typeof fqbn !== 'string' || !board || typeof board.fqbn !== 'string') return false
  const trimmed = fqbn.trim()
  if (trimmed === board.fqbn) return true
  if (!trimmed.startsWith(board.fqbn + ':')) return false
  const core = board.fqbn.split(':').slice(0, 2).join(':')
  const allowlist = FQBN_CONFIG_ALLOWLIST[core]
  if (!allowlist) return false
  const suffix = trimmed.slice(board.fqbn.length + 1)
  if (!suffix) return false
  const seen = new Set()
  for (const pair of suffix.split(',')) {
    const [key, value] = pair.split('=')
    if (!key || value === undefined || seen.has(key)) return false
    seen.add(key)
    if (!allowlist[key] || !allowlist[key].includes(value)) return false
  }
  return true
}

/**
 * Checks if a board object is verified and safe for remote compilation.
 * Takes a board-like object (not an id); callers that resolve by id must
 * look the board up first and pass `undefined` through for unknown ids.
 */
export function isBoardCompilationSupported(board) {
  if (!board) return false
  if (!board.verified) return false
  if (!isValidFQBNFormat(board.fqbn)) return false

  // Verify against core allowlist
  if (board.family === 'ESP8266') {
    return VERIFIED_FQBNS.ESP8266.has(board.fqbn)
  }
  if (board.family === 'ESP32') {
    // Note: arduino:esp32:nano_nora requires the separate Arduino core for
    // ESP32, which is unverified — never compilable via the esp32:esp32 core.
    if (typeof board.fqbn === 'string' && board.fqbn.startsWith('arduino:')) return false
    return VERIFIED_FQBNS.ESP32.has(board.fqbn)
  }

  return false
}

/**
 * Returns a human-readable explanation if a board object cannot be compiled,
 * or `null` when it can. Takes a board-like object (not an id).
 */
export function getCompilationBlockReason(board) {
  if (!board) return 'No board selected.'
  if (!isValidFQBNFormat(board.fqbn)) {
    return `Invalid FQBN format: "${board.fqbn}". Must be vendor:arch:board.`
  }
  if (!board.verified) {
    return board.verificationNote || `Board "${board.name}" is not yet verified against the installed compiler core.`
  }
  if (typeof board.fqbn === 'string' && board.fqbn.startsWith('arduino:')) {
    return 'Board requires the Arduino Core for ESP32 (arduino:esp32) which is currently unverified.'
  }
  if (board.family === 'ESP8266' && !VERIFIED_FQBNS.ESP8266.has(board.fqbn)) {
    return `FQBN "${board.fqbn}" is not in the verified ESP8266 core definitions.`
  }
  if (board.family === 'ESP32' && !VERIFIED_FQBNS.ESP32.has(board.fqbn)) {
    return `FQBN "${board.fqbn}" is not in the verified ESP32 core definitions.`
  }

  return null
}

/**
 * Validates a single sketch/source filename for safety and supported extension.
 */
export function validateFilename(name) {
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
 *
 * @param {unknown} request - The parsed JSON request body.
 * @param {(boardId: string) => object | undefined} resolveBoard - Board lookup
 *   injected by the caller (frontend: `getBoardById`; server: resolver built
 *   from `src/data/boards.json`).
 * @returns {{ valid: true, sanitizedRequest: object } |
 *           { valid: false, error: string, code: string }}
 */
export function validateBuildRequest(request, resolveBoard) {
  if (!request || typeof request !== 'object') {
    return { valid: false, error: 'Request body must be a valid JSON object.', code: 'EMPTY_REQUEST' }
  }

  const req = request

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

  const board = typeof resolveBoard === 'function' ? resolveBoard(req.boardId) : undefined
  if (!board) {
    return { valid: false, error: `Unknown board "${req.boardId}".`, code: 'INVALID_BOARD' }
  }

  if (!isBoardCompilationSupported(board)) {
    const reason = getCompilationBlockReason(board) || 'Board is not supported for compilation.'
    return { valid: false, error: reason, code: 'UNVERIFIED_BOARD' }
  }

  // 3. FQBN match check — exact base FQBN, or base + verified config suffix.
  if (!req.fqbn || !isFqbnForBoard(req.fqbn, board)) {
    return {
      valid: false,
      error: `FQBN mismatch: provided "${req.fqbn}", board expected "${board.fqbn}" (plus verified config options only).`,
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

  const seenNames = new Set()
  let totalBytes = 0
  let hasIno = false
  const sanitizedFiles = []

  for (const file of req.files) {
    if (!file || typeof file !== 'object') {
      return { valid: false, error: 'Each file entry must be an object with name and content.', code: 'EMPTY_SKETCH' }
    }

    const { name, content } = file
    const fileValidation = validateFilename(name)
    if (!fileValidation.valid) {
      return { valid: false, error: fileValidation.error, code: 'INVALID_FILENAME' }
    }

    const lowerName = name.toLowerCase()
    if (seenNames.has(lowerName)) {
      return { valid: false, error: `Duplicate filename "${name}".`, code: 'INVALID_FILENAME' }
    }
    seenNames.add(lowerName)

    if (typeof content !== 'string') {
      return { valid: false, error: `Content for file "${name}" must be a string.`, code: 'EMPTY_SKETCH' }
    }

    const byteLength = utf8ByteLength(content)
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
  let sanitizedLibraries = undefined
  if (req.libraries) {
    if (!Array.isArray(req.libraries)) {
      return { valid: false, error: 'libraries must be an array of strings.', code: 'INVALID_LIBRARY_NAME' }
    }
    if (req.libraries.length > MAX_LIBRARIES) {
      return { valid: false, error: `Too many libraries (max ${MAX_LIBRARIES}).`, code: 'TOO_MANY_LIBRARIES' }
    }
    sanitizedLibraries = []
    for (const lib of req.libraries) {
      // Registry-style names only: letters/digits/space/_/- plus an optional
      // "@version" suffix. Slashes, dots at the start, colons and every shell
      // metacharacter are rejected, so a library name can never be a URL, a
      // path, or a command-injection vector (see PHASE-3B-AUDIT.md S4).
      const name = typeof lib === 'string' ? lib.trim() : ''
      if (
        name.length === 0 ||
        name.length > 64 ||
        !/^[A-Za-z0-9][A-Za-z0-9 _\-]*(@[0-9][A-Za-z0-9.\-]*)?$/.test(name)
      ) {
        return { valid: false, error: `Invalid library name "${lib}".`, code: 'INVALID_LIBRARY_NAME' }
      }
      sanitizedLibraries.push(name)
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
