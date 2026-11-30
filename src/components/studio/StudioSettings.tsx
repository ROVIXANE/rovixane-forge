import { useSettingsStore } from '../../stores/settingsStore'
import { Settings2 } from 'lucide-react'

const FONT_SIZES = [11, 12, 13, 14, 15, 16, 18, 20]
const FONT_FAMILIES = ['JetBrains Mono', 'Fira Code', 'Consolas', 'Courier New', 'monospace']
const TAB_SIZES = [2, 4, 8]

export function StudioSettings() {
  const { settings, updateSettings, resetSettings } = useSettingsStore()

  return (
    <div className="p-4 h-full overflow-y-auto flex flex-col gap-5">
      <div>
        <h3 className="text-sm font-semibold text-forge-text-bright mb-1 flex items-center gap-2">
          <Settings2 size={14} className="text-forge-accent" />
          Editor Settings
        </h3>
        <p className="text-xs text-forge-text-dim">Customize the code editor appearance and behavior.</p>
      </div>

      {/* Font size */}
      <div>
        <label className="label-forge block mb-2">Font Size</label>
        <div className="flex flex-wrap gap-1.5">
          {FONT_SIZES.map((size) => (
            <button
              key={size}
              onClick={() => updateSettings({ editorFontSize: size })}
              className={`text-xs px-2.5 py-1 rounded border transition-colors ${
                settings.editorFontSize === size
                  ? 'bg-forge-accent/15 border-forge-accent text-forge-accent'
                  : 'border-forge-border text-forge-text-dim hover:border-forge-accent/40'
              }`}
            >
              {size}
            </button>
          ))}
        </div>
      </div>

      {/* Font family */}
      <div>
        <label className="label-forge block mb-2">Font Family</label>
        <select
          value={settings.editorFontFamily}
          onChange={(e) => updateSettings({ editorFontFamily: e.target.value })}
          className="input-forge text-xs"
        >
          {FONT_FAMILIES.map((f) => (
            <option key={f} value={f}>{f}</option>
          ))}
        </select>
      </div>

      {/* Tab size */}
      <div>
        <label className="label-forge block mb-2">Tab Size</label>
        <div className="flex gap-1.5">
          {TAB_SIZES.map((size) => (
            <button
              key={size}
              onClick={() => updateSettings({ editorTabSize: size })}
              className={`flex-1 text-xs py-1 rounded border transition-colors ${
                settings.editorTabSize === size
                  ? 'bg-forge-accent/15 border-forge-accent text-forge-accent'
                  : 'border-forge-border text-forge-text-dim hover:border-forge-accent/40'
              }`}
            >
              {size}
            </button>
          ))}
        </div>
      </div>

      {/* Toggles */}
      <div className="space-y-3">
        {([
          ['showLineNumbers', 'Show Line Numbers'],
          ['editorWordWrap', 'Word Wrap'],
          ['editorMinimap', 'Minimap'],
          ['autoSave', 'Auto Save'],
          ['reducedMotion', 'Reduce Animations'],
        ] as const).map(([key, label]) => (
          <div key={key} className="flex items-center justify-between">
            <span className="text-sm text-forge-text">{label}</span>
            <button
              role="switch"
              aria-checked={settings[key]}
              onClick={() => updateSettings({ [key]: !settings[key] })}
              className={`w-10 h-5 rounded-full border transition-colors relative ${
                settings[key]
                  ? 'bg-forge-accent border-forge-accent'
                  : 'bg-forge-panel border-forge-border'
              }`}
            >
              <span
                className={`absolute top-0.5 w-4 h-4 rounded-full bg-forge-bg transition-transform ${
                  settings[key] ? 'translate-x-5' : 'translate-x-0.5'
                }`}
              />
            </button>
          </div>
        ))}
      </div>

      <button
        onClick={resetSettings}
        className="btn-secondary text-xs mt-auto"
      >
        Reset to Defaults
      </button>
    </div>
  )
}
