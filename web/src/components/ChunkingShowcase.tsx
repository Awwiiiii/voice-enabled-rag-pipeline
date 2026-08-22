import { motion } from 'motion/react'
import SectionHeading from './SectionHeading'

const STRATEGIES = [
  {
    n: '01',
    title: 'Passage-native',
    detail: 'One chunk per dataset passage — preserves the original human-split boundaries.',
  },
  {
    n: '02',
    title: 'Fixed-size + overlap',
    detail: '512-char windows with a 128-char stride — dense, overlap-safe coverage of long passages.',
  },
  {
    n: '03',
    title: 'Sentence-boundary',
    detail: 'A 3-sentence sliding window — keeps syntactic meaning intact instead of cutting mid-thought.',
  },
  {
    n: '04',
    title: 'Query-type semantic',
    detail: 'Prepends a [QUERY_TYPE] tag before embedding — separates clusters by topic type at index time.',
  },
]

export default function ChunkingShowcase() {
  return (
    <section id="chunking" className="mx-auto max-w-6xl px-6 py-20">
      <SectionHeading
        eyebrow="Vast, on purpose"
        title="Every passage, chunked four different ways"
        subtitle="Ingestion runs all four strategies over the entire MSMARCO-XI passage set at once, so retrieval can draw from whichever representation fits a given query best."
      />

      <div className="grid gap-4 sm:grid-cols-2">
        {STRATEGIES.map((s, i) => (
          <motion.div
            key={s.n}
            initial={{ opacity: 0, y: 16 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: '-60px' }}
            transition={{ duration: 0.4, delay: i * 0.08 }}
            className="tile-border rounded-xl p-6"
          >
            <p className="font-mono text-xs text-uv-lime">{s.n}</p>
            <h3 className="mt-2 font-display text-lg font-semibold text-sand">{s.title}</h3>
            <p className="mt-2 font-body text-sm text-sand/65">{s.detail}</p>
          </motion.div>
        ))}
      </div>
    </section>
  )
}
