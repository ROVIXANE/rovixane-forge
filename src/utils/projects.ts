/**
 * ROVIXANE FORGE — Local projects (IndexedDB) utility.
 *
 * Store-agnostic: this module knows nothing about the Zustand studio store
 * or any UI. It owns the `SavedProject` shape, its validation, IndexedDB
 * persistence (via `idb`), JSON/ZIP import & export, and a debounced
 * autosave helper.
 *
 * Design note: all validation / transformation logic lives in pure,
 * exported functions (`validateProjectFilename`, `validateProjectFiles`,
 * `normalizeProject`, `newProject`, `duplicateProjectData`,
 * `renameProjectData`, `sortProjectsByUpdatedAt`, `deriveProjectName`).
 * Only the `*Project` functions that touch the database need IndexedDB,
 * so the pure logic is unit-testable in Node without `fake-indexeddb`.
 *
 * Browser-only for persistence: every IndexedDB function throws a clear
 * error when IndexedDB is unavailable instead of silently losing data.
 * No Node APIs (`Buffer`, `fs`) are used anywhere in this module.
 */
import { openDB, type IDBPDatabase } from 'idb'
import JSZip from 'jszip'

// ── Types ──────────────────────────────────────────────────────────────────

export interface ProjectFileData {
  name: string
  content: string
}

export interface ProjectSettings {
  fontSize?: number
  tabSize?: number
  /** Kept generic: callers may store additional editor settings. */
  [key: string]: unknown
}

export interface SavedProject {
  id: string
  name: string
  boardId: string | null
  boardConfig: Record<string, string>
  files: ProjectFileData[]
  libraries: string[]
  settings?: ProjectSettings
  /** Epoch milliseconds. */
  createdAt: number
  /** Epoch milliseconds. */
  updatedAt: number
}

/** Fields a caller may supply when creating a project. */
export interface CreateProjectInitial {
  boardId?: string | null
  boardConfig?: Record<string, string>
  files?: ProjectFileData[]
  libraries?: string[]
  settings?: ProjectSettings
}

// ── Constants ──────────────────────────────────────────────────────────────

export const PROJECTS_DB_NAME = 'rovixane-forge'
export const PROJECTS_STORE_NAME = 'projects'
export const PROJECTS_DB_VERSION = 1

export const MAX_PROJECT_FILES = 20
export const MAX_PROJECT_TOTAL_BYTES = 1024 * 1024 // 1 MB
export const MAX_PROJECT_FILENAME_LENGTH = 64
export const MAX_PROJECT_NAME_LENGTH = 128

export const ALLOWED_PROJECT_EXTENSIONS = new Set([
  'ino',
  'h',
  'hpp',
  'cpp',
  'c',
  'cc',
])

export const FORGE_PROJECT_META_FILENAME = 'forge-project.json'

const DEFAULT_MAIN_INO = `// Rovixane Forge — Arduino Sketch
// Board: (select a board above)

// ESP32 Arduino core 4.x no longer defines LED_BUILTIN for generic
// DevKit boards, so fall back to GPIO 2 (the usual DevKit LED pin).
#ifndef LED_BUILTIN
#define LED_BUILTIN 2
#endif

void setup() {
  Serial.begin(115200);
  Serial.println("Hello from Rovixane Forge!");
  pinMode(LED_BUILTIN, OUTPUT);
}

void loop() {
  digitalWrite(LED_BUILTIN, HIGH);
  delay(1000);
  digitalWrite(LED_BUILTIN, LOW);
  delay(1000);
}
`

// ── Small pure helpers ─────────────────────────────────────────────────────

/** Browser-safe UTF-8 byte length (no Node `Buffer`). */
export function utf8ByteLength(value: string): number {
  return new TextEncoder().encode(value).length
}

export function generateProjectId(): string {
  const c = globalThis.crypto as Crypto | undefined
  if (c && typeof c.randomUUID === 'function') {
    return c.randomUUID()
  }
  // Fallback for environments without `crypto.randomUUID()`.
  return `proj-${Date.now().toString(36)}-${Math.random()
    .toString(36)
    .slice(2, 10)}`
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function fileExtension(name: string): string {
  const parts = name.split('.')
  return parts.length > 1 ? (parts[parts.length - 1] ?? '').toLowerCase() : ''
}

// ── Filename validation (pure) ─────────────────────────────────────────────

/**
 * Validates a single project filename.
 * Rejects path traversal (`..`, `/`, `\`, absolute paths), names with
 * characters outside `[A-Za-z0-9_.-]`, and extensions outside
 * `.ino/.h/.hpp/.cpp/.c/.cc`.
 */
export function validateProjectFilename(name: unknown): {
  valid: boolean
  error?: string
} {
  if (typeof name !== 'string' || name.trim().length === 0) {
    return { valid: false, error: 'Filename is required.' }
  }
  const trimmed = name.trim()
  if (trimmed.length > MAX_PROJECT_FILENAME_LENGTH) {
    return {
      valid: false,
      error: `Filename must be 1–${MAX_PROJECT_FILENAME_LENGTH} characters.`,
    }
  }
  if (
    trimmed.includes('..') ||
    trimmed.includes('/') ||
    trimmed.includes('\\') ||
    trimmed.startsWith('.') ||
    /^[a-zA-Z]:/.test(trimmed)
  ) {
    return {
      valid: false,
      error:
        'Filename cannot contain path separators, relative references, or absolute paths.',
    }
  }
  if (!/^[a-zA-Z0-9_.-]+$/.test(trimmed)) {
    return {
      valid: false,
      error:
        'Filename can only contain letters, numbers, dots, hyphens, and underscores.',
    }
  }
  const ext = fileExtension(trimmed)
  if (!ALLOWED_PROJECT_EXTENSIONS.has(ext)) {
    return {
      valid: false,
      error: `Unsupported extension ".${ext}". Allowed extensions: ${[
        ...ALLOWED_PROJECT_EXTENSIONS,
      ].join(', ')}.`,
    }
  }
  return { valid: true }
}

/**
 * Validates a file list: at most 20 files, at most 1 MB total (UTF-8),
 * no duplicate names (case-insensitive), every name valid, and at least
 * one `.ino` file. Returns the sanitized copy (trimmed names) on success.
 */
export function validateProjectFiles(files: unknown): {
  valid: boolean
  error?: string
  files?: ProjectFileData[]
} {
  if (!Array.isArray(files) || files.length === 0) {
    return { valid: false, error: 'Project must contain at least one file.' }
  }
  if (files.length > MAX_PROJECT_FILES) {
    return {
      valid: false,
      error: `Too many files (${files.length}). Maximum allowed is ${MAX_PROJECT_FILES}.`,
    }
  }
  const seen = new Set<string>()
  const sanitized: ProjectFileData[] = []
  let totalBytes = 0
  let hasIno = false
  for (const file of files) {
    if (!isRecord(file)) {
      return { valid: false, error: 'Each file must be an object with name and content.' }
    }
    const nameCheck = validateProjectFilename(file.name)
    if (!nameCheck.valid) {
      return { valid: false, error: nameCheck.error }
    }
    const name = (file.name as string).trim()
    const lower = name.toLowerCase()
    if (seen.has(lower)) {
      return { valid: false, error: `Duplicate filename "${name}".` }
    }
    seen.add(lower)
    if (typeof file.content !== 'string') {
      return { valid: false, error: `Content for file "${name}" must be a string.` }
    }
    totalBytes += utf8ByteLength(file.content)
    if (totalBytes >= MAX_PROJECT_TOTAL_BYTES) {
      return {
        valid: false,
        error: `Total project size exceeds the limit of ${MAX_PROJECT_TOTAL_BYTES / 1024} KB.`,
      }
    }
    if (fileExtension(name) === 'ino') hasIno = true
    sanitized.push({ name, content: file.content })
  }
  if (!hasIno) {
    return {
      valid: false,
      error: 'Project must contain at least one file with a ".ino" extension.',
    }
  }
  return { valid: true, files: sanitized }
}

// ── Project normalization / pure factories ─────────────────────────────────

/**
 * Validates unknown input and returns a normalized `SavedProject`.
 * Throws an `Error` describing the first problem found. Missing `id`,
 * `createdAt` / `updatedAt` are generated; `boardConfig` defaults to `{}`,
 * `libraries` to `[]`, `boardId` to `null`.
 */
export function normalizeProject(input: unknown): SavedProject {
  if (!isRecord(input)) {
    throw new Error('Project must be a JSON object.')
  }
  const name =
    typeof input.name === 'string' ? input.name.trim() : ''
  if (name.length === 0) {
    throw new Error('Project name is required.')
  }
  if (name.length > MAX_PROJECT_NAME_LENGTH) {
    throw new Error(
      `Project name must be at most ${MAX_PROJECT_NAME_LENGTH} characters.`,
    )
  }

  const boardId =
    input.boardId === null || input.boardId === undefined
      ? null
      : typeof input.boardId === 'string'
        ? input.boardId
        : (() => {
            throw new Error('Project boardId must be a string or null.')
          })()

  let boardConfig: Record<string, string> = {}
  if (input.boardConfig !== undefined && input.boardConfig !== null) {
    if (!isRecord(input.boardConfig)) {
      throw new Error('Project boardConfig must be an object of string values.')
    }
    for (const [key, value] of Object.entries(input.boardConfig)) {
      if (typeof value !== 'string') {
        throw new Error(`Project boardConfig value for "${key}" must be a string.`)
      }
      boardConfig[key] = value
    }
  }

  const filesCheck = validateProjectFiles(input.files)
  if (!filesCheck.valid || !filesCheck.files) {
    throw new Error(filesCheck.error ?? 'Invalid project files.')
  }

  let libraries: string[] = []
  if (input.libraries !== undefined && input.libraries !== null) {
    if (
      !Array.isArray(input.libraries) ||
      input.libraries.some((l) => typeof l !== 'string')
    ) {
      throw new Error('Project libraries must be an array of strings.')
    }
    libraries = [...(input.libraries as string[])]
  }

  let settings: ProjectSettings | undefined
  if (input.settings !== undefined && input.settings !== null) {
    if (!isRecord(input.settings)) {
      throw new Error('Project settings must be an object.')
    }
    settings = { ...(input.settings as ProjectSettings) }
    if (
      settings.fontSize !== undefined &&
      typeof settings.fontSize !== 'number'
    ) {
      throw new Error('Project settings.fontSize must be a number.')
    }
    if (
      settings.tabSize !== undefined &&
      typeof settings.tabSize !== 'number'
    ) {
      throw new Error('Project settings.tabSize must be a number.')
    }
  }

  const now = Date.now()
  const createdAt =
    typeof input.createdAt === 'number' && Number.isFinite(input.createdAt)
      ? input.createdAt
      : now
  const updatedAt =
    typeof input.updatedAt === 'number' && Number.isFinite(input.updatedAt)
      ? input.updatedAt
      : now
  const id =
    typeof input.id === 'string' && input.id.trim().length > 0
      ? input.id.trim()
      : generateProjectId()

  return {
    id,
    name,
    boardId,
    boardConfig,
    files: filesCheck.files,
    libraries,
    ...(settings !== undefined ? { settings } : {}),
    createdAt,
    updatedAt,
  }
}

/** Pure factory for a new project (no IndexedDB involved). */
export function newProject(
  name: string,
  initial?: CreateProjectInitial,
): SavedProject {
  const trimmed = typeof name === 'string' ? name.trim() : ''
  if (trimmed.length === 0) {
    throw new Error('Project name is required.')
  }
  const now = Date.now()
  const files =
    initial?.files && initial.files.length > 0
      ? initial.files
      : [{ name: 'main.ino', content: DEFAULT_MAIN_INO }]
  return normalizeProject({
    id: generateProjectId(),
    name: trimmed,
    boardId: initial?.boardId ?? null,
    boardConfig: initial?.boardConfig ?? {},
    files,
    libraries: initial?.libraries ?? [],
    ...(initial?.settings !== undefined ? { settings: initial.settings } : {}),
    createdAt: now,
    updatedAt: now,
  })
}

/** Pure duplicate: new id, name + " copy", fresh timestamps. */
export function duplicateProjectData(
  project: SavedProject,
  now: number = Date.now(),
): SavedProject {
  return {
    ...project,
    id: generateProjectId(),
    name: `${project.name} copy`,
    files: project.files.map((f) => ({ ...f })),
    libraries: [...project.libraries],
    boardConfig: { ...project.boardConfig },
    ...(project.settings !== undefined
      ? { settings: { ...project.settings } }
      : {}),
    createdAt: now,
    updatedAt: now,
  }
}

/** Pure rename: returns a copy with the new name and a bumped `updatedAt`. */
export function renameProjectData(
  project: SavedProject,
  name: string,
  now: number = Date.now(),
): SavedProject {
  const trimmed = typeof name === 'string' ? name.trim() : ''
  if (trimmed.length === 0) {
    throw new Error('Project name is required.')
  }
  if (trimmed.length > MAX_PROJECT_NAME_LENGTH) {
    throw new Error(
      `Project name must be at most ${MAX_PROJECT_NAME_LENGTH} characters.`,
    )
  }
  return { ...project, name: trimmed, updatedAt: now }
}

/** Pure sort: newest `updatedAt` first (does not mutate the input). */
export function sortProjectsByUpdatedAt(
  projects: SavedProject[],
): SavedProject[] {
  return [...projects].sort((a, b) => b.updatedAt - a.updatedAt)
}

/**
 * Derives a project name from the file list (first `.ino` filename minus
 * its extension) or, failing that, from a zip filename / fallback.
 */
export function deriveProjectName(
  fileNames: string[],
  zipFileName?: string | null,
): string {
  const ino = fileNames.find((n) => fileExtension(n) === 'ino')
  if (ino) return ino.replace(/\.ino$/i, '')
  if (zipFileName) {
    const base = zipFileName.split(/[\\/]/).pop() ?? ''
    const stripped = base.replace(/\.zip$/i, '').trim()
    if (stripped.length > 0) return stripped
  }
  return 'Untitled Project'
}

// ── IndexedDB layer ────────────────────────────────────────────────────────

let dbPromise: Promise<IDBPDatabase> | null = null

function assertIndexedDBAvailable(): void {
  if (typeof indexedDB === 'undefined') {
    throw new Error(
      'IndexedDB is not available in this environment (no `indexedDB` global). ' +
        'Local projects cannot be saved; use JSON/ZIP export to keep a copy of your work.',
    )
  }
}

function getDb(): Promise<IDBPDatabase> {
  assertIndexedDBAvailable()
  if (!dbPromise) {
    dbPromise = openDB(PROJECTS_DB_NAME, PROJECTS_DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains(PROJECTS_STORE_NAME)) {
          const store = db.createObjectStore(PROJECTS_STORE_NAME, {
            keyPath: 'id',
          })
          store.createIndex('by-updatedAt', 'updatedAt')
        }
      },
    }).catch((err: unknown) => {
      // Don't cache a rejected connection; a later call may succeed.
      dbPromise = null
      throw new Error(
        `Could not open the local projects database: ${
          err instanceof Error ? err.message : String(err)
        }`,
      )
    })
  }
  return dbPromise
}

export async function createProject(
  name: string,
  initial?: CreateProjectInitial,
): Promise<SavedProject> {
  const project = newProject(name, initial)
  const db = await getDb()
  await db.put(PROJECTS_STORE_NAME, project)
  return project
}

export async function saveProject(project: SavedProject): Promise<SavedProject> {
  const normalized = normalizeProject(project)
  const saved: SavedProject = { ...normalized, updatedAt: Date.now() }
  const db = await getDb()
  await db.put(PROJECTS_STORE_NAME, saved)
  return saved
}

export async function getProject(id: string): Promise<SavedProject | null> {
  const db = await getDb()
  const found = await db.get(PROJECTS_STORE_NAME, id)
  return found ?? null
}

export async function listProjects(): Promise<SavedProject[]> {
  const db = await getDb()
  const all = await db.getAllFromIndex(
    PROJECTS_STORE_NAME,
    'by-updatedAt',
  )
  return sortProjectsByUpdatedAt(all)
}

export async function renameProject(
  id: string,
  name: string,
): Promise<SavedProject> {
  const db = await getDb()
  const existing = await db.get(PROJECTS_STORE_NAME, id)
  if (!existing) {
    throw new Error(`Project not found: ${id}`)
  }
  const renamed = renameProjectData(existing, name)
  await db.put(PROJECTS_STORE_NAME, renamed)
  return renamed
}

export async function deleteProject(id: string): Promise<void> {
  const db = await getDb()
  await db.delete(PROJECTS_STORE_NAME, id)
}

export async function duplicateProject(id: string): Promise<SavedProject> {
  const db = await getDb()
  const existing = await db.get(PROJECTS_STORE_NAME, id)
  if (!existing) {
    throw new Error(`Project not found: ${id}`)
  }
  const copy = duplicateProjectData(existing)
  await db.put(PROJECTS_STORE_NAME, copy)
  return copy
}

// ── JSON import / export (pure) ────────────────────────────────────────────

export function exportProjectJson(project: SavedProject): string {
  return JSON.stringify(normalizeProject(project), null, 2)
}

export function importProjectJson(json: string): SavedProject {
  if (typeof json !== 'string' || json.trim().length === 0) {
    throw new Error('Project JSON is empty.')
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(json)
  } catch (err) {
    throw new Error(
      `Invalid project JSON: ${err instanceof Error ? err.message : String(err)}`,
    )
  }
  return normalizeProject(parsed)
}

// ── ZIP import / export ────────────────────────────────────────────────────

export async function exportProjectZip(project: SavedProject): Promise<Blob> {
  const normalized = normalizeProject(project)
  const zip = new JSZip()
  for (const file of normalized.files) {
    zip.file(file.name, file.content)
  }
  zip.file(FORGE_PROJECT_META_FILENAME, JSON.stringify(normalized, null, 2))
  return zip.generateAsync({ type: 'blob' })
}

/**
 * Reads the raw entry filenames from a ZIP's central directory, before
 * JSZip normalises them. JSZip strips leading `../` on load (so a
 * traversal entry would silently become a harmless-looking root file),
 * so this check is what actually rejects traversal entries.
 */
export function extractRawZipEntryNames(buffer: ArrayBuffer): string[] {
  const bytes = new Uint8Array(buffer)
  const names: string[] = []
  // Central-directory records start with PK\x01\x02.
  for (let i = 0; i + 46 <= bytes.length; i++) {
    if (
      bytes[i] === 0x50 &&
      bytes[i + 1] === 0x4b &&
      bytes[i + 2] === 0x01 &&
      bytes[i + 3] === 0x02
    ) {
      const nameLen =
        bytes[i + 28]! | (bytes[i + 29]! << 8)
      const extraLen =
        bytes[i + 30]! | (bytes[i + 31]! << 8)
      const commentLen =
        bytes[i + 32]! | (bytes[i + 33]! << 8)
      const nameBytes = bytes.slice(i + 46, i + 46 + nameLen)
      names.push(new TextDecoder().decode(nameBytes))
      i += 46 + nameLen + extraLen + commentLen - 1
    }
  }
  return names
}

export async function importProjectZip(
  input: Blob | ArrayBuffer,
): Promise<SavedProject> {
  // Reject traversal entries from the raw central directory first (see above).
  const rawBuffer =
    input instanceof Blob ? await input.arrayBuffer() : input
  for (const rawName of extractRawZipEntryNames(rawBuffer)) {
    if (
      rawName.includes('..') ||
      rawName.startsWith('/') ||
      rawName.includes('\\')
    ) {
      throw new Error(
        `Invalid filename in ZIP "${rawName}": Filename cannot contain path separators, relative references, or absolute paths.`,
      )
    }
  }
  const zip = await JSZip.loadAsync(rawBuffer)
  const zipFileName =
    input instanceof Blob && 'name' in input
      ? (input as File).name
      : null

  const entries = Object.values(zip.files).filter((e) => !e.dir)
  if (entries.length === 0) {
    throw new Error('ZIP archive contains no files.')
  }

  // Read the Forge metadata file first, if present — it restores
  // boardId / boardConfig / libraries / settings / name / timestamps.
  let meta: Record<string, unknown> | null = null
  const metaEntry = zip.file(FORGE_PROJECT_META_FILENAME)
  if (metaEntry) {
    try {
      meta = JSON.parse(await metaEntry.async('string')) as Record<
        string,
        unknown
      >
      if (!isRecord(meta)) meta = null
    } catch {
      // A corrupt metadata file must not fail the whole import;
      // the sketch files below are the source of truth.
      meta = null
    }
  }

  const files: ProjectFileData[] = []
  let totalBytes = 0
  for (const entry of entries) {
    if (entry.name === FORGE_PROJECT_META_FILENAME) continue
    const check = validateProjectFilename(entry.name)
    if (!check.valid) {
      throw new Error(`Invalid filename in ZIP "${entry.name}": ${check.error}`)
    }
    const content = await entry.async('string')
    totalBytes += utf8ByteLength(content)
    if (totalBytes >= MAX_PROJECT_TOTAL_BYTES) {
      throw new Error(
        `Total project size exceeds the limit of ${MAX_PROJECT_TOTAL_BYTES / 1024} KB.`,
      )
    }
    files.push({ name: entry.name, content })
  }

  if (files.length > MAX_PROJECT_FILES) {
    throw new Error(
      `Too many files (${files.length}). Maximum allowed is ${MAX_PROJECT_FILES}.`,
    )
  }

  const filesCheck = validateProjectFiles(files)
  if (!filesCheck.valid || !filesCheck.files) {
    throw new Error(filesCheck.error ?? 'Invalid project files in ZIP.')
  }

  const name =
    meta && typeof meta.name === 'string' && meta.name.trim().length > 0
      ? (meta.name as string).trim()
      : deriveProjectName(
          filesCheck.files.map((f) => f.name),
          zipFileName,
        )

  return normalizeProject({
    ...(meta ?? {}),
    id: generateProjectId(),
    name,
    files: filesCheck.files,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  })
}

// ── Autosave helper ────────────────────────────────────────────────────────

export interface DebouncedSaveHandle {
  /** Schedule (or re-schedule) a save of the captured project snapshot. */
  (): void
  /** Cancel a pending save. */
  cancel: () => void
  /** Save immediately, cancelling any pending debounced save. */
  flush: () => Promise<SavedProject>
}

/**
 * Returns a debounced saver for one project snapshot. Calling the
 * returned function (re)schedules a `saveProject` after `delayMs`
 * (default 500 ms); rapid calls collapse into a single save. `flush()`
 * saves immediately; `cancel()` drops a pending save.
 *
 * The snapshot is captured at creation time — call `debouncedSave` again
 * with a fresh project object when the content changes.
 */
export function debouncedSave(
  project: SavedProject,
  delayMs: number = 500,
): DebouncedSaveHandle {
  let timer: ReturnType<typeof setTimeout> | null = null
  let pending: Promise<SavedProject> | null = null

  const doSave = (): Promise<SavedProject> => {
    pending = saveProject(project)
    // Fire-and-forget errors from the debounced path must not become
    // unhandled rejections; `flush()` still surfaces them to its caller.
    pending.catch(() => undefined)
    return pending
  }

  const handle = (() => {
    if (timer !== null) clearTimeout(timer)
    timer = setTimeout(() => {
      timer = null
      doSave()
    }, delayMs)
  }) as DebouncedSaveHandle

  handle.cancel = () => {
    if (timer !== null) {
      clearTimeout(timer)
      timer = null
    }
  }

  handle.flush = async () => {
    handle.cancel()
    return doSave()
  }

  return handle
}
