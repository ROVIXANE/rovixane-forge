import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { AppSettings } from '../types'

interface SettingsState {
  settings: AppSettings
  updateSettings: (patch: Partial<AppSettings>) => void
  resetSettings: () => void
}

const DEFAULT_SETTINGS: AppSettings = {
  theme: 'dark',
  editorFontSize: 14,
  editorFontFamily: 'JetBrains Mono',
  editorTabSize: 2,
  editorWordWrap: false,
  editorMinimap: false,
  defaultBoardId: null,
  autoSave: true,
  showLineNumbers: true,
  reducedMotion: false,
  soundEnabled: true,
}

export const useSettingsStore = create<SettingsState>()(
  persist(
    (set) => ({
      settings: DEFAULT_SETTINGS,
      updateSettings: (patch) =>
        set((state) => ({ settings: { ...state.settings, ...patch } })),
      resetSettings: () => set({ settings: DEFAULT_SETTINGS }),
    }),
    {
      name: 'forge-settings',
    }
  )
)
