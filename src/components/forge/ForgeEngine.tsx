import { useEffect, useRef } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import type { ForgeAnimationState } from '../../types'

interface ForgeEngineProps {
  state: ForgeAnimationState
  size?: number
  className?: string
}

const STATE_COLORS: Record<ForgeAnimationState, string> = {
  idle: '#3d3f52',
  'power-activation': '#a8ff00',
  'source-analysis': '#a8ff00',
  'dependency-resolution': '#40c4ff',
  compilation: '#a8ff00',
  success: '#00e676',
  failure: '#ff4d6d',
}

const STATE_LABELS: Record<ForgeAnimationState, string> = {
  idle: 'Idle',
  'power-activation': 'Powering Up',
  'source-analysis': 'Analyzing Source',
  'dependency-resolution': 'Resolving Dependencies',
  compilation: 'Compiling',
  success: 'Build Successful',
  failure: 'Build Failed',
}

export function ForgeEngine({ state, size = 180, className = '' }: ForgeEngineProps) {
  const color = STATE_COLORS[state]
  const isActive = state !== 'idle'
  const isCompiling = state === 'compilation' || state === 'source-analysis' || state === 'dependency-resolution'
  const isSuccess = state === 'success'
  const isFailure = state === 'failure'

  // Animation variants
  const ringVariants = {
    idle: { opacity: 0.15, scale: 1 },
    active: {
      opacity: [0.3, 0.6, 0.3],
      scale: [1, 1.05, 1],
      transition: { duration: 2, repeat: Infinity, ease: 'easeInOut' },
    },
  }

  const outerRingVariants = {
    idle: { opacity: 0.08, scale: 1 },
    active: {
      opacity: [0.1, 0.25, 0.1],
      scale: [1, 1.08, 1],
      transition: { duration: 2.5, repeat: Infinity, ease: 'easeInOut', delay: 0.3 },
    },
  }

  const coreVariants = {
    idle: { scale: 1, opacity: 0.4 },
    active: {
      scale: [1, 1.1, 1],
      opacity: [0.8, 1, 0.8],
      transition: { duration: 1.5, repeat: Infinity, ease: 'easeInOut' },
    },
    success: { scale: 1.1, opacity: 1 },
    failure: { scale: 0.9, opacity: 1 },
  }

  const scannerVariants = {
    idle: { opacity: 0, y: 0 },
    active: {
      opacity: [0, 0.7, 0.7, 0],
      y: ['0%', '100%'],
      transition: { duration: 2, repeat: Infinity, ease: 'linear' },
    },
  }

  return (
    <div className={`flex flex-col items-center gap-3 ${className}`}>
      <svg
        width={size}
        height={size}
        viewBox="0 0 180 180"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        style={{ overflow: 'visible' }}
        aria-label={`Forge Engine — ${STATE_LABELS[state]}`}
      >
        {/* Outer energy ring */}
        <motion.circle
          cx="90"
          cy="90"
          r="82"
          stroke={color}
          strokeWidth="0.5"
          fill="none"
          variants={outerRingVariants}
          animate={isActive ? 'active' : 'idle'}
          transition={{ duration: 0.3 }}
        />

        {/* Circuit lines radiating from center */}
        {[0, 45, 90, 135, 180, 225, 270, 315].map((angle, i) => {
          const rad = (angle * Math.PI) / 180
          const x1 = 90 + Math.cos(rad) * 48
          const y1 = 90 + Math.sin(rad) * 48
          const x2 = 90 + Math.cos(rad) * 72
          const y2 = 90 + Math.sin(rad) * 72
          return (
            <motion.line
              key={i}
              x1={x1}
              y1={y1}
              x2={x2}
              y2={y2}
              stroke={color}
              strokeWidth="1"
              initial={{ opacity: 0.15 }}
              animate={{
                opacity: isActive ? [0.2, 0.7, 0.2] : 0.15,
                transition: {
                  duration: 1.5,
                  repeat: isActive ? Infinity : 0,
                  delay: i * 0.15,
                  ease: 'easeInOut',
                },
              }}
            />
          )
        })}

        {/* Tick marks on outer circuit */}
        {[0, 60, 120, 180, 240, 300].map((angle, i) => {
          const rad = (angle * Math.PI) / 180
          const x1 = 90 + Math.cos(rad) * 76
          const y1 = 90 + Math.sin(rad) * 76
          const x2 = 90 + Math.cos(rad) * 82
          const y2 = 90 + Math.sin(rad) * 82
          return (
            <line
              key={i}
              x1={x1}
              y1={y1}
              x2={x2}
              y2={y2}
              stroke={color}
              strokeWidth="1.5"
              opacity={isActive ? 0.6 : 0.2}
            />
          )
        })}

        {/* Inner ring */}
        <motion.circle
          cx="90"
          cy="90"
          r="52"
          stroke={color}
          strokeWidth="1"
          fill="none"
          strokeDasharray="8 4"
          variants={ringVariants}
          animate={isActive ? 'active' : 'idle'}
        >
          {isCompiling && (
            <animateTransform
              attributeName="transform"
              type="rotate"
              from="0 90 90"
              to="360 90 90"
              dur="4s"
              repeatCount="indefinite"
            />
          )}
        </motion.circle>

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
        <line x1="72" y1="72" x2="108" y2="72" stroke={color} strokeWidth="0.5" opacity="0.2" />
        <line x1="72" y1="80" x2="108" y2="80" stroke={color} strokeWidth="0.5" opacity="0.2" />
        <line x1="72" y1="88" x2="108" y2="88" stroke={color} strokeWidth="0.5" opacity="0.2" />
        <line x1="72" y1="96" x2="108" y2="96" stroke={color} strokeWidth="0.5" opacity="0.2" />
        <line x1="72" y1="104" x2="108" y2="104" stroke={color} strokeWidth="0.5" opacity="0.2" />
        <line x1="80" y1="62" x2="80" y2="118" stroke={color} strokeWidth="0.5" opacity="0.2" />
        <line x1="90" y1="62" x2="90" y2="118" stroke={color} strokeWidth="0.5" opacity="0.2" />
        <line x1="100" y1="62" x2="100" y2="118" stroke={color} strokeWidth="0.5" opacity="0.2" />

        {/* Scanner line (over chip) */}
        {isCompiling && (
          <motion.rect
            x="63"
            y="63"
            width="54"
            height="2"
            fill={color}
            opacity="0.5"
            animate={{ y: [63, 115, 63] }}
            transition={{ duration: 2, repeat: Infinity, ease: 'linear' }}
          />
        )}

        {/* Core glow */}
        <motion.circle
          cx="90"
          cy="90"
          r="12"
          fill={color}
          fillOpacity="0.08"
          stroke={color}
          strokeWidth="1"
          variants={coreVariants}
          animate={isSuccess ? 'success' : isFailure ? 'failure' : isActive ? 'active' : 'idle'}
        />

        {/* Core center */}
        <motion.circle
          cx="90"
          cy="90"
          r="5"
          fill={color}
          initial={{ opacity: 0.4 }}
          animate={{ opacity: isActive ? [0.8, 1, 0.8] : 0.4 }}
          transition={{ duration: 1.5, repeat: isActive ? Infinity : 0, ease: 'easeInOut' }}
        />

        {/* Success checkmark */}
        {isSuccess && (
          <motion.path
            d="M82 90 L88 96 L98 84"
            stroke="#00e676"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            fill="none"
            initial={{ pathLength: 0, opacity: 0 } as any}
            animate={{ pathLength: 1, opacity: 1 } as any}
            transition={{ duration: 0.5 }}
          />
        )}

        {/* Failure X */}
        {isFailure && (
          <motion.g
            initial={{ opacity: 0, scale: 0.5 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.3 }}
          >
            <line x1="84" y1="84" x2="96" y2="96" stroke="#ff4d6d" strokeWidth="2.5" strokeLinecap="round" />
            <line x1="96" y1="84" x2="84" y2="96" stroke="#ff4d6d" strokeWidth="2.5" strokeLinecap="round" />
          </motion.g>
        )}

        {/* Data particles when compiling */}
        {isCompiling && [0, 1, 2, 3].map((i) => {
          const angle = (i * 90 * Math.PI) / 180
          const startX = 90 + Math.cos(angle) * 55
          const startY = 90 + Math.sin(angle) * 55
          return (
            <motion.circle
              key={i}
              cx={startX}
              cy={startY}
              r="2"
              fill={color}
              animate={{
                cx: [startX, 90],
                cy: [startY, 90],
                opacity: [0.8, 0],
                r: [2, 0.5],
              }}
              transition={{
                duration: 1.5,
                repeat: Infinity,
                delay: i * 0.375,
                ease: 'easeIn',
              }}
            />
          )
        })}
      </svg>

      {/* State label */}
      <div className="text-center">
        <span
          className="text-xs font-mono font-medium tracking-wider uppercase"
          style={{ color }}
        >
          {STATE_LABELS[state]}
        </span>
      </div>
    </div>
  )
}
