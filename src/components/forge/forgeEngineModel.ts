import type { ForgeAnimationState } from '../../types'

/**
 * Pure model for the Forge Engine (no React, no DOM): state colors, labels
 * and the failed-stage names. Kept dependency-free so the mapping is
 * unit-testable in Node (see tests/forgeEngine.test.ts) without pulling in
 * framer-motion or the settings store.
 */

export const STATE_COLORS: Record<ForgeAnimationState, string> = {
  idle: '#3d3f52',
  'power-activation': '#a8ff00',
  'source-analysis': '#a8ff00',
  'dependency-resolution': '#40c4ff',
  compilation: '#a8ff00',
  packaging: '#a8ff00',
  success: '#00e676',
  failure: '#ff4d6d',
}

export const STATE_LABELS: Record<ForgeAnimationState, string> = {
  idle: 'Idle',
  'power-activation': 'Powering Up',
  'source-analysis': 'Analyzing Source',
  'dependency-resolution': 'Resolving Dependencies',
  compilation: 'Compiling',
  packaging: 'Packaging Firmware',
  success: 'BUILD SUCCESS',
  failure: 'BUILD FAILED',
}

/** Human-readable names for the stage a build actually failed in. */
export const FAILED_STAGE_LABELS: Record<string, string> = {
  validating: 'Validation',
  preparing: 'Preparation',
  queued: 'Queue',
  resolving: 'Dependency resolution',
  resolving_dependencies: 'Dependency resolution',
  compiling: 'Compilation',
  packaging: 'Packaging',
  success: 'Finalizing',
  failed: 'Build',
  cancelled: 'Build',
  idle: 'Build',
}
