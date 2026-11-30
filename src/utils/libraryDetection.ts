/**
 * Automatic library detection for Rovixane Forge.
 *
 * Scans sketch source files for `#include` directives and works out which
 * Arduino Library Registry libraries the sketch needs, so the build runner
 * can install them without the user having to list every dependency by hand.
 *
 * Rules, in order of precedence for each `#include`d header:
 *   1. Project-local header — a quoted include whose basename matches one of
 *      the supplied source files (e.g. `#include "config.h"`). Ignored: it
 *      is part of the sketch, not a library.
 *   2. Core/system header — shipped with the Arduino core for the target
 *      family (e.g. `Arduino.h`, `Wire.h`, `ESP8266WiFi.h` on ESP8266).
 *      Reported as `coreHeaders`, never proposed for installation.
 *   3. Known third-party header — mapped to its Arduino Library Registry
 *      name in `HEADER_LIBRARY_MAP`. Reported as `detected`.
 *   4. Anything else — reported as `unresolved`. Unknown headers are NEVER
 *      guessed: a wrong install is worse than asking the user.
 *
 * Comment stripping is done with a small state machine (not a regex) so that
 * `//` and `/* ... *\/` inside string/char literals (e.g. `"http://x"`) are
 * not mistaken for comments, and commented-out includes are ignored.
 */

export type LibraryFamily = 'ESP8266' | 'ESP32'

export interface SourceFile {
  name: string
  content: string
}

export interface DetectedLibrary {
  /** Header as written in the `#include`, e.g. `ArduinoJson.h`. */
  header: string
  /** Arduino Library Registry name, e.g. `ArduinoJson`. */
  library: string
  /** Always `'auto'` — distinguishes auto-detected libs from manual ones. */
  source: 'auto'
}

export interface DetectionResult {
  /** Third-party libraries the sketch needs, deduped by header and library. */
  detected: DetectedLibrary[]
  /** Headers provided by the target family's Arduino core. Never installed. */
  coreHeaders: string[]
  /** Headers that are neither core, local, nor in the known mapping. */
  unresolved: string[]
}

/**
 * Headers shipped with the Arduino core for BOTH families (or with the C
 * standard library, which needs no install). Case-sensitive: `Time.h` is the
 * Arduino "Time" library, while lowercase `time.h` is the C stdlib header.
 */
export const COMMON_CORE_HEADERS: ReadonlySet<string> = new Set([
  // Arduino core
  'Arduino.h',
  'Wire.h',
  'SPI.h',
  'EEPROM.h',
  'SoftwareSerial.h',
  'Servo.h',
  'Stepper.h',
  'SD.h',
  'FS.h',
  'LittleFS.h',
  'SPIFFS.h',
  'HardwareSerial.h',
  'Print.h',
  'Printable.h',
  'Stream.h',
  'WString.h',
  'Client.h',
  'Server.h',
  'IPAddress.h',
  'Udp.h',
  'pgmspace.h',
  'avr/pgmspace.h',
  // Networking / HTTP / OTA bundled with both ESP cores
  'WiFi.h',
  'WiFiClient.h',
  'WiFiClientSecure.h',
  'WiFiServer.h',
  'WiFiUdp.h',
  'WiFiMulti.h',
  'HTTPClient.h',
  'WebServer.h',
  'DNSServer.h',
  'ArduinoOTA.h',
  'Update.h',
  // Misc bundled utilities
  'Ticker.h',
  // C standard library — no install needed
  'stdio.h',
  'stdlib.h',
  'string.h',
  'stdint.h',
  'stdbool.h',
  'stddef.h',
  'stdarg.h',
  'ctype.h',
  'time.h',
  'math.h',
  'limits.h',
  'errno.h',
  'assert.h',
  'inttypes.h',
])

/** Headers shipped only with the ESP8266 Arduino core. */
export const ESP8266_CORE_HEADERS: ReadonlySet<string> = new Set([
  'ESP8266WiFi.h',
  'ESP8266WiFiMulti.h',
  'ESP8266WiFiSTA.h',
  'ESP8266WiFiAP.h',
  'ESP8266WiFiGeneric.h',
  'ESP8266WebServer.h',
  'ESP8266HTTPClient.h',
  'ESP8266HTTPUpdate.h',
  'ESP8266HTTPUpdateServer.h',
  'ESP8266mDNS.h',
  'ESP8266Ping.h',
  'ESP8266TrueRandom.h',
  'WiFiClientSecureBearSSL.h',
  'BearSSLHelpers.h',
  'CertStoreBearSSL.h',
  'Schedule.h',
  'SDFS.h',
  'PolledTimeout.h',
  'TypeConversion.h',
  'coredecls.h',
  'StackThunk.h',
  'user_interface.h',
  'c_types.h',
])

/** Headers shipped only with the ESP32 Arduino core. */
export const ESP32_CORE_HEADERS: ReadonlySet<string> = new Set([
  'ESP.h',
  'esp_wifi.h',
  'esp_system.h',
  'esp_event.h',
  'esp_log.h',
  'esp_sleep.h',
  'esp_task_wdt.h',
  'esp_err.h',
  'esp_timer.h',
  'esp_adc_cal.h',
  'esp_partition.h',
  'esp_ota_ops.h',
  'esp32-hal.h',
  'esp32-hal-gpio.h',
  'nvs_flash.h',
  'nvs.h',
  'BluetoothSerial.h',
  'BLEDevice.h',
  'BLEServer.h',
  'BLEClient.h',
  'BLEUtils.h',
  'BLE2902.h',
  'BLEAdvertising.h',
  'BLEService.h',
  'BLECharacteristic.h',
  'BLEDescriptor.h',
  'ESPmDNS.h',
  'HTTPUpdate.h',
  'Preferences.h',
  'WiFiGeneric.h',
  'esp_camera.h',
])

/**
 * ESP-IDF style include prefixes that are part of the ESP32 core
 * (e.g. `driver/gpio.h`, `freertos/FreeRTOS.h`, `soc/gpio_reg.h`).
 * Only applied when `family` is `'ESP32'`.
 */
const ESP32_CORE_INCLUDE_PREFIXES = ['esp_', 'driver/', 'freertos/', 'soc/', 'hal/']

/**
 * Header -> Arduino Library Registry name.
 *
 * ONLY headers we are confident about are listed here. If a header is not
 * in this map (and is not core/local), it is reported as `unresolved` —
 * never guessed. `Servo.h` is deliberately absent: it is a core header.
 */
export const HEADER_LIBRARY_MAP: Readonly<Record<string, string>> = {
  'PubSubClient.h': 'PubSubClient',
  'ArduinoJson.h': 'ArduinoJson',
  'Adafruit_Sensor.h': 'Adafruit Unified Sensor',
  'DHT.h': 'DHT sensor library',
  'DHT_U.h': 'DHT sensor library',
  'Adafruit_GFX.h': 'Adafruit GFX Library',
  'Adafruit_SSD1306.h': 'Adafruit SSD1306',
  'Adafruit_SH110X.h': 'Adafruit SH110X',
  'Adafruit_NeoPixel.h': 'Adafruit NeoPixel',
  'Adafruit_BME280.h': 'Adafruit BME280 Library',
  'Adafruit_BMP280.h': 'Adafruit BMP280 Library',
  'OneWire.h': 'OneWire',
  'DallasTemperature.h': 'DallasTemperature',
  'FastLED.h': 'FastLED',
  'BlynkSimpleEsp8266.h': 'Blynk',
  'BlynkSimpleEsp32.h': 'Blynk',
  'ESPAsyncWebServer.h': 'ESPAsyncWebServer',
  'AsyncTCP.h': 'AsyncTCP',
  'ESPAsyncTCP.h': 'ESPAsyncTCP',
  'NTPClient.h': 'NTPClient',
  'TimeLib.h': 'Time',
  'Time.h': 'Time',
  'LiquidCrystal_I2C.h': 'LiquidCrystal I2C',
  'MFRC522.h': 'MFRC522',
  'IRremote.h': 'IRremote',
  'TinyGPS++.h': 'TinyGPSPlus',
  'TinyGPSPlus.h': 'TinyGPSPlus',
  'WiFiManager.h': 'WiFiManager',
  'AsyncMqttClient.h': 'AsyncMqttClient',
  'RTClib.h': 'RTClib',
  'U8g2lib.h': 'U8g2',
  'TFT_eSPI.h': 'TFT_eSPI',
  'ESP32Servo.h': 'ESP32Servo',
  'WebSocketsServer.h': 'WebSockets',
  'WebSocketsClient.h': 'WebSockets',
  'WebSockets.h': 'WebSockets',
}

/**
 * True when `header` is provided by the Arduino core for the given family
 * (and therefore must never be proposed for installation).
 */
export function isCoreHeader(header: string, family: LibraryFamily): boolean {
  if (COMMON_CORE_HEADERS.has(header)) return true
  if (family === 'ESP8266') return ESP8266_CORE_HEADERS.has(header)
  if (ESP32_CORE_HEADERS.has(header)) return true
  return ESP32_CORE_INCLUDE_PREFIXES.some((prefix) => header.startsWith(prefix))
}

/**
 * Removes `//` line comments and `/* ... *\/` block comments from C/C++
 * source, leaving string literals, char literals and newlines intact so
 * that `#include`s inside strings are not parsed and line structure is kept.
 */
export function stripComments(source: string): string {
  let out = ''
  let i = 0
  const n = source.length

  while (i < n) {
    const ch = source[i]
    const next = source[i + 1]

    // String literal: copy verbatim, honouring backslash escapes, so
    // `//` / `/*` inside strings are not mistaken for comments.
    // `#include`s inside strings are excluded by extractIncludes, which
    // only matches lines that start with a directive — blanking string
    // contents here would also blank `#include "header.h"` directives.
    if (ch === '"' || ch === "'") {
      const quote = ch
      out += ch
      i++
      while (i < n) {
        out += source[i]
        if (source[i] === '\\' && i + 1 < n) {
          out += source[i + 1]
          i += 2
          continue
        }
        if (source[i] === quote) {
          i++
          break
        }
        i++
      }
      continue
    }

    // Line comment: skip to (but not past) the newline.
    if (ch === '/' && next === '/') {
      i += 2
      while (i < n && source[i] !== '\n') i++
      continue
    }

    // Block comment: skip through `*/`, preserving newlines inside it.
    if (ch === '/' && next === '*') {
      i += 2
      while (i < n && !(source[i] === '*' && source[i + 1] === '/')) {
        if (source[i] === '\n') out += '\n'
        i++
      }
      i += 2 // skip `*/`
      continue
    }

    out += ch
    i++
  }

  return out
}

const INCLUDE_LINE_REGEX = /^\s*#\s*include\s*[<"]([^>"]+)[>"]/

/**
 * Extracts every `#include`d header from one (already comment-stripped)
 * source. Only lines that start with a directive are matched, so an
 * `#include` inside a string literal (e.g. a URL in code) is ignored.
 */
export function extractIncludes(source: string): string[] {
  const headers: string[] = []
  for (const line of source.split('\n')) {
    const match = INCLUDE_LINE_REGEX.exec(line)
    if (match) headers.push(match[1].trim())
  }
  return headers
}

/**
 * Detects the libraries a sketch needs from its `#include` directives.
 * Dedupes by header and by library (two headers mapping to the same library,
 * e.g. `DHT.h` + `DHT_U.h`, yield a single entry — the alphabetically first
 * header wins). Results are sorted for stable, merge-friendly output.
 */
export function detectLibraries(files: SourceFile[], family: LibraryFamily): DetectionResult {
  const localNames = new Set(files.map((f) => f.name.trim().split('/').pop() ?? ''))

  const seenHeaders = new Set<string>()
  const detectedByLibrary = new Map<string, DetectedLibrary>()
  const coreHeaders = new Set<string>()
  const unresolved = new Set<string>()

  for (const file of files) {
    if (typeof file?.content !== 'string') continue
    for (const header of extractIncludes(stripComments(file.content))) {
      if (!header || seenHeaders.has(header)) continue
      seenHeaders.add(header)

      // Project-local header (e.g. #include "config.h" where config.h is a
      // supplied file): part of the sketch, not a library.
      const basename = header.split('/').pop() ?? header
      if (localNames.has(basename)) continue

      if (isCoreHeader(header, family)) {
        coreHeaders.add(header)
        continue
      }

      const library = HEADER_LIBRARY_MAP[header]
      if (library) {
        // Dedupe by library: first (alphabetically smallest) header wins.
        const existing = detectedByLibrary.get(library)
        if (!existing || header < existing.header) {
          detectedByLibrary.set(library, { header, library, source: 'auto' })
        }
        continue
      }

      unresolved.add(header)
    }
  }

  // Code-unit sort (not localeCompare): localeCompare sorts 'Servo.h'
  // before 'SPI.h', which is surprising and test-unstable.
  const byCodeUnit = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)
  return {
    detected: [...detectedByLibrary.values()].sort((a, b) => byCodeUnit(a.header, b.header)),
    coreHeaders: [...coreHeaders].sort(byCodeUnit),
    unresolved: [...unresolved].sort(byCodeUnit),
  }
}

/**
 * Merges auto-detected libraries with the user's manually added ones into a
 * single install list. Dedupes case-insensitively (preserving the first
 * occurrence's spelling), trims whitespace and drops empty entries.
 * Auto-detected libraries come first, then manual additions.
 */
export function mergeLibraries(
  auto: Array<DetectedLibrary | string>,
  manual: string[],
): string[] {
  const seen = new Set<string>()
  const merged: string[] = []

  const add = (name: unknown) => {
    if (typeof name !== 'string') return
    const trimmed = name.trim()
    if (!trimmed) return
    const key = trimmed.toLowerCase()
    if (seen.has(key)) return
    seen.add(key)
    merged.push(trimmed)
  }

  for (const entry of auto ?? []) {
    add(typeof entry === 'string' ? entry : entry?.library)
  }
  for (const name of manual ?? []) {
    add(name)
  }

  return merged
}
