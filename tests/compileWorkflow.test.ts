import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

// Structural tests for .github/workflows/compile.yml packaging logic.
// The packaging is a shell snippet inside the workflow, so these tests assert
// on the workflow text itself: the zip must be created outside output/, must
// contain the .bin files + manifest.json + FLASH_INSTRUCTIONS.md, and the
// upload-artifact path must point at exactly that zip file.
describe('Compile workflow packaging', () => {
  const workflowPath = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    '../.github/workflows/compile.yml',
  )
  const workflow = fs.readFileSync(workflowPath, 'utf8')

  const packageStep = workflow.split('Package Firmware Artifact')[1].split('- name:')[0]
  const uploadStep = workflow.split('Upload Firmware Artifacts')[1]

  it('creates the zip next to output/, never inside it', () => {
    // Zip is written from inside output/ to ../firmware-<buildId>.zip, i.e.
    // build-<buildId>/firmware-<buildId>.zip — and never moved back in.
    expect(packageStep).toContain('zip -r "../firmware-${BUILD_ID}.zip"')
    expect(packageStep).not.toMatch(/mv .*firmware-\$\{BUILD_ID\}\.zip.*output\//)
    expect(packageStep).not.toContain('cd "${OUTPUT_DIR}"\n          zip')
  })

  it('zips the .bin files plus manifest.json and FLASH_INSTRUCTIONS.md', () => {
    expect(packageStep).toContain('./*.bin')
    expect(packageStep).toContain('manifest.json')
    expect(packageStep).toContain('FLASH_INSTRUCTIONS.md')
    // Guard: fail the build instead of shipping an empty/partial package.
    expect(packageStep).toContain('No .bin firmware files found')
    expect(packageStep).toContain('Required file ${REQUIRED_FILE} missing')
  })

  it('upload-artifact path matches exactly the zip the package step creates', () => {
    const buildIdExpr =
      '${{ github.event.inputs.build_id || github.event.client_payload.build_id }}'
    const expectedPath = `build-${buildIdExpr}/firmware-${buildIdExpr}.zip`
    expect(uploadStep).toContain(`path: ${expectedPath}`)
    expect(uploadStep).toContain(`name: firmware-${buildIdExpr}`)
    // The old fragile behaviour uploaded the whole output/ directory.
    expect(uploadStep).not.toMatch(/\/output\/\s*$/m)
    expect(uploadStep).toContain('if-no-files-found: error')
  })

  it('names every run after its build id so the API can match runs exactly', () => {
    expect(workflow).toContain('run-name: forge-')
    expect(workflow).toContain('github.event.inputs.build_id')
  })

  it('installs a pinned, checksum-verified Arduino CLI instead of curl | sh', () => {
    const installStep = workflow.split('Install Arduino CLI')[1].split('- name:')[0]
    expect(installStep).toContain("ARDUINO_CLI_VERSION: '1.3.1'")
    expect(installStep).toContain('sha256sum -c -')
    expect(installStep).toContain('arduino-cli_${ARDUINO_CLI_VERSION}_Linux_64bit.tar.gz')
    expect(installStep).not.toContain('install.sh | sh')
    expect(installStep).not.toContain('curl -fsSL https://raw.githubusercontent.com/arduino/arduino-cli/master/install.sh')
  })

  it('cleans up the build workspace after upload, even on failure', () => {
    const cleanupStep = workflow.split('Clean Up Build Workspace')[1]
    expect(cleanupStep).toContain('if: always()')
    expect(cleanupStep).toContain('rm -rf "build-')
    expect(cleanupStep).toContain('rm -f build-payload.json')
  })
})
