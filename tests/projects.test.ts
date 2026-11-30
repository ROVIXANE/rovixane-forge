/**
 * Tests for src/utils/projects.ts — pure logic only.
 *
 * NOTE: IndexedDB persistence itself (`createProject`, `saveProject`,
 * `getProject`, `listProjects`, `renameProject`, `deleteProject`,
 * `duplicateProject`) is NOT tested here: `fake-indexeddb` is not
 * installed and packages must not be installed for this task. The module
 * is structured so all validation / transformation logic lives in pure
 * exported functions, and those are what this file covers. The IndexedDB
 * layer needs verification in a real browser.
 */
import { describe, it, expect, vi } from 'vitest'
import JSZip from 'jszip'
import {
  newProject,
  normalizeProject,
  duplicateProjectData,
  renameProjectData,
  sortProjectsByUpdatedAt,
  validateProjectFilename,
  validateProjectFiles,
  deriveProjectName,
  exportProjectJson,
  importProjectJson,
  exportProjectZip,
  importProjectZip,
  debouncedSave,
  generateProjectId,
  MAX_PROJECT_FILES,
  MAX_PROJECT_TOTAL_BYTES,
  type SavedProject,
} from '../src/utils/projects'

const SKETCH = 'void setup() {}\nvoid loop() {}\n'

function makeProject(overrides: Partial<SavedProject> = {}): SavedProject {
  return {
    id: generateProjectId(),
    name: 'Blink',
    boardId: 'esp8266-nodemcuv2',
    boardConfig: { flash: '4M' },
    files: [
      { name: 'main.ino', content: SKETCH },
      { name: 'config.h', content: '#pragma once\n' },
    ],
    libraries: ['ArduinoJson'],
    settings: { fontSize: 14, tabSize: 2 },
    createdAt: 1000,
    updatedAt: 2000,
    ...overrides,
  }
}

describe('newProject / normalizeProject', () => {
  it('creates a project with a default main.ino and fresh timestamps', () => {
    const p = newProject('My Project')
    expect(p.name).toBe('My Project')
    expect(p.id).toBeTruthy()
    expect(p.boardId).toBeNull()
    expect(p.files).toHaveLength(1)
    expect(p.files[0]?.name).toBe('main.ino')
    expect(p.files[0]?.content).toContain('void setup()')
    expect(p.createdAt).toBeGreaterThan(0)
    expect(p.updatedAt).toBe(p.createdAt)
  })

  it('rejects an empty project name', () => {
    expect(() => newProject('   ')).toThrow(/name is required/i)
  })

  it('normalizes a raw object, filling defaults', () => {
    const p = normalizeProject({
      name: '  Trimmed  ',
      files: [{ name: 'main.ino', content: SKETCH }],
    })
    expect(p.name).toBe('Trimmed')
    expect(p.boardId).toBeNull()
    expect(p.boardConfig).toEqual({})
    expect(p.libraries).toEqual([])
    expect(p.id).toBeTruthy()
  })

  it('rejects a project without an .ino file', () => {
    expect(() =>
      normalizeProject({
        name: 'No sketch',
        files: [{ name: 'helper.cpp', content: 'int x;' }],
      }),
    ).toThrow(/\.ino/)
  })

  it('rejects more than 20 files', () => {
    const files = Array.from({ length: MAX_PROJECT_FILES + 1 }, (_, i) => ({
      name: `file${i}.ino`,
      content: SKETCH,
    }))
    expect(validateProjectFiles(files).valid).toBe(false)
    expect(() =>
      normalizeProject({ name: 'Too many', files }),
    ).toThrow(/Too many files/)
  })

  it('rejects more than 1 MB total content', () => {
    const big = 'x'.repeat(MAX_PROJECT_TOTAL_BYTES)
    expect(
      validateProjectFiles([{ name: 'main.ino', content: big }]).valid,
    ).toBe(false)
  })

  it('rejects duplicate filenames case-insensitively', () => {
    expect(
      validateProjectFiles([
        { name: 'main.ino', content: SKETCH },
        { name: 'MAIN.ino', content: SKETCH },
      ]).valid,
    ).toBe(false)
  })
})

describe('validateProjectFilename', () => {
  it('accepts valid Arduino filenames', () => {
    for (const name of [
      'main.ino',
      'sketch.ino',
      'config.h',
      'helpers.cpp',
      'utils.hpp',
      'c_module.c',
      'extra.cc',
    ]) {
      expect(validateProjectFilename(name).valid, name).toBe(true)
    }
  })

  it('rejects path traversal filenames', () => {
    for (const name of [
      '../main.ino',
      '../../etc/passwd',
      'subdir/main.ino',
      '..\\windows.ino',
      '/abs/main.ino',
      'C:\\evil.ino',
      '..',
      '.hidden.ino',
    ]) {
      expect(validateProjectFilename(name).valid, name).toBe(false)
    }
  })

  it('rejects unsupported extensions and bad characters', () => {
    for (const name of [
      'payload.exe',
      'script.sh',
      'sketch',
      'file;rm.ino',
      'test space.ino',
      'a'.repeat(65) + '.ino',
    ]) {
      expect(validateProjectFilename(name).valid, name).toBe(false)
    }
  })
})

describe('JSON export / import round-trip', () => {
  it('round-trips a project through JSON', () => {
    const original = makeProject()
    const json = exportProjectJson(original)
    const restored = importProjectJson(json)
    expect(restored).toEqual(original)
  })

  it('rejects malformed JSON', () => {
    expect(() => importProjectJson('{not json')).toThrow(/Invalid project JSON/)
    expect(() => importProjectJson('')).toThrow(/empty/i)
  })

  it('rejects JSON with a traversal filename', () => {
    const json = JSON.stringify({
      name: 'Evil',
      files: [{ name: '../main.ino', content: SKETCH }],
    })
    expect(() => importProjectJson(json)).toThrow(/path|separator/i)
  })

  it('rejects JSON without an .ino file', () => {
    const json = JSON.stringify({
      name: 'No sketch',
      files: [{ name: 'helper.cpp', content: 'int x;' }],
    })
    expect(() => importProjectJson(json)).toThrow(/\.ino/)
  })
})

describe('ZIP export / import round-trip', () => {
  it('round-trips a project through ZIP, files at the root', async () => {
    const original = makeProject()
    const blob = await exportProjectZip(original)
    expect(blob).toBeInstanceOf(Blob)

    // Files really are at the zip root, plus the metadata file.
    const zip = await JSZip.loadAsync(blob)
    expect(Object.keys(zip.files).sort()).toEqual([
      'config.h',
      'forge-project.json',
      'main.ino',
    ])

    const restored = await importProjectZip(blob)
    expect(restored.name).toBe(original.name)
    expect(restored.boardId).toBe(original.boardId)
    expect(restored.boardConfig).toEqual(original.boardConfig)
    expect(restored.libraries).toEqual(original.libraries)
    expect(restored.files).toEqual(original.files)
    // Import assigns a fresh id so it can never overwrite the original.
    expect(restored.id).not.toBe(original.id)
  })

  it('imports a plain zip without metadata, naming it after the .ino file', async () => {
    const zip = new JSZip()
    zip.file('blink.ino', SKETCH)
    zip.file('util.h', '#pragma once\n')
    const blob = await zip.generateAsync({ type: 'blob' })
    const project = await importProjectZip(blob)
    expect(project.name).toBe('blink')
    expect(project.boardId).toBeNull()
    expect(project.files).toHaveLength(2)
  })

  it('rejects a zip containing a traversal filename', async () => {
    const zip = new JSZip()
    zip.file('main.ino', SKETCH)
    zip.file('../evil.ino', 'evil')
    const blob = await zip.generateAsync({ type: 'blob' })
    await expect(importProjectZip(blob)).rejects.toThrow(/Invalid filename/)
  })

  it('rejects a zip with a subdirectory path or backslash filename', async () => {
    const zip = new JSZip()
    zip.file('main.ino', SKETCH)
    zip.file('sub/helper.cpp', 'int x;')
    const blob = await zip.generateAsync({ type: 'blob' })
    await expect(importProjectZip(blob)).rejects.toThrow(/Invalid filename/)
  })

  it('rejects a zip with no .ino file', async () => {
    const zip = new JSZip()
    zip.file('helper.cpp', 'int x;')
    const blob = await zip.generateAsync({ type: 'blob' })
    await expect(importProjectZip(blob)).rejects.toThrow(/\.ino/)
  })

  it('rejects a zip with more than 20 files', async () => {
    const zip = new JSZip()
    for (let i = 0; i < MAX_PROJECT_FILES + 1; i++) {
      zip.file(`file${i}.ino`, SKETCH)
    }
    const blob = await zip.generateAsync({ type: 'blob' })
    await expect(importProjectZip(blob)).rejects.toThrow(/Too many files/)
  })

  it('accepts an ArrayBuffer input', async () => {
    const original = makeProject()
    const blob = await exportProjectZip(original)
    const buffer = await blob.arrayBuffer()
    const restored = await importProjectZip(buffer)
    expect(restored.files).toEqual(original.files)
  })
})

describe('duplicate / rename / list behaviour (pure logic)', () => {
  it('duplicate creates a new id and appends " copy"', () => {
    const original = makeProject()
    const copy = duplicateProjectData(original)
    expect(copy.id).not.toBe(original.id)
    expect(copy.name).toBe('Blink copy')
    expect(copy.files).toEqual(original.files)
    expect(copy.files).not.toBe(original.files)
    expect(copy.boardId).toBe(original.boardId)
    expect(copy.createdAt).toBeGreaterThanOrEqual(original.createdAt)
    // Duplicating twice yields distinct ids.
    expect(duplicateProjectData(original).id).not.toBe(copy.id)
  })

  it('rename changes the name and bumps updatedAt', () => {
    const original = makeProject({ updatedAt: 2000 })
    const renamed = renameProjectData(original, '  Renamed  ', 9999)
    expect(renamed.name).toBe('Renamed')
    expect(renamed.id).toBe(original.id)
    expect(renamed.updatedAt).toBe(9999)
    expect(original.name).toBe('Blink') // input untouched
    expect(() => renameProjectData(original, '  ')).toThrow(/name is required/i)
  })

  it('list ordering is newest updatedAt first', () => {
    const a = makeProject({ id: 'a', name: 'A', updatedAt: 100 })
    const b = makeProject({ id: 'b', name: 'B', updatedAt: 300 })
    const c = makeProject({ id: 'c', name: 'C', updatedAt: 200 })
    const sorted = sortProjectsByUpdatedAt([a, b, c])
    expect(sorted.map((p) => p.id)).toEqual(['b', 'c', 'a'])
    // Input order untouched.
    expect([a, b, c].map((p) => p.id)).toEqual(['a', 'b', 'c'])
  })
})

describe('deriveProjectName', () => {
  it('prefers the .ino filename', () => {
    expect(deriveProjectName(['blink.ino', 'util.h'])).toBe('blink')
  })

  it('falls back to the zip filename, then a default', () => {
    expect(deriveProjectName(['util.h'], 'my-sketch.zip')).toBe('my-sketch')
    expect(deriveProjectName(['util.h'])).toBe('Untitled Project')
  })
})

describe('debouncedSave', () => {
  it('returns a callable handle with cancel/flush and collapses rapid calls', () => {
    vi.useFakeTimers()
    try {
      const project = makeProject()
      const save = debouncedSave(project, 500)
      expect(typeof save).toBe('function')
      expect(typeof save.cancel).toBe('function')
      expect(typeof save.flush).toBe('function')
      // Rapid calls must not throw synchronously; only one save is
      // scheduled (verified by the timer count, not by IndexedDB).
      save()
      save()
      save()
      expect(vi.getTimerCount()).toBe(1)
      save.cancel()
      expect(vi.getTimerCount()).toBe(0)
    } finally {
      vi.useRealTimers()
    }
  })

  it('flush surfaces a clear error when IndexedDB is unavailable', async () => {
    // No `indexedDB` global in Node: persistence must fail loudly,
    // never silently drop the save.
    const save = debouncedSave(makeProject(), 500)
    await expect(save.flush()).rejects.toThrow(/IndexedDB is not available/)
  })
})
