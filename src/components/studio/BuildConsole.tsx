import { useRef, useEffect, useState } from 'react'
import { useStudioStore } from '../../stores/studioStore'
import { useSettingsStore } from '../../stores/settingsStore'
import { ForgeEngine } from '../forge/ForgeEngine'
import { extractPrimaryBin } from '../../utils/firmwareDownload'
import {
  X,
  Trash2,
  Terminal,
  Copy,
  Check,
  RotateCw,
  Download,
  FileDown,
  Volume2,
  VolumeX,
  ExternalLink,
  Cpu,
  AlertCircle,
  CheckCircle2,
} from 'lucide-react'
import type { BuildLogEntry } from '../../types'

const LEVEL_STYLES: Record<BuildLogEntry['level'], string> = {
  info: 'text-forge-text',
  debug: 'text-forge-text-dim',
  warn: 'text-yellow-400',
  error: 'text-red-400',
  success: 'text-forge-accent',
}

const LEVEL_PREFIX: Record<BuildLogEntry['level'], string> = {
  info: '[INFO]',
  debug: '[DEBG]',
  warn: '[WARN]',
  error: '[ERR!]',
  success: '[DONE]',
}

function useIsSmallScreen() {
  const [small, setSmall] = useState(
    () => typeof window !== 'undefined' && window.matchMedia('(max-width: 640px)').matches,
  )
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 640px)')
    const onChange = () => setSmall(mq.matches)
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [])
  return small
}

export function BuildConsole() {
  const {
    buildLogs,
    buildStatus,
    buildStage,
    animationState,
    failedStage,
    autoLibraries,
    selectedBoard,
    artifacts,
    workflowUrl,
    compileFirmware,
    clearBuild,
    toggleConsolePanel,
  } = useStudioStore()
  const isSmallScreen = useIsSmallScreen()
  const soundEnabled = useSettingsStore((s) => s.settings.soundEnabled)
  const updateSettings = useSettingsStore((s) => s.updateSettings)

  const bottomRef = useRef<HTMLDivElement>(null)
  const [copied, setCopied] = useState(false)
  const [binBusy, setBinBusy] = useState(false)
  const [binError, setBinError] = useState<string | null>(null)

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [buildLogs])

  /** Download just the .bin (no nested zips): fetch the artifact, unpack
   *  both zip layers in the browser, and save the primary firmware binary. */
  const handleDownloadBin = async () => {
    const artifact = artifacts[0]
    if (!artifact || binBusy) return
    setBinBusy(true)
    setBinError(null)
    try {
      const res = await fetch(artifact.downloadUrl)
      if (!res.ok) throw new Error(`Download failed (HTTP ${res.status}).`)
      const { filename, blob } = await extractPrimaryBin(await res.arrayBuffer())
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = filename
      a.click()
      URL.revokeObjectURL(url)
    } catch (err) {
      setBinError(err instanceof Error ? err.message : 'Could not extract the .bin file.')
    } finally {
      setBinBusy(false)
    }
  }

  const handleCopyLogs = async () => {
    if (buildLogs.length === 0) return
    const formatted = buildLogs
      .map(
        (l) =>
          `${l.timestamp.toLocaleTimeString('en', { hour12: false })} ${LEVEL_PREFIX[l.level]} ${l.message}`
      )
      .join('\n')

    try {
      await navigator.clipboard.writeText(formatted)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      // Fallback
    }
  }

  const handleDownloadLogs = () => {
    if (buildLogs.length === 0) return
    const formatted = buildLogs
      .map(
        (l) =>
          `${l.timestamp.toLocaleTimeString('en', { hour12: false })} ${LEVEL_PREFIX[l.level]} ${l.message}`
      )
      .join('\n')
    const blob = new Blob([formatted], { type: 'text/plain' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `rovixane-forge-build-${new Date().toISOString().replace(/[:.]/g, '-')}.log`
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="flex flex-col h-full bg-forge-navy">
      {/* Console toolbar */}
      <div className="flex items-center justify-between px-3 py-1.5 border-b border-forge-border bg-forge-navy-light flex-shrink-0 flex-wrap gap-2">
        {/* Left: Title & Stage */}
        <div className="flex items-center gap-2 flex-wrap">
          <Terminal size={13} className="text-forge-accent" />
          <span className="text-xs font-mono font-medium text-forge-text-bright">Build Console</span>

          {selectedBoard && (
            <span className="text-[11px] text-forge-text-dim hidden md:inline-flex items-center gap-1 font-mono">
              <Cpu size={10} />
              {selectedBoard.name} ({selectedBoard.fqbn})
            </span>
          )}

          {/* Active Stage Indicator */}
          {buildStatus !== 'idle' && (
            <span
              className={`text-[10px] font-mono uppercase px-2 py-0.5 rounded-full border flex items-center gap-1 ${
                buildStatus === 'success'
                  ? 'bg-forge-accent/10 border-forge-accent/30 text-forge-accent'
                  : buildStatus === 'failed'
                    ? 'bg-red-500/10 border-red-500/30 text-red-400'
                    : buildStatus === 'cancelled'
                      ? 'bg-yellow-500/10 border-yellow-500/30 text-yellow-400'
                      : 'bg-blue-500/10 border-blue-500/30 text-blue-400'
              }`}
            >
              {buildStatus === 'success' && <CheckCircle2 size={10} />}
              {buildStatus === 'failed' && <AlertCircle size={10} />}
              {buildStage}
            </span>
          )}
        </div>

        {/* Right: Actions */}
        <div className="flex items-center gap-1.5 ml-auto">
          {/* Artifact Download button if available */}
          {artifacts.length > 0 && (
            <a
              href={artifacts[0].downloadUrl}
              download={artifacts[0].filename}
              className="flex items-center gap-1 btn-primary py-1 px-2.5 text-xs text-forge-bg font-semibold"
            >
              <Download size={11} />
              <span>Download Firmware ({Math.round(artifacts[0].size / 1024)} KB)</span>
            </a>
          )}

          {/* Direct .bin download — the raw firmware binary, no nested zips */}
          {artifacts.length > 0 && (
            <button
              onClick={handleDownloadBin}
              disabled={binBusy}
              title={binError ?? 'Download just the .bin firmware file'}
              className="flex items-center gap-1 btn-secondary py-1 px-2.5 text-xs disabled:opacity-50"
            >
              <FileDown size={11} />
              <span>{binBusy ? 'Extracting .bin…' : 'Download .bin'}</span>
            </button>
          )}
          {binError && (
            <span className="text-[11px] font-mono text-red-400">{binError}</span>
          )}

          {/* Sound on/off for the Forge Engine cues */}
          <button
            onClick={() => updateSettings({ soundEnabled: !soundEnabled })}
            className="btn-ghost p-1 text-forge-text-dim hover:text-forge-accent"
            title={soundEnabled ? 'Mute build sounds' : 'Unmute build sounds'}
          >
            {soundEnabled ? <Volume2 size={12} /> : <VolumeX size={12} />}
          </button>

          {/* Workflow Run link if available */}
          {workflowUrl && (
            <a
              href={workflowUrl}
              target="_blank"
              rel="noopener noreferrer"
              title="View GitHub Actions Run"
              className="btn-ghost p-1 text-forge-text-dim hover:text-forge-accent flex items-center gap-1 text-xs"
            >
              <ExternalLink size={12} />
              <span className="hidden sm:inline">Runner Log</span>
            </a>
          )}

          {/* Retry on failure or cancellation */}
          {(buildStatus === 'failed' || buildStatus === 'cancelled') && (
            <button
              onClick={() => compileFirmware()}
              className="btn-secondary py-0.5 px-2 text-xs flex items-center gap-1"
              title="Retry compilation"
            >
              <RotateCw size={11} />
              <span>Retry</span>
            </button>
          )}

          {/* Download Logs */}
          <button
            onClick={handleDownloadLogs}
            disabled={buildLogs.length === 0}
            className="btn-ghost p-1 text-forge-text-dim hover:text-forge-text disabled:opacity-30"
            title="Download console logs (.log)"
          >
            <Download size={12} />
          </button>

          {/* Copy Logs */}
          <button
            onClick={handleCopyLogs}
            disabled={buildLogs.length === 0}
            className="btn-ghost p-1 text-forge-text-dim hover:text-forge-text disabled:opacity-30"
            title={copied ? 'Copied!' : 'Copy console logs'}
          >
            {copied ? <Check size={12} className="text-forge-accent" /> : <Copy size={12} />}
          </button>

          {/* Clear Console */}
          <button
            onClick={clearBuild}
            className="btn-ghost p-1 text-forge-text-dim hover:text-forge-text"
            title="Clear console"
          >
            <Trash2 size={12} />
          </button>

          {/* Close Panel */}
          <button
            onClick={toggleConsolePanel}
            className="btn-ghost p-1 text-forge-text-dim hover:text-forge-text"
            title="Close console"
          >
            <X size={12} />
          </button>
        </div>
      </div>

      {/* Forge Engine + console output stream */}
      <div className="flex flex-1 overflow-hidden">
        {/* Forge Engine — the build's live visual state, driven by real stages */}
        <div className="w-[128px] sm:w-[188px] flex-shrink-0 border-r border-forge-border flex items-center justify-center overflow-hidden py-2">
          <ForgeEngine
            state={animationState}
            size={isSmallScreen ? 110 : 150}
            dependencyCount={autoLibraries.length}
            failedStage={failedStage}
            artifacts={artifacts}
            onRetry={compileFirmware}
          />
        </div>
        <div className="flex-1 overflow-y-auto p-3 font-mono text-xs space-y-0.5 select-text">
        {buildLogs.length === 0 ? (
          <div className="text-forge-text-dim italic leading-relaxed">
            // Real compiler logs will stream here during compilation.
            <br />
            // Select a verified board above and click &quot;Compile Firmware&quot;.
          </div>
        ) : (
          buildLogs.map((entry) => (
            <div key={entry.id} className="flex items-start gap-2 leading-relaxed">
              <span className="text-forge-text-dim flex-shrink-0 select-none opacity-60">
                {entry.timestamp.toLocaleTimeString('en', {
                  hour12: false,
                  hour: '2-digit',
                  minute: '2-digit',
                  second: '2-digit',
                })}
              </span>
              <span className={`flex-shrink-0 select-none font-semibold ${LEVEL_STYLES[entry.level]}`}>
                {LEVEL_PREFIX[entry.level]}
              </span>
              <span className={`whitespace-pre-wrap break-all ${LEVEL_STYLES[entry.level]}`}>
                {entry.message}
              </span>
            </div>
          ))
        )}
          <div ref={bottomRef} />
        </div>
      </div>
    </div>
  )
}
