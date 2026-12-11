/* eslint-disable no-restricted-globals */
// Runs the simulation (model/simulate.ts) off the UI thread.
import { simulateLeagueDetailed, simulateTournament } from '../model/simulate.ts'

self.onmessage = (e: MessageEvent) => {
  const data = e.data
  const onProgress = (completed: number, total: number) => self.postMessage({ type: 'progress', completed, total })
  if (data.isTournament) {
    const results = simulateTournament(data, Math.random, onProgress)
    self.postMessage({ type: 'result', tag: data.tag, results, nPaths: data.nPaths, isTournament: true })
  } else {
    const { teams, tracked } = simulateLeagueDetailed(data, Math.random, onProgress)
    self.postMessage({ type: 'result', tag: data.tag, results: teams, tracked, nPaths: data.nPaths, isTournament: false })
  }
}
