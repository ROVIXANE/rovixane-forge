import { create } from 'zustand'
import type { EditorFile, BoardSpec, BuildStatus, BuildLogEntry, BuildResult, ForgeAnimationState } from '../types'
import { getBoardById } from '../data/boards'
import { nanoid } from '../utils/nanoid'

const DEFAULT_MAIN_INO = `// Rovixane Forge — Arduino Sketch
// Board: (select a board above)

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
  buildLogs: BuildLogEntry[]
  buildResult: BuildResult | null
  animationState: ForgeAnimationState
  triggerBuildUnavailable: () => void
  clearBuild: () => void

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

export const useStudioStore = create<StudioState>((set, get) => ({
  selectedBoardId: null,
  selectedBoard: null,
  selectBoard: (id) => {
    const board = id ? getBoardById(id) ?? null : null
    set({ selectedBoardId: id, selectedBoard: board })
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

  buildStatus: 'idle',
  buildLogs: [],
  buildResult: null,
  animationState: 'idle',
  triggerBuildUnavailable: () => {
    const { selectedBoard } = get()
    set({
      buildStatus: 'idle',
      consolePanelOpen: true,
      animationState: 'idle',
      buildLogs: [
        {
          id: nanoid(),
          timestamp: new Date(),
          level: 'warn',
          message: '━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━',
        },
        {
          id: nanoid(),
          timestamp: new Date(),
          level: 'warn',
          message: '  Rovixane Forge — Build Backend Not Connected',
        },
        {
          id: nanoid(),
          timestamp: new Date(),
          level: 'warn',
          message: '━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━',
        },
        {
          id: nanoid(),
          timestamp: new Date(),
          level: 'info',
          message: `  Target board: ${selectedBoard ? selectedBoard.name : '(none selected)'}`,
        },
        {
          id: nanoid(),
          timestamp: new Date(),
          level: 'info',
          message: `  FQBN: ${selectedBoard ? selectedBoard.fqbn : 'N/A'}`,
        },
        {
          id: nanoid(),
          timestamp: new Date(),
          level: 'warn',
          message: '',
        },
        {
          id: nanoid(),
          timestamp: new Date(),
          level: 'warn',
          message:
            '  The remote compilation backend (GitHub Actions) is not yet',
        },
        {
          id: nanoid(),
          timestamp: new Date(),
          level: 'warn',
          message: '  connected. This is Phase 1 of Rovixane Forge.',
        },
        {
          id: nanoid(),
          timestamp: new Date(),
          level: 'warn',
          message: '',
        },
        {
          id: nanoid(),
          timestamp: new Date(),
          level: 'info',
          message:
            '  The compilation pipeline will be enabled in a future phase.',
        },
        {
          id: nanoid(),
          timestamp: new Date(),
          level: 'info',
          message:
            '  Your source code is ready. Board selection and editor are fully functional.',
        },
        {
          id: nanoid(),
          timestamp: new Date(),
          level: 'warn',
          message: '━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━',
        },
      ],
    })
  },
  clearBuild: () =>
    set({ buildStatus: 'idle', buildLogs: [], buildResult: null, animationState: 'idle' }),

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
