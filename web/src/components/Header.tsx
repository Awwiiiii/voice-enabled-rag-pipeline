import { useEffect, useState } from 'react'
import { getHealth } from '../lib/api'

const NAV = [
  { href: '#ask', label: 'Ask' },
  { href: '#architecture', label: 'Architecture' },
  { href: '#chunking', label: 'Chunking' },
  { href: '#guardrails', label: 'Guardrails' },
  { href: '#benchmarks', label: 'Benchmarks' },
]

export default function Header({ githubUrl }: { githubUrl: string }) {
  const [status, setStatus] = useState<'loading' | 'ok' | 'down'>('loading')
  const [chunkCount, setChunkCount] = useState<number | null>(null)

  useEffect(() => {
    let cancelled = false
    async function poll() {
      try {
        const health = await getHealth()
        if (cancelled) return
        setStatus(health.status === 'ok' && health.index_loaded ? 'ok' : 'down')
        setChunkCount(health.chunk_count)
      } catch {
        if (!cancelled) setStatus('down')
      }
    }
    poll()
    const id = setInterval(poll, 30_000)
    return () => {
      cancelled = true
      clearInterval(id)
    }
  }, [])

  const dotColor =
    status === 'ok' ? 'bg-uv-lime' : status === 'down' ? 'bg-uv-magenta' : 'bg-sand/40'

  return (
    <header className="sticky top-0 z-40 border-b border-sand/10 bg-ink/80 backdrop-blur-md">
      <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
        <a href="#top" className="font-display text-lg font-semibold tracking-tight text-sand">
          Voice<span className="text-uv-lime">RAG</span>
        </a>

        <nav className="hidden gap-6 md:flex">
          {NAV.map((item) => (
            <a
              key={item.href}
              href={item.href}
              className="font-body text-sm text-sand/70 transition-colors hover:text-uv-lime"
            >
              {item.label}
            </a>
          ))}
        </nav>

        <div className="flex items-center gap-4">
          <span className="hidden items-center gap-2 font-mono text-xs text-sand/60 sm:flex">
            <span className={`h-2 w-2 rounded-full ${dotColor}`} aria-hidden="true" />
            {status === 'loading' && 'connecting…'}
            {status === 'ok' && `${chunkCount?.toLocaleString() ?? '—'} chunks indexed`}
            {status === 'down' && 'backend offline'}
          </span>
          <a
            href={githubUrl}
            target="_blank"
            rel="noreferrer"
            className="font-mono text-xs text-sand/70 underline decoration-sand/30 underline-offset-4 hover:text-uv-lime"
          >
            GitHub
          </a>
        </div>
      </div>
    </header>
  )
}
