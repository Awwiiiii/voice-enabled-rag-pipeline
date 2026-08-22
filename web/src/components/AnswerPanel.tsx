import { AnimatePresence, motion } from 'motion/react'
import type { RAGResponse } from '../lib/api'
import LatencyBar from './LatencyBar'
import PassageCard from './PassageCard'

export default function AnswerPanel({
  response,
  isLoading,
}: {
  response: RAGResponse | null
  isLoading: boolean
}) {
  return (
    <div
      id="answer-panel"
      className="tile-border min-h-[220px] rounded-2xl p-6 md:p-8"
      aria-live="polite"
    >
      <AnimatePresence mode="wait">
        {isLoading ? (
          <motion.div
            key="loading"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="flex flex-col gap-3"
          >
            <div className="h-3 w-1/3 animate-pulse rounded bg-sand/10" />
            <div className="h-5 w-2/3 animate-pulse rounded bg-sand/10" />
            <div className="h-20 w-full animate-pulse rounded bg-sand/10" />
            <p className="font-mono text-xs text-sand/50">
              transcribing → retrieving → generating…
            </p>
          </motion.div>
        ) : !response ? (
          <motion.div
            key="idle"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="flex h-full flex-col items-center justify-center py-10 text-center"
          >
            <p className="font-mono text-sm text-sand/40">
              Ask a question above — the grounded answer, its sources, and the
              latency breakdown will show up here.
            </p>
          </motion.div>
        ) : (
          <motion.div
            key="result"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            className="space-y-5"
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <p className="font-mono text-sm text-azulejo">&ldquo;{response.query}&rdquo;</p>
              <span
                className={`shrink-0 rounded-full px-2.5 py-0.5 font-mono text-[11px] font-medium ${
                  response.guardrail_passed
                    ? 'bg-uv-lime/15 text-uv-lime'
                    : 'bg-uv-magenta/15 text-uv-magenta'
                }`}
              >
                {response.guardrail_passed ? 'grounded ✓' : 'guardrail triggered'}
              </span>
            </div>

            <p className="font-display text-xl leading-snug text-sand md:text-2xl">
              {response.answer}
            </p>

            {!response.guardrail_passed && response.guardrail_note && (
              <p className="font-mono text-xs text-uv-magenta/80">{response.guardrail_note}</p>
            )}

            <LatencyBar latency={response.latency} />

            {response.passages.length > 0 ? (
              <div>
                <p className="mb-2 font-mono text-[11px] uppercase tracking-widest text-sand/50">
                  retrieved passages
                </p>
                <ul className="grid gap-3 sm:grid-cols-2">
                  {response.passages.map((p) => (
                    <PassageCard key={`${p.rank}-${p.strategy}`} passage={p} />
                  ))}
                </ul>
              </div>
            ) : (
              <p className="font-mono text-xs text-sand/40">
                No passages were retrieved — the query was stopped by a guardrail before
                reaching the retriever.
              </p>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
