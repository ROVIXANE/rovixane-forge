import { useState, useRef } from 'react'
import { Search, ChevronDown, X, CheckCircle2, AlertCircle } from 'lucide-react'
import { useStudioStore } from '../../stores/studioStore'
import { BOARDS, BOARD_CATEGORIES } from '../../data/boards'
import { isBoardCompilationSupported } from '../../data/boardValidation'
import { AnimatePresence, motion } from 'framer-motion'
import type { BoardSpec } from '../../types'

export function BoardSelector() {
  const { selectedBoard, selectBoard } = useStudioStore()
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState('')
  const [familyFilter, setFamilyFilter] = useState<'all' | 'ESP8266' | 'ESP32'>('all')
  const inputRef = useRef<HTMLInputElement>(null)

  const filtered = BOARDS.filter((b) => {
    const matchFamily =
      familyFilter === 'all' || b.family === familyFilter
    const q = search.toLowerCase()
    const matchSearch =
      !q ||
      b.name.toLowerCase().includes(q) ||
      b.chip.toLowerCase().includes(q) ||
      b.category.toLowerCase().includes(q) ||
      b.fqbn.toLowerCase().includes(q) ||
      (b.tags || []).some((t) => t.includes(q))
    return matchFamily && matchSearch
  })

  const grouped = BOARD_CATEGORIES.map((cat) => ({
    category: cat,
    boards: filtered.filter((b) => b.category === cat),
  })).filter((g) => g.boards.length > 0)

  const handleSelect = (board: BoardSpec) => {
    selectBoard(board.id)
    setOpen(false)
    setSearch('')
  }

  return (
    <div className="relative">
      <button
        onClick={() => { setOpen((o) => !o); setTimeout(() => inputRef.current?.focus(), 50) }}
        className="w-full flex items-center gap-2 px-3 py-1.5 bg-forge-panel border border-forge-border rounded-md hover:border-forge-accent/50 transition-colors text-sm"
        aria-haspopup="listbox"
        aria-expanded={open}
      >
        <div className="flex-1 text-left min-w-0">
          {selectedBoard ? (
            <span className="text-forge-text-bright font-medium truncate block">{selectedBoard.name}</span>
          ) : (
            <span className="text-forge-text-dim">Select a board…</span>
          )}
          {selectedBoard && (
            <span className="text-xs text-forge-text-dim font-mono block truncate">{selectedBoard.fqbn}</span>
          )}
        </div>
        {selectedBoard && (
          <button
            onClick={(e) => { e.stopPropagation(); selectBoard(null) }}
            className="text-forge-text-dim hover:text-forge-error transition-colors flex-shrink-0"
            aria-label="Clear board selection"
          >
            <X size={12} />
          </button>
        )}
        <ChevronDown
          size={14}
          className={`flex-shrink-0 text-forge-text-dim transition-transform ${open ? 'rotate-180' : ''}`}
        />
      </button>

      <AnimatePresence>
        {open && (
          <>
            {/* Backdrop */}
            <div
              className="fixed inset-0 z-40"
              onClick={() => { setOpen(false); setSearch('') }}
            />
            {/* Dropdown */}
            <motion.div
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.15 }}
              className="absolute top-full mt-1 left-0 z-50 w-full min-w-[280px] sm:min-w-[300px] bg-forge-surface border border-forge-border rounded-lg shadow-2xl overflow-hidden"
            >
              {/* Search */}
              <div className="p-2 border-b border-forge-border">
                <div className="relative">
                  <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-forge-text-dim" />
                  <input
                    ref={inputRef}
                    type="text"
                    placeholder="Search boards…"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    className="w-full pl-8 pr-3 py-1.5 bg-forge-panel border border-forge-border rounded text-sm text-forge-text placeholder-forge-text-dim focus:outline-none focus:border-forge-accent"
                  />
                </div>
                {/* Family filter */}
                <div className="flex gap-1 mt-2">
                  {(['all', 'ESP8266', 'ESP32'] as const).map((f) => (
                    <button
                      key={f}
                      onClick={() => setFamilyFilter(f)}
                      className={`flex-1 text-xs py-1 rounded border transition-colors ${
                        familyFilter === f
                          ? 'bg-forge-accent/15 border-forge-accent text-forge-accent'
                          : 'border-forge-border text-forge-text-dim hover:border-forge-accent/40'
                      }`}
                    >
                      {f === 'all' ? 'All' : f}
                    </button>
                  ))}
                </div>
              </div>

              {/* Board list */}
              <div className="max-h-72 overflow-y-auto">
                {grouped.length === 0 ? (
                  <div className="p-4 text-center text-sm text-forge-text-dim">No boards found</div>
                ) : (
                  grouped.map((group) => (
                    <div key={group.category}>
                      <div className="px-3 py-1.5 text-xs font-semibold text-forge-text-dim uppercase tracking-wider bg-forge-bg/50 sticky top-0">
                        {group.category}
                      </div>
                      {group.boards.map((board) => (
                        <button
                          key={board.id}
                          onClick={() => handleSelect(board)}
                          className={`w-full text-left px-3 py-2.5 hover:bg-forge-panel transition-colors flex items-start gap-2 ${
                            selectedBoard?.id === board.id ? 'bg-forge-accent/8' : ''
                          }`}
                        >
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="text-sm text-forge-text-bright font-medium">{board.name}</span>
                              {board.popular && (
                                <span className="text-[10px] px-1 rounded bg-forge-accent/10 text-forge-accent border border-forge-accent/20">
                                  Popular
                                </span>
                              )}
                              {!isBoardCompilationSupported(board) && (
                                <span className="text-[10px] px-1 rounded bg-yellow-500/10 text-yellow-400 border border-yellow-500/20" title="Not yet verified for remote compilation">
                                  Unverified Core
                                </span>
                              )}
                            </div>
                            <div className="text-xs text-forge-text-dim font-mono">{board.chip} · {board.fqbn}</div>
                          </div>
                          {selectedBoard?.id === board.id && (
                            <CheckCircle2 size={14} className="text-forge-accent flex-shrink-0 mt-0.5" />
                          )}
                        </button>
                      ))}
                    </div>
                  ))
                )}
              </div>

              {/* Footer */}
              <div className="border-t border-forge-border px-3 py-1.5 text-xs text-forge-text-dim">
                {filtered.length} board{filtered.length !== 1 ? 's' : ''} found
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </div>
  )
}
