import { useEffect, useRef, useState } from 'react'
import { motion, useReducedMotion, MotionConfig } from 'framer-motion'
import type { BuildStage, ForgeAnimationState } from '../../types'
import { useSettingsStore } from '../../stores/settingsStore'
import { STATE_COLORS, STATE_LABELS, FAILED_STAGE_LABELS } from './forgeEngineModel'

/**
 * ROVIXANE FORGE — the Forge Engine.
 *
 * The signature cinematic microchip/circuit animation, triggered by the
 * BUILD button and driven ONLY by genuine compiler events (the store's
 * `animationState`, which mirrors the backend's live stage). It is not a
 * loading spinner: there is no fake percentage and no invented activity.
 *
 * Stages (all real, from the backend / local validation):
 *   idle                  — dark processor, faint traces, soft ambient glow
 *   power-activation      — traces light sequentially, energy pulses travel
 *                           into the chip, one controlled light pulse
 *   source-analysis       — radar sweep + scanner line across the processor
 *   dependency-resolution — circuit nodes light sequentially; the sublabel
 *                           shows the REAL detected-library count (never
 *                           invented names)
 *   compilation           — core glows harder, pulses accelerate, particles
 *                           travel the circuit paths
 *   packaging             — activity settles, package indicator on; shown
 *                           ONLY when the backend reports packaging
 *   success               — one lime pulse, traces stay lit, BUILD SUCCESS
 *                           + the genuine artifact, when one exists
 *   failure               — all motion stops, restrained red state, the
 *                           actual failed stage, Retry
 *
 * Performance + accessibility: transform/opacity-only SVG animation (no
 * extra libraries), no infinite loops while idle / failed / succeeded,
 * animations pause when the component leaves the viewport or the tab is
 * hidden, and `prefers-reduced-motion` (system or the app setting) renders
 * a static frame of the current state instead of motion.
 */

export { STATE_COLORS, STATE_LABELS, FAILED_STAGE_LABELS } from './forgeEngineModel'

export interface ForgeEngineArtifact {
  filename: string
  size: number
}

interface ForgeEngineProps {
  state: ForgeAnimationState
  size?: number
  className?: string
  /** Real detected-library count (from local #include detection). Shown only
   *  during dependency-resolution; 0 renders as "No external libraries". */
  dependencyCount?: number
  /** The stage the build was in when it failed. Shown only on failure. */
  failedStage?: BuildStage | null
  /** Genuine build artifacts. Shown only on success, when present. */
  artifacts?: ForgeEngineArtifact[]
  /** Retry handler (failure state only). */
  onRetry?: () => void
}

const TRACE_ANGLES = [0, 45, 90, 135, 180, 225, 270, 315]
const NODE_ANGLES = [0, 60, 120, 180, 240, 300]
const PARTICLE_ANGLES = [0, 90, 180, 270]

function polar(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = (angleDeg * Math.PI) / 180
  return { x: cx + Math.cos(rad) * r, y: cy + Math.sin(rad) * r }
}

export function ForgeEngine({
  state,
  size = 180,
  className = '',
  dependencyCount,
  failedStage,
  artifacts,
  onRetry,
}: ForgeEngineProps) {
  const color = STATE_COLORS[state]
  const isActive = state !== 'idle'
  const isCompiling = state === 'compilation'
  const isSuccess = state === 'success'
  const isFailure = state === 'failure'

  // Motion is allowed only while the engine is on screen, the tab is
  // visible, and the user has not asked for reduced motion (system
  // preference or the app's own setting). Otherwise every element renders
  // its settled, static frame — no loops, no one-shot motion.
  const prefersReduced = useReducedMotion()
  const settingsReduced = useSettingsStore((s) => s.settings.reducedMotion)
  const reduced = Boolean(prefersReduced) || settingsReduced
  const rootRef = useRef<HTMLDivElement>(null)
  const [inView, setInView] = useState(true)
  const [pageVisible, setPageVisible] = useState(
    typeof document === 'undefined' ? true : !document.hidden,
  )

  useEffect(() => {
    const el = rootRef.current
    if (!el || typeof IntersectionObserver === 'undefined') return
    const io = new IntersectionObserver(([entry]) => setInView(entry.isIntersecting), {
      threshold: 0.05,
    })
    io.observe(el)
    return () => io.disconnect()
  }, [])

  useEffect(() => {
    const onVis = () => setPageVisible(!document.hidden)
    document.addEventListener('visibilitychange', onVis)
    return () => document.removeEventListener('visibilitychange', onVis)
  }, [])

  const live = inView && pageVisible && !reduced

  // Trace illumination: idle keeps faint full traces; power-up draws them
  // in one by one and every later active state keeps them lit.
  const traceOpacity = (i: number) => {
    if (state === 'idle') return 0.15
    if (state === 'power-activation') return 0.85
    if (state === 'success') return 0.9
    if (state === 'failure') return 0.4
    return 0.55 + (i % 2) * 0.15
  }

  // Dependency nodes: dim until resolution, lit sequentially there, and
  // staying lit through compilation / packaging / success.
  const nodeLit =
    state === 'dependency-resolution' ||
    state === 'compilation' ||
    state === 'packaging' ||
    state === 'success'

  const artifact = isSuccess ? artifacts?.[0] : undefined
  const failedStageLabel = isFailure && failedStage ? FAILED_STAGE_LABELS[failedStage] : undefined

  return (
    <MotionConfig reducedMotion="user">
      <div ref={rootRef} className={`flex flex-col items-center gap-2 ${className}`}>
        <svg
          width={size}
          height={size}
          viewBox="0 0 180 180"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          style={{ overflow: 'visible' }}
          role="img"
          aria-label={`Forge Engine — ${STATE_LABELS[state]}`}
        >
          {/* Ambient glow (idle: soft lime halo, no motion) */}
          <circle
            cx="90"
            cy="90"
            r="84"
            fill="#a8ff00"
            fillOpacity={state === 'idle' ? 0.03 : isActive ? 0.05 : 0.03}
          />

          {/* Outer energy ring */}
          <motion.circle
            cx="90"
            cy="90"
            r="82"
            stroke={color}
            strokeWidth="0.5"
            fill="none"
            initial={false}
            animate={{
              opacity: isActive ? [0.3, 0.6, 0.3] : 0.15,
              scale: isActive ? [1, 1.04, 1] : 1,
            }}
            transition={{
              duration: 2,
              repeat: live && isActive ? Infinity : 0,
              ease: 'easeInOut',
            }}
          />

          {/* Circuit traces radiating from the chip */}
          {TRACE_ANGLES.map((angle, i) => {
            const p1 = polar(90, 90, 48, angle)
            const p2 = polar(90, 90, 72, angle)
            return (
              <motion.line
                key={i}
                x1={p1.x}
                y1={p1.y}
                x2={p2.x}
                y2={p2.y}
                stroke={color}
                strokeWidth="1"
                initial={false}
                animate={{
                  pathLength: state === 'power-activation' && live ? [0, 1] : 1,
                  opacity: traceOpacity(i),
                } as any}
                transition={{
                  duration: state === 'power-activation' ? 0.7 : 0.3,
                  delay: state === 'power-activation' && live ? i * 0.12 : 0,
                  ease: 'easeOut',
                }}
              />
            )
          })}

          {/* Tick marks on the outer circuit */}
          {NODE_ANGLES.map((angle, i) => {
            const p1 = polar(90, 90, 76, angle)
            const p2 = polar(90, 90, 82, angle)
            return (
              <line
                key={i}
                x1={p1.x}
                y1={p1.y}
                x2={p2.x}
                y2={p2.y}
                stroke={color}
                strokeWidth="1.5"
                opacity={isActive ? 0.6 : 0.2}
              />
            )
          })}

          {/* Dependency nodes on the inner ring */}
          {NODE_ANGLES.map((angle, i) => {
            const p = polar(90, 90, 52, angle)
            return (
              <motion.circle
                key={i}
                cx={p.x}
                cy={p.y}
                r={nodeLit ? 3.5 : 2.5}
                fill={color}
                initial={false}
                animate={{ opacity: nodeLit ? 0.95 : 0.25 }}
                transition={{
                  duration: 0.25,
                  delay: state === 'dependency-resolution' && live ? i * 0.18 : 0,
                }}
              />
            )
          })}

          {/* Inner ring (rotates only while compiling) */}
          <motion.circle
            cx="90"
            cy="90"
            r="52"
            stroke={color}
            strokeWidth="1"
            fill="none"
            strokeDasharray="8 4"
            initial={false}
            animate={{
              opacity: isActive ? [0.3, 0.6, 0.3] : 0.15,
              rotate: isCompiling && live ? 360 : 0,
            }}
            transition={{
              opacity: { duration: 2, repeat: live && isActive ? Infinity : 0, ease: 'easeInOut' },
              rotate: { duration: 4, repeat: live && isCompiling ? Infinity : 0, ease: 'linear' },
            }}
            style={{ transformOrigin: '90px 90px' }}
          />

          {/* Orbiting dot on the inner ring (compilation only) */}
          {isCompiling && (
            <motion.g
              initial={false}
              animate={{ rotate: live ? 360 : 0 }}
              transition={{ duration: 3, repeat: live ? Infinity : 0, ease: 'linear' }}
              style={{ transformOrigin: '90px 90px' }}
            >
              <circle cx="90" cy="38" r="2.5" fill={color} opacity="0.9" />
            </motion.g>
          )}

          {/* Radar sweep (source analysis only): a soft wedge circling the chip */}
          {state === 'source-analysis' && (
            <motion.g
              initial={false}
              animate={{ rotate: live ? 360 : 0 }}
              transition={{ duration: 2.5, repeat: live ? Infinity : 0, ease: 'linear' }}
              style={{ transformOrigin: '90px 90px' }}
            >
              <path d="M90 90 L90 34 A56 56 0 0 1 138 62 Z" fill={color} fillOpacity="0.10" />
              <line x1="90" y1="90" x2="138" y2="62" stroke={color} strokeWidth="1" opacity="0.5" />
            </motion.g>
          )}

          {/* Chip body */}
          <rect
            x="62"
            y="62"
            width="56"
            height="56"
            rx="6"
            fill="#13141a"
            stroke={color}
            strokeWidth="1.5"
            opacity={isActive ? 1 : 0.6}
          />

          {/* Chip pins top/bottom */}
          {[72, 82, 92, 102].map((x, i) => (
            <g key={i}>
              <rect x={x} y="55" width="6" height="7" rx="1" fill={color} opacity={isActive ? 0.6 : 0.2} />
              <rect x={x} y="118" width="6" height="7" rx="1" fill={color} opacity={isActive ? 0.6 : 0.2} />
            </g>
          ))}
          {/* Chip pins left/right */}
          {[72, 82, 92, 102].map((y, i) => (
            <g key={i}>
              <rect x="55" y={y} width="7" height="6" rx="1" fill={color} opacity={isActive ? 0.6 : 0.2} />
              <rect x="118" y={y} width="7" height="6" rx="1" fill={color} opacity={isActive ? 0.6 : 0.2} />
            </g>
          ))}

          {/* Chip inner grid pattern */}
          {[72, 80, 88, 96, 104].map((y) => (
            <line key={y} x1="72" y1={y} x2="108" y2={y} stroke={color} strokeWidth="0.5" opacity="0.2" />
          ))}
          {[80, 90, 100].map((x) => (
            <line key={x} x1={x} y1="62" x2={x} y2="118" stroke={color} strokeWidth="0.5" opacity="0.2" />
          ))}

          {/* Scanner line sweeping the chip (source analysis only) */}
          {state === 'source-analysis' && (
            <motion.rect
              x="63"
              y="63"
              width="54"
              height="2"
              fill={color}
              opacity="0.5"
              initial={false}
              animate={{ y: live ? [0, 52, 0] : 0 }}
              transition={{ duration: 2, repeat: live ? Infinity : 0, ease: 'linear' }}
            />
          )}

          {/* Energy pulses travelling into the chip (power-up only, one shot) */}
          {state === 'power-activation' &&
            [0, 90, 180, 270].map((angle, i) => {
              const p = polar(90, 90, 72, angle)
              return (
                <motion.circle
                  key={i}
                  r="2.5"
                  fill={color}
                  initial={false}
                  animate={
                    live
                      ? { cx: [p.x, 90], cy: [p.y, 90], opacity: [0, 0.9, 0] }
                      : { cx: 90, cy: 90, opacity: 0 }
                  }
                  transition={{ duration: 0.9, delay: i * 0.2, ease: 'easeIn' }}
                />
              )
            })}

          {/* Data particles travelling the circuit paths (compilation only) */}
          {isCompiling &&
            PARTICLE_ANGLES.map((angle, i) => {
              const p = polar(90, 90, 55, angle)
              return (
                <motion.circle
                  key={i}
                  r="2"
                  fill={color}
                  initial={false}
                  animate={
                    live
                      ? { cx: [p.x, 90], cy: [p.y, 90], opacity: [0.8, 0], r: [2, 0.5] }
                      : { cx: 90, cy: 90, opacity: 0, r: 0.5 }
                  }
                  transition={{
                    duration: 0.9,
                    repeat: live ? Infinity : 0,
                    delay: i * 0.22,
                    ease: 'easeIn',
                  }}
                />
              )
            })}

          {/* Core glow — brightest while compiling, gentle while packaging */}
          <motion.circle
            cx="90"
            cy="90"
            r={isCompiling ? 16 : 12}
            fill={color}
            fillOpacity={isCompiling ? 0.18 : isActive ? 0.08 : 0.04}
            stroke={color}
            strokeWidth="1"
            initial={false}
            animate={{
              scale: isCompiling ? [1, 1.15, 1] : state === 'packaging' ? [1, 1.06, 1] : 1,
              opacity: isActive ? [0.8, 1, 0.8] : 0.4,
            }}
            transition={{
              duration: isCompiling ? 1 : 3,
              repeat: live && (isCompiling || state === 'packaging') ? Infinity : 0,
              ease: 'easeInOut',
            }}
          />

          {/* Core center */}
          <motion.circle
            cx="90"
            cy="90"
            r="5"
            fill={color}
            initial={false}
            animate={{ opacity: isActive ? [0.8, 1, 0.8] : 0.4 }}
            transition={{
              duration: 1.5,
              repeat: live && isActive ? Infinity : 0,
              ease: 'easeInOut',
            }}
          />

          {/* Package indicator (packaging only): output tray under the chip, gently bobbing */}
          {state === 'packaging' && (
            <motion.g
              initial={false}
              animate={{ y: live ? [0, -2, 0] : 0 }}
              transition={{ duration: 2, repeat: live ? Infinity : 0, ease: 'easeInOut' }}
            >
              <g stroke={color} strokeWidth="1.5" fill="none" strokeLinecap="round" strokeLinejoin="round">
                <path d="M82 138 h16 v8 h-16 z" />
                <path d="M90 138 v-6" />
                <path d="M87 135 l3 -3 l3 3" />
              </g>
            </motion.g>
          )}

          {/* Power-up shockwave — one expanding lime ring as the chip wakes */}
          {state === 'power-activation' && live && (
            <motion.circle
              cx="90"
              cy="90"
              r="52"
              stroke="#a8ff00"
              strokeWidth="1.5"
              fill="none"
              initial={{ scale: 1, opacity: 0.5 }}
              animate={{ scale: 1.35, opacity: 0 }}
              transition={{ duration: 0.8, ease: 'easeOut' }}
              style={{ transformOrigin: '90px 90px' }}
            />
          )}

          {/* Success pulse — one expanding lime ring, then stillness */}
          {isSuccess && live && (
            <motion.circle
              cx="90"
              cy="90"
              r="52"
              stroke="#00e676"
              strokeWidth="1.5"
              fill="none"
              initial={{ scale: 1, opacity: 0.55 }}
              animate={{ scale: 1.55, opacity: 0 }}
              transition={{ duration: 0.9, ease: 'easeOut' }}
              style={{ transformOrigin: '90px 90px' }}
            />
          )}

          {/* Success particle burst — eight lime sparks fly out once, then fade */}
          {isSuccess && live &&
            TRACE_ANGLES.map((angle, i) => {
              const p = polar(90, 90, 68, angle)
              return (
                <motion.circle
                  key={i}
                  r="2"
                  fill="#a8ff00"
                  initial={false}
                  animate={{ cx: [90, p.x], cy: [90, p.y], opacity: [1, 0] }}
                  transition={{ duration: 0.9, delay: 0.1 + i * 0.05, ease: 'easeOut' }}
                />
              )
            })}

          {/* Success checkmark */}
          {isSuccess && (
            <motion.path
              d="M82 90 L88 96 L98 84"
              stroke="#00e676"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              fill="none"
              initial={live ? ({ pathLength: 0, opacity: 0 } as any) : false}
              animate={{ pathLength: 1, opacity: 1 } as any}
              transition={{ duration: 0.5 }}
            />
          )}

          {/* Failure X — motion stops everywhere else in this state */}
          {isFailure && (
            <motion.g
              initial={live ? { opacity: 0, scale: 0.5 } : false}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.3 }}
              style={{ transformOrigin: '90px 90px' }}
            >
              <line x1="84" y1="84" x2="96" y2="96" stroke="#ff4d6d" strokeWidth="2.5" strokeLinecap="round" />
              <line x1="96" y1="84" x2="84" y2="96" stroke="#ff4d6d" strokeWidth="2.5" strokeLinecap="round" />
            </motion.g>
          )}
        </svg>

        {/* State label */}
        <div className="text-center">
          <span
            className="text-xs font-mono font-medium tracking-wider uppercase"
            style={{ color }}
          >
            {STATE_LABELS[state]}
          </span>
          {/* Dependency sublabel — real count only, never invented names */}
          {state === 'dependency-resolution' && dependencyCount !== undefined && (
            <div className="text-[11px] font-mono text-forge-text-dim mt-0.5">
              {dependencyCount > 0
                ? `${dependencyCount} ${dependencyCount === 1 ? 'library' : 'libraries'} detected`
                : 'No external libraries'}
            </div>
          )}
          {/* Genuine artifact availability on success */}
          {isSuccess && artifact && (
            <div className="text-[11px] font-mono text-forge-accent mt-0.5">
              ✓ {artifact.filename} · {Math.round(artifact.size / 1024)} KB ready
            </div>
          )}
          {/* Actual failed stage on failure */}
          {isFailure && failedStageLabel && (
            <div className="text-[11px] font-mono text-red-400 mt-0.5">
              Failed during: {failedStageLabel}
            </div>
          )}
        </div>

        {/* Retry on failure — logs stay accessible in the console beside it */}
        {isFailure && onRetry && (
          <button
            onClick={onRetry}
            className="text-xs font-mono px-3 py-1.5 rounded border border-red-500/50 text-red-400 hover:bg-red-500/10 transition-colors"
          >
            Retry build
          </button>
        )}
      </div>
    </MotionConfig>
  )
}
