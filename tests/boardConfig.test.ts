import { describe, it, expect } from 'vitest'
import {
  buildFqbnWithConfig,
  getCompatibleConfig,
  getConfigOptionsForBoard,
  getDefaultConfig,
  hasPsram,
  validateBoardConfig,
} from '../src/data/boardConfig'
import { getBoardById, BOARDS } from '../src/data/boards'

function optionKeys(boardId: string): string[] {
  const board = getBoardById(boardId)!
  return getConfigOptionsForBoard(board)
    .filter((o) => o.supported)
    .map((o) => o.key)
}

describe('boardConfig', () => {
  it('only ESP32 boards get PartitionScheme', () => {
    for (const board of BOARDS) {
      const keys = optionKeys(board.id)
      if (board.family === 'ESP32' && board.fqbn.startsWith('esp32:esp32:')) {
        expect(keys, board.id).toContain('partitionScheme')
      } else {
        expect(keys, board.id).not.toContain('partitionScheme')
      }
    }
    // Spot checks
    expect(optionKeys('esp8266-nodemcuv2')).not.toContain('partitionScheme')
    expect(optionKeys('esp32-devkitc')).toContain('partitionScheme')
    expect(optionKeys('esp32s3-devkit')).toContain('partitionScheme')
  })

  it('only PSRAM boards get PSRAM', () => {
    // Boards whose spec indicates PSRAM: WROVER (4 MB) and Feather S3 (2 MB).
    expect(hasPsram(getBoardById('esp32-wrover')!)).toBe(true)
    expect(hasPsram(getBoardById('esp32s3-feather')!)).toBe(true)
    expect(optionKeys('esp32-wrover')).toContain('psram')
    expect(optionKeys('esp32s3-feather')).toContain('psram')

    // No PSRAM on boards without it — including other S3 boards.
    expect(hasPsram(getBoardById('esp32-devkitc')!)).toBe(false)
    expect(hasPsram(getBoardById('esp32s3-devkit')!)).toBe(false)
    expect(hasPsram(getBoardById('esp8266-nodemcuv2')!)).toBe(false)
    expect(optionKeys('esp32-devkitc')).not.toContain('psram')
    expect(optionKeys('esp32s3-devkit')).not.toContain('psram')
    expect(optionKeys('esp8266-nodemcuv2')).not.toContain('psram')
    expect(optionKeys('esp32c3-devkit')).not.toContain('psram')
  })

  it('only native-USB chips (S2/S3/C3/C6/H2) get USB CDC on boot', () => {
    expect(optionKeys('esp32s2-devkit')).toContain('cdcOnBoot')
    expect(optionKeys('esp32s3-devkit')).toContain('cdcOnBoot')
    expect(optionKeys('esp32c3-devkit')).toContain('cdcOnBoot')
    expect(optionKeys('esp32c6-devkit')).toContain('cdcOnBoot')
    expect(optionKeys('esp32h2-devkit')).toContain('cdcOnBoot')
    expect(optionKeys('esp32-devkitc')).not.toContain('cdcOnBoot')
    expect(optionKeys('esp8266-nodemcuv2')).not.toContain('cdcOnBoot')
  })

  it('ESP8266 boards never emit FlashFreq / FlashMode (no such menus in core 3.1.2)', () => {
    // Regression: the Studio sent eesz=4M,FlashFreq=40,FlashMode=dio,... for
    // NodeMCU V2 and `arduino-cli board details` rejected the FQBN, so the
    // live end-to-end compile failed on the runner (run #7, 2026-12-01).
    // ESP8266 flash frequency/mode are fixed board properties, not menus.
    for (const board of BOARDS) {
      if (board.family !== 'ESP8266') continue
      const fqbnKeys = getConfigOptionsForBoard(board)
        .map((o) => o.fqbnKey)
        .filter((k): k is string => k !== null)
      expect(fqbnKeys, board.id).not.toContain('FlashFreq')
      expect(fqbnKeys, board.id).not.toContain('FlashMode')
      const fqbn = buildFqbnWithConfig(board.fqbn, getDefaultConfig(board))
      expect(fqbn, board.id).not.toContain('FlashFreq')
      expect(fqbn, board.id).not.toContain('FlashMode')
    }
    // Spot check on the board from the failed live test.
    expect(
      buildFqbnWithConfig(
        'esp8266:esp8266:nodemcuv2',
        getDefaultConfig(getBoardById('esp8266-nodemcuv2')!),
      ),
    ).toBe('esp8266:esp8266:nodemcuv2:eesz=4M,baud=115200,dbg=Disabled')
    // A stored config still carrying those keys is rejected loudly.
    expect(
      validateBoardConfig(getBoardById('esp8266-nodemcuv2')!, { flashFreq: '40' }).valid,
    ).toBe(false)
    expect(
      validateBoardConfig(getBoardById('esp8266-nodemcuv2')!, { flashMode: 'dio' }).valid,
    ).toBe(false)
  })

  it('rejects invalid option values and unknown/unsupported options', () => {
    const nodemcu = getBoardById('esp8266-nodemcuv2')!
    expect(validateBoardConfig(nodemcu, { flashFreq: '999' }).valid).toBe(false)
    expect(validateBoardConfig(nodemcu, { flashFreq: '999' }).error).toMatch(/flash/i)
    expect(validateBoardConfig(nodemcu, { partitionScheme: 'default' }).valid).toBe(false)
    expect(validateBoardConfig(nodemcu, { noSuchOption: 'x' }).valid).toBe(false)
    expect(validateBoardConfig(nodemcu, { psram: 'enabled' }).valid).toBe(false)
    // flashFreq/flashMode have no ESP8266 menu (fixed board properties),
    // so even a plausible value is rejected for this board now.
    expect(validateBoardConfig(nodemcu, { flashFreq: '80' }).valid).toBe(false)
    expect(validateBoardConfig(nodemcu, {}).valid).toBe(true)
    expect(validateBoardConfig(null, {}).valid).toBe(false)

    const wrover = getBoardById('esp32-wrover')!
    expect(validateBoardConfig(wrover, { psram: 'enabled' }).valid).toBe(true)
    expect(validateBoardConfig(wrover, { psram: 'maybe' }).valid).toBe(false)
    expect(validateBoardConfig(wrover, { flashSize: '32M' }).valid).toBe(false)
    expect(validateBoardConfig(wrover, { flashSize: '4M' }).valid).toBe(true)

    // arduino:esp32 core (Nano ESP32): no verified options at all.
    const nano = getBoardById('esp32-nano')!
    expect(getConfigOptionsForBoard(nano).filter((o) => o.supported)).toHaveLength(0)
    expect(validateBoardConfig(nano, { flashSize: '16M' }).valid).toBe(false)
  })

  it('generates a stable, valid FQBN suffix from verified options only', () => {
    const fqbn = buildFqbnWithConfig('esp32:esp32:esp32wrover', {
      flashSize: '4M',
      partitionScheme: 'huge_app',
      psram: 'enabled',
      cpuFreq: '240',
    })
    expect(fqbn).toBe(
      'esp32:esp32:esp32wrover:FlashSize=4M,CPUFreq=240,PartitionScheme=huge_app,PSRAM=enabled',
    )

    // ESP8266 suffix, in the same stable order. Real menu keys from
    // esp8266 core 3.1.2 boards.txt: eesz / baud / dbg — no CpuFreq and
    // no FlashFreq / FlashMode menus (fixed board properties), so those
    // options are dropped even when present in the config.
    expect(
      buildFqbnWithConfig('esp8266:esp8266:nodemcuv2', {
        flashSize: '4M1M',
        flashFreq: '80',
        flashMode: 'dio',
        cpuFreq: '160',
        uploadSpeed: '921600',
      }),
    ).toBe('esp8266:esp8266:nodemcuv2:eesz=4M1M,baud=921600')

    // Empty config returns the base FQBN unchanged.
    expect(buildFqbnWithConfig('esp32:esp32:esp32', {})).toBe('esp32:esp32:esp32')
    expect(buildFqbnWithConfig('esp32:esp32:esp32', undefined)).toBe('esp32:esp32:esp32')

    // Unknown core (arduino:esp32) never gets a suffix.
    expect(buildFqbnWithConfig('arduino:esp32:nano_nora', { flashSize: '16M' })).toBe(
      'arduino:esp32:nano_nora',
    )

    // UNVERIFIED / unknown options and out-of-allowlist values are dropped,
    // never emitted. USBMode is verified for S3 (core 4.0.0 boards.txt),
    // so hwcdc IS emitted there.
    expect(
      buildFqbnWithConfig('esp32:esp32:esp32s3', {
        usbMode: 'hwcdc',
        bogusOption: 'x',
        flashSize: '32M',
        cdcOnBoot: 'cdc',
      }),
    ).toBe('esp32:esp32:esp32s3:CDCOnBoot=cdc,USBMode=hwcdc')
  })

  it('preserves compatible config on board switch and drops the rest', () => {
    const s3 = getBoardById('esp32s3-devkit')!
    const nodemcu = getBoardById('esp8266-nodemcuv2')!
    const wrover = getBoardById('esp32-wrover')!
    const devkitc = getBoardById('esp32-devkitc')!

    const s3Config = {
      flashSize: '8M',
      flashFreq: '80',
      cpuFreq: '240',
      partitionScheme: 'large_spiffs',
      cdcOnBoot: 'cdc',
    }

    // S3 -> ESP8266: nothing survives — flashFreq has no ESP8266 menu,
    // partition/CDC are ESP32-only, and the 8M flash size is dropped.
    expect(getCompatibleConfig(s3, nodemcu, s3Config)).toEqual({})

    // S3 -> classic ESP32: partition survives, CDC is dropped (no native USB),
    // and the 8M flash size is dropped (classic board is 4 MB).
    expect(getCompatibleConfig(s3, devkitc, s3Config)).toEqual({
      flashFreq: '80',
      cpuFreq: '240',
      partitionScheme: 'large_spiffs',
    })

    // WROVER -> classic ESP32: PSRAM is dropped, the rest survives.
    expect(
      getCompatibleConfig(wrover, devkitc, {
        flashSize: '4M',
        psram: 'enabled',
        cpuFreq: '240',
      }),
    ).toEqual({ flashSize: '4M', cpuFreq: '240' })

    // No new board -> empty config.
    expect(getCompatibleConfig(s3, null, s3Config)).toEqual({})
  })

  it('has sensible defaults (ESP8266 4MB, ESP32 default partition)', () => {
    // ESP8266 has no CpuFreq menu in the core, so no cpuFreq default —
    // and no FlashFreq/FlashMode menus either (fixed board properties).
    expect(getDefaultConfig(getBoardById('esp8266-nodemcuv2')!)).toMatchObject({
      flashSize: '4M',
      uploadSpeed: '115200',
    })
    expect(getDefaultConfig(getBoardById('esp8266-nodemcuv2')!).cpuFreq).toBeUndefined()
    expect(getDefaultConfig(getBoardById('esp8266-nodemcuv2')!).flashFreq).toBeUndefined()
    expect(getDefaultConfig(getBoardById('esp8266-nodemcuv2')!).flashMode).toBeUndefined()
    expect(getDefaultConfig(getBoardById('esp32-devkitc')!)).toMatchObject({
      flashSize: '4M',
      flashFreq: '80',
      flashMode: 'qio',
      cpuFreq: '240',
      uploadSpeed: '921600',
      partitionScheme: 'default',
    })
    // WROVER defaults to PSRAM enabled; other boards default to disabled.
    expect(getDefaultConfig(getBoardById('esp32-wrover')!).psram).toBe('enabled')
    expect(getDefaultConfig(getBoardById('esp32s3-feather')!).psram).toBe('disabled')
  })
})
