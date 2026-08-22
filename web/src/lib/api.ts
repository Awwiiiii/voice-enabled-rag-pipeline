// Matches pipeline.py's pydantic models exactly (RAGQuery, RetrievedPassage,
// LatencyBreakdown, RAGResponse) and app.py's routes. Requests use root-relative
// paths ('/query', not an absolute host) so the same code works against the Vite
// dev proxy (vite.config.ts) and the production build served same-origin by
// FastAPI under /ui.

export interface RetrievedPassage {
  text: string
  score: number
  strategy: 'passage_native' | 'fixed_size' | 'sentence_boundary' | 'query_type_semantic' | string
  query_type: string
  rank: number
}

export interface LatencyBreakdown {
  stt_ms: number
  retrieval_ms: number
  generation_ms: number
  guardrail_ms: number
  total_ms: number
}

export interface RAGResponse {
  query: string
  answer: string
  passages: RetrievedPassage[]
  latency: LatencyBreakdown
  guardrail_passed: boolean
  guardrail_note: string
  error?: string | null
}

export interface HealthResponse {
  status: string
  index_loaded: boolean
  chunk_count: number
}

async function parseOrThrow<T>(res: Response): Promise<T> {
  if (!res.ok) {
    let detail = res.statusText
    try {
      const body = await res.json()
      detail = body.detail ?? detail
    } catch {
      // response wasn't JSON — keep statusText
    }
    throw new Error(detail || `Request failed with ${res.status}`)
  }
  return res.json() as Promise<T>
}

export async function getHealth(): Promise<HealthResponse> {
  const res = await fetch('/health')
  return parseOrThrow<HealthResponse>(res)
}

export async function queryText(
  query: string,
  opts: { top_k?: number; use_hnsw?: boolean } = {},
): Promise<RAGResponse> {
  const res = await fetch('/query', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      query,
      top_k: opts.top_k ?? 5,
      use_hnsw: opts.use_hnsw ?? true,
    }),
  })
  return parseOrThrow<RAGResponse>(res)
}

function extFromMime(mime: string): string {
  if (mime.includes('webm')) return 'webm'
  if (mime.includes('ogg')) return 'ogg'
  if (mime.includes('mp4') || mime.includes('mp3') || mime.includes('mpeg')) return 'mp3'
  return 'wav'
}

export async function voiceQuery(blob: Blob, mimeType: string): Promise<RAGResponse> {
  const form = new FormData()
  form.append('audio', blob, `recording.${extFromMime(mimeType)}`)
  const res = await fetch('/voice-query', { method: 'POST', body: form })
  return parseOrThrow<RAGResponse>(res)
}

export async function transcribeAudio(blob: Blob, mimeType: string): Promise<{ transcript: string }> {
  const form = new FormData()
  form.append('audio', blob, `recording.${extFromMime(mimeType)}`)
  const res = await fetch('/transcribe', { method: 'POST', body: form })
  return parseOrThrow<{ transcript: string }>(res)
}
