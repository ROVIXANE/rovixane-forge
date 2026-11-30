import { useRef, useState } from 'react'
import { Upload, FileArchive, FileCode, AlertCircle, CheckCircle } from 'lucide-react'
import { useStudioStore } from '../../stores/studioStore'
import JSZip from 'jszip'

type UploadStatus = 'idle' | 'loading' | 'success' | 'error'

export function SourceUpload() {
  const { addFile, files } = useStudioStore()
  const fileInputRef = useRef<HTMLInputElement>(null)
  const zipInputRef = useRef<HTMLInputElement>(null)
  const [status, setStatus] = useState<UploadStatus>('idle')
  const [message, setMessage] = useState('')

  const handleSourceUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    setStatus('loading')
    try {
      const text = await file.text()
      addFile(file.name)
      // Update the newly added file content
      const state = useStudioStore.getState()
      const newFile = state.files[state.files.length - 1]
      state.updateFileContent(newFile.id, text)
      setStatus('success')
      setMessage(`Loaded: ${file.name}`)
    } catch {
      setStatus('error')
      setMessage('Failed to read file')
    }
    e.target.value = ''
  }

  const handleZipUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    setStatus('loading')
    try {
      const zip = await JSZip.loadAsync(file)
      const entries = Object.entries(zip.files).filter(
        ([, f]) => !f.dir && /\.(ino|cpp|h|c)$/.test(f.name)
      )
      if (entries.length === 0) {
        setStatus('error')
        setMessage('No .ino/.cpp/.h files found in ZIP')
        return
      }
      for (const [name, zipFile] of entries) {
        const content = await zipFile.async('text')
        const baseName = name.split('/').pop() || name
        // Add the file and update content
        addFile(baseName)
        const state = useStudioStore.getState()
        const newFile = state.files[state.files.length - 1]
        state.updateFileContent(newFile.id, content)
      }
      setStatus('success')
      setMessage(`Imported ${entries.length} file(s) from ZIP`)
    } catch {
      setStatus('error')
      setMessage('Failed to parse ZIP file')
    }
    e.target.value = ''
  }

  return (
    <div className="p-4 h-full flex flex-col gap-4">
      <div>
        <h3 className="text-sm font-semibold text-forge-text-bright mb-1 flex items-center gap-2">
          <Upload size={14} className="text-forge-accent" />
          Upload Source
        </h3>
        <p className="text-xs text-forge-text-dim">Import source files or a ZIP project.</p>
      </div>

      {/* Upload source file */}
      <div>
        <label className="label-forge block mb-2">Upload Source File</label>
        <button
          onClick={() => fileInputRef.current?.click()}
          className="w-full border-2 border-dashed border-forge-border hover:border-forge-accent/40 rounded-lg p-4 text-center transition-colors group"
        >
          <FileCode size={24} className="mx-auto mb-2 text-forge-text-dim group-hover:text-forge-accent transition-colors" />
          <p className="text-xs text-forge-text-dim">Click to select .ino, .cpp, or .h file</p>
          <p className="text-[10px] text-forge-text-dim mt-1 opacity-60">.ino · .cpp · .c · .h</p>
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept=".ino,.cpp,.c,.h"
          onChange={handleSourceUpload}
          className="hidden"
        />
      </div>

      {/* Upload ZIP */}
      <div>
        <label className="label-forge block mb-2">Import ZIP Project</label>
        <button
          onClick={() => zipInputRef.current?.click()}
          className="w-full border-2 border-dashed border-forge-border hover:border-forge-accent/40 rounded-lg p-4 text-center transition-colors group"
        >
          <FileArchive size={24} className="mx-auto mb-2 text-forge-text-dim group-hover:text-forge-accent transition-colors" />
          <p className="text-xs text-forge-text-dim">Click to import a ZIP archive</p>
          <p className="text-[10px] text-forge-text-dim mt-1 opacity-60">Extracts .ino, .cpp, .h files</p>
        </button>
        <input
          ref={zipInputRef}
          type="file"
          accept=".zip"
          onChange={handleZipUpload}
          className="hidden"
        />
      </div>

      {/* Status */}
      {status !== 'idle' && (
        <div
          className={`flex items-start gap-2 p-3 rounded-md text-xs ${
            status === 'success'
              ? 'bg-green-500/10 text-green-400 border border-green-500/20'
              : status === 'error'
              ? 'bg-red-500/10 text-red-400 border border-red-500/20'
              : 'bg-forge-accent/10 text-forge-accent border border-forge-accent/20'
          }`}
        >
          {status === 'success' ? (
            <CheckCircle size={13} className="mt-0.5 flex-shrink-0" />
          ) : (
            <AlertCircle size={13} className="mt-0.5 flex-shrink-0" />
          )}
          <span>{message}</span>
        </div>
      )}

      {/* Export note */}
      <div className="mt-auto text-xs text-forge-text-dim bg-forge-panel rounded-md p-3 border border-forge-border">
        <p className="font-medium text-forge-text mb-1">ZIP Export</p>
        <p>ZIP export will be available in an upcoming phase. Your project files are listed in the editor tabs above.</p>
      </div>
    </div>
  )
}
