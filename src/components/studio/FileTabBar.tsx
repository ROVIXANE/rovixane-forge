import { useState } from 'react'
import { Plus, X, FileCode, AlertCircle } from 'lucide-react'
import { useStudioStore } from '../../stores/studioStore'
import { AnimatePresence, motion } from 'framer-motion'

export function FileTabBar() {
  const { files, activeFileId, setActiveFile, removeFile, addFile } = useStudioStore()
  const [addingFile, setAddingFile] = useState(false)
  const [newFileName, setNewFileName] = useState('')

  const handleAddFile = () => {
    const name = newFileName.trim()
    if (!name) return
    const finalName = name.includes('.') ? name : `${name}.ino`
    addFile(finalName)
    setNewFileName('')
    setAddingFile(false)
  }

  const activeId = activeFileId || files[0]?.id

  return (
    <div className="flex items-center bg-forge-navy border-b border-forge-border overflow-x-auto flex-shrink-0 min-h-[36px]">
      {files.map((file) => {
        const isActive = file.id === activeId
        return (
          <div
            key={file.id}
            onClick={() => setActiveFile(file.id)}
            className={`group flex items-center gap-1.5 px-3 py-2 cursor-pointer border-r border-forge-border flex-shrink-0 max-w-[160px] min-w-[80px] ${
              isActive
                ? 'bg-forge-navy-light text-forge-text-bright border-t border-t-forge-accent'
                : 'text-forge-text-dim hover:bg-forge-navy-light/50'
            }`}
          >
            <FileCode size={12} className={isActive ? 'text-forge-accent' : 'text-forge-text-dim'} />
            <span className="text-xs truncate flex-1">{file.name}</span>
            {file.modified && (
              <span className="w-1.5 h-1.5 rounded-full bg-forge-accent flex-shrink-0" title="Unsaved changes" />
            )}
            {files.length > 1 && (
              <button
                onClick={(e) => { e.stopPropagation(); removeFile(file.id) }}
                className="opacity-0 group-hover:opacity-100 hover:text-forge-error transition-all flex-shrink-0"
                aria-label={`Close ${file.name}`}
              >
                <X size={11} />
              </button>
            )}
          </div>
        )
      })}

      {/* Add file */}
      {addingFile ? (
        <div className="flex items-center gap-1 px-2 flex-shrink-0">
          <input
            autoFocus
            type="text"
            value={newFileName}
            onChange={(e) => setNewFileName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleAddFile()
              if (e.key === 'Escape') { setAddingFile(false); setNewFileName('') }
            }}
            placeholder="filename.ino"
            className="bg-forge-panel border border-forge-accent text-xs px-2 py-1 rounded text-forge-text w-28 focus:outline-none"
          />
          <button onClick={handleAddFile} className="text-forge-accent hover:text-forge-accent-dim text-xs px-1">
            Add
          </button>
          <button onClick={() => { setAddingFile(false); setNewFileName('') }} className="text-forge-text-dim hover:text-forge-text">
            <X size={12} />
          </button>
        </div>
      ) : (
        <button
          onClick={() => setAddingFile(true)}
          title="Add file"
          className="flex items-center px-2 py-2 text-forge-text-dim hover:text-forge-accent transition-colors flex-shrink-0"
        >
          <Plus size={14} />
        </button>
      )}
    </div>
  )
}
