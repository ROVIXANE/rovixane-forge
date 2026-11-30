import { useState, useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { Search, Cpu, Wifi, Bluetooth, Usb, AlertTriangle, CheckCircle2, Zap, ChevronDown, ChevronUp } from 'lucide-react'
import { BOARDS, BOARD_CATEGORIES } from '../data/boards'
import { motion } from 'framer-motion'
import type { BoardSpec } from '../types'

type SortKey = 'name' | 'chip' | 'flashMB' | 'ramKB'

export function BoardsPage() {
  const navigate = useNavigate()
  const [search, setSearch] = useState('')
  const [familyFilter, setFamilyFilter] = useState<'all' | 'ESP8266' | 'ESP32'>('all')
  const [categoryFilter, setCategoryFilter] = useState<string>('all')
  const [sortKey, setSortKey] = useState<SortKey>('name')
  const [expandedId, setExpandedId] = useState<string | null>(null)

  const filtered = useMemo(() => {
    return BOARDS.filter((b) => {
      const matchFamily = familyFilter === 'all' || b.family === familyFilter
      const matchCategory = categoryFilter === 'all' || b.category === categoryFilter
      const q = search.toLowerCase().trim()
      const matchSearch =
        !q ||
        b.name.toLowerCase().includes(q) ||
        b.chip.toLowerCase().includes(q) ||
        b.category.toLowerCase().includes(q) ||
        b.fqbn.toLowerCase().includes(q) ||
        b.description.toLowerCase().includes(q) ||
        (b.tags || []).some((t) => t.includes(q))
      return matchFamily && matchCategory && matchSearch
    }).sort((a, b) => {
      if (sortKey === 'name') return a.name.localeCompare(b.name)
      if (sortKey === 'chip') return a.chip.localeCompare(b.chip)
      if (sortKey === 'flashMB') return b.flashMB - a.flashMB
      if (sortKey === 'ramKB') return b.ramKB - a.ramKB
      return 0
    })
  }, [search, familyFilter, categoryFilter, sortKey])

  const grouped = BOARD_CATEGORIES.map((cat) => ({
    category: cat,
    boards: filtered.filter((b) => b.category === cat),
  })).filter((g) => g.boards.length > 0)

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-10">
      {/* Page header */}
      <div className="mb-8">
        <motion.h1
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          className="text-2xl sm:text-3xl font-bold text-forge-text-bright mb-2 flex items-center gap-2"
        >
          <Cpu className="text-forge-accent" size={24} />
          Supported Boards
        </motion.h1>
        <motion.p
          initial={{ opacity: 0, y: 5 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.1 }}
          className="text-forge-text-dim"
        >
          {BOARDS.length} boards across ESP8266 and ESP32 families. Data-driven catalog — expandable in future versions.
        </motion.p>
      </div>

      {/* Filters */}
      <div className="forge-panel p-4 mb-6 space-y-3">
        {/* Search */}
        <div className="relative">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-forge-text-dim" />
          <input
            type="text"
            placeholder="Search boards, chips, FQBN, features…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="input-forge pl-9"
          />
        </div>

        <div className="flex flex-wrap gap-3">
          {/* Family filter */}
          <div>
            <span className="label-forge mr-2">Family:</span>
            {(['all', 'ESP8266', 'ESP32'] as const).map((f) => (
              <button
                key={f}
                onClick={() => { setFamilyFilter(f); setCategoryFilter('all') }}
                className={`text-xs px-2.5 py-1 rounded border mr-1 transition-colors ${
                  familyFilter === f
                    ? 'bg-forge-accent/15 border-forge-accent text-forge-accent'
                    : 'border-forge-border text-forge-text-dim hover:border-forge-accent/40'
                }`}
              >
                {f === 'all' ? 'All' : f}
              </button>
            ))}
          </div>

          {/* Category filter */}
          <div>
            <span className="label-forge mr-2">Category:</span>
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="text-xs bg-forge-panel border border-forge-border rounded px-2 py-1 text-forge-text focus:outline-none focus:border-forge-accent"
            >
              <option value="all">All Categories</option>
              {BOARD_CATEGORIES.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </div>

          {/* Sort */}
          <div>
            <span className="label-forge mr-2">Sort:</span>
            {(['name', 'chip', 'flashMB', 'ramKB'] as SortKey[]).map((k) => (
              <button
                key={k}
                onClick={() => setSortKey(k)}
                className={`text-xs px-2.5 py-1 rounded border mr-1 transition-colors ${
                  sortKey === k
                    ? 'bg-forge-accent/15 border-forge-accent text-forge-accent'
                    : 'border-forge-border text-forge-text-dim hover:border-forge-accent/40'
                }`}
              >
                {k === 'flashMB' ? 'Flash' : k === 'ramKB' ? 'RAM' : k.charAt(0).toUpperCase() + k.slice(1)}
              </button>
            ))}
          </div>
        </div>

        <div className="text-xs text-forge-text-dim">
          Showing <span className="text-forge-accent">{filtered.length}</span> of {BOARDS.length} boards
        </div>
      </div>

      {/* Results */}
      {filtered.length === 0 ? (
        <div className="text-center py-16 text-forge-text-dim">
          <Cpu size={36} className="mx-auto mb-3 opacity-30" />
          <p>No boards match your search.</p>
        </div>
      ) : (
        <div className="space-y-8">
          {grouped.map((group) => (
            <section key={group.category}>
              <h2 className="text-sm font-bold text-forge-text-bright uppercase tracking-wider mb-3 flex items-center gap-2">
                <span className="w-1.5 h-1.5 rounded-full bg-forge-accent" />
                {group.category}
                <span className="text-forge-text-dim font-normal normal-case tracking-normal">
                  ({group.boards.length})
                </span>
              </h2>
              <div className="space-y-2">
                {group.boards.map((board, i) => (
                  <BoardCard
                    key={board.id}
                    board={board}
                    expanded={expandedId === board.id}
                    onToggle={() => setExpandedId(expandedId === board.id ? null : board.id)}
                    onSelectForBuild={() => navigate('/studio')}
                    index={i}
                  />
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  )
}

interface BoardCardProps {
  board: BoardSpec
  expanded: boolean
  onToggle: () => void
  onSelectForBuild: () => void
  index: number
}

function BoardCard({ board, expanded, onToggle, onSelectForBuild, index }: BoardCardProps) {
  const cpuMHz = Array.isArray(board.cpuMHz)
    ? `${board.cpuMHz[0]}–${board.cpuMHz[board.cpuMHz.length - 1]} MHz`
    : `${board.cpuMHz} MHz`

  return (
    <motion.div
      initial={{ opacity: 0, y: 5 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: index * 0.03 }}
      className="forge-card overflow-hidden"
    >
      {/* Card header (always visible) */}
      <div
        className="flex items-center gap-3 p-3 cursor-pointer hover:bg-forge-panel/50 transition-colors"
        onClick={onToggle}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => e.key === 'Enter' && onToggle()}
        aria-expanded={expanded}
      >
        {/* Board name + badges */}
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-sm font-semibold text-forge-text-bright">{board.name}</span>
            {board.popular && (
              <span className="text-[10px] px-1.5 rounded-full bg-forge-accent/10 text-forge-accent border border-forge-accent/20">
                Popular
              </span>
            )}
            {!board.verified && (
              <span className="text-[10px] px-1.5 rounded-full bg-yellow-500/10 text-yellow-400 border border-yellow-500/20 flex items-center gap-0.5">
                <AlertTriangle size={8} /> Unverified
              </span>
            )}
          </div>
          <div className="text-xs text-forge-text-dim font-mono mt-0.5">{board.chip} · {board.fqbn}</div>
        </div>

        {/* Quick specs */}
        <div className="hidden sm:flex items-center gap-3 text-xs text-forge-text-dim flex-shrink-0">
          <span>{board.flashMB} MB</span>
          <span>{board.ramKB} KB</span>
          <span>{cpuMHz}</span>
          <div className="flex items-center gap-1">
            {board.wifi && <span title="WiFi"><Wifi size={12} className="text-forge-accent" /></span>}
            {board.bluetooth && <span title="Bluetooth"><Bluetooth size={12} className="text-forge-accent" /></span>}
            {board.usb && <span title="USB"><Usb size={12} className="text-forge-accent" /></span>}
          </div>
        </div>

        {/* Expand toggle */}
        <div className="text-forge-text-dim flex-shrink-0">
          {expanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
        </div>
      </div>

      {/* Expanded details */}
      {expanded && (
        <motion.div
          initial={{ opacity: 0, height: 0 }}
          animate={{ opacity: 1, height: 'auto' }}
          exit={{ opacity: 0, height: 0 }}
          transition={{ duration: 0.2 }}
          className="border-t border-forge-border bg-forge-bg/40"
        >
          <div className="p-4 grid sm:grid-cols-2 gap-4">
            {/* Description */}
            <div>
              <p className="text-sm text-forge-text-dim mb-3">{board.description}</p>
              {board.verificationNote && (
                <div className="flex gap-1.5 p-2 bg-yellow-500/8 border border-yellow-500/20 rounded text-xs text-yellow-400">
                  <AlertTriangle size={12} className="mt-0.5 flex-shrink-0" />
                  {board.verificationNote}
                </div>
              )}
            </div>

            {/* Specs table */}
            <div className="space-y-1.5">
              <SpecRow label="Chip" value={board.chip} />
              <SpecRow label="Family" value={board.family} />
              <SpecRow label="Category" value={board.category} />
              <SpecRow label="CPU" value={cpuMHz} />
              <SpecRow label="Cores" value={`${board.cores}`} />
              <SpecRow label="Flash" value={`${board.flashMB} MB`} />
              <SpecRow label="RAM" value={`${board.ramKB} KB`} />
              <SpecRow label="WiFi" value={board.wifi ? '✓' : '—'} />
              <SpecRow label="Bluetooth" value={board.bluetooth ? '✓' : '—'} />
              <SpecRow label="Native USB" value={board.usb ? '✓' : '—'} />
              <SpecRow label="FQBN" value={board.fqbn} mono />
              <SpecRow
                label="Verified"
                value={board.verified ? 'Yes' : 'No — verify before use'}
                className={board.verified ? 'text-forge-accent' : 'text-yellow-400'}
              />
            </div>
          </div>

          {/* Tags + action */}
          <div className="px-4 pb-4 flex items-center justify-between gap-3 flex-wrap">
            <div className="flex flex-wrap gap-1">
              {(board.tags || []).map((tag) => (
                <span
                  key={tag}
                  className="text-[10px] px-1.5 py-0.5 rounded bg-forge-panel border border-forge-border text-forge-text-dim"
                >
                  #{tag}
                </span>
              ))}
            </div>
            <button
              onClick={onSelectForBuild}
              className="btn-primary text-xs flex items-center gap-1.5"
            >
              <Zap size={12} />
              Build with this board
            </button>
          </div>
        </motion.div>
      )}
    </motion.div>
  )
}

function SpecRow({ label, value, mono, className }: {
  label: string
  value: string
  mono?: boolean
  className?: string
}) {
  return (
    <div className="flex items-center gap-2 text-xs">
      <span className="text-forge-text-dim w-20 flex-shrink-0">{label}</span>
      <span className={`text-forge-text ${mono ? 'font-mono' : ''} ${className || ''}`}>{value}</span>
    </div>
  )
}
