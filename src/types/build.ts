export type BuildStage =
  | 'idle'
  | 'preparing'
  | 'validating'
  | 'queued'
  | 'resolving'
  | 'resolving_dependencies'
  | 'compiling'
  | 'packaging'
  | 'success'
  | 'failed'
  | 'cancelled'

export interface BuildFilePayload {
  name: string
  content: string
}

export interface BuildRequest {
  buildId: string
  boardId: string
  fqbn: string
  files: BuildFilePayload[]
  libraries?: string[]
}

export interface BuildArtifactItem {
  name: string
  filename: string
  size: number
  downloadUrl: string
  type: 'binary' | 'zip' | 'bootloader' | 'partitions' | 'manifest'
  offset?: string
}

export interface BuildFlashInstructions {
  tool: string
  command: string
  baudRate?: number
  notes?: string
}

export interface BuildManifest {
  buildId: string
  boardId: string
  boardName: string
  fqbn: string
  family: 'ESP8266' | 'ESP32'
  chip: string
  arduinoCliVersion: string
  coreVersion: string
  timestamp: string
  status: 'success' | 'failure'
  files: {
    filename: string
    size: number
    sha256?: string
    type: string
    offset?: string
  }[]
  flashInstructions?: BuildFlashInstructions
}

export interface BuildStatusResponse {
  buildId: string
  status:
    | 'idle'
    | 'queued'
    | 'preparing'
    | 'resolving_dependencies'
    | 'compiling'
    | 'packaging'
    | 'success'
    | 'failed'
    | 'cancelled'
    // Legacy aliases the server used to send; the frontend accepts both.
    | 'analyzing'
    | 'resolving'
    | 'failure'
  stage: BuildStage
  message?: string
  runId?: number
  htmlUrl?: string
  startedAt?: string
  completedAt?: string
  duration?: number
  artifacts?: BuildArtifactItem[]
  manifest?: BuildManifest
  error?: string
}

export interface BuildLogResponse {
  buildId: string
  logs: {
    id: string
    timestamp: string
    level: 'info' | 'warn' | 'error' | 'success' | 'debug'
    message: string
  }[]
  stage?: BuildStage
  complete: boolean
}

export interface BackendHealthResponse {
  status: 'ok' | 'degraded' | 'unconfigured'
  backendConfigured: boolean
  runner: 'github-actions' | 'mock' | 'none'
  version: string
  repo?: string
}
