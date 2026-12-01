import { create } from 'zustand'
import type {
  EditorFile,
  BoardSpec,
  BuildStatus,
  BuildLogEntry,
  BuildResult,
  ForgeAnimationState,
  BuildStage,
  BuildArtifactItem,
  BuildManifest,
} from '../types'
import { getBoardById } from '../data/boards'
import { isBoardCompilationSupported, getCompilationBlockReason } from '../data/boardValidation'
import {
  buildFqbnWithConfig,
  getCompatibleConfig,
  getDefaultConfig,
  validateBoardConfig,
  type BoardConfigOptions,
} from '../data/boardConfig'
import { detectLibraries, mergeLibraries, type DetectedLibrary } from '../utils/libraryDetection'
import {
  createProject,
  deleteProject as deleteSavedProject,
  duplicateProject as duplicateSavedProject,
  exportProjectJson,
  exportProjectZip,
  getProject as getSavedProject,
  importProjectJson,
  importProjectZip,
  listProjects as listSavedProjects,
  renameProject as renameSavedProject,
  saveProject as saveSavedProject,
  type SavedProject,
} from '../utils/projects'
import { validateBuildRequest } from '../utils/buildValidation'
import { nanoid } from '../utils/nanoid'

// API base for the build backend. Empty by default, so the Pages site keeps
// using relative `/api/...` URLs (same-origin / Vite dev proxy). Set
// `VITE_API_URL=https://<api-host>` at Pages build time to point the Studio
// at a separately hosted API server — no code change needed then.
const API_BASE = (import.meta.env.VITE_API_URL ?? '').replace(/\/$/, '')
const api = (path: string) => `${API_BASE}${path}`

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

interface StudioState {
  // Board selection
  selectedBoardId: string | null
  selectedBoard: BoardSpec | null
  selectBoard: (id: string | null) => void

  // Board configuration (data-driven, per-board; preserved across board
  // switches only when compatible — see getCompatibleConfig)
  boardConfig: BoardConfigOptions
  setBoardConfig: (config: BoardConfigOptions) => void
  effectiveFqbn: () => string

  // Auto-detected libraries (from #include scanning, refreshed on compile)
  autoLibraries: DetectedLibrary[]
  unresolvedHeaders: string[]

  // Local project (IndexedDB; no cloud storage, no build history)
  projectName: string
  currentProjectId: string | null
  savedProjects: SavedProject[]
  projectError: string | null
  saveCurrentProject: () => Promise<void>
  loadProject: (id: string) => Promise<void>
  refreshSavedProjects: () => Promise<void>
  renameCurrentProject: (name: string) => Promise<void>
  deleteSavedProjectById: (id: string) => Promise<void>
  duplicateSavedProjectById: (id: string) => Promise<void>
  newProject: () => void
  exportCurrentProjectZip: () => Promise<void>
  exportCurrentProjectJson: () => Promise<void>
  importProjectFile: (file: File) => Promise<void>

  // Editor files
  files: EditorFile[]
  activeFileId: string | null
  setActiveFile: (id: string) => void
  updateFileContent: (id: string, content: string) => void
  addFile: (name: string) => void
  removeFile: (id: string) => void
  renameFile: (id: string, name: string) => void

  // Build state
  buildStatus: BuildStatus
  buildStage: BuildStage
  /** The stage the build was in when it failed (null when no failure). */
  failedStage: BuildStage | null
  activeBuildId: string | null
  buildLogs: BuildLogEntry[]
  buildResult: BuildResult | null
  animationState: ForgeAnimationState
  backendConfigured: boolean | null
  artifacts: BuildArtifactItem[]
  manifest: BuildManifest | null
  workflowUrl: string | null

  // Build actions
  checkBackendHealth: () => Promise<void>
  compileFirmware: () => Promise<void>
  cancelBuild: () => void
  clearBuild: () => void
  appendLog: (level: BuildLogEntry['level'], message: string) => void

  // Libraries
  customLibraries: string[]
  addLibrary: (name: string) => void
  removeLibrary: (name: string) => void

  // Console panel visibility
  consolePanelOpen: boolean
  toggleConsolePanel: () => void
  setConsolePanelOpen: (open: boolean) => void
}

const makeDefaultFile = (): EditorFile => ({
  id: nanoid(),
  name: 'main.ino',
  content: DEFAULT_MAIN_INO,
  language: 'cpp',
  modified: false,
})

let pollingTimer: ReturnType<typeof setInterval> | null = null

/**
 * Map a live backend stage onto the Forge Engine animation state.
 * Pure function (tested in tests/forgeEngine.test.ts). Packaging is its
 * own state — it must never masquerade as compilation — and unknown or
 * legacy values fall back to power-activation ("still working") rather
 * than inventing a stage.
 */
export function mapLiveStageToAnimation(liveStatus: string): ForgeAnimationState {
  switch (liveStatus) {
    case 'resolving_dependencies':
      return 'dependency-resolution'
    case 'packaging':
      return 'packaging'
    case 'compiling':
      return 'compilation'
    case 'preparing':
    case 'queued':
      return 'power-activation'
    default:
      return 'power-activation'
  }
}

export const useStudioStore = create<StudioState>((set, get) => ({
  selectedBoardId: null,
  selectedBoard: null,
  selectBoard: (id) => {
    const board = id ? getBoardById(id) ?? null : null
    const prev = get()
    const boardConfig = board
      ? getCompatibleConfig(prev.selectedBoard, board, prev.boardConfig)
      : {}
    // Fill missing supported options with the new board's defaults.
    const defaults = board ? getDefaultConfig(board) : {}
    set({ selectedBoardId: id, selectedBoard: board, boardConfig: { ...defaults, ...boardConfig } })
  },

  boardConfig: {},
  setBoardConfig: (config) => set({ boardConfig: config }),
  effectiveFqbn: () => {
    const { selectedBoard, boardConfig } = get()
    return selectedBoard ? buildFqbnWithConfig(selectedBoard.fqbn, boardConfig) : ''
  },

  autoLibraries: [],
  unresolvedHeaders: [],

  projectName: 'Untitled Project',
  currentProjectId: null,
  savedProjects: [],
  projectError: null,

  saveCurrentProject: async () => {
    const s = get()
    try {
      const snapshot = {
        id: s.currentProjectId ?? undefined,
        name: s.projectName,
        boardId: s.selectedBoardId,
        boardConfig: s.boardConfig,
        files: s.files.map((f) => ({ name: f.name, content: f.content })),
        libraries: s.customLibraries,
      }
      const saved = s.currentProjectId
        ? await saveSavedProject({ ...snapshot, id: s.currentProjectId, createdAt: Date.now(), updatedAt: Date.now() } as SavedProject)
        : await createProject(s.projectName, snapshot)
      set({ currentProjectId: saved.id, projectError: null })
      await get().refreshSavedProjects()
    } catch (err) {
      set({ projectError: err instanceof Error ? err.message : String(err) })
    }
  },
  loadProject: async (id) => {
    try {
      const p = await getSavedProject(id)
      if (!p) { set({ projectError: `Project not found: ${id}` }); return }
      const board = p.boardId ? getBoardById(p.boardId) ?? null : null
      set({
        projectName: p.name,
        currentProjectId: p.id,
        selectedBoardId: p.boardId,
        selectedBoard: board,
        boardConfig: board ? getCompatibleConfig(null, board, p.boardConfig) : {},
        files: p.files.map((f) => ({ id: nanoid(), name: f.name, content: f.content, language: 'cpp', modified: false })),
        activeFileId: null,
        customLibraries: [...p.libraries],
        projectError: null,
      })
      const files = get().files
      if (files[0]) set({ activeFileId: files[0].id })
    } catch (err) {
      set({ projectError: err instanceof Error ? err.message : String(err) })
    }
  },
  refreshSavedProjects: async () => {
    try { set({ savedProjects: await listSavedProjects(), projectError: null }) }
    catch (err) { set({ projectError: err instanceof Error ? err.message : String(err) }) }
  },
  renameCurrentProject: async (name) => {
    const s = get()
    if (!s.currentProjectId) { set({ projectName: name }); return }
    try {
      const renamed = await renameSavedProject(s.currentProjectId, name)
      set({ projectName: renamed.name, projectError: null })
      await get().refreshSavedProjects()
    } catch (err) { set({ projectError: err instanceof Error ? err.message : String(err) }) }
  },
  deleteSavedProjectById: async (id) => {
    try {
      await deleteSavedProject(id)
      if (get().currentProjectId === id) set({ currentProjectId: null })
      await get().refreshSavedProjects()
    } catch (err) { set({ projectError: err instanceof Error ? err.message : String(err) }) }
  },
  duplicateSavedProjectById: async (id) => {
    try { await duplicateSavedProject(id); await get().refreshSavedProjects() }
    catch (err) { set({ projectError: err instanceof Error ? err.message : String(err) }) }
  },
  newProject: () => {
    const file = makeDefaultFile()
    set({
      projectName: 'Untitled Project', currentProjectId: null,
      files: [file], activeFileId: file.id, customLibraries: [],
      autoLibraries: [], unresolvedHeaders: [], boardConfig: {},
      buildStatus: 'idle', buildStage: 'idle', buildLogs: [], artifacts: [],
    })
  },
  exportCurrentProjectZip: async () => {
    const s = get()
    const blob = await exportProjectZip({
      id: s.currentProjectId ?? nanoid(), name: s.projectName, boardId: s.selectedBoardId,
      boardConfig: s.boardConfig, files: s.files.map((f) => ({ name: f.name, content: f.content })),
      libraries: s.customLibraries, createdAt: Date.now(), updatedAt: Date.now(),
    })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url; a.download = `${s.projectName.replace(/[^a-zA-Z0-9_-]+/g, '-') || 'project'}.zip`
    a.click(); URL.revokeObjectURL(url)
  },
  exportCurrentProjectJson: async () => {
    const s = get()
    const json = exportProjectJson({
      id: s.currentProjectId ?? nanoid(), name: s.projectName, boardId: s.selectedBoardId,
      boardConfig: s.boardConfig, files: s.files.map((f) => ({ name: f.name, content: f.content })),
      libraries: s.customLibraries, createdAt: Date.now(), updatedAt: Date.now(),
    })
    const blob = new Blob([json], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url; a.download = `${s.projectName.replace(/[^a-zA-Z0-9_-]+/g, '-') || 'project'}.json`
    a.click(); URL.revokeObjectURL(url)
  },
  importProjectFile: async (file) => {
    try {
      const imported = file.name.toLowerCase().endsWith('.zip')
        ? await importProjectZip(file)
        : importProjectJson(await file.text())
      const board = imported.boardId ? getBoardById(imported.boardId) ?? null : null
      set({
        projectName: imported.name, currentProjectId: null,
        selectedBoardId: imported.boardId, selectedBoard: board,
        boardConfig: board ? getCompatibleConfig(null, board, imported.boardConfig) : {},
        files: imported.files.map((f) => ({ id: nanoid(), name: f.name, content: f.content, language: 'cpp', modified: false })),
        customLibraries: [...imported.libraries], projectError: null,
      })
      const files = get().files
      if (files[0]) set({ activeFileId: files[0].id })
    } catch (err) {
      set({ projectError: err instanceof Error ? err.message : String(err) })
      throw err
    }
  },

  files: [makeDefaultFile()],
  activeFileId: null,
  setActiveFile: (id) => set({ activeFileId: id }),
  updateFileContent: (id, content) =>
    set((state) => ({
      files: state.files.map((f) =>
        f.id === id ? { ...f, content, modified: true } : f
      ),
    })),
  addFile: (name) => {
    const ext = name.split('.').pop() || 'ino'
    const language = ext === 'h' ? 'cpp' : ext === 'cpp' ? 'cpp' : 'cpp'
    const file: EditorFile = {
      id: nanoid(),
      name,
      content: ext === 'h' ? `#pragma once\n\n// ${name}\n` : `// ${name}\n\n`,
      language,
      modified: false,
    }
    set((state) => ({ files: [...state.files, file], activeFileId: file.id }))
  },
  removeFile: (id) =>
    set((state) => {
      const newFiles = state.files.filter((f) => f.id !== id)
      const newActive =
        state.activeFileId === id
          ? newFiles[0]?.id ?? null
          : state.activeFileId
      return { files: newFiles, activeFileId: newActive }
    }),
  renameFile: (id, name) =>
    set((state) => ({
      files: state.files.map((f) => (f.id === id ? { ...f, name } : f)),
    })),

  // Initial build states
  buildStatus: 'idle',
  buildStage: 'idle',
  failedStage: null,
  activeBuildId: null,
  buildLogs: [],
  buildResult: null,
  animationState: 'idle',
  backendConfigured: null,
  artifacts: [],
  manifest: null,
  workflowUrl: null,

  appendLog: (level, message) => {
    set((state) => ({
      buildLogs: [
        ...state.buildLogs,
        {
          id: nanoid(),
          timestamp: new Date(),
          level,
          message,
        },
      ],
    }))
  },

  checkBackendHealth: async () => {
    try {
      const res = await fetch(api('/api/health'))
      if (res.ok) {
        const data = await res.json()
        set({ backendConfigured: Boolean(data.backendConfigured) })
      } else {
        set({ backendConfigured: false })
      }
    } catch {
      set({ backendConfigured: false })
    }
  },

  compileFirmware: async () => {
    const { selectedBoard, files, customLibraries, boardConfig, appendLog } = get()

    // Clear previous timer if any
    if (pollingTimer) {
      clearInterval(pollingTimer)
      pollingTimer = null
    }

    // 1. Board check
    if (!selectedBoard) {
      set({ consolePanelOpen: true, animationState: 'failure', buildStatus: 'failed', buildStage: 'validating', failedStage: 'validating' })
      appendLog('error', '━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━')
      appendLog('error', '  Compilation Blocked: No Target Board Selected')
      appendLog('error', '━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━')
      appendLog('warn', '  Please select an ESP8266 or ESP32 board from the dropdown.')
      return
    }

    if (!isBoardCompilationSupported(selectedBoard)) {
      const reason = getCompilationBlockReason(selectedBoard)
      set({ consolePanelOpen: true, animationState: 'failure', buildStatus: 'failed', buildStage: 'validating', failedStage: 'validating' })
      appendLog('error', '━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━')
      appendLog('error', `  Compilation Blocked: ${selectedBoard.name}`)
      appendLog('error', '━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━')
      appendLog('error', `  ${reason}`)
      appendLog('info', '  Only boards verified against the Arduino core are enabled for compilation.')
      return
    }

    // 1b. Board config validation + effective FQBN (verified suffixes only)
    const configCheck = validateBoardConfig(selectedBoard, boardConfig)
    if (!configCheck.valid) {
      set({ consolePanelOpen: true, animationState: 'failure', buildStatus: 'failed', buildStage: 'validating', failedStage: 'validating' })
      appendLog('error', `  Board configuration invalid: ${configCheck.error}`)
      return
    }
    const effectiveFqbn = buildFqbnWithConfig(selectedBoard.fqbn, boardConfig)

    // 1c. Automatic library detection from #include directives.
    // This plus the sketch validation below IS the source-analysis phase
    // (a real event, not a staged animation): the engine shows it only
    // while this code runs, then the dispatch moves it to power-up.
    set({ animationState: 'source-analysis', buildStage: 'validating' })
    const detection = detectLibraries(
      files.map((f) => ({ name: f.name, content: f.content })),
      selectedBoard.family,
    )
    const allLibraries = mergeLibraries(detection.detected, customLibraries)
    set({ autoLibraries: detection.detected, unresolvedHeaders: detection.unresolved })
    if (detection.detected.length > 0) {
      appendLog('info', `  Auto-detected libraries: ${detection.detected.map((d) => d.library).join(', ')}`)
    }
    if (detection.unresolved.length > 0) {
      appendLog('warn', `  Unresolved headers (not installed, not guessed): ${detection.unresolved.join(', ')}`)
    }

    // 2. Validate sketch
    const buildId = nanoid(12).toLowerCase()
    const buildPayload = {
      buildId,
      boardId: selectedBoard.id,
      fqbn: effectiveFqbn,
      files: files.map((f) => ({ name: f.name, content: f.content })),
      libraries: allLibraries,
    }

    const validation = validateBuildRequest(buildPayload)
    if (!validation.valid) {
      set({ consolePanelOpen: true, animationState: 'failure', buildStatus: 'failed', buildStage: 'validating', failedStage: 'validating' })
      appendLog('error', '━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━')
      appendLog('error', '  Sketch Validation Failed')
      appendLog('error', '━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━')
      appendLog('error', `  ${validation.error}`)
      return
    }

    // 3. Initiate build pipeline
    set({
      consolePanelOpen: true,
      buildStatus: 'queued',
      buildStage: 'preparing',
      failedStage: null,
      animationState: 'power-activation',
      activeBuildId: buildId,
      artifacts: [],
      manifest: null,
      workflowUrl: null,
      buildLogs: [],
    })

    appendLog('info', '━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━')
    appendLog('info', '  Rovixane Forge — Remote Firmware Compilation')
    appendLog('info', '━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━')
    appendLog('info', `  Build ID:     ${buildId}`)
    appendLog('info', `  Target Board: ${selectedBoard.name}`)
    appendLog('info', `  Target FQBN:  ${effectiveFqbn}`)
    appendLog('info', `  Files:        ${files.length} (${files.map((f) => f.name).join(', ')})`)
    if (allLibraries.length > 0) {
      appendLog('info', `  Libraries:    ${allLibraries.join(', ')}`)
    }
    appendLog('info', '  Validating sketch and connecting to build runner...')

    // 4. Submit to build API
    let dispatchSuccess = false
    try {
      const res = await fetch(api('/api/build'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(validation.sanitizedRequest),
      })

      const data = await res.json()

      if (!res.ok) {
        if (data.code === 'BACKEND_NOT_CONFIGURED') {
          set({
            buildStatus: 'idle',
            buildStage: 'idle',
            animationState: 'idle',
            backendConfigured: false,
          })
          appendLog('warn', '')
          appendLog('warn', '  [!] Build Backend Not Configured (GITHUB_TOKEN Missing)')
          appendLog('warn', '  ---------------------------------------------------------')
          appendLog('info', '  The server received your valid sketch, but GITHUB_TOKEN is not')
          appendLog('info', '  configured on the backend API server.')
          appendLog('info', '  To enable remote compilation on GitHub Actions runners:')
          appendLog('info', '    1. Set GITHUB_TOKEN on your server or environment.')
          appendLog('info', '    2. Restart the API server.')
          appendLog('warn', '  ---------------------------------------------------------')
          appendLog('info', '  Your code and board target are verified and ready.')
          return
        }

        if (data.code === 'RATE_LIMITED' || data.code === 'QUEUE_FULL') {
          set({ buildStatus: 'idle', buildStage: 'idle', animationState: 'idle' })
          appendLog('warn', '')
          appendLog('warn', `  [!] ${data.error || 'Too many builds right now.'}`)
          appendLog('info', '  The build was not dispatched. Wait a few minutes and retry.')
          appendLog('info', '  (The public compiler limits how often one address can start builds, so one user cannot flood the shared runners.)')
          return
        }

        set({ buildStatus: 'failed', buildStage: 'failed', animationState: 'failure', failedStage: 'preparing' })
        appendLog('error', `Build dispatch error: ${data.error || 'Server error'}`)
        return
      }

      dispatchSuccess = true
      set({
        buildStatus: 'queued',
        buildStage: 'queued',
        animationState: 'power-activation',
        backendConfigured: true,
      })
      appendLog('success', 'Build job successfully dispatched to GitHub Actions runner.')
      appendLog('info', 'Waiting for runner to start compilation...')
    } catch (err: any) {
      set({
        buildStatus: 'idle',
        buildStage: 'idle',
        animationState: 'idle',
        backendConfigured: false,
      })
      appendLog('warn', '')
      appendLog('warn', '  [!] Could not connect to Rovixane Build API.')
      appendLog('info', `  Details: ${err.message || 'Network error'}`)
      appendLog('info', '  Make sure the local API server is running on port 3001 (pnpm server).')
      return
    }

    if (!dispatchSuccess) return

    // 5. Begin polling for real status and logs
    let pollCount = 0
    let lastLogCount = 0

    pollingTimer = setInterval(async () => {
      pollCount++
      try {
        // Poll status (canonical route; the server maps the workflow run to
        // the spec states: queued/preparing/resolving_dependencies/compiling/
        // packaging/success/failed/cancelled).
        const statusRes = await fetch(api(`/api/build/${buildId}`))
        if (statusRes.status === 404) {
          if (pollingTimer) {
            clearInterval(pollingTimer)
            pollingTimer = null
          }
          const stageAtFailure = get().buildStage
          set({ buildStatus: 'failed', buildStage: 'failed', animationState: 'failure', failedStage: stageAtFailure })
          appendLog('error', 'Build not found on the server (it may have expired). Retry the build.')
          return
        }
        if (statusRes.ok) {
          const statusData = await statusRes.json()

          if (statusData.htmlUrl) {
            set({ workflowUrl: statusData.htmlUrl })
          }

          // Map the server's live stage onto the console. Unknown/legacy
          // values are treated as "still working" rather than invented.
          const liveStatus: string = statusData.status
          const liveStage: string = statusData.stage || liveStatus
          if (
            liveStatus === 'compiling' ||
            liveStatus === 'preparing' ||
            liveStatus === 'resolving_dependencies' ||
            liveStatus === 'packaging' ||
            liveStatus === 'queued'
          ) {
            set({
              buildStatus: liveStatus === 'queued' ? 'queued' : 'compiling',
              buildStage: (liveStage === 'failure' ? 'failed' : liveStage) as BuildStage,
              animationState: mapLiveStageToAnimation(liveStatus),
            })
          } else if (statusData.status === 'success') {
            if (pollingTimer) {
              clearInterval(pollingTimer)
              pollingTimer = null
            }
            set({
              buildStatus: 'success',
              buildStage: 'success',
              animationState: 'success',
              // The server returns relative download URLs; prefix them with
              // the API base so Download works when the API is hosted apart
              // from the Pages frontend. No-op when API_BASE is empty.
              artifacts: (statusData.artifacts || []).map((a: BuildArtifactItem) => ({
                ...a,
                downloadUrl: a.downloadUrl.startsWith('/') ? api(a.downloadUrl) : a.downloadUrl,
              })),
            })
            appendLog('success', '━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━')
            appendLog('success', '  Firmware Compilation Successful!')
            appendLog('success', '━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━')
            if (statusData.artifacts && statusData.artifacts.length > 0) {
              appendLog('info', `  Binary package ready: ${statusData.artifacts[0].filename} (${(statusData.artifacts[0].size / 1024).toFixed(1)} KB)`)
              appendLog('info', '  Download firmware binary using the button below.')
            }
            return
          } else if (statusData.status === 'failed' || statusData.status === 'failure') {
            if (pollingTimer) {
              clearInterval(pollingTimer)
              pollingTimer = null
            }
            set({
              buildStatus: 'failed',
              buildStage: 'failed',
              animationState: 'failure',
              failedStage: get().buildStage,
            })
            appendLog('error', '━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━')
            appendLog('error', '  Firmware Compilation Failed on Runner')
            appendLog('error', '━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━')
            return
          } else if (statusData.status === 'cancelled') {
            if (pollingTimer) {
              clearInterval(pollingTimer)
              pollingTimer = null
            }
            set({
              buildStatus: 'cancelled',
              buildStage: 'cancelled',
              animationState: 'idle',
            })
            appendLog('warn', 'Build cancelled.')
            return
          }
        }

        // Poll logs
        const logsRes = await fetch(api(`/api/build/${buildId}/logs`))
        if (logsRes.ok) {
          const logsData = await logsRes.json()
          if (logsData.logs && logsData.logs.length > lastLogCount) {
            const newEntries = logsData.logs.slice(lastLogCount)
            for (const entry of newEntries) {
              appendLog(entry.level || 'info', entry.message)
            }
            lastLogCount = logsData.logs.length
          }
        }
      } catch (err: any) {
        // Soft error during polling, don't crash
      }

      // Timeout after 8 minutes of polling
      if (pollCount > 190) {
        if (pollingTimer) {
          clearInterval(pollingTimer)
          pollingTimer = null
        }
        const stageAtTimeout = get().buildStage
        set({ buildStatus: 'failed', buildStage: 'failed', animationState: 'failure', failedStage: stageAtTimeout })
        appendLog('error', 'Build polling timed out after 8 minutes.')
      }
    }, 2500)
  },

  cancelBuild: () => {
    const { activeBuildId } = get()
    if (pollingTimer) {
      clearInterval(pollingTimer)
      pollingTimer = null
    }
    // Tell the server to cancel the workflow run too; if that fails (or
    // there is no backend), stopping the poll is still a local cancel.
    if (activeBuildId) {
      fetch(api(`/api/build/${activeBuildId}/cancel`), { method: 'POST' }).catch(() => {
        // Best effort — the run may already be finished or unreachable.
      })
    }
    set({
      buildStatus: 'cancelled',
      buildStage: 'cancelled',
      animationState: 'idle',
      activeBuildId: null,
    })
    get().appendLog('warn', 'Build cancelled by user.')
  },

  clearBuild: () => {
    if (pollingTimer) {
      clearInterval(pollingTimer)
      pollingTimer = null
    }
    set({
      buildStatus: 'idle',
      buildStage: 'idle',
      failedStage: null,
      buildLogs: [],
      buildResult: null,
      animationState: 'idle',
      artifacts: [],
      manifest: null,
      activeBuildId: null,
    })
  },

  customLibraries: [],
  addLibrary: (name) =>
    set((state) => ({
      customLibraries: state.customLibraries.includes(name)
        ? state.customLibraries
        : [...state.customLibraries, name],
    })),
  removeLibrary: (name) =>
    set((state) => ({
      customLibraries: state.customLibraries.filter((l) => l !== name),
    })),

  consolePanelOpen: false,
  toggleConsolePanel: () =>
    set((state) => ({ consolePanelOpen: !state.consolePanelOpen })),
  setConsolePanelOpen: (open) => set({ consolePanelOpen: open }),
}))
