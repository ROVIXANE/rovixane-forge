import { useRef, useCallback } from 'react'
import Editor, { type Monaco, type OnMount } from '@monaco-editor/react'
import { useStudioStore } from '../../stores/studioStore'
import { useSettingsStore } from '../../stores/settingsStore'
import { Loader2 } from 'lucide-react'

// Arduino C++ keywords and snippets for autocomplete
const ARDUINO_KEYWORDS = [
  'void', 'setup', 'loop', 'pinMode', 'digitalWrite', 'digitalRead',
  'analogRead', 'analogWrite', 'delay', 'millis', 'micros', 'Serial',
  'Serial.begin', 'Serial.print', 'Serial.println', 'Serial.available',
  'Serial.read', 'HIGH', 'LOW', 'INPUT', 'OUTPUT', 'INPUT_PULLUP',
  'LED_BUILTIN', 'true', 'false', 'int', 'long', 'float', 'double',
  'char', 'bool', 'byte', 'String', 'boolean', 'unsigned', 'volatile',
  'const', 'static', 'return', 'if', 'else', 'for', 'while', 'do',
  'break', 'continue', 'switch', 'case', 'default',
  'WiFi', 'WiFiClient', 'WiFiServer', 'HTTPClient', 'ArduinoJson',
  'Wire', 'SPI', 'EEPROM', 'LittleFS', 'SPIFFS',
]

function setupMonaco(monaco: Monaco) {
  // Register additional Arduino completion items
  monaco.languages.registerCompletionItemProvider('cpp', {
    provideCompletionItems: (model, position) => {
      const word = model.getWordUntilPosition(position)
      const range = {
        startLineNumber: position.lineNumber,
        endLineNumber: position.lineNumber,
        startColumn: word.startColumn,
        endColumn: word.endColumn,
      }
      const suggestions = ARDUINO_KEYWORDS.map((kw) => ({
        label: kw,
        kind: monaco.languages.CompletionItemKind.Keyword,
        insertText: kw,
        range,
      }))
      return { suggestions }
    },
  })

  // Define custom forge theme
  monaco.editor.defineTheme('forge-dark', {
    base: 'vs-dark',
    inherit: true,
    rules: [
      { token: 'comment', foreground: '4d5066', fontStyle: 'italic' },
      { token: 'keyword', foreground: 'a8ff00' },
      { token: 'string', foreground: 'ffd580' },
      { token: 'number', foreground: '79c0ff' },
      { token: 'type', foreground: '40c4ff' },
      { token: 'identifier', foreground: 'c8cad6' },
      { token: 'operator', foreground: 'a8ff00' },
      { token: 'delimiter', foreground: '6b6e85' },
    ],
    colors: {
      'editor.background': '#0e1018',
      'editor.foreground': '#c8cad6',
      'editor.lineHighlightBackground': '#13141a',
      'editor.selectionBackground': '#a8ff0025',
      'editor.inactiveSelectionBackground': '#a8ff0015',
      'editorLineNumber.foreground': '#3d3f52',
      'editorLineNumber.activeForeground': '#6b6e85',
      'editorCursor.foreground': '#a8ff00',
      'editorGutter.background': '#0e1018',
      'editorWidget.background': '#13141a',
      'editorWidget.border': '#252630',
      'editorSuggestWidget.background': '#13141a',
      'editorSuggestWidget.border': '#252630',
      'editorSuggestWidget.selectedBackground': '#a8ff0015',
      'list.hoverBackground': '#1a1b23',
      'list.activeSelectionBackground': '#a8ff0020',
      'scrollbar.shadow': '#00000000',
      'scrollbarSlider.background': '#3d3f5260',
      'scrollbarSlider.hoverBackground': '#3d3f5290',
    },
  })
}

export function CodeEditor() {
  const { files, activeFileId, updateFileContent } = useStudioStore()
  const { settings } = useSettingsStore()
  const monacoRef = useRef<Monaco | null>(null)

  const activeId = activeFileId || files[0]?.id
  const activeFile = files.find((f) => f.id === activeId)

  const handleMount: OnMount = useCallback((_editor, monaco) => {
    monacoRef.current = monaco
    setupMonaco(monaco)
  }, [])

  if (!activeFile) {
    return (
      <div className="flex-1 flex items-center justify-center bg-forge-navy text-forge-text-dim text-sm">
        No file open. Add a file using the + button above.
      </div>
    )
  }

  return (
    <div className="flex-1 overflow-hidden bg-forge-navy">
      <Editor
        language="cpp"
        value={activeFile.content}
        theme="forge-dark"
        onChange={(value) => {
          if (value !== undefined) updateFileContent(activeFile.id, value)
        }}
        onMount={handleMount}
        loading={
          <div className="flex items-center justify-center h-full bg-forge-navy text-forge-text-dim gap-2">
            <Loader2 size={16} className="animate-spin" />
            <span className="text-sm">Loading editor…</span>
          </div>
        }
        options={{
          fontSize: settings.editorFontSize,
          fontFamily: `${settings.editorFontFamily}, 'Fira Code', monospace`,
          fontLigatures: true,
          lineNumbers: settings.showLineNumbers ? 'on' : 'off',
          minimap: { enabled: settings.editorMinimap },
          wordWrap: settings.editorWordWrap ? 'on' : 'off',
          tabSize: settings.editorTabSize,
          insertSpaces: true,
          scrollBeyondLastLine: false,
          smoothScrolling: true,
          cursorSmoothCaretAnimation: 'on',
          renderLineHighlight: 'line',
          bracketPairColorization: { enabled: true },
          autoIndent: 'full',
          formatOnPaste: true,
          formatOnType: true,
          padding: { top: 12, bottom: 12 },
          scrollbar: {
            verticalScrollbarSize: 6,
            horizontalScrollbarSize: 6,
          },
          overviewRulerBorder: false,
          hideCursorInOverviewRuler: true,
        }}
      />
    </div>
  )
}
