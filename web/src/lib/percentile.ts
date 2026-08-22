// Mirrors benchmark.py's percentile()/print_report() exactly so the numbers
// shown on the dashboard always match what `python benchmark.py` prints in
// the terminal.

export interface BenchmarkEntry {
  query: string
  retrieval_ms?: number
  generation_ms?: number
  guardrail_ms?: number
  total_ms: number
  guardrail_passed?: boolean
  error?: string | number
}

export function percentile(data: number[], p: number): number {
  if (data.length === 0) return 0
  const sorted = [...data].sort((a, b) => a - b)
  const idx = Math.max(0, Math.floor((sorted.length * p) / 100) - 1)
  return Math.round(sorted[idx] * 100) / 100
}

const STAGES = ['retrieval_ms', 'generation_ms', 'guardrail_ms', 'total_ms'] as const
export type Stage = (typeof STAGES)[number]

export interface StageSummary {
  stage: Stage
  p50: number
  p70: number
  p100: number
  mean: number
}

export interface BenchmarkSummary {
  n: number
  errorCount: number
  guardrailPassRate: number // 0-100
  underBudgetPct: number // % of successful queries with total_ms < 200
  stages: StageSummary[]
}

export function summarizeBenchmark(results: BenchmarkEntry[]): BenchmarkSummary {
  const successful = results.filter((r) => r.error === undefined)
  const stages: StageSummary[] = STAGES.map((stage) => {
    const vals = successful
      .map((r) => r[stage])
      .filter((v): v is number => typeof v === 'number')
    const mean = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : 0
    return {
      stage,
      p50: percentile(vals, 50),
      p70: percentile(vals, 70),
      p100: percentile(vals, 100),
      mean: Math.round(mean * 100) / 100,
    }
  })

  const guardPassed = successful.filter((r) => r.guardrail_passed).length
  const underBudget = successful.filter((r) => r.total_ms < 200).length

  return {
    n: results.length,
    errorCount: results.length - successful.length,
    guardrailPassRate: successful.length ? Math.round((100 * guardPassed) / successful.length) : 0,
    underBudgetPct: successful.length ? Math.round((100 * underBudget) / successful.length) : 0,
    stages,
  }
}
