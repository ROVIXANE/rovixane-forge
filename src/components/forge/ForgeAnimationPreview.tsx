import { useState } from 'react'
import { ForgeEngine } from './ForgeEngine'
import type { ForgeAnimationState } from '../../types'
import { Play, Square } from 'lucide-react'

const STATES: { state: ForgeAnimationState; label: string }[] = [
  { state: 'idle', label: 'Idle' },
  { state: 'power-activation', label: 'Power Up' },
  { state: 'source-analysis', label: 'Analysis' },
  { state: 'dependency-resolution', label: 'Dependencies' },
  { state: 'compilation', label: 'Compiling' },
  { state: 'packaging', label: 'Packaging' },
  { state: 'success', label: 'Success' },
  { state: 'failure', label: 'Failure' },
]

export function ForgeAnimationPreview() {
  const [currentState, setCurrentState] = useState<ForgeAnimationState>('idle')
  const [isPlaying, setIsPlaying] = useState(false)
  const [playIndex, setPlayIndex] = useState(0)
  const intervalRef = { current: null as ReturnType<typeof setTimeout> | null }

  const playSequence = () => {
    if (isPlaying) {
      setIsPlaying(false)
      setCurrentState('idle')
      setPlayIndex(0)
      return
    }
    setIsPlaying(true)
    let idx = 0
    const next = () => {
      if (idx >= STATES.length) {
        setIsPlaying(false)
        setCurrentState('idle')
        setPlayIndex(0)
        return
      }
      setCurrentState(STATES[idx].state)
      setPlayIndex(idx)
      idx++
      intervalRef.current = setTimeout(next, 2000)
    }
    next()
  }

  return (
    <div className="forge-panel p-6 flex flex-col items-center gap-6">
      <div className="text-center">
        <h3 className="text-sm font-semibold text-forge-text-bright mb-1">Forge Engine Preview</h3>
        <p className="text-xs text-forge-text-dim">Animation states for the compilation pipeline</p>
      </div>

      <ForgeEngine state={currentState} size={160} />

      {/* State buttons */}
      <div className="flex flex-wrap justify-center gap-2">
        {STATES.map(({ state, label }) => (
          <button
            key={state}
            onClick={() => { setIsPlaying(false); setCurrentState(state) }}
            className={`text-xs px-2.5 py-1 rounded border transition-colors ${
              currentState === state
                ? 'bg-forge-accent/15 border-forge-accent text-forge-accent'
                : 'border-forge-border text-forge-text-dim hover:border-forge-accent/50'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <button
        onClick={playSequence}
        className={`flex items-center gap-1.5 text-xs px-4 py-2 rounded border transition-colors ${
          isPlaying
            ? 'border-forge-error text-forge-error hover:bg-forge-error/10'
            : 'border-forge-accent text-forge-accent hover:bg-forge-accent/10'
        }`}
      >
        {isPlaying ? <Square size={12} /> : <Play size={12} />}
        {isPlaying ? 'Stop Sequence' : 'Play Full Sequence'}
      </button>
    </div>
  )
}
