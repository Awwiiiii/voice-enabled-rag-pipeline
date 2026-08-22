import { useState } from 'react'
import { motion } from 'motion/react'
import { useAudioRecorder } from '../hooks/useAudioRecorder'
import { queryText, voiceQuery, type RAGResponse } from '../lib/api'
import Mandala from './Mandala'

type ButtonState = 'idle' | 'processing'

export default function Hero({
  onResult,
  onLoadingChange,
  onError,
}: {
  onResult: (r: RAGResponse) => void
  onLoadingChange: (loading: boolean) => void
  onError: (message: string) => void
}) {
  const { isRecording, error: micError, analyserRef, startRecording, stopRecording } =
    useAudioRecorder()
  const [state, setState] = useState<ButtonState>('idle')
  const [textValue, setTextValue] = useState('')

  async function handleMicClick() {
    if (state === 'processing') return
    if (!isRecording) {
      await startRecording()
      return
    }
    setState('processing')
    onLoadingChange(true)
    try {
      const recorded = await stopRecording()
      if (!recorded) {
        onError('No audio captured — try holding the mic a little longer.')
        return
      }
      const result = await voiceQuery(recorded.blob, recorded.mimeType)
      onResult(result)
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Voice query failed.')
    } finally {
      onLoadingChange(false)
      setState('idle')
    }
  }

  async function handleTextSubmit(e: React.FormEvent) {
    e.preventDefault()
    const trimmed = textValue.trim()
    if (!trimmed || state === 'processing') return
    setState('processing')
    onLoadingChange(true)
    try {
      const result = await queryText(trimmed)
      onResult(result)
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Query failed.')
    } finally {
      onLoadingChange(false)
      setState('idle')
    }
  }

  const hint = isRecording
    ? 'Listening — tap again to stop'
    : state === 'processing'
      ? 'Thinking…'
      : 'Tap to ask a question out loud'

  return (
    <section id="ask" className="relative overflow-hidden px-6 pb-20 pt-28 md:pt-36">
      <div className="mx-auto flex max-w-3xl flex-col items-center text-center">
        <motion.p
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5 }}
          className="font-mono text-xs uppercase tracking-[0.35em] text-uv-lime"
        >
          #RAGInGoa · Hacker House Goa 2026
        </motion.p>

        <motion.h1
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, delay: 0.08 }}
          className="mt-4 font-display text-5xl font-semibold leading-[1.05] text-sand md:text-7xl"
        >
          Ask it out loud.
        </motion.h1>
        <motion.p
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, delay: 0.16 }}
          className="mt-4 max-w-xl font-body text-sand/70"
        >
          Speech-to-text, hybrid BM25 + FAISS retrieval, and a grounded answer —
          the full pipeline runs in under 200ms.
        </motion.p>

        <div className="relative mt-14 flex h-[280px] w-[280px] items-center justify-center">
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <Mandala analyserRef={analyserRef} active={isRecording} size={280} />
          </div>

          <motion.button
            type="button"
            onClick={handleMicClick}
            disabled={state === 'processing'}
            aria-label={isRecording ? 'Stop recording' : 'Start recording your question'}
            animate={
              isRecording
                ? { scale: [1, 1.06, 1] }
                : state === 'idle'
                  ? { scale: [1, 1.02, 1] }
                  : {}
            }
            transition={{ duration: isRecording ? 1.1 : 2.6, repeat: Infinity, ease: 'easeInOut' }}
            className={`relative z-10 flex h-24 w-24 items-center justify-center rounded-full border transition-colors disabled:cursor-not-allowed ${
              isRecording
                ? 'border-uv-magenta bg-uv-magenta/10 text-uv-magenta shadow-[0_0_40px_-8px_var(--color-uv-magenta)]'
                : 'border-uv-lime bg-uv-lime/10 text-uv-lime shadow-[0_0_40px_-8px_var(--color-uv-lime)]'
            }`}
          >
            {state === 'processing' ? (
              <span className="h-6 w-6 animate-spin rounded-full border-2 border-current border-t-transparent" />
            ) : isRecording ? (
              <svg viewBox="0 0 24 24" width={26} height={26} fill="currentColor" aria-hidden="true">
                <rect x="6" y="6" width="12" height="12" rx="2" />
              </svg>
            ) : (
              <svg
                viewBox="0 0 24 24"
                width={28}
                height={28}
                fill="none"
                stroke="currentColor"
                strokeWidth={1.8}
                aria-hidden="true"
              >
                <rect x="9" y="2" width="6" height="12" rx="3" />
                <path d="M5 10a7 7 0 0 0 14 0M12 19v3M9 22h6" />
              </svg>
            )}
          </motion.button>
        </div>

        <p className="mt-5 font-mono text-xs text-sand/50">{hint}</p>
        {micError && <p className="mt-2 font-mono text-xs text-uv-magenta">{micError}</p>}

        <form onSubmit={handleTextSubmit} className="mt-8 flex w-full max-w-md gap-2">
          <input
            value={textValue}
            onChange={(e) => setTextValue(e.target.value)}
            placeholder="…or type your question"
            maxLength={500}
            className="flex-1 rounded-full border border-sand/15 bg-ink-raised px-4 py-2.5 font-body text-sm text-sand placeholder:text-sand/35 focus:border-uv-lime focus:outline-none"
          />
          <button
            type="submit"
            disabled={state === 'processing' || !textValue.trim()}
            className="rounded-full bg-uv-lime px-5 py-2.5 font-mono text-xs font-semibold text-ink transition-opacity disabled:opacity-40"
          >
            Ask
          </button>
        </form>
      </div>
    </section>
  )
}
