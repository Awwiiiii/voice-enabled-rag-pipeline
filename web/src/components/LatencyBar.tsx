import { motion } from 'motion/react'
import type { LatencyBreakdown } from '../lib/api'

const SEGMENTS: { key: keyof LatencyBreakdown; label: string; color: string }[] = [
  { key: 'stt_ms', label: 'STT', color: 'bg-sand/50' },
  { key: 'retrieval_ms', label: 'retrieval', color: 'bg-azulejo' },
  { key: 'generation_ms', label: 'generation', color: 'bg-uv-lime' },
  { key: 'guardrail_ms', label: 'guardrail', color: 'bg-laterite' },
]

export default function LatencyBar({ latency }: { latency: LatencyBreakdown }) {
  const known =
    latency.stt_ms + latency.retrieval_ms + latency.generation_ms + latency.guardrail_ms
  const denom = Math.max(latency.total_ms, known, 1)
  const pipelineMs = Math.max(0, latency.total_ms - latency.stt_ms)
  const inBudget = pipelineMs < 200

  return (
    <div>
      <div className="flex items-center justify-between">
        <p className="font-mono text-[11px] uppercase tracking-widest text-sand/50">
          latency breakdown
        </p>
        <span
          className={`rounded-full px-2.5 py-0.5 font-mono text-[11px] font-medium ${
            inBudget ? 'bg-uv-lime/15 text-uv-lime' : 'bg-uv-magenta/15 text-uv-magenta'
          }`}
        >
          {pipelineMs.toFixed(0)}ms pipeline · {inBudget ? 'in budget' : 'over budget'}
        </span>
      </div>

      <div className="mt-2 flex h-3 w-full overflow-hidden rounded-full bg-ink-raised">
        {SEGMENTS.map((seg) => {
          const value = latency[seg.key]
          if (!value || value <= 0) return null
          const pct = (value / denom) * 100
          return (
            <motion.div
              key={seg.key}
              className={seg.color}
              initial={{ width: 0 }}
              animate={{ width: `${pct}%` }}
              transition={{ duration: 0.6, ease: 'easeOut' }}
              title={`${seg.label}: ${value.toFixed(1)}ms`}
            />
          )
        })}
      </div>

      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 font-mono text-[11px] text-sand/60">
        {SEGMENTS.map((seg) => {
          const value = latency[seg.key]
          if (!value || value <= 0) return null
          return (
            <span key={seg.key}>
              {seg.label} <span className="text-sand/90">{value.toFixed(1)}ms</span>
            </span>
          )
        })}
        <span>
          total <span className="text-sand/90">{latency.total_ms.toFixed(1)}ms</span>
        </span>
      </div>
    </div>
  )
}
