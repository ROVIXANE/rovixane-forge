// Board types
export type BoardFamily = 'ESP8266' | 'ESP32'

export type BoardCategory =
  | 'ESP8266'
  | 'ESP32 Classic'
  | 'ESP32-S2'
  | 'ESP32-S3'
  | 'ESP32-C3'
  | 'ESP32-C6'
  | 'ESP32-H2'
  | 'ESP32-P4'
  | 'Super Mini'

export interface BoardSpec {
  id: string
  name: string
  fqbn: string
  family: BoardFamily
  category: BoardCategory
  chip: string
  flashMB: number
  ramKB: number
  cpuMHz: number | number[]
  cores: 1 | 2
  wifi: boolean
  bluetooth: boolean
  usb: boolean
  verified: boolean
  verificationNote?: string
  description: string
  popular?: boolean
  tags?: string[]
}

// Editor / file types
export interface EditorFile {
  id: string
  name: string
  content: string
  language: string
  modified: boolean
}

// Build / compile types
export type BuildStatus =
  | 'idle'
  | 'queued'
  | 'analyzing'
  | 'resolving'
  | 'compiling'
  | 'success'
  | 'failed'
  | 'cancelled'

export interface BuildLogEntry {
  id: string
  timestamp: Date
  level: 'info' | 'warn' | 'error' | 'success' | 'debug'
  message: string
}

export interface BuildResult {
  status: BuildStatus
  logs: BuildLogEntry[]
  artifacts?: BuildArtifact[]
  startedAt?: Date
  completedAt?: Date
  duration?: number
}

export interface BuildArtifact {
  name: string
  size: number
  url: string
  type: 'binary' | 'elf' | 'map'
}

// Library types
export interface Library {
  id: string
  name: string
  version: string
  author?: string
  description?: string
  installed?: boolean
  source?: 'registry' | 'custom'
}

// Project types
export interface ProjectFile {
  name: string
  content: string
}

export interface Project {
  id: string
  name: string
  boardId: string
  files: ProjectFile[]
  libraries: string[]
  createdAt: Date
  updatedAt: Date
}

// Settings types
export interface AppSettings {
  theme: 'dark'
  editorFontSize: number
  editorFontFamily: string
  editorTabSize: number
  editorWordWrap: boolean
  editorMinimap: boolean
  defaultBoardId: string | null
  autoSave: boolean
  showLineNumbers: boolean
  reducedMotion: boolean
  /** Build sounds (Forge Engine cues). On by default; toggle in the Studio. */
  soundEnabled: boolean
}

// Animation state types
export type ForgeAnimationState =
  | 'idle'
  | 'power-activation'
  | 'source-analysis'
  | 'dependency-resolution'
  | 'compilation'
  | 'packaging'
  | 'success'
  | 'failure'

// Navigation
export type NavPage = 'home' | 'studio' | 'boards' | 'docs' | 'about'

export * from './build'

