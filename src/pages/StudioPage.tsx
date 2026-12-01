import { useState, useEffect, useRef } from 'react'
import { useStudioStore } from '../stores/studioStore'
import { useSettingsStore } from '../stores/settingsStore'
import { playForgeSound } from '../utils/forgeSound'
import { BoardSelector } from '../components/studio/BoardSelector'
import { BoardConfigPanel } from '../components/studio/BoardConfigPanel'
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
  CheckCircle2,
  SlidersHorizontal,
  Save,
  FolderOpen,
  FileArchive,
  FileJson,
  Plus,
} from 'lucide-react'
import { motion, AnimatePresence } from 'framer-motion'

type SidePanel = 'libraries' | 'upload' | 'settings' | 'config' | null

export function StudioPage() {
  const {
    compileFirmware,
    buildStatus,
    buildStage,
    animationState,
    consolePanelOpen,
    toggleConsolePanel,
    backendConfigured,
    checkBackendHealth,
    selectedBoard,
    boardConfig,
    setBoardConfig,
    projectName,
    currentProjectId,
    savedProjects,
    projectError,
    saveCurrentProject,
    loadProject,
    refreshSavedProjects,
    renameCurrentProject,
    newProject,
    exportCurrentProjectZip,
    exportCurrentProjectJson,
    importProjectFile,
    files,
  } = useStudioStore()

  const [sidePanel, setSidePanel] = useState<SidePanel>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    checkBackendHealth()
    refreshSavedProjects()
  }, [checkBackendHealth, refreshSavedProjects])

  // Debounced autosave — only for a project already saved to IndexedDB,
  // so typing never creates stray projects. Explicit Save creates it first.
  useEffect(() => {
    if (!currentProjectId) return
    const t = setTimeout(() => { saveCurrentProject() }, 2000)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [files, boardConfig, projectName, currentProjectId])

  // Forge Engine sounds — played when the engine changes state after BUILD
  // is pressed. Lives here (always mounted) so the cues play even while
  // the console panel is closed. Skips the initial render (idle → idle).
  const soundEnabled = useSettingsStore((s) => s.settings.soundEnabled)
  const prevAnimationState = useRef(animationState)
  useEffect(() => {
    if (prevAnimationState.current === animationState) return
    prevAnimationState.current = animationState
    if (soundEnabled && animationState !== 'idle') playForgeSound(animationState)
  }, [animationState, soundEnabled])

  const toggleSidePanel = (panel: SidePanel) => {
    setSidePanel((prev) => (prev === panel ? null : panel))
  }

  const isCompiling = buildStatus === 'compiling' || buildStatus === 'queued'

  return (
    <div className="flex flex-col h-[calc(100vh-56px)] overflow-hidden bg-forge-bg">
      {/* Studio toolbar */}
      <div className="flex flex-wrap items-center gap-2 px-3 py-2 border-b border-forge-border bg-forge-surface flex-shrink-0">
        {/* Board selector — its own full-width row on phones, so the
            button is never squeezed into a tiny wrapped box */}
        <div className="w-full sm:w-auto sm:flex-1 sm:min-w-0 sm:max-w-sm">
          <BoardSelector />
        </div>

        <div className="w-px h-6 bg-forge-border flex-shrink-0" />

        {/* Panel toggles */}
        <div className="flex items-center gap-1 flex-shrink-0">
          <button
            onClick={() => toggleSidePanel('config')}
            title="Board Configuration"
            className={`btn-ghost p-2 ${sidePanel === 'config' ? 'text-forge-accent bg-forge-accent/10' : ''}`}
          >
            <SlidersHorizontal size={15} />
          </button>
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
              <Hammer size={13} />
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

      {/* Project bar — local IndexedDB projects, no cloud storage */}
      <div className="flex items-center gap-2 px-3 py-1.5 border-b border-forge-border bg-forge-surface flex-shrink-0 overflow-x-auto text-xs">
        <FolderOpen size={13} className="text-forge-text-dim flex-shrink-0" />
        <input
          value={projectName}
          onChange={(e) => renameCurrentProject(e.target.value)}
          aria-label="Project name"
          className="bg-transparent border-b border-transparent focus:border-forge-accent outline-none text-forge-text-bright font-medium min-w-0 w-40"
        />
        <button onClick={() => saveCurrentProject()} title="Save project locally (IndexedDB)" className="btn-ghost p-1.5 flex items-center gap-1 flex-shrink-0">
          <Save size={13} /> <span className="hidden sm:inline">Save</span>
        </button>
        <button onClick={() => newProject()} title="New project" className="btn-ghost p-1.5 flex items-center gap-1 flex-shrink-0">
          <Plus size={13} /> <span className="hidden sm:inline">New</span>
        </button>
        <select
          value=""
          onChange={(e) => { if (e.target.value) loadProject(e.target.value) }}
          aria-label="Open saved project"
          className="bg-forge-bg border border-forge-border rounded px-1.5 py-1 text-xs text-forge-text flex-shrink-0 max-w-[140px]"
        >
          <option value="">Open…</option>
          {savedProjects.map((p) => (
            <option key={p.id} value={p.id}>{p.name}</option>
          ))}
        </select>
        <button onClick={() => exportCurrentProjectZip()} title="Export project as ZIP" className="btn-ghost p-1.5 flex items-center gap-1 flex-shrink-0">
          <FileArchive size={13} /> <span className="hidden sm:inline">ZIP</span>
        </button>
        <button onClick={() => exportCurrentProjectJson()} title="Export project as JSON" className="btn-ghost p-1.5 flex items-center gap-1 flex-shrink-0">
          <FileJson size={13} /> <span className="hidden sm:inline">JSON</span>
        </button>
        <button onClick={() => fileInputRef.current?.click()} title="Import project ZIP or JSON" className="btn-ghost p-1.5 flex items-center gap-1 flex-shrink-0">
          <Upload size={13} /> <span className="hidden sm:inline">Import</span>
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept=".zip,.json,application/zip,application/json"
          className="hidden"
          onChange={(e) => { const f = e.target.files?.[0]; if (f) importProjectFile(f); e.target.value = '' }}
        />
        {projectError && <span className="text-yellow-400 truncate">{projectError}</span>}
        {currentProjectId && <span className="text-forge-text-dim hidden md:inline">Autosave on</span>}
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
                {sidePanel === 'config' && (
                  <div className="p-3">
                    <BoardConfigPanel board={selectedBoard} config={boardConfig} onChange={setBoardConfig} />
                  </div>
                )}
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
