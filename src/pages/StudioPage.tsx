import { useState, useEffect } from 'react'
import { useStudioStore } from '../stores/studioStore'
import { BoardSelector } from '../components/studio/BoardSelector'
import { FileTabBar } from '../components/studio/FileTabBar'
import { CodeEditor } from '../components/studio/CodeEditor'
import { BuildConsole } from '../components/studio/BuildConsole'
import { LibraryPanel } from '../components/studio/LibraryPanel'
import { SourceUpload } from '../components/studio/SourceUpload'
import { StudioSettings } from '../components/studio/StudioSettings'
import {
  Hammer,
  Library,
  Upload,
  Settings2,
  AlertTriangle,
  Terminal,
  Loader2,
  CheckCircle2,
  Zap,
} from 'lucide-react'
import { motion, AnimatePresence } from 'framer-motion'

type SidePanel = 'libraries' | 'upload' | 'settings' | null

export function StudioPage() {
  const {
    compileFirmware,
    buildStatus,
    buildStage,
    consolePanelOpen,
    toggleConsolePanel,
    backendConfigured,
    checkBackendHealth,
  } = useStudioStore()

  const [sidePanel, setSidePanel] = useState<SidePanel>(null)

  useEffect(() => {
    checkBackendHealth()
  }, [checkBackendHealth])

  const toggleSidePanel = (panel: SidePanel) => {
    setSidePanel((prev) => (prev === panel ? null : panel))
  }

  const isCompiling = buildStatus === 'compiling' || buildStatus === 'queued'

  return (
    <div className="flex flex-col h-[calc(100vh-56px)] overflow-hidden bg-forge-bg">
      {/* Studio toolbar */}
      <div className="flex items-center gap-2 px-3 py-2 border-b border-forge-border bg-forge-surface flex-shrink-0 overflow-x-auto">
        {/* Board selector */}
        <div className="flex-1 min-w-0 max-w-xs sm:max-w-sm">
          <BoardSelector />
        </div>

        <div className="w-px h-6 bg-forge-border flex-shrink-0" />

        {/* Panel toggles */}
        <div className="flex items-center gap-1 flex-shrink-0">
          <button
            onClick={() => toggleSidePanel('libraries')}
            title="Library Manager"
            className={`btn-ghost p-2 ${sidePanel === 'libraries' ? 'text-forge-accent bg-forge-accent/10' : ''}`}
          >
            <Library size={15} />
          </button>
          <button
            onClick={() => toggleSidePanel('upload')}
            title="Upload Source"
            className={`btn-ghost p-2 ${sidePanel === 'upload' ? 'text-forge-accent bg-forge-accent/10' : ''}`}
          >
            <Upload size={15} />
          </button>
          <button
            onClick={() => toggleSidePanel('settings')}
            title="Editor Settings"
            className={`btn-ghost p-2 ${sidePanel === 'settings' ? 'text-forge-accent bg-forge-accent/10' : ''}`}
          >
            <Settings2 size={15} />
          </button>
        </div>

        <div className="w-px h-6 bg-forge-border flex-shrink-0" />

        {/* Console toggle */}
        <button
          onClick={toggleConsolePanel}
          title="Toggle Console"
          className={`btn-ghost p-2 flex-shrink-0 ${consolePanelOpen ? 'text-forge-accent bg-forge-accent/10' : ''}`}
        >
          <Terminal size={15} />
        </button>

        {/* Compile button */}
        <button
          onClick={() => compileFirmware()}
          disabled={isCompiling}
          className="flex items-center gap-1.5 btn-primary text-xs flex-shrink-0 py-1.5 px-3 disabled:opacity-50"
          title={isCompiling ? 'Compilation in progress...' : 'Compile sketch for selected board'}
        >
          {isCompiling ? (
            <>
              <Loader2 size={13} className="animate-spin" />
              <span className="hidden sm:inline">Compiling...</span>
              <span className="sm:hidden">...</span>
            </>
          ) : (
            <>
              <Hammer size={13} />
              <span className="hidden sm:inline">Compile Firmware</span>
              <span className="sm:hidden">Compile</span>
            </>
          )}
        </button>
      </div>

      {/* Backend Status Notice */}
      {backendConfigured === true ? (
        <div className="flex items-center justify-between px-3 py-1 bg-forge-accent/5 border-b border-forge-accent/20 text-forge-accent text-xs flex-shrink-0">
          <div className="flex items-center gap-1.5 font-mono">
            <CheckCircle2 size={12} className="text-forge-accent" />
            <span>Remote Compiler Backend Connected (GitHub Actions Runner)</span>
          </div>
          {isCompiling && (
            <span className="text-[10px] uppercase font-mono bg-forge-accent/20 px-2 py-0.5 rounded">
              {buildStage}
            </span>
          )}
        </div>
      ) : (
        <div className="flex items-center justify-between px-3 py-1 bg-yellow-500/8 border-b border-yellow-500/20 text-yellow-400 text-xs flex-shrink-0">
          <div className="flex items-center gap-1.5">
            <AlertTriangle size={12} />
            <span>
              Remote Compiler Backend: Set GITHUB_TOKEN on backend server to dispatch builds to GitHub Actions.
            </span>
          </div>
          <span className="text-[10px] font-mono opacity-80 hidden sm:inline">Phase 2 Engine</span>
        </div>
      )}

      {/* Main content area */}
      <div className="flex flex-1 overflow-hidden">
        {/* Side panel */}
        <AnimatePresence>
          {sidePanel && (
            <motion.div
              key={sidePanel}
              initial={{ width: 0, opacity: 0 }}
              animate={{ width: 280, opacity: 1 }}
              exit={{ width: 0, opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="flex-shrink-0 overflow-hidden border-r border-forge-border bg-forge-surface"
            >
              <div className="w-[280px] h-full overflow-y-auto">
                {sidePanel === 'libraries' && <LibraryPanel />}
                {sidePanel === 'upload' && <SourceUpload />}
                {sidePanel === 'settings' && <StudioSettings />}
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Editor area */}
        <div className="flex flex-col flex-1 overflow-hidden">
          <FileTabBar />
          <CodeEditor />
        </div>
      </div>

      {/* Build console */}
      <AnimatePresence>
        {consolePanelOpen && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 220, opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="flex-shrink-0 border-t border-forge-border overflow-hidden"
          >
            <BuildConsole />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
