import { useEffect, useRef } from 'react'
import type { RefObject } from 'react'
import { motion, useReducedMotion } from 'motion/react'

interface MandalaProps {
  analyserRef?: RefObject<AnalyserNode | null>
  active?: boolean
  size?: number
}

const RAY_COUNT = 16
const RAY_COLORS = ['var(--color-uv-lime)', 'var(--color-azulejo)', 'var(--color-uv-magenta)']

export default function Mandala({ analyserRef, active = false, size = 280 }: MandalaProps) {
  const reduceMotion = useReducedMotion()
  const rayRefs = useRef<(SVGLineElement | null)[]>([])
  const frameRef = useRef<number>(0)
  const dataArrayRef = useRef<Uint8Array | null>(null)

  const center = size / 2
  const baseRadius = size * 0.28
  const maxExtra = size * 0.16

  useEffect(() => {
    function setRay(i: number, radius: number) {
      const angle = (i / RAY_COUNT) * Math.PI * 2
      const x2 = center + Math.cos(angle) * radius
      const y2 = center + Math.sin(angle) * radius
      const ray = rayRefs.current[i]
      if (ray) {
        ray.setAttribute('x2', x2.toFixed(2))
        ray.setAttribute('y2', y2.toFixed(2))
      }
    }

    function tick() {
      const analyser = analyserRef?.current
      if (active && analyser) {
        if (!dataArrayRef.current || dataArrayRef.current.length !== analyser.frequencyBinCount) {
          dataArrayRef.current = new Uint8Array(analyser.frequencyBinCount)
        }
        const data = dataArrayRef.current
        analyser.getByteFrequencyData(data as Uint8Array<ArrayBuffer>)
        for (let i = 0; i < RAY_COUNT; i++) {
          const binIndex = Math.floor((i / RAY_COUNT) * data.length)
          const level = data[binIndex] / 255
          setRay(i, baseRadius + level * maxExtra)
        }
      } else {
        for (let i = 0; i < RAY_COUNT; i++) setRay(i, baseRadius)
      }
      frameRef.current = requestAnimationFrame(tick)
    }
    frameRef.current = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frameRef.current)
  }, [active, analyserRef, baseRadius, center, maxExtra])

  return (
    <svg
      viewBox={`0 0 ${size} ${size}`}
      width={size}
      height={size}
      className="pointer-events-none select-none overflow-visible"
      aria-hidden="true"
    >
      <motion.g
        style={{ originX: '50%', originY: '50%', transformBox: 'fill-box' }}
        animate={reduceMotion ? undefined : { rotate: 360 }}
        transition={reduceMotion ? undefined : { duration: 90, repeat: Infinity, ease: 'linear' }}
      >
        {Array.from({ length: RAY_COUNT }).map((_, i) => {
          const angle = (i / RAY_COUNT) * Math.PI * 2
          const x2 = center + Math.cos(angle) * baseRadius
          const y2 = center + Math.sin(angle) * baseRadius
          return (
            <line
              key={i}
              ref={(el) => {
                rayRefs.current[i] = el
              }}
              x1={center}
              y1={center}
              x2={x2}
              y2={y2}
              stroke={RAY_COLORS[i % RAY_COLORS.length]}
              strokeWidth={1.5}
              strokeLinecap="round"
              opacity={0.75}
            />
          )
        })}
        <circle
          cx={center}
          cy={center}
          r={baseRadius * 0.32}
          fill="none"
          stroke="var(--color-sand)"
          strokeOpacity={0.25}
        />
        <circle
          cx={center}
          cy={center}
          r={baseRadius * 0.62}
          fill="none"
          stroke="var(--color-sand)"
          strokeOpacity={0.15}
        />
      </motion.g>
    </svg>
  )
}
