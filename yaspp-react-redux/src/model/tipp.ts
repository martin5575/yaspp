// Kicktipp: points of a tip under a points scheme, the tip with the highest
// expected points and close alternatives to it.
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

// Points for the exact result, the right goal difference and the right
// tendency. A draw tip on a different draw scores the tendency points (the
// goal difference of a draw is always 0, so it would otherwise be "diff").
export interface PointsScheme {
  exact: number
  diff: number
  tendency: number
}

export const DEFAULT_SCHEME: PointsScheme = { exact: 4, diff: 3, tendency: 2 }

export const POINTS_SCHEMES: { id: string; label: string; scheme: PointsScheme }[] = [
  { id: '4-3-2', label: '4/3/2 (Kicktipp-Standard)', scheme: DEFAULT_SCHEME },
  { id: '3-2-1', label: '3/2/1', scheme: { exact: 3, diff: 2, tendency: 1 } },
  { id: '3-1-1', label: '3/1 (Ergebnis/Tendenz)', scheme: { exact: 3, diff: 1, tendency: 1 } },
  { id: '5-3-2', label: '5/3/2', scheme: { exact: 5, diff: 3, tendency: 2 } },
]

export const schemeLabel = (s: PointsScheme): string =>
  s.diff === s.tendency ? `${s.exact}/${s.tendency}` : `${s.exact}/${s.diff}/${s.tendency}`

// A valid scheme has non-negative points with exact ≥ diff ≥ tendency
export function isValidScheme(s: unknown): s is PointsScheme {
  if (!s || typeof s !== 'object') return false
  const { exact, diff, tendency } = s as PointsScheme
  return [exact, diff, tendency].every((x) => Number.isFinite(x) && x >= 0) && exact >= diff && diff >= tendency
}

export function getPointsForTipp(
  observedHg: number,
  observedAg: number,
  tippedHg: number,
  tippedAg: number,
  scheme: PointsScheme = DEFAULT_SCHEME
): number {
  if (observedHg === tippedHg && observedAg === tippedAg) return scheme.exact
  if (observedHg === observedAg && tippedHg === tippedAg) return scheme.tendency
  if (observedHg - observedAg === tippedHg - tippedAg) return scheme.diff
  if ((observedHg > observedAg && tippedHg > tippedAg) || (observedHg < observedAg && tippedHg < tippedAg)) return scheme.tendency
  return 0
}

export function calcExpectedPointsForResult(
  hg: number,
  ag: number,
  probs: ResultMatrix,
  numberOfGoals: number[],
  scheme: PointsScheme = DEFAULT_SCHEME
): number {
  let expectedValue = 0
  for (const x of numberOfGoals) {
    for (const y of numberOfGoals) expectedValue += probs[x][y] * getPointsForTipp(x, y, hg, ag, scheme)
  }
  return expectedValue
}

export function calcExpectedPointsForAllResults(
  hg: number,
  ag: number,
  numberOfGoals: number[],
  scheme: PointsScheme = DEFAULT_SCHEME
): number[][] {
  const probs = calcResultProbs(hg, ag, numberOfGoals.length, 0.01)
  const result: number[][] = []
  for (const x of numberOfGoals) {
    result[x] = []
    for (const y of numberOfGoals) result[x][y] = calcExpectedPointsForResult(x, y, probs, numberOfGoals, scheme)
  }
  return result
}

export function getTopTippResults(
  hg: number,
  ag: number,
  numberOfGoals: number[],
  numberOfResults: number,
  scheme: PointsScheme = DEFAULT_SCHEME
): Tipp[] {
  return rankTipps(calcExpectedPointsForAllResults(hg, ag, numberOfGoals, scheme), numberOfGoals, numberOfResults)
}

// Best tips of a prediction: from its own score matrix when it has one
// (match-flow model), else from the expected goals
export function getTopTippsForStats(
  stats: ExpectedGoals,
  numberOfGoals: number[] = TIPP_GOALS,
  numberOfResults = 1,
  scheme: PointsScheme = DEFAULT_SCHEME
): Tipp[] {
  return stats.matrix
    ? getTopTippsFromMatrix(stats.matrix, numberOfGoals, numberOfResults, scheme)
    : getTopTippResults(stats.home as number, stats.away as number, numberOfGoals, numberOfResults, scheme)
}

// Best tips for any score distribution (e.g. the match-flow model)
export function getTopTippsFromMatrix(
  probs: ResultMatrix,
  numberOfGoals: number[] = TIPP_GOALS,
  numberOfResults = 1,
  scheme: PointsScheme = DEFAULT_SCHEME
): Tipp[] {
  const expectedPoints: number[][] = []
  for (const x of numberOfGoals) {
    expectedPoints[x] = []
    for (const y of numberOfGoals) expectedPoints[x][y] = calcExpectedPointsForResult(x, y, probs, numberOfGoals, scheme)
  }
  return rankTipps(expectedPoints, numberOfGoals, numberOfResults)
}

function rankTipps(expectedPoints: number[][], numberOfGoals: number[], numberOfResults: number): Tipp[] {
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

export function getTopTippResult(
  hg: number,
  ag: number,
  numberOfGoals: number[],
  scheme: PointsScheme = DEFAULT_SCHEME
): Tipp {
  return getTopTippResults(hg, ag, numberOfGoals, 1, scheme)[0]
}

// Recommended tip for a model prediction. Fixed models (2:1, p-p, …) tip their
// fixed result; goal-based models the result with the highest expected
// Kicktipp points. Returns null when the model has no prediction.
export function getRecommendedTipp(
  stats: ExpectedGoals | null | undefined,
  scheme: PointsScheme = DEFAULT_SCHEME,
  numberOfGoals = TIPP_GOALS
): Tipp | null {
  return getTippAdvice(stats, scheme, 0, numberOfGoals)?.tipp ?? null
}

// A tip is "close" when the second-best result is at most this many expected
// points behind the best one. In the BL backtest (dyn, 4/3/2) the gap is below
// 0.01 for about 20 % of the matches (median 0.024, 0.05 would flag 85 %).
export const CLOSE_TIPP_MARGIN = 0.01

export interface TippAdvice {
  tipp: Tipp
  // second-best tip when it is within `margin` expected points, else null
  alternative: Tipp | null
}

export function getTippAdvice(
  stats: ExpectedGoals | null | undefined,
  scheme: PointsScheme = DEFAULT_SCHEME,
  margin = CLOSE_TIPP_MARGIN,
  numberOfGoals = TIPP_GOALS
): TippAdvice | null {
  if (!stats || stats.home == null || stats.away == null) return null
  if (stats.isFixed) {
    const tipp = { fullTimeHome: stats.home, fullTimeAway: stats.away, result: `${stats.home}:${stats.away}`, expectedPoints: null }
    return { tipp, alternative: null }
  }
  const [best, second] = getTopTippsForStats(stats, numberOfGoals, 2, scheme)
  const gap = (best.expectedPoints as number) - (second.expectedPoints as number)
  return { tipp: best, alternative: margin > 0 && gap <= margin ? second : null }
}

// Kicktipp points of a tip for a finished match, else null
export function getEarnedPoints(
  match: Match | null | undefined,
  tipp: Pick<Tipp, 'fullTimeHome' | 'fullTimeAway'> | null | undefined,
  scheme: PointsScheme = DEFAULT_SCHEME
): number | null {
  if (!tipp || !match?.isFinished) return null
  const hg = Number(match.fullTimeHome)
  const ag = Number(match.fullTimeAway)
  if (!Number.isFinite(hg) || !Number.isFinite(ag) || match.fullTimeHome === '-') return null
  return getPointsForTipp(hg, ag, tipp.fullTimeHome, tipp.fullTimeAway, scheme)
}
