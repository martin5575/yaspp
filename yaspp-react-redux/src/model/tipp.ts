// Kicktipp: points of a tip and the tip with the highest expected points.
import type { ExpectedGoals, Match } from './types.ts'
import { calcResultProbs, type ResultMatrix } from './probs.ts'

// Results considered for tip recommendations: 0…6 goals per team
export const TIPP_GOALS = [0, 1, 2, 3, 4, 5, 6]

export interface Tipp {
  fullTimeHome: number
  fullTimeAway: number
  result: string
  expectedPoints: number | null
}

// Standard Kicktipp scheme: 4 exact, 3 goal difference, 2 tendency (draws:
// 2, since a draw with the right difference is the exact result or a draw)
export function getPointsForTipp(observedHg: number, observedAg: number, tippedHg: number, tippedAg: number): number {
  if (observedHg === tippedHg && observedAg === tippedAg) return 4
  if (observedHg === observedAg && tippedHg === tippedAg) return 2
  if (observedHg - observedAg === tippedHg - tippedAg) return 3
  if ((observedHg > observedAg && tippedHg > tippedAg) || (observedHg < observedAg && tippedHg < tippedAg)) return 2
  return 0
}

export function calcExpectedPointsForResult(hg: number, ag: number, probs: ResultMatrix, numberOfGoals: number[]): number {
  let expectedValue = 0
  for (const x of numberOfGoals) {
    for (const y of numberOfGoals) expectedValue += probs[x][y] * getPointsForTipp(x, y, hg, ag)
  }
  return expectedValue
}

export function calcExpectedPointsForAllResults(hg: number, ag: number, numberOfGoals: number[]): number[][] {
  const probs = calcResultProbs(hg, ag, numberOfGoals.length, 0.01)
  const result: number[][] = []
  for (const x of numberOfGoals) {
    result[x] = []
    for (const y of numberOfGoals) result[x][y] = calcExpectedPointsForResult(x, y, probs, numberOfGoals)
  }
  return result
}

export function getTopTippResults(hg: number, ag: number, numberOfGoals: number[], numberOfResults: number): Tipp[] {
  const expectedPoints = calcExpectedPointsForAllResults(hg, ag, numberOfGoals)
  const list: Tipp[] = []
  for (const x of numberOfGoals) {
    for (const y of numberOfGoals) {
      list.push({ expectedPoints: expectedPoints[x][y], result: `${x}:${y}`, fullTimeHome: x, fullTimeAway: y })
    }
  }
  // stable sort: equal values keep the 0:0, 0:1, … order
  list.sort((a, b) => (b.expectedPoints as number) - (a.expectedPoints as number))
  return list.slice(0, numberOfResults)
}

export function getTopTippResult(hg: number, ag: number, numberOfGoals: number[]): Tipp {
  return getTopTippResults(hg, ag, numberOfGoals, 1)[0]
}

// Recommended tip for a model prediction. Fixed models (2:1, p-p, …) tip their
// fixed result; goal-based models the result with the highest expected
// Kicktipp points. Returns null when the model has no prediction.
export function getRecommendedTipp(stats: ExpectedGoals | null | undefined, numberOfGoals = TIPP_GOALS): Tipp | null {
  if (!stats || stats.home == null || stats.away == null) return null
  if (stats.isFixed) {
    return { fullTimeHome: stats.home, fullTimeAway: stats.away, result: `${stats.home}:${stats.away}`, expectedPoints: null }
  }
  return getTopTippResult(stats.home, stats.away, numberOfGoals)
}

// Kicktipp points of a tip for a finished match, else null
export function getEarnedPoints(match: Match | null | undefined, tipp: Tipp | null | undefined): number | null {
  if (!tipp || !match?.isFinished) return null
  const hg = Number(match.fullTimeHome)
  const ag = Number(match.fullTimeAway)
  if (!Number.isFinite(hg) || !Number.isFinite(ag) || match.fullTimeHome === '-') return null
  return getPointsForTipp(hg, ag, tipp.fullTimeHome, tipp.fullTimeAway)
}
