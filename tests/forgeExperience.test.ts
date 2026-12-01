import { describe, it, expect } from 'vitest'
import JSZip from 'jszip'
import { pickPrimaryBin, extractPrimaryBin } from '../src/utils/firmwareDownload'
import { SOUND_FOR_STATE } from '../src/utils/forgeSound'

/** Build a realistic nested artifact: outer GitHub zip → inner firmware zip. */
async function makeArtifactZip(
  innerFiles: Record<string, string>,
  manifest?: unknown,
): Promise<ArrayBuffer> {
  const inner = new JSZip()
  for (const [name, content] of Object.entries(innerFiles)) inner.file(name, content)
  if (manifest !== undefined) inner.file('manifest.json', JSON.stringify(manifest))
  const innerBuf = await inner.generateAsync({ type: 'arraybuffer' })
  const outer = new JSZip()
  outer.file('firmware-test123.zip', innerBuf)
  return outer.generateAsync({ type: 'arraybuffer' })
}

describe('pickPrimaryBin', () => {
  it('prefers the merged flash image over the app binary', () => {
    const manifest = {
      files: [
        { filename: 'main.ino.bin', size: 291360, type: 'app_binary' },
        { filename: 'main.ino.merged.bin', size: 4194304, type: 'merged_image' },
        { filename: 'main.ino.bootloader.bin', size: 25056, type: 'bootloader' },
      ],
    }
    expect(
      pickPrimaryBin(
        ['main.ino.bin', 'main.ino.merged.bin', 'main.ino.bootloader.bin'],
        manifest,
      ),
    ).toBe('main.ino.merged.bin')
  })

  it('picks the app binary when there is no merged image (ESP8266)', () => {
    const manifest = {
      files: [{ filename: 'main.ino.bin', size: 270288, type: 'app_binary' }],
    }
    expect(pickPrimaryBin(['main.ino.bin', 'FLASH_INSTRUCTIONS.md'], manifest)).toBe(
      'main.ino.bin',
    )
  })

  it('falls back to the largest .bin by manifest size', () => {
    const manifest = {
      files: [
        { filename: 'a.bin', size: 100, type: 'other' },
        { filename: 'b.bin', size: 9000, type: 'other' },
      ],
    }
    expect(pickPrimaryBin(['a.bin', 'b.bin'], manifest)).toBe('b.bin')
  })

  it('returns null when the package holds no .bin', () => {
    expect(pickPrimaryBin(['manifest.json', 'FLASH_INSTRUCTIONS.md'])).toBeNull()
  })

  it('without a manifest prefers a merged file by name', () => {
    expect(pickPrimaryBin(['app.bin', 'fw.merged.bin'])).toBe('fw.merged.bin')
  })
})

describe('extractPrimaryBin', () => {
  it('unpacks the nested zip and returns the app binary (ESP8266)', async () => {
    const buf = await makeArtifactZip(
      { 'main.ino.bin': 'ESP8266-BIN-CONTENT', 'FLASH_INSTRUCTIONS.md': '# flash me' },
      { files: [{ filename: 'main.ino.bin', size: 18, type: 'app_binary' }] },
    )
    const { filename, blob } = await extractPrimaryBin(buf)
    expect(filename).toBe('main.ino.bin')
    expect(await blob.text()).toBe('ESP8266-BIN-CONTENT')
  })

  it('prefers the merged image for ESP32 packages', async () => {
    const buf = await makeArtifactZip(
      { 'main.ino.bin': 'APP', 'main.ino.merged.bin': 'MERGED' },
      {
        files: [
          { filename: 'main.ino.bin', size: 3, type: 'app_binary' },
          { filename: 'main.ino.merged.bin', size: 6, type: 'merged_image' },
        ],
      },
    )
    const { filename, blob } = await extractPrimaryBin(buf)
    expect(filename).toBe('main.ino.merged.bin')
    expect(await blob.text()).toBe('MERGED')
  })

  it('rejects when the package has no .bin', async () => {
    const buf = await makeArtifactZip({ 'FLASH_INSTRUCTIONS.md': '# nothing here' })
    await expect(extractPrimaryBin(buf)).rejects.toThrow(/no .bin/i)
  })

  it('rejects a file that is not a zip at all', async () => {
    const buf = new TextEncoder().encode('not a zip').buffer
    await expect(extractPrimaryBin(buf)).rejects.toThrow(/not a valid firmware package/i)
  })
})

describe('SOUND_FOR_STATE', () => {
  it('maps every engine state to its cue', () => {
    expect(SOUND_FOR_STATE['power-activation']).toBe('power-up')
    expect(SOUND_FOR_STATE['source-analysis']).toBe('tick')
    expect(SOUND_FOR_STATE['dependency-resolution']).toBe('tick')
    expect(SOUND_FOR_STATE.compilation).toBe('tick')
    expect(SOUND_FOR_STATE.packaging).toBe('package')
    expect(SOUND_FOR_STATE.success).toBe('success')
    expect(SOUND_FOR_STATE.failure).toBe('failure')
    expect(SOUND_FOR_STATE.idle).toBeNull()
  })
})
