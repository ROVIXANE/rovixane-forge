import type { ForgeAnimationState } from '../types'

/**
 * ROVIXANE FORGE — build sounds.
 *
 * Short synthesized WebAudio cues (no audio files to download), played when
 * the Forge Engine changes state after the BUILD button is pressed:
 * power-up sweep, soft stage ticks, a packaging blip, a success arpeggio
 * and a restrained failure tone. Gains stay low on purpose — these are
 * tasteful cues, not alarms.
 *
 * Sound is created lazily on first use (the BUILD click is the user
 * gesture browsers require for AudioContext) and guarded so a missing or
 * blocked AudioContext never breaks the build flow. The caller checks the
 * user's `soundEnabled` setting before playing; this module never reads
 * settings itself, so it stays testable in node (no `window` needed for
 * the state → sound mapping).
 */

export type ForgeSoundName = 'power-up' | 'tick' | 'package' | 'success' | 'failure' | null

/** Which cue (if any) plays when the engine enters each state. */
export const SOUND_FOR_STATE: Record<ForgeAnimationState, ForgeSoundName> = {
  idle: null,
  'power-activation': 'power-up',
  'source-analysis': 'tick',
  'dependency-resolution': 'tick',
  compilation: 'tick',
  packaging: 'package',
  success: 'success',
  failure: 'failure',
}

let ctx: AudioContext | null = null

function audioContext(): AudioContext | null {
  try {
    if (typeof window === 'undefined') return null
    const AC =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!AC) return null
    if (!ctx) ctx = new AC()
    if (ctx.state === 'suspended') void ctx.resume()
    return ctx
  } catch {
    return null
  }
}

function tone(
  ac: AudioContext,
  opts: {
    from: number
    to?: number
    at: number
    duration: number
    type: OscillatorType
    gain: number
  },
) {
  const osc = ac.createOscillator()
  const g = ac.createGain()
  osc.type = opts.type
  osc.frequency.setValueAtTime(opts.from, opts.at)
  if (opts.to !== undefined) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(opts.to, 1), opts.at + opts.duration)
  }
  g.gain.setValueAtTime(0, opts.at)
  g.gain.linearRampToValueAtTime(opts.gain, opts.at + 0.015)
  g.gain.exponentialRampToValueAtTime(0.0001, opts.at + opts.duration)
  osc.connect(g).connect(ac.destination)
  osc.start(opts.at)
  osc.stop(opts.at + opts.duration + 0.05)
}

/** Play the cue for an engine state. Silent when the state has no cue. */
export function playForgeSound(state: ForgeAnimationState): void {
  const name = SOUND_FOR_STATE[state]
  if (!name) return
  const ac = audioContext()
  if (!ac) return
  try {
    const t = ac.currentTime + 0.02
    switch (name) {
      case 'power-up':
        // Rising sweep + a soft click as the chip wakes.
        tone(ac, { from: 180, to: 880, at: t, duration: 0.35, type: 'sine', gain: 0.09 })
        tone(ac, { from: 1320, at: t + 0.3, duration: 0.08, type: 'sine', gain: 0.05 })
        break
      case 'tick':
        tone(ac, { from: 880, at: t, duration: 0.06, type: 'sine', gain: 0.05 })
        break
      case 'package':
        tone(ac, { from: 660, at: t, duration: 0.09, type: 'sine', gain: 0.06 })
        tone(ac, { from: 990, at: t + 0.1, duration: 0.12, type: 'sine', gain: 0.06 })
        break
      case 'success':
        // Gentle C–E–G arpeggio.
        tone(ac, { from: 523.25, at: t, duration: 0.22, type: 'sine', gain: 0.08 })
        tone(ac, { from: 659.25, at: t + 0.11, duration: 0.22, type: 'sine', gain: 0.08 })
        tone(ac, { from: 783.99, at: t + 0.22, duration: 0.34, type: 'sine', gain: 0.08 })
        break
      case 'failure':
        // Restrained low descending tone — no alarm.
        tone(ac, { from: 180, to: 110, at: t, duration: 0.4, type: 'sawtooth', gain: 0.04 })
        break
    }
  } catch {
    // Sound must never break a build.
  }
}
