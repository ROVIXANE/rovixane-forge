import { useState, useRef } from 'react'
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
  ChevronDown,
  ChevronUp,
  Library,
  Upload,
  Settings2,
  AlertTriangle,
  Terminal,
} from 'lucide-react'
import { motion, AnimatePresence } from 'framer-motion'

type SidePanel = 'libraries' | 'upload' | 'settings' | null

export function StudioPage() {
  const { selectedBoard, triggerBuildUnavailable, consolePanelOpen, toggleConsolePanel } =
    useStudioStore()
  const [sidePanel, setSidePanel] = useState<SidePanel>(null)
  const [isMobileConfigOpen, setIsMobileConfigOpen] = useState(false)

  const toggleSidePanel = (panel: SidePanel) => {
    setSidePanel((prev) => (prev === panel ? null : panel))
  }

  return (
    <div className="flex flex-col h-[calc(100vh-56px)] overflow-hidden bg-forge-bg">
      {/* Studio toolbar */}
      <div className="flex items-center gap-2 px-3 py-2 border-b border-forge-border bg-forge-surface flex-shrink-0 overflow-x-auto">
        {/* Board selector — takes available space */}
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
          onClick={triggerBuildUnavailable}
          className="flex items-center gap-1.5 btn-primary text-xs flex-shrink-0 py-1.5 px-3"
        >
          <Hammer size={13} />
          <span className="hidden sm:inline">Compile Firmware</span>
          <span className="sm:hidden">Compile</span>
        </button>
      </div>

      {/* Not-connected banner */}
      <div className="flex items-center gap-2 px-3 py-1.5 bg-yellow-500/8 border-b border-yellow-500/20 text-yellow-400 text-xs flex-shrink-0">
        <AlertTriangle size={12} />
        <span>Build backend not connected — Phase 2. Compilation unavailable. UI fully functional.</span>
      </div>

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
