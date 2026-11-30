import { useRef, useEffect } from 'react'
import { useStudioStore } from '../../stores/studioStore'
import { X, Trash2, Terminal } from 'lucide-react'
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

export function BuildConsole() {
  const { buildLogs, clearBuild, toggleConsolePanel } = useStudioStore()
  const bottomRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [buildLogs])

  return (
    <div className="flex flex-col h-full bg-forge-navy">
      {/* Console header */}
      <div className="flex items-center justify-between px-3 py-1.5 border-b border-forge-border bg-forge-navy-light flex-shrink-0">
        <div className="flex items-center gap-2">
          <Terminal size={12} className="text-forge-accent" />
          <span className="text-xs font-mono font-medium text-forge-text-dim">Build Console</span>
          <span className="text-xs text-forge-text-dim">({buildLogs.length} entries)</span>
        </div>
        <div className="flex items-center gap-1">
          <button
            onClick={clearBuild}
            className="btn-ghost p-1"
            title="Clear console"
          >
            <Trash2 size={12} />
          </button>
          <button
            onClick={toggleConsolePanel}
            className="btn-ghost p-1"
            title="Close console"
          >
            <X size={12} />
          </button>
        </div>
      </div>

      {/* Console output */}
      <div className="flex-1 overflow-y-auto p-3 font-mono text-xs space-y-0.5">
        {buildLogs.length === 0 ? (
          <div className="text-forge-text-dim italic">
            {`// Console output will appear here when you compile`}
          </div>
        ) : (
          buildLogs.map((entry) => (
            <div key={entry.id} className="flex items-start gap-2">
              <span className="text-forge-text-dim flex-shrink-0 select-none">
                {entry.timestamp.toLocaleTimeString('en', { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' })}
              </span>
              <span className={`flex-shrink-0 select-none ${LEVEL_STYLES[entry.level]}`}>
                {LEVEL_PREFIX[entry.level]}
              </span>
              <span className={LEVEL_STYLES[entry.level]}>{entry.message}</span>
            </div>
          ))
        )}
        <div ref={bottomRef} />
      </div>
    </div>
  )
}
