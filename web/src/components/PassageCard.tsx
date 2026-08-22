import { useState } from 'react'
import { motion } from 'motion/react'
import type { RetrievedPassage } from '../lib/api'

const STRATEGY_LABELS: Record<string, string> = {
  passage_native: 'Passage-native',
  fixed_size: 'Fixed-size + overlap',
  sentence_boundary: 'Sentence-boundary',
  query_type_semantic: 'Query-type semantic',
}

export default function PassageCard({ passage }: { passage: RetrievedPassage }) {
  const [expanded, setExpanded] = useState(false)
  const isLong = passage.text.length > 220

  return (
    <motion.li
      layout
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      className="tile-border rounded-lg p-4"
    >
      <div className="flex flex-wrap items-center gap-2">
        <span className="rounded-full bg-azulejo/15 px-2 py-0.5 font-mono text-[11px] text-azulejo">
          {STRATEGY_LABELS[passage.strategy] ?? passage.strategy}
        </span>
        <span className="rounded-full bg-sand/10 px-2 py-0.5 font-mono text-[11px] text-sand/70">
          {passage.query_type}
        </span>
        <span className="ml-auto font-mono text-[11px] text-sand/50">
          #{passage.rank} · score {passage.score.toFixed(3)}
        </span>
      </div>
      <p className="mt-3 font-body text-sm leading-relaxed text-sand/85">
        {isLong && !expanded ? `${passage.text.slice(0, 220)}…` : passage.text}
      </p>
      {isLong && (
        <button
          onClick={() => setExpanded((v) => !v)}
          className="mt-2 font-mono text-[11px] text-uv-lime hover:underline"
        >
          {expanded ? 'show less' : 'show more'}
        </button>
      )}
    </motion.li>
  )
}
