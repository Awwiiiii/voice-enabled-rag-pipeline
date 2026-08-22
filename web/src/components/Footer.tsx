export default function Footer({ githubUrl }: { githubUrl: string }) {
  return (
    <footer className="border-t border-sand/10 px-6 py-10">
      <div className="mx-auto flex max-w-6xl flex-col items-center gap-3 text-center">
        <p className="font-mono text-xs uppercase tracking-[0.3em] text-uv-lime">#RAGInGoa</p>
        <p className="font-body text-sm text-sand/60">
          VoiceRAG — built for Hacker House Goa 2026. Hybrid BM25 + FAISS retrieval, four
          chunking strategies, Sarvam STT, Gemini Flash.
        </p>
        <div className="flex gap-4 font-mono text-xs text-sand/50">
          <a href={githubUrl} target="_blank" rel="noreferrer" className="hover:text-uv-lime">
            GitHub
          </a>
          <a href="#top" className="hover:text-uv-lime">
            back to top
          </a>
        </div>
      </div>
    </footer>
  )
}
