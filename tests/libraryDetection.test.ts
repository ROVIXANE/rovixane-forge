import { describe, it, expect } from 'vitest'
import { detectLibraries, mergeLibraries } from '../src/utils/libraryDetection'

describe('Automatic library detection from #include directives', () => {
  it('ignores commented-out includes (line, block and in-string)', () => {
    const result = detectLibraries(
      [
        {
          name: 'main.ino',
          content: `
            // #include <ArduinoJson.h>
            /* #include <PubSubClient.h> */
            /*
              #include <DHT.h>
            */
            const char* url = "http://example.com/#include <FastLED.h>";
            #include <Arduino.h>
            void setup() {}
            void loop() {}
          `,
        },
      ],
      'ESP8266',
    )

    expect(result.detected).toEqual([])
    expect(result.unresolved).toEqual([])
    expect(result.coreHeaders).toEqual(['Arduino.h'])
  })

  it('does not propose core/system headers for installation', () => {
    const result = detectLibraries(
      [
        {
          name: 'main.ino',
          content: `
            #include <Arduino.h>
            #include <Wire.h>
            #include <SPI.h>
            #include <Servo.h>
            #include <WiFi.h>
            #include <WebServer.h>
            #include <LittleFS.h>
            void setup() {}
            void loop() {}
          `,
        },
      ],
      'ESP8266',
    )

    expect(result.detected).toEqual([])
    expect(result.unresolved).toEqual([])
    expect(result.coreHeaders).toEqual([
      'Arduino.h',
      'LittleFS.h',
      'SPI.h',
      'Servo.h',
      'WebServer.h',
      'WiFi.h',
      'Wire.h',
    ])
  })

  it('treats family-specific core headers as core only for their family', () => {
    const esp8266 = detectLibraries(
      [{ name: 'main.ino', content: '#include <ESP8266WiFi.h>\n#include <ESP8266WebServer.h>\n' }],
      'ESP8266',
    )
    expect(esp8266.coreHeaders).toEqual(['ESP8266WebServer.h', 'ESP8266WiFi.h'])
    expect(esp8266.detected).toEqual([])
    expect(esp8266.unresolved).toEqual([])

    // The same headers on ESP32 are NOT provided by that core.
    const esp32 = detectLibraries(
      [{ name: 'main.ino', content: '#include <ESP8266WiFi.h>\n' }],
      'ESP32',
    )
    expect(esp32.coreHeaders).toEqual([])
    expect(esp32.unresolved).toEqual(['ESP8266WiFi.h'])

    const esp32Ble = detectLibraries(
      [{ name: 'main.ino', content: '#include <ESP.h>\n#include <BluetoothSerial.h>\n#include <BLEDevice.h>\n' }],
      'ESP32',
    )
    expect(esp32Ble.coreHeaders).toEqual(['BLEDevice.h', 'BluetoothSerial.h', 'ESP.h'])
    expect(esp32Ble.detected).toEqual([])

    // ...and BluetoothSerial.h is not core on ESP8266.
    const esp8266Ble = detectLibraries(
      [{ name: 'main.ino', content: '#include <BluetoothSerial.h>\n' }],
      'ESP8266',
    )
    expect(esp8266Ble.unresolved).toEqual(['BluetoothSerial.h'])
  })

  it('maps PubSubClient, ArduinoJson and DHT to their registry names', () => {
    const result = detectLibraries(
      [
        {
          name: 'main.ino',
          content: `
            #include <PubSubClient.h>
            #include <ArduinoJson.h>
            #include <DHT.h>
            void setup() {}
            void loop() {}
          `,
        },
      ],
      'ESP8266',
    )

    expect(result.detected).toEqual([
      { header: 'ArduinoJson.h', library: 'ArduinoJson', source: 'auto' },
      { header: 'DHT.h', library: 'DHT sensor library', source: 'auto' },
      { header: 'PubSubClient.h', library: 'PubSubClient', source: 'auto' },
    ])
    expect(result.unresolved).toEqual([])
  })

  it('parses quoted includes and skips project-local headers', () => {
    const result = detectLibraries(
      [
        { name: 'main.ino', content: '#include "config.h"\n#include "PubSubClient.h"\n' },
        { name: 'config.h', content: '#pragma once\n' },
      ],
      'ESP32',
    )

    expect(result.detected).toEqual([
      { header: 'PubSubClient.h', library: 'PubSubClient', source: 'auto' },
    ])
    expect(result.unresolved).toEqual([])
  })

  it('reports unknown headers as unresolved instead of guessing', () => {
    const result = detectLibraries(
      [
        {
          name: 'main.ino',
          content: `
            #include <MyCustomSensor.h>
            #include <SomeVendorLib.h>
            #include <ArduinoJson.h>
          `,
        },
      ],
      'ESP8266',
    )

    expect(result.detected).toEqual([
      { header: 'ArduinoJson.h', library: 'ArduinoJson', source: 'auto' },
    ])
    expect(result.unresolved).toEqual(['MyCustomSensor.h', 'SomeVendorLib.h'])
  })

  it('dedupes the same header across files and the same library across headers', () => {
    const result = detectLibraries(
      [
        { name: 'main.ino', content: '#include <ArduinoJson.h>\n#include <DHT.h>\n' },
        { name: 'helpers.cpp', content: '#include <ArduinoJson.h>\n#include <DHT_U.h>\n' },
        { name: 'extra.h', content: '#include <TinyGPS++.h>\n#include <TinyGPSPlus.h>\n' },
      ],
      'ESP32',
    )

    // ArduinoJson.h twice -> one entry; DHT.h + DHT_U.h -> one library entry;
    // TinyGPS++.h + TinyGPSPlus.h -> one library entry.
    expect(result.detected).toEqual([
      { header: 'ArduinoJson.h', library: 'ArduinoJson', source: 'auto' },
      { header: 'DHT.h', library: 'DHT sensor library', source: 'auto' },
      { header: 'TinyGPS++.h', library: 'TinyGPSPlus', source: 'auto' },
    ])
    expect(result.unresolved).toEqual([])
  })

  it('mergeLibraries dedupes auto-detected and manual libraries', () => {
    const auto = detectLibraries(
      [{ name: 'main.ino', content: '#include <ArduinoJson.h>\n#include <PubSubClient.h>\n' }],
      'ESP8266',
    ).detected

    expect(mergeLibraries(auto, ['ArduinoJson', '  PubSubClient  ', 'FastLED'])).toEqual([
      'ArduinoJson',
      'PubSubClient',
      'FastLED',
    ])

    // Case-insensitive dupes and empty entries are collapsed.
    expect(mergeLibraries(auto, ['arduinojson', '', '   '])).toEqual([
      'ArduinoJson',
      'PubSubClient',
    ])

    expect(mergeLibraries([], [])).toEqual([])
  })
})
