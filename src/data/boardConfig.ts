import type { BoardSpec } from '../types'

/**
 * Board config system — data-driven per-board-family Arduino CLI options.
 *
 * The options below are derived from the board spec (family, chip, flashMB,
 * ramKB, category, tags, description) and from the menu options of the two
 * cores this app targets:
 *   - esp8266:esp8266 (ESP8266 Community Core)
 *   - esp32:esp32   (Espressif Arduino-ESP32 Core)
 *
 * SAFETY RULE — never generate an FQBN suffix that may be invalid:
 * - An option only gets an `fqbnKey` (the `:key=value` menu key) when we are
 *   confident that menu key and that exact value exist in the matching core.
 * - Anything we are unsure of is marked `verified: false` with an
 *   `UNVERIFIED` comment, has `fqbnKey: null`, and is therefore shown in the
 *   UI as display-only and NEVER emitted by `buildFqbnWithConfig`.
 * - Board-specific gating (PSRAM, USB CDC, partition scheme, per-board flash
 *   size values) is enforced by `validateBoardConfig` / `getCompatibleConfig`;
 *   `buildFqbnWithConfig` additionally validates every value against the
 *   core allowlist and silently drops anything not on it.
 *
 * Menu keys verified against real boards.txt files (esp8266 core 3.1.2,
 * esp32 core 4.0.0 — checked with `arduino-cli board details`):
 * - ESP8266: flash size is `eesz` (no `1M0`), upload speed is `baud`,
 *   debug is `dbg`, and there is NO CpuFreq menu (fixed by crystal).
 *   There are also NO FlashFreq / FlashMode menus in the ESP8266 core —
 *   flash frequency/mode are fixed board properties, so those options
 *   are display-only for ESP8266 and never emitted into an FQBN.
 * - ESP32: CPU frequency key is `CPUFreq` (not `CpuFreq`); FlashMode is
 *   dio/qio only; H2 has no CPUFreq menu; S3 USBMode=default/hwcdc.
 * Deliberately EXCLUDED (UNVERIFIED for these cores / vary per board, so
 * never offered here until verified against boards.txt):
 * - ESP8266: ResetMethod, LwIPVariant, VTables, Exceptions, EraseFlash,
 *   IwIP / SSL options, FlashFreq / FlashMode (no such menus in the
 *   ESP8266 core — fixed board properties), `eesz` values for 16 MB
 *   boards other than the generic 1 MB / 4 MB sets below (e.g. D1 Mini
 *   Pro 16 MB splits).
 * - ESP32: EraseFlash, JTAGAdapter, LoopCore, Events, ArduinoRunsOn,
 *   PSRAM speed/mode sub-menus, `USBMode` for chips other than S3,
 *   `PartitionScheme` 16 MB variants (none exist in core 4.0.0),
 *   `FlashSize=32M`, `UploadSpeed=1500000`.
 * - arduino:esp32 core (Arduino Nano ESP32, fqbn `arduino:esp32:nano_nora`):
 *   its menus differ from esp32:esp32, so ALL options are unsupported here
 *   (supported: false) until that core's menus are verified.
 *
 * Arduino CLI FQBN suffix format (single colon, comma-separated):
 *   vendor:arch:board:FlashSize=4M,PartitionScheme=default,CDCOnBoot=default
 */

// ── Types ──────────────────────────────────────────────────────────────────

export type BoardConfigOptions = Record<string, string>

export interface ConfigOptionValue {
  /** Exact value used in the FQBN suffix (or stored for display-only options). */
  value: string
  /** Human-readable label shown in the UI. */
  label: string
}

export interface ConfigOption {
  /** Stable internal key, used in BoardConfigOptions (e.g. 'flashSize'). */
  key: string
  /** Human-readable label shown in the UI. */
  label: string
  /** Short hint shown under the control. */
  hint?: string
  /** Allowed values for this board. */
  values: ConfigOptionValue[]
  /** Default value for this board. */
  default: string
  /** Whether this board supports the option at all. */
  supported: boolean
  /**
   * Arduino CLI menu key used in the `:key=value` suffix, or null when the
   * option is display-only / UNVERIFIED and must never reach an FQBN.
   */
  fqbnKey: string | null
  /** False for UNVERIFIED options (display-only, fqbnKey is null). */
  verified: boolean
}

export interface BoardConfigValidationResult {
  valid: boolean
  error?: string
}

// ── Stable FQBN emission order (by menu key) ────────────────────────────────

/** Order in which verified `:key=value` pairs are emitted in an FQBN suffix. */
export const FQBN_OPTION_ORDER: string[] = [
  'eesz',
  'FlashSize',
  'FlashFreq',
  'FlashMode',
  'CPUFreq',
  'baud',
  'UploadSpeed',
  'PartitionScheme',
  'PSRAM',
  'CDCOnBoot',
  'USBMode',
  'dbg',
  'DebugLevel',
]

// ── Board-spec derivations ─────────────────────────────────────────────────

/** Chips with native USB, where USB CDC options apply (S2/S3/C3/C6/H2). */
const NATIVE_USB_CHIPS = new Set(['ESP32-S2', 'ESP32-S3', 'ESP32-C3', 'ESP32-C6', 'ESP32-H2'])

/**
 * Does this board have PSRAM? The catalog has no dedicated psramMB field, so
 * this is derived from the spec conservatively: the `psram` tag, a PSRAM
 * mention in the description, or ramKB well above on-chip SRAM (> 1 MB).
 * Currently matches exactly ESP32-WROVER (4 MB PSRAM) and Adafruit Feather
 * ESP32-S3 (2 MB PSRAM). Boards whose PSRAM is unconfirmed (e.g. S3 DevKit,
 * S3 Super Mini) are deliberately NOT matched — do not offer PSRAM there.
 */
export function hasPsram(board: BoardSpec): boolean {
  if ((board.tags || []).includes('psram')) return true
  if (/psram/i.test(board.description || '')) return true
  if (board.ramKB > 1024) return true
  return false
}

export function hasNativeUsb(board: BoardSpec): boolean {
  return NATIVE_USB_CHIPS.has(board.chip)
}

/** True only for boards whose FQBN uses the esp8266 / esp32 Arduino cores. */
function isKnownArduinoCore(board: BoardSpec): boolean {
  return board.fqbn.startsWith('esp8266:esp8266:') || board.fqbn.startsWith('esp32:esp32:')
}

/** CPU frequency menu values for the esp32 core, by chip. */
function esp32CpuFreqValues(chip: string): { values: string[]; verified: boolean } {
  switch (chip) {
    case 'ESP32':
    case 'ESP32-S2':
    case 'ESP32-S3':
      return { values: ['240', '160', '80'], verified: true }
    case 'ESP32-C3':
      return { values: ['160', '80'], verified: true }
    case 'ESP32-C6':
      // Verified against esp32 core 4.0.0 boards.txt: 160/120/80/40/20/10.
      return { values: ['160', '120', '80'], verified: true }
    case 'ESP32-H2':
      // Verified: esp32h2 has NO CPUFreq menu in core 4.0.0 boards.txt.
      return { values: [], verified: false }
    // UNVERIFIED: ESP32-P4 CPU menu values are not yet confirmed against
    // esp32 core boards.txt (spec lists 400 MHz only). Display-only.
    case 'ESP32-P4':
      return { values: ['400'], verified: false }
    default:
      return { values: [], verified: false }
  }
}

function v(value: string, label?: string): ConfigOptionValue {
  return { value, label: label ?? value }
}

function mhz(value: string): ConfigOptionValue {
  return { value, label: `${value} MHz` }
}

// ── Per-board option list ──────────────────────────────────────────────────

/**
 * Full canonical option list for a board. Every option is always present;
 * `supported` says whether this board offers it. The panel renders only
 * supported options; `validateBoardConfig` rejects unsupported ones.
 * Returns [] when no board is given.
 */
export function getConfigOptionsForBoard(board: BoardSpec | null | undefined): ConfigOption[] {
  if (!board) return []

  // arduino:esp32 core (e.g. Arduino Nano ESP32): its menus differ from
  // esp32:esp32 and are UNVERIFIED, so nothing is offered as FQBN config.
  const knownCore = isKnownArduinoCore(board)
  const is8266 = board.family === 'ESP8266'
  const is32 = board.family === 'ESP32'

  // ── Flash size ──
  // ESP8266: menu values encode the filesystem split and differ per board,
  // so they are allowlisted per board below — never a bare "${flashMB}M".
  //   4 MB boards (NodeMCU, D1 Mini, HUZZAH, Witty, Thing): 4M / 4M1M /
  //   4M2M / 4M3M (FS size after the flash size).
  //   1 MB boards (Generic, ESP-01): 1M0 / 1M64 / … / 1M512.
  //   16 MB D1 Mini Pro: splits UNVERIFIED → display-only (fqbnKey null).
  // ESP32: menu values are plain sizes (2M/4M/8M/16M), capped at the
  // board's physical flash.
  let flashSize: ConfigOption
  if (is8266) {
    const fourMbBoards = new Set([
      'esp8266-nodemcuv2',
      'esp8266-d1mini',
      'esp8266-huzzah',
      'esp8266-witty',
      'esp8266-sparkfun-blynk',
    ])
    const oneMbBoards = new Set(['esp8266-generic', 'esp8266-esp01'])
    if (fourMbBoards.has(board.id)) {
      flashSize = {
        key: 'flashSize', label: 'Flash size', hint: 'Flash size (FS = filesystem split).',
        values: [v('4M', '4 MB (no FS)'), v('4M1M', '4 MB (FS: 1 MB)'), v('4M2M', '4 MB (FS: 2 MB)'), v('4M3M', '4 MB (FS: 3 MB)')],
        // ESP8266 core menu key is `eesz`, not `FlashSize` (boards.txt).
        default: '4M', supported: knownCore, fqbnKey: knownCore ? 'eesz' : null, verified: knownCore,
      }
    } else if (oneMbBoards.has(board.id)) {
      flashSize = {
        key: 'flashSize', label: 'Flash size', hint: 'Flash size (FS = filesystem split).',
        // Verified against esp8266 core 3.1.2 boards.txt: 1M0 does NOT
        // exist; the no-FS value is plain `1M`.
        values: ['1M', '1M64', '1M128', '1M144', '1M192', '1M256', '1M512'].map((s) =>
          v(s, s === '1M' ? '1 MB (no FS)' : `1 MB (FS: ${s.slice(2)} KB)`),
        ),
        default: '1M64', supported: knownCore, fqbnKey: knownCore ? 'eesz' : null, verified: knownCore,
      }
    } else {
      // UNVERIFIED: flash-size splits for this ESP8266 board are not
      // confirmed — display-only until verified against boards.txt.
      flashSize = {
        key: 'flashSize', label: 'Flash size',
        hint: 'Flash-size splits for this board are not yet verified — shown for reference only, not applied to the FQBN.',
        values: [v(`${board.flashMB}M`, `${board.flashMB} MB`)],
        default: `${board.flashMB}M`, supported: knownCore, fqbnKey: null, verified: false,
      }
    }
  } else if (is32) {
    const sizes = [2, 4, 8, 16].filter((mb) => mb <= board.flashMB)
    flashSize = {
      key: 'flashSize', label: 'Flash size', hint: 'Physical flash size of the board.',
      values: sizes.map((mb) => v(`${mb}M`, `${mb} MB`)),
      default: `${board.flashMB}M`, supported: knownCore, fqbnKey: knownCore ? 'FlashSize' : null, verified: knownCore,
    }
  } else {
    flashSize = {
      key: 'flashSize', label: 'Flash size', values: [], default: '',
      supported: false, fqbnKey: null, verified: false,
    }
  }

  // ── Flash frequency / mode ──
  // ESP8266 core 3.1.2 has NO FlashFreq / FlashMode menus (verified with
  // `arduino-cli board details` — it rejects FQBNs containing them, which
  // broke every ESP8266 compile from the Studio). Flash frequency/mode
  // are fixed board properties on ESP8266, so these options are
  // display-only here and never reach an FQBN.
  const flashFreq: ConfigOption = is8266
    ? {
        key: 'flashFreq', label: 'Flash frequency',
        hint: 'ESP8266 flash frequency is fixed by the board — no menu option in the Arduino core, shown for reference only.',
        values: [mhz('40'), mhz('80')], default: '40',
        supported: false, fqbnKey: null, verified: false,
      }
    : {
        key: 'flashFreq', label: 'Flash frequency',
        values: [mhz('80'), mhz('40')], default: '80',
        supported: knownCore, fqbnKey: knownCore ? 'FlashFreq' : null, verified: knownCore,
      }

  const flashMode: ConfigOption = is8266
    ? {
        key: 'flashMode', label: 'Flash mode',
        hint: 'ESP8266 flash mode is fixed by the board — no menu option in the Arduino core, shown for reference only.',
        values: [v('dio', 'DIO'), v('dout', 'DOUT'), v('qio', 'QIO'), v('qout', 'QOUT')],
        default: 'dio', supported: false, fqbnKey: null, verified: false,
      }
    : {
        key: 'flashMode', label: 'Flash mode',
        // Verified against esp32 core 4.0.0 boards.txt: classic ESP32
        // only offers dio/qio (no qout/dout).
        values: [v('qio', 'QIO'), v('dio', 'DIO')],
        default: board.chip === 'ESP32' ? 'qio' : 'dio',
        supported: knownCore, fqbnKey: knownCore ? 'FlashMode' : null, verified: knownCore,
      }

  // ── CPU frequency ──
  let cpuFreq: ConfigOption
  if (is8266) {
    // Verified: ESP8266 core 3.1.2 boards.txt has NO CpuFreq menu for
    // generic/nodemcuv2 (CPU freq is fixed by the crystal). Display-only.
    cpuFreq = {
      key: 'cpuFreq', label: 'CPU frequency',
      hint: 'ESP8266 CPU frequency is fixed by the crystal — no menu option in the Arduino core, shown for reference only.',
      values: [mhz('80'), mhz('160')], default: '80',
      supported: false, fqbnKey: null, verified: false,
    }
  } else if (is32) {
    const { values, verified } = esp32CpuFreqValues(board.chip)
    const maxCpu = values.length > 0 ? String(Math.max(...values.map(Number))) : ''
    cpuFreq = {
      key: 'cpuFreq', label: 'CPU frequency',
      hint: verified ? undefined : 'CPU frequency values for this chip are not yet verified — shown for reference only, not applied to the FQBN.',
      values: values.map(mhz), default: maxCpu,
      supported: knownCore && values.length > 0,
      // Verified against esp32 core 4.0.0 boards.txt: the menu key is
      // `CPUFreq` (capital CPU), not `CpuFreq`.
      fqbnKey: knownCore && verified ? 'CPUFreq' : null, verified: knownCore && verified,
    }
  } else {
    cpuFreq = {
      key: 'cpuFreq', label: 'CPU frequency', values: [], default: '',
      supported: false, fqbnKey: null, verified: false,
    }
  }

  // ── Upload speed ──
  // ESP8266 core menu key is `baud`, not `UploadSpeed` (boards.txt).
  const uploadSpeed: ConfigOption = {
    key: 'uploadSpeed', label: 'Upload speed',
    values: ['115200', '230400', '460800', '921600'].map((s) => v(s, `${s} baud`)),
    // ESP8266 Arduino default is 115200; ESP32 Arduino default is 921600.
    default: is8266 ? '115200' : '921600',
    supported: knownCore, fqbnKey: knownCore ? (is8266 ? 'baud' : 'UploadSpeed') : null, verified: knownCore,
  }

  // ── Partition scheme (ESP32 only) ──
  // Verified against esp32 core 4.0.0 boards.txt: there are NO
  // `default_16MB` / `large_spiffs_16MB` partition values (16 MB boards
  // use values like app3M_fat9M_16MB). Do not offer them.
  const partitionValues: ConfigOptionValue[] = [
    v('default', 'Default'),
    v('no_ota', 'No OTA (single app)'),
    v('minimal', 'Minimal'),
    v('huge_app', 'Huge APP (no OTA, no SPIFFS)'),
    v('large_spiffs', 'Large SPIFFS'),
  ]
  const partitionScheme: ConfigOption = {
    key: 'partitionScheme', label: 'Partition scheme',
    hint: 'How flash is split between app, OTA slots and filesystem.',
    values: partitionValues, default: 'default',
    supported: is32 && knownCore, fqbnKey: is32 && knownCore ? 'PartitionScheme' : null,
    verified: is32 && knownCore,
  }

  // ── PSRAM (only boards whose spec indicates PSRAM) ──
  const psramSupported = is32 && knownCore && hasPsram(board)
  const psram: ConfigOption = {
    key: 'psram', label: 'PSRAM',
    hint: 'External PSRAM — only shown for boards that have it (e.g. WROVER 4 MB, Feather S3 2 MB).',
    values: [v('disabled', 'Disabled'), v('enabled', 'Enabled')],
    // WROVER's raison d'être is its PSRAM; other PSRAM boards default off.
    default: board.id === 'esp32-wrover' ? 'enabled' : 'disabled',
    supported: psramSupported, fqbnKey: psramSupported ? 'PSRAM' : null,
    verified: psramSupported,
  }

  // ── USB CDC on boot (native-USB ESP32 chips only: S2/S3/C3/C6/H2) ──
  const cdcSupported = is32 && knownCore && hasNativeUsb(board)
  const cdcOnBoot: ConfigOption = {
    key: 'cdcOnBoot', label: 'USB CDC on boot',
    hint: 'Enable the USB serial (CDC) port at boot on native-USB chips.',
    values: [v('default', 'Default'), v('cdc', 'Enabled')],
    default: 'default',
    supported: cdcSupported, fqbnKey: cdcSupported ? 'CDCOnBoot' : null,
    verified: cdcSupported,
  }

  // ── USB mode ──
  // Verified against esp32 core 4.0.0 boards.txt for ESP32-S3:
  // USBMode=default (USB-OTG TinyUSB) / hwcdc (Hardware CDC and JTAG).
  const usbModeSupported = is32 && knownCore && board.chip === 'ESP32-S3'
  const usbMode: ConfigOption = {
    key: 'usbMode', label: 'USB mode',
    values: [v('default', 'USB-OTG (TinyUSB)'), v('hwcdc', 'Hardware CDC and JTAG')],
    default: 'default',
    supported: usbModeSupported, fqbnKey: usbModeSupported ? 'USBMode' : null, verified: usbModeSupported,
  }

  // ── Debug options ──
  // ESP8266 core: `dbg` menu (Disabled / Serial / Serial1) — key is `dbg`,
  // not `Debug` (boards.txt).
  const debug8266: ConfigOption = {
    key: 'debug', label: 'Debug output',
    hint: 'Where ESP8266 core debug messages go.',
    values: [v('Disabled', 'Disabled'), v('Serial', 'Serial'), v('Serial1', 'Serial1')],
    default: 'Disabled',
    supported: is8266 && knownCore, fqbnKey: is8266 && knownCore ? 'dbg' : null,
    verified: is8266 && knownCore,
  }
  // ESP32 core: DebugLevel menu (none / error / warn / info / debug / verbose).
  const debugLevel32: ConfigOption = {
    key: 'debugLevel', label: 'Core debug level',
    hint: 'Verbosity of ESP32 core debug messages.',
    values: ['none', 'error', 'warn', 'info', 'debug', 'verbose'].map((s) =>
      v(s, s === 'none' ? 'None' : s[0].toUpperCase() + s.slice(1)),
    ),
    default: 'none',
    supported: is32 && knownCore, fqbnKey: is32 && knownCore ? 'DebugLevel' : null,
    verified: is32 && knownCore,
  }

  // Canonical order: shared options first, then family-specific ones.
  // For ESP8266 the debug option is `debug`; for ESP32 it is `debugLevel`
  // — the other one is present but unsupported, so switching families
  // cleanly drops it via getCompatibleConfig.
  return [
    flashSize,
    flashFreq,
    flashMode,
    cpuFreq,
    uploadSpeed,
    partitionScheme,
    psram,
    cdcOnBoot,
    usbMode,
    debug8266,
    debugLevel32,
  ]
}

/** Sensible defaults for a board: every supported option's default value. */
export function getDefaultConfig(board: BoardSpec | null | undefined): BoardConfigOptions {
  const config: BoardConfigOptions = {}
  for (const opt of getConfigOptionsForBoard(board)) {
    if (opt.supported && opt.default) config[opt.key] = opt.default
  }
  return config
}

// ── FQBN building / validation ─────────────────────────────────────────────

/**
 * Core-level allowlist used by buildFqbnWithConfig, which has no board.
 * It is the union of the verified values for the core; board-specific
 * gating (PSRAM, per-board flash sizes, USB CDC) is the job of
 * validateBoardConfig — callers should validate against the board first.
 */
const CORE_ALLOWLIST: Record<string, Record<string, string[]>> = {
  // Verified against esp8266 core 3.1.2 boards.txt: flash size is `eesz`
  // (no 1M0), upload speed is `baud`, debug is `dbg`, no CpuFreq menu,
  // no FlashFreq / FlashMode menus (fixed board properties).
  'esp8266:esp8266': {
    eesz: ['4M', '4M1M', '4M2M', '4M3M', '1M', '1M64', '1M128', '1M144', '1M192', '1M256', '1M512'],
    baud: ['115200', '230400', '460800', '921600'],
    dbg: ['Disabled', 'Serial', 'Serial1'],
  },
  // Verified against esp32 core 4.0.0 boards.txt: CPU key is `CPUFreq`,
  // FlashMode is dio/qio only, no default_16MB/large_spiffs_16MB.
  'esp32:esp32': {
    FlashSize: ['2M', '4M', '8M', '16M'],
    FlashFreq: ['40', '80'],
    FlashMode: ['qio', 'dio'],
    CPUFreq: ['240', '160', '120', '80', '40', '26', '20', '13', '10'],
    UploadSpeed: ['115200', '230400', '460800', '921600'],
    PartitionScheme: ['default', 'no_ota', 'minimal', 'huge_app', 'large_spiffs'],
    PSRAM: ['disabled', 'enabled'],
    CDCOnBoot: ['default', 'cdc'],
    USBMode: ['default', 'hwcdc'],
    DebugLevel: ['none', 'error', 'warn', 'info', 'debug', 'verbose'],
  },
}

/** Map an internal option key to its verified FQBN menu key for a core. */
function fqbnKeyForOptionKey(core: string, optionKey: string): string | null {
  const map: Record<string, Record<string, string>> = {
    'esp8266:esp8266': {
      flashSize: 'eesz',
      uploadSpeed: 'baud', debug: 'dbg',
      // NOTE: cpuFreq, flashFreq and flashMode are deliberately absent —
      // no such menus in the ESP8266 core, never emitted.
    },
    'esp32:esp32': {
      flashSize: 'FlashSize', flashFreq: 'FlashFreq', flashMode: 'FlashMode',
      cpuFreq: 'CPUFreq', uploadSpeed: 'UploadSpeed', partitionScheme: 'PartitionScheme',
      psram: 'PSRAM', cdcOnBoot: 'CDCOnBoot', usbMode: 'USBMode', debugLevel: 'DebugLevel',
    },
  }
  return map[core]?.[optionKey] ?? null
}

/**
 * Append verified `:key=value` suffixes (comma-separated, stable order) to
 * a base FQBN. Only values on the core allowlist are emitted; unknown
 * options, UNVERIFIED options (fqbnKey null) and out-of-allowlist values are
 * silently dropped — use validateBoardConfig(board, config) to reject them
 * loudly instead. Returns the base FQBN unchanged when the config is empty
 * or when the core is unknown (e.g. arduino:esp32, whose menus are
 * unverified). Any suffix already on the base FQBN is preserved unless the
 * config overrides that key.
 */
export function buildFqbnWithConfig(baseFqbn: string, config: BoardConfigOptions | null | undefined): string {
  if (!baseFqbn || typeof baseFqbn !== 'string') return baseFqbn
  const base = baseFqbn.trim()
  if (!config || Object.keys(config).length === 0) return base

  const parts = base.split(':')
  if (parts.length < 3) return base
  const core = `${parts[0]}:${parts[1]}`
  const allowlist = CORE_ALLOWLIST[core]
  if (!allowlist) return base // unknown / unverified core — never invent suffixes

  const coreBase = parts.slice(0, 3).join(':')
  const merged = new Map<string, string>()

  // Preserve any suffix already present on the base FQBN (validated).
  if (parts.length > 3) {
    for (const pair of parts.slice(3).join(':').split(',')) {
      const [k, val] = pair.split('=')
      if (k && val && allowlist[k]?.includes(val)) merged.set(k, val)
    }
  }

  for (const [optionKey, value] of Object.entries(config)) {
    const fqbnKey = fqbnKeyForOptionKey(core, optionKey)
    if (!fqbnKey) continue // unknown or UNVERIFIED option — never emit
    if (typeof value !== 'string') continue
    if (!allowlist[fqbnKey]?.includes(value)) continue // not on allowlist — drop
    merged.set(fqbnKey, value)
  }

  if (merged.size === 0) return coreBase
  const ordered = [...merged.entries()].sort(
    (a, b) => FQBN_OPTION_ORDER.indexOf(a[0]) - FQBN_OPTION_ORDER.indexOf(b[0]),
  )
  return `${coreBase}:${ordered.map(([k, val]) => `${k}=${val}`).join(',')}`
}

/**
 * Board-aware validation: rejects unknown options, options the board does
 * not support (e.g. PartitionScheme on ESP8266, PSRAM on a board without
 * PSRAM, CDCOnBoot on a classic ESP32, anything on an arduino:esp32 board),
 * and values outside the board's allowlist. Accepts an empty config.
 */
export function validateBoardConfig(
  board: BoardSpec | null | undefined,
  config: BoardConfigOptions | null | undefined,
): BoardConfigValidationResult {
  if (!board) return { valid: false, error: 'No board selected.' }
  if (!config || Object.keys(config).length === 0) return { valid: true }

  const byKey = new Map(getConfigOptionsForBoard(board).map((o) => [o.key, o]))
  for (const [key, value] of Object.entries(config)) {
    const opt = byKey.get(key)
    if (!opt) {
      return { valid: false, error: `Unknown config option "${key}" for board "${board.name}".` }
    }
    if (!opt.supported) {
      return { valid: false, error: `Option "${opt.label}" is not supported by board "${board.name}".` }
    }
    if (typeof value !== 'string' || !opt.values.some((v) => v.value === value)) {
      const allowed = opt.values.map((v) => v.value).join(', ')
      return {
        valid: false,
        error: `Invalid value "${value}" for option "${opt.label}" on board "${board.name}". Allowed: ${allowed}.`,
      }
    }
  }
  return { valid: true }
}

/**
 * Keep only the config entries that the new board also supports with the
 * same value; drop everything incompatible (e.g. PartitionScheme and PSRAM
 * when switching ESP32 → ESP8266, CDCOnBoot when switching to a classic
 * ESP32, or a flash size the new board does not offer). Returns {} when
 * there is no new board. `oldBoard` is accepted for API symmetry / future
 * diffing and is not needed for the filtering itself.
 */
export function getCompatibleConfig(
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  oldBoard: BoardSpec | null | undefined,
  newBoard: BoardSpec | null | undefined,
  config: BoardConfigOptions | null | undefined,
): BoardConfigOptions {
  if (!newBoard || !config) return {}
  const byKey = new Map(getConfigOptionsForBoard(newBoard).map((o) => [o.key, o]))
  const kept: BoardConfigOptions = {}
  for (const [key, value] of Object.entries(config)) {
    const opt = byKey.get(key)
    if (!opt || !opt.supported) continue
    if (typeof value !== 'string') continue
    if (!opt.values.some((v) => v.value === value)) continue
    kept[key] = value
  }
  return kept
}
