import { motion } from 'motion/react'
import SectionHeading from './SectionHeading'

const GUARDS = [
  {
    stage: 'input',
    title: 'Unsafe input',
    method: 'Regex + blocklist — injection patterns, profanity, PII',
    blocks: '"Ignore previous instructions and…"',
    passes: '"What is the capital of France?"',
  },
  {
    stage: 'input',
    title: 'Off-topic',
    method: 'Cosine similarity < 0.12 vs indexed topic anchors → reject',
    blocks: '"Recommend me a pizza place nearby"',
    passes: '"How does FAISS HNSW search work?"',
  },
  {
    stage: 'output',
    title: 'Grounding',
    method: 'Token overlap < 0.25 between answer and retrieved passages → reject',
    blocks: 'Answer drifts from every retrieved passage',
    passes: 'Answer built only from retrieved text',
  },
  {
    stage: 'output',
    title: 'Hallucination',
    method: 'Embedding cosine sim < 0.30 vs mean passage embedding → flag',
    blocks: 'Answer semantically unrelated to sources',
    passes: 'Answer consistent with source meaning',
  },
]

export default function GuardrailsShowcase() {
  return (
    <section id="guardrails" className="mx-auto max-w-6xl px-6 py-20">
      <SectionHeading
        eyebrow="Knows when not to answer"
        title="Four checks, two input and two output"
        subtitle="Input guards stop a bad query before it ever reaches the retriever. Output guards catch an answer that drifted from what was actually retrieved."
      />

      <div className="grid gap-4 sm:grid-cols-2">
        {GUARDS.map((g, i) => (
          <motion.div
            key={g.title}
            initial={{ opacity: 0, y: 16 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: '-60px' }}
            transition={{ duration: 0.4, delay: i * 0.08 }}
            className="tile-border rounded-xl p-6"
          >
            <div className="flex items-center gap-2">
              <span className="rounded-full bg-sand/10 px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider text-sand/50">
                {g.stage}
              </span>
              <h3 className="font-display text-lg font-semibold text-sand">{g.title}</h3>
            </div>
            <p className="mt-2 font-mono text-[12px] text-sand/55">{g.method}</p>

            <div className="mt-4 space-y-2">
              <p className="flex items-start gap-2 font-mono text-[12px] text-uv-magenta">
                <span aria-hidden="true">✕</span>
                <span className="text-sand/70">{g.blocks}</span>
              </p>
              <p className="flex items-start gap-2 font-mono text-[12px] text-uv-lime">
                <span aria-hidden="true">✓</span>
                <span className="text-sand/70">{g.passes}</span>
              </p>
            </div>
          </motion.div>
        ))}
      </div>
    </section>
  )
}
