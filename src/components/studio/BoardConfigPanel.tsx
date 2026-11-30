import type { BoardSpec } from '../../types'
import type { BoardConfigOptions } from '../../data/boardConfig'
import {
  buildFqbnWithConfig,
  getConfigOptionsForBoard,
  getDefaultConfig,
} from '../../data/boardConfig'

export interface BoardConfigPanelProps {
  /** Selected board, or null when none is selected. */
  board: BoardSpec | null
  /** Current config: option key -> value. Missing keys fall back to defaults. */
  config: BoardConfigOptions
  /** Called with the next full config object when a select changes. */
  onChange: (next: BoardConfigOptions) => void
}

/**
 * BoardConfigPanel — pure props-driven panel (no store imports, no side
 * effects). Renders only the config options supported by the selected board
 * as labelled selects, plus a live preview of the resulting FQBN. The
 * coordinator wires it into StudioPage / studioStore.
 */
export function BoardConfigPanel({ board, config, onChange }: BoardConfigPanelProps) {
  if (!board) {
    return (
      <div className="bg-forge-panel border border-forge-border rounded-md p-3">
        <h3 className="text-sm font-medium text-forge-text-bright">Board configuration</h3>
        <p className="mt-1 text-xs text-forge-text-dim">
          Select a board above to configure its build options — flash size, CPU
          frequency, partition scheme, PSRAM, USB CDC and more.
        </p>
      </div>
    )
  }

  const options = getConfigOptionsForBoard(board).filter((o) => o.supported)
  const defaults = getDefaultConfig(board)
  const effective: BoardConfigOptions = { ...defaults, ...config }
  const fullFqbn = buildFqbnWithConfig(board.fqbn, effective)
  const suffix = fullFqbn.startsWith(board.fqbn) ? fullFqbn.slice(board.fqbn.length) : ''

  const handleChange = (key: string, value: string) => {
    onChange({ ...effective, [key]: value })
  }

  const handleReset = () => {
    onChange({ ...defaults })
  }

  return (
    <div className="bg-forge-panel border border-forge-border rounded-md p-3">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-medium text-forge-text-bright">Board configuration</h3>
        <button
          type="button"
          onClick={handleReset}
          className="text-xs text-forge-text-dim hover:text-forge-accent transition-colors flex-shrink-0"
        >
          Reset to defaults
        </button>
      </div>
      <p className="mt-0.5 text-xs text-forge-text-dim">
        {board.name} · {board.chip}
      </p>

      {options.length === 0 ? (
        <p className="mt-2 text-xs text-forge-text-dim">
          No verified config options for this board yet — its core menus
          (arduino:esp32) have not been confirmed, so no FQBN suffix is generated.
        </p>
      ) : (
        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
          {options.map((opt) => (
            <label key={opt.key} className="block min-w-0">
              <span className="block text-xs font-medium text-forge-text">
                {opt.label}
                {!opt.verified && (
                  <span className="ml-1.5 font-normal text-forge-text-dim">(reference only)</span>
                )}
              </span>
              <select
                value={effective[opt.key] ?? opt.default}
                onChange={(e) => handleChange(opt.key, e.target.value)}
                aria-label={opt.label}
                className="mt-1 w-full px-2 py-1.5 bg-forge-bg border border-forge-border rounded-md text-sm text-forge-text focus:outline-none focus:border-forge-accent"
              >
                {opt.values.map((val) => (
                  <option key={val.value} value={val.value}>
                    {val.label}
                  </option>
                ))}
              </select>
              {opt.hint && (
                <span className="mt-1 block text-[11px] leading-snug text-forge-text-dim">
                  {opt.hint}
                </span>
              )}
            </label>
          ))}
        </div>
      )}

      {/* FQBN preview */}
      <div className="mt-3 border-t border-forge-border pt-2">
        <span className="block text-xs font-medium text-forge-text">Resulting FQBN</span>
        <code className="mt-1 block break-all font-mono text-[11px] leading-relaxed text-forge-text-dim">
          {board.fqbn}
          {suffix ? <span className="text-forge-accent">{suffix}</span> : null}
        </code>
        {!suffix && (
          <span className="mt-1 block text-[11px] text-forge-text-dim">
            Defaults only — no config suffix is added to the base FQBN.
          </span>
        )}
      </div>
    </div>
  )
}
