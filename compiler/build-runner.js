#!/usr/bin/env node

/**
 * Rovixane Forge — Isolated Build Runner
 * 
 * Executes Arduino CLI compilation inside GitHub Actions runner or isolated container.
 * Security: Untrusted code is isolated in temporary directories.
 * Output: Real binaries (.bin), manifest.json, and flash instructions.
 */

import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { spawnSync } from 'node:child_process'
// Defense in depth: the runner re-validates the whole payload with the same
// shared validator the API server uses. A workflow dispatched manually (or
// by any future caller) bypasses the server gate, so the runner must not
// trust build-payload.json — a forged FQBN, filename or library name must
// fail here before it reaches any shell or compiler command.
import {
  validateBuildRequest,
  createBoardResolver,
} from '../src/utils/buildValidation.shared.js'

const BOARDS_CATALOG = JSON.parse(
  fs.readFileSync(new URL('../src/data/boards.json', import.meta.url), 'utf8'),
)
const resolveBoard = createBoardResolver(BOARDS_CATALOG)

// Compile wall-clock cap (ms). The workflow also has timeout-minutes: 10;
// the runner's own cap fires first so a hung compiler fails with a clear
// message instead of being killed silently by the runner.
const COMPILE_TIMEOUT_MS = 8 * 60 * 1000

/**
 * Run a command with argv (never a shell string), inheriting stdio so the
 * real tool output lands in the workflow log. Throws on non-zero exit or
 * spawn failure; returns stdout when captured.
 */
function runCmd(argv, { capture = false, timeoutMs = undefined } = {}) {
  const result = spawnSync(argv[0], argv.slice(1), {
    stdio: capture ? 'pipe' : 'inherit',
    encoding: 'utf8',
    timeout: timeoutMs,
  })
  if (result.error) throw new Error(`Failed to run "${argv.join(' ')}": ${result.error.message}`)
  if (result.status !== 0) {
    const detail = capture && result.stderr ? ` ${result.stderr.trim()}` : ''
    throw new Error(`Command "${argv.join(' ')}" exited with code ${result.status}.${detail}`)
  }
  return capture ? result.stdout : ''
}

const CORE_URLS = {
  ESP8266: 'https://arduino.esp8266.com/stable/package_esp8266com_index.json',
  ESP32: 'https://espressif.github.io/arduino-esp32/package_esp32_index.json',
}

function log(level, message) {
  const ts = new Date().toISOString().substring(11, 19)
  const tag = `[${level.toUpperCase()}]`.padEnd(6)
  console.log(`${ts} ${tag} ${message}`)
}

function computeSha256(filePath) {
  const buffer = fs.readFileSync(filePath)
  return crypto.createHash('sha256').update(buffer).digest('hex')
}

async function run() {
  log('info', '━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━')
  log('info', '  Rovixane Forge — Firmware Compilation Engine')
  log('info', '━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━')

  // 1. Locate and parse build payload
  const payloadPath = process.env.BUILD_PAYLOAD_FILE || process.argv[2]
  if (!payloadPath || !fs.existsSync(payloadPath)) {
    log('error', `Build payload file not found: ${payloadPath || '(none specified)'}`)
    process.exit(1)
  }

  let request
  try {
    const raw = fs.readFileSync(payloadPath, 'utf8')
    request = JSON.parse(raw)
  } catch (err) {
    log('error', `Malformed JSON in build payload: ${err.message}`)
    process.exit(1)
  }

  // Re-validate the whole payload (FQBN allowlist, filenames, sizes,
  // library names, verified board). The server already did this before
  // dispatch, but this runner is the last gate before the compiler — a
  // manually dispatched workflow must not bypass validation.
  const validation = validateBuildRequest(request, resolveBoard)
  if (!validation.valid) {
    log('error', `Build payload failed validation: ${validation.error} (${validation.code})`)
    process.exit(1)
  }
  request = validation.sanitizedRequest
  log('info', 'Build payload re-validated against board catalog and FQBN allowlist.')

  const { buildId, boardId, fqbn, files, libraries } = request
  log('info', `Build ID:     ${buildId}`)
  log('info', `Target Board: ${boardId}`)
  log('info', `Target FQBN:  ${fqbn}`)

  // 2. Determine architecture and family
  const family = fqbn.startsWith('esp8266:') ? 'ESP8266' : 'ESP32'
  const packageArch = family === 'ESP8266' ? 'esp8266:esp8266' : 'esp32:esp32'
  const indexUrl = CORE_URLS[family]

  // 3. Verify Arduino CLI is available
  let cliVersion
  try {
    cliVersion = runCmd(['arduino-cli', 'version'], { capture: true }).trim()
    log('info', `Compiler:     ${cliVersion}`)
  } catch (err) {
    log('error', 'arduino-cli is not installed or not in PATH')
    process.exit(1)
  }

  // 4. Setup working directory and sketch files
  const workDir = path.resolve(process.cwd(), `build-${buildId}`)
  
  // Arduino CLI strictly requires the sketch folder name to match the primary .ino file
  const primaryIno = files.find((f) => f.name.endsWith('.ino'))
  if (!primaryIno) {
    log('error', 'No .ino file found in project')
    process.exit(1)
  }
  const sketchFolderName = path.basename(primaryIno.name, '.ino')
  const sketchDir = path.join(workDir, sketchFolderName)
  const outputDir = path.join(workDir, 'output')
  const buildTempDir = path.join(workDir, 'temp')

  fs.mkdirSync(sketchDir, { recursive: true })
  fs.mkdirSync(outputDir, { recursive: true })
  fs.mkdirSync(buildTempDir, { recursive: true })

  log('info', `Writing ${files.length} project source file(s)...`)
  for (const file of files) {
    // Sanity check for path traversal
    const safeName = path.basename(file.name)
    const targetPath = path.join(sketchDir, safeName)
    fs.writeFileSync(targetPath, file.content, 'utf8')
    log('debug', `  -> ${safeName} (${file.content.length} bytes)`)
  }

  // 5. Verify / Install required Arduino core
  log('info', `Verifying Arduino Core for ${family} (${packageArch})...`)
  const coreList = runCmd(['arduino-cli', 'core', 'list'], { capture: true })

  if (!coreList.includes(packageArch.split(':')[0])) {
    log('info', `Core ${packageArch} not present. Installing from ${indexUrl}...`)
    runCmd(['arduino-cli', 'core', 'update-index', '--additional-urls', indexUrl])
    runCmd(['arduino-cli', 'core', 'install', packageArch, '--additional-urls', indexUrl])
  } else {
    log('info', `Core ${packageArch} is already installed.`)
  }

  // 6. Verify FQBN against installed core
  log('info', `Verifying target FQBN "${fqbn}" against installed definitions...`)
  try {
    const boardCheck = runCmd(['arduino-cli', 'board', 'details', '--fqbn', fqbn], { capture: true })
    const boardNameMatch = boardCheck.match(/^Board name:\s+(.+)$/m)
    const detectedName = boardNameMatch ? boardNameMatch[1].trim() : boardId
    log('info', `Recognized board: ${detectedName}`)
  } catch (err) {
    log('error', `FQBN "${fqbn}" is not recognized by the installed ${family} core!`)
    process.exit(1)
  }

  // 7. Install requested libraries if any
  // Per-library results are tracked so a failed install is never silent:
  // each attempt is logged, failures are summarised, and if compilation
  // later fails the failed libraries are reported again (see section 8).
  const installedLibraries = []
  const failedLibraries = []
  if (libraries && libraries.length > 0) {
    log('info', `Resolving ${libraries.length} requested library dependencies...`)
    for (const lib of libraries) {
      log('info', `  Installing library: "${lib}"...`)
      try {
        runCmd(['arduino-cli', 'lib', 'install', lib])
        installedLibraries.push(lib)
        log('success', `  Installed library: "${lib}"`)
      } catch (err) {
        failedLibraries.push(lib)
        log('warn', `  FAILED to install library "${lib}" (${err.message || 'arduino-cli lib install failed'}). Compilation will continue; it may fail if the sketch #includes this library.`)
      }
    }
    log('info', `Library install summary: ${installedLibraries.length} installed, ${failedLibraries.length} failed out of ${libraries.length} requested.`)
    if (failedLibraries.length > 0) {
      log('warn', `  Failed libraries: ${failedLibraries.map((l) => `"${l}"`).join(', ')}`)
    }
  }

  // 8. Execute compilation
  log('info', '━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━')
  log('info', `Compiling sketch for ${fqbn}...`)
  log('info', '━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━')

  const compileCmd = [
    'arduino-cli',
    'compile',
    '--fqbn', fqbn,
    '--output-dir', outputDir,
    '--build-path', buildTempDir,
    '--verbose',
    sketchDir,
  ]

  const startTime = Date.now()
  const compileResult = spawnSync(compileCmd[0], compileCmd.slice(1), {
    stdio: 'inherit',
    encoding: 'utf8',
    timeout: COMPILE_TIMEOUT_MS,
  })

  const durationSec = ((Date.now() - startTime) / 1000).toFixed(1)

  // The intermediate build directory holds only .o files and caches; the
  // shipped firmware lives in output/. Remove it now so a failed or
  // finished build leaves no large workspace behind.
  const cleanupTemp = () => {
    try {
      fs.rmSync(buildTempDir, { recursive: true, force: true })
    } catch {
      // Best effort — the runner is ephemeral.
    }
  }

  if (compileResult.error && compileResult.error.code === 'ETIMEDOUT') {
    cleanupTemp()
    log('error', `Compilation timed out after ${COMPILE_TIMEOUT_MS / 1000}s (cap ${COMPILE_TIMEOUT_MS / 60000} min).`)
    process.exit(1)
  }

  if (compileResult.status !== 0) {
    cleanupTemp()
    log('error', `Compilation failed with exit code ${compileResult.status} (${durationSec}s).`)
    // Do not hide library install failures behind the compile error: if
    // every requested library failed to install, the missing libraries are
    // a likely cause of this failure, so say so explicitly.
    if (failedLibraries.length > 0) {
      if (libraries && failedLibraries.length === libraries.length) {
        log('error', `All ${libraries.length} requested librar${libraries.length === 1 ? 'y' : 'ies'} failed to install: ${failedLibraries.map((l) => `"${l}"`).join(', ')}. The compilation failure may be caused by these missing libraries.`)
      } else {
        log('warn', `Note: ${failedLibraries.length} librar${failedLibraries.length === 1 ? 'y' : 'ies'} failed to install earlier: ${failedLibraries.map((l) => `"${l}"`).join(', ')}.`)
      }
    }
    process.exit(compileResult.status || 1)
  }

  log('success', `Compilation succeeded in ${durationSec}s!`)
  cleanupTemp()

  // 9. Inspect and package output artifacts
  log('info', 'Inspecting generated binaries...')
  const outputFiles = fs.readdirSync(outputDir)
  log('info', `Generated outputs: ${outputFiles.join(', ')}`)

  const binFiles = outputFiles.filter((f) => f.endsWith('.bin'))
  if (binFiles.length === 0) {
    log('error', 'Compilation succeeded but no .bin firmware files were found in output directory!')
    process.exit(1)
  }

  const manifestFiles = []
  let mainBinaryName = null

  for (const filename of outputFiles) {
    const filePath = path.join(outputDir, filename)
    const stats = fs.statSync(filePath)
    if (!stats.isFile()) continue

    let fileType = 'other'
    let offset = undefined

    if (filename.endsWith('.bin')) {
      if (filename.includes('bootloader')) {
        fileType = 'bootloader'
        offset = '0x1000'
      } else if (filename.includes('partitions')) {
        fileType = 'partitions'
        offset = '0x8000'
      } else if (filename.includes('boot_app0')) {
        fileType = 'boot_app'
        offset = '0xe000'
      } else if (filename.includes('merged')) {
        // *.merged.bin is a full flash image (bootloader + partitions +
        // app concatenated), NOT an app binary. It must be flashed at
        // 0x00000 as a whole, never at the app offset 0x10000, and must
        // never be picked as the app binary for the flash command.
        fileType = 'merged_image'
        offset = '0x00000'
      } else {
        fileType = 'app_binary'
        offset = family === 'ESP8266' ? '0x00000' : '0x10000'
        mainBinaryName = filename
      }
    } else if (filename.endsWith('.elf')) {
      fileType = 'elf'
    } else if (filename.endsWith('.map')) {
      fileType = 'map'
    }

    manifestFiles.push({
      filename,
      size: stats.size,
      sha256: computeSha256(filePath),
      type: fileType,
      offset,
    })
  }

  // 10. Generate Flash Instructions
  let flashInstructions = null
  if (family === 'ESP8266') {
    const binFile = mainBinaryName || binFiles[0]
    flashInstructions = {
      tool: 'esptool.py',
      command: `esptool.py --chip esp8266 write_flash 0x00000 ${binFile}`,
      notes: 'Ensure your ESP8266 is in bootloader mode (GPIO0 pulled LOW during reset) before flashing.',
    }
  } else {
    // ESP32 multi-binary layout
    const appBin = mainBinaryName || binFiles.find((f) => !f.includes('bootloader') && !f.includes('partitions'))
    const bootloader = binFiles.find((f) => f.includes('bootloader'))
    const partitions = binFiles.find((f) => f.includes('partitions'))

    let flashCmd = 'esptool.py --chip esp32 write_flash'
    if (bootloader) flashCmd += ` 0x1000 ${bootloader}`
    if (partitions) flashCmd += ` 0x8000 ${partitions}`
    if (appBin) flashCmd += ` 0x10000 ${appBin}`

    const merged = binFiles.find((f) => f.includes('merged'))
    flashInstructions = {
      tool: 'esptool.py',
      command: flashCmd,
      notes:
        'Connect your ESP32 board and hold the BOOT button while resetting to enter download mode.' +
        (merged
          ? ` Alternatively, flash the complete image in one go: esptool.py --chip esp32 write_flash 0x00000 ${merged}`
          : ''),
    }
  }

  const manifest = {
    buildId,
    boardId,
    fqbn,
    family,
    timestamp: new Date().toISOString(),
    status: 'success',
    durationSeconds: parseFloat(durationSec),
    files: manifestFiles,
    flashInstructions,
  }

  const manifestPath = path.join(outputDir, 'manifest.json')
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2), 'utf8')
  log('info', 'Saved manifest.json')

  const readmePath = path.join(outputDir, 'FLASH_INSTRUCTIONS.md')
  const readmeContent = `# Rovixane Forge Firmware Build Artifacts

- **Build ID**: ${buildId}
- **Board**: ${boardId}
- **FQBN**: ${fqbn}
- **Family**: ${family}
- **Built At**: ${manifest.timestamp}

## Flash Instructions

Using **esptool.py**:

\`\`\`bash
${flashInstructions.command}
\`\`\`

${flashInstructions.notes}
`
  fs.writeFileSync(readmePath, readmeContent, 'utf8')
  log('info', 'Saved FLASH_INSTRUCTIONS.md')

  log('success', '━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━')
  log('success', '  Firmware Build Complete and Verified')
  log('success', '━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━')
}

run().catch((err) => {
  console.error('[FATAL]', err)
  process.exit(1)
})
