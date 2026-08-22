import { useState } from 'react'
import Header from './components/Header'
import Hero from './components/Hero'
import AnswerPanel from './components/AnswerPanel'
import ArchitectureDiagram from './components/ArchitectureDiagram'
import ChunkingShowcase from './components/ChunkingShowcase'
import GuardrailsShowcase from './components/GuardrailsShowcase'
import LatencyDashboard from './components/LatencyDashboard'
import Footer from './components/Footer'
import type { RAGResponse } from './lib/api'

const GITHUB_URL = 'https://github.com/Vedant1607/voice-enabled-rag-pipeline'

function App() {
  const [response, setResponse] = useState<RAGResponse | null>(null)
  const [isLoading, setIsLoading] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  return (
    <div id="top" className="min-h-screen bg-ink text-sand">
      <Header githubUrl={GITHUB_URL} />

      <main>
        <Hero
          onResult={(r) => {
            setErrorMsg(null)
            setResponse(r)
          }}
          onLoadingChange={setIsLoading}
          onError={(msg) => setErrorMsg(msg)}
        />

        <div className="mx-auto -mt-6 max-w-3xl px-6 pb-16">
          {errorMsg && (
            <p className="mb-4 rounded-lg bg-uv-magenta/10 px-4 py-2 font-mono text-xs text-uv-magenta">
              {errorMsg}
            </p>
          )}
          <AnswerPanel response={response} isLoading={isLoading} />
        </div>

        <ArchitectureDiagram />
        <ChunkingShowcase />
        <GuardrailsShowcase />
        <LatencyDashboard />
      </main>

      <Footer githubUrl={GITHUB_URL} />
    </div>
  )
}

export default App
