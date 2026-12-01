import { describe, it, expect } from 'vitest'
import { mapLiveStageToAnimation } from '../src/stores/studioStore'
import {
  STATE_LABELS,
  FAILED_STAGE_LABELS,
} from '../src/components/forge/forgeEngineModel'
import type { ForgeAnimationState } from '../src/types'

/**
 * Forge Engine — stage mapping and labels.
 *
 * The engine must mirror genuine compiler events only: the backend's live
 * stage maps onto exactly one animation state, packaging is never shown as
 * compilation, and no label invents activity the backend did not report.
 */

describe('mapLiveStageToAnimation', () => {
  it('maps each real backend stage to its own animation state', () => {
    expect(mapLiveStageToAnimation('queued')).toBe('power-activation')
    expect(mapLiveStageToAnimation('preparing')).toBe('power-activation')
    expect(mapLiveStageToAnimation('resolving_dependencies')).toBe('dependency-resolution')
    expect(mapLiveStageToAnimation('compiling')).toBe('compilation')
    expect(mapLiveStageToAnimation('packaging')).toBe('packaging')
  })

  it('never shows packaging as compilation', () => {
    expect(mapLiveStageToAnimation('packaging')).not.toBe('compilation')
  })

  it('falls back to power-activation for unknown/legacy stages', () => {
    expect(mapLiveStageToAnimation('something-else')).toBe('power-activation')
    expect(mapLiveStageToAnimation('')).toBe('power-activation')
  })
})

describe('Forge Engine labels', () => {
  it('covers every animation state, including packaging', () => {
    const states: ForgeAnimationState[] = [
      'idle',
      'power-activation',
      'source-analysis',
      'dependency-resolution',
      'compilation',
      'packaging',
      'success',
      'failure',
    ]
    for (const s of states) {
      expect(typeof STATE_LABELS[s]).toBe('string')
      expect(STATE_LABELS[s].length).toBeGreaterThan(0)
    }
  })

  it('shows BUILD SUCCESS / BUILD FAILED as the terminal labels', () => {
    expect(STATE_LABELS.success).toBe('BUILD SUCCESS')
    expect(STATE_LABELS.failure).toBe('BUILD FAILED')
  })

  it('names the actual failed stage', () => {
    expect(FAILED_STAGE_LABELS.compiling).toBe('Compilation')
    expect(FAILED_STAGE_LABELS.packaging).toBe('Packaging')
    expect(FAILED_STAGE_LABELS.validating).toBe('Validation')
    expect(FAILED_STAGE_LABELS.resolving_dependencies).toBe('Dependency resolution')
    expect(FAILED_STAGE_LABELS.preparing).toBe('Preparation')
  })
})
