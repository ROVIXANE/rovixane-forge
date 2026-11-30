import { useState } from 'react'
import { useStudioStore } from '../../stores/studioStore'
import { Plus, X, Library, Info } from 'lucide-react'

const SUGGESTED_LIBRARIES = [
  'ArduinoJson',
  'PubSubClient',
  'ESPAsyncWebServer',
  'AsyncMqttClient',
  'NTPClient',
  'DHT sensor library',
  'Adafruit GFX Library',
  'Adafruit SSD1306',
  'FastLED',
  'IRremote',
  'WiFiManager',
  'ESP8266HTTPClient',
  'ESP32 BLE Arduino',
]

export function LibraryPanel() {
  const { customLibraries, addLibrary, removeLibrary, autoLibraries, unresolvedHeaders } = useStudioStore()
  const [input, setInput] = useState('')

  const handleAdd = () => {
    const name = input.trim()
    if (name) {
      addLibrary(name)
      setInput('')
    }
  }

  return (
    <div className="p-4 h-full flex flex-col gap-4">
      <div>
        <h3 className="text-sm font-semibold text-forge-text-bright mb-1 flex items-center gap-2">
          <Library size={14} className="text-forge-accent" />
          Library Manager
        </h3>
        <p className="text-xs text-forge-text-dim leading-relaxed">
          Libraries are automatically resolved by the remote build system. Specify any extras needed.
        </p>
      </div>

      {/* Auto-resolution note */}
      <div className="bg-forge-accent/5 border border-forge-accent/20 rounded-md p-3 flex gap-2">
        <Info size={13} className="text-forge-accent flex-shrink-0 mt-0.5" />
        <p className="text-xs text-forge-text-dim">
          <span className="text-forge-accent font-medium">Automatic: </span>
          Standard Arduino and ESP libraries are resolved automatically. Only add libraries not in the standard registry.
        </p>
      </div>

      {/* Add library */}
      <div>
        <label className="label-forge block mb-1.5">Add Library</label>
        <div className="flex gap-2">
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && handleAdd()}
            placeholder="Library name…"
            className="input-forge text-xs"
            list="library-suggestions"
          />
          <datalist id="library-suggestions">
            {SUGGESTED_LIBRARIES.map((lib) => (
              <option key={lib} value={lib} />
            ))}
          </datalist>
          <button onClick={handleAdd} className="btn-primary p-2 flex-shrink-0">
            <Plus size={14} />
          </button>
        </div>
      </div>

      {/* Auto-detected libraries */}
      {autoLibraries.length > 0 && (
        <div>
          <label className="label-forge block mb-1.5">Auto-detected from #include</label>
          <ul className="space-y-1">
            {autoLibraries.map((lib) => (
              <li key={lib.header} className="flex items-center justify-between gap-2 px-2.5 py-1.5 bg-forge-panel rounded border border-forge-accent/30">
                <span className="text-xs text-forge-text-bright font-mono truncate">{lib.library}</span>
                <span className="text-[10px] text-forge-text-dim font-mono truncate">{lib.header}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {unresolvedHeaders.length > 0 && (
        <div className="bg-yellow-500/10 border border-yellow-500/20 rounded-md p-3">
          <p className="text-xs text-yellow-400">Unresolved headers (not installed, not guessed): {unresolvedHeaders.join(', ')}</p>
        </div>
      )}

      {/* Library list */}
      {customLibraries.length > 0 && (
        <div>
          <label className="label-forge block mb-1.5">Added Libraries</label>
          <ul className="space-y-1">
            {customLibraries.map((lib) => (
              <li
                key={lib}
                className="flex items-center justify-between gap-2 px-2.5 py-1.5 bg-forge-panel rounded border border-forge-border"
              >
                <span className="text-xs text-forge-text-bright font-mono truncate">{lib}</span>
                <button
                  onClick={() => removeLibrary(lib)}
                  className="text-forge-text-dim hover:text-forge-error transition-colors flex-shrink-0"
                  aria-label={`Remove ${lib}`}
                >
                  <X size={12} />
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Suggested */}
      <div>
        <label className="label-forge block mb-1.5">Common Libraries</label>
        <div className="flex flex-wrap gap-1.5">
          {SUGGESTED_LIBRARIES.filter((l) => !customLibraries.includes(l)).slice(0, 8).map((lib) => (
            <button
              key={lib}
              onClick={() => addLibrary(lib)}
              className="text-xs px-2 py-0.5 rounded border border-forge-border text-forge-text-dim hover:border-forge-accent hover:text-forge-accent transition-colors"
            >
              + {lib}
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}
