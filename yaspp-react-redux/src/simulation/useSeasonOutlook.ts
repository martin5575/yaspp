import { useEffect, useState } from 'react'
import { leagueOutlookInput, type LeagueTeamResult, type Match } from '../model'

export type OutlookState =
  | { status: 'idle' | 'over' | 'error' }
  | { status: 'running'; progress: number }
  | { status: 'done'; results: Record<string, LeagueTeamResult>; nPaths: number }

type OutlookValue = { results: Record<string, LeagueTeamResult>; nPaths: number }

// Results per data state: switching the columns off and on again, or another
// render, does not simulate again.
const cache = new Map<string, OutlookValue>()

// Simulates the rest of the league season in a worker (dyn defaults) while
// `enabled`. `key` must change whenever the input changes.
export function useSeasonOutlook(
  enabled: boolean,
  key: string,
  seasonMatches: Match[],
  opts: Parameters<typeof leagueOutlookInput>[1]
): OutlookState {
  const [state, setState] = useState<OutlookState>(() => (cache.has(key) ? { status: 'done', ...cache.get(key)! } : { status: 'idle' }))

  useEffect(() => {
    if (!enabled) return undefined
    if (cache.has(key)) {
      setState({ status: 'done', ...cache.get(key)! })
      return undefined
    }
    const input = leagueOutlookInput(seasonMatches, opts)
    if (!input) {
      setState({ status: 'over' })
      return undefined
    }
    setState({ status: 'running', progress: 0 })
    const worker = new Worker(new URL('./simulationWorker.ts', import.meta.url), { type: 'module' })
    worker.onmessage = (e) => {
      if (e.data.type === 'progress') {
        setState({ status: 'running', progress: e.data.completed / e.data.total })
      } else if (e.data.type === 'result') {
        const value = { results: e.data.results, nPaths: e.data.nPaths }
        cache.set(key, value)
        setState({ status: 'done', ...value })
        worker.terminate()
      }
    }
    worker.onerror = (err) => {
      console.error('Simulation fehlgeschlagen', err)
      setState({ status: 'error' })
      worker.terminate()
    }
    worker.postMessage(input)
    return () => worker.terminate()
    // seasonMatches / opts are described by `key`
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, key])

  return state
}
