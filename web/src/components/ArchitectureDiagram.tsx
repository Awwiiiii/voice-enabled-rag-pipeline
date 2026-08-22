import { motion } from 'motion/react'
import SectionHeading from './SectionHeading'

const NODES = [
  { title: 'Voice input', subtitle: 'Browser mic · MediaRecorder', color: 'text-sand' },
  { title: 'Sarvam STT', subtitle: 'saaras:v3 · retried w/ backoff', color: 'text-azulejo' },
  { title: 'Guardrail', subtitle: 'unsafe input · off-topic', color: 'text-uv-magenta' },
  { title: 'Hybrid retrieval', subtitle: 'BM25 + FAISS HNSW → RRF', color: 'text-uv-lime' },
  { title: 'Guardrail', subtitle: 'grounding · hallucination', color: 'text-uv-magenta' },
  { title: 'Gemini Flash', subtitle: 'context-only generation', color: 'text-azulejo' },
  { title: 'Answer', subtitle: 'with latency + citations', color: 'text-sand' },
]

export default function ArchitectureDiagram() {
  return (
    <section id="architecture" className="mx-auto max-w-6xl px-6 py-20">
      <SectionHeading
        eyebrow="Structured harness"
        title="One request, seven checkpoints"
        subtitle="Every query runs through the same orchestrated sequence — retried, timed stage-by-stage, and stopped early the moment a guardrail fails."
      />

      <div className="flex flex-col md:flex-row md:flex-wrap md:items-stretch">
        {NODES.map((node, i) => (
          <div key={node.title + i} className="flex items-stretch md:flex-1">
            <motion.div
              initial={{ opacity: 0, y: 14 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: '-60px' }}
              transition={{ duration: 0.4, delay: (i % 7) * 0.06 }}
              className="tile-border flex min-w-[150px] flex-1 flex-col justify-center rounded-lg px-4 py-4"
            >
              <p className={`font-display text-sm font-semibold ${node.color}`}>{node.title}</p>
              <p className="mt-1 font-mono text-[11px] text-sand/50">{node.subtitle}</p>
            </motion.div>

            {i < NODES.length - 1 && (
              <motion.div
                initial={{ opacity: 0 }}
                whileInView={{ opacity: 1 }}
                viewport={{ once: true, margin: '-60px' }}
                transition={{ duration: 0.3, delay: (i % 7) * 0.06 + 0.15 }}
                className="flex shrink-0 items-center justify-center px-2 py-2 text-sand/30 md:px-1"
                aria-hidden="true"
              >
                <span className="md:hidden">↓</span>
                <span className="hidden md:inline">→</span>
              </motion.div>
            )}
          </div>
        ))}
      </div>
    </section>
  )
}
