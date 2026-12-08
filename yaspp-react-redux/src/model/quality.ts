// Forecast quality of the models (log-loss, Brier, hit rate, Kicktipp points,
// calibration), walk-forward over a season.
import type { Match, OutcomeProbs } from './types.ts'
import { hasResult } from './types.ts'
import { aggregateSeasonInfo } from './seasonStats.ts'
import { calcStats, type PredictParams } from './predict.ts'
import { calcWinLossTieProbs } from './probs.ts'
import { getRecommendedTipp, getPointsForTipp, DEFAULT_SCHEME, type PointsScheme } from './tipp.ts'

export const BASE_RATE = 'base'
export const CALIBRATION_BINS = 10
type Outcome = keyof OutcomeProbs
const OUTCOMES: Outcome[] = ['win', 'tie', 'loss']

const outcomeOf = (m: Match): Outcome => {
  const hg = Number(m.fullTimeHome)
  const ag = Number(m.fullTimeAway)
  return hg > ag ? 'win' : hg === ag ? 'tie' : 'loss'
}

interface Bin { n: number; sumP: number; hits: number }
interface Acc { n: number; logLoss: number; brier: number; hits: number; points: number; bins: Bin[] }

export interface QualityResult {
  n: number
  logLoss: number | null
  brier: number | null
  hitRate: number | null
  points: number
  // bin: index of the 10-% probability range (0 = 0–10 %, …)
  calibration: { bin: number; predicted: number; observed: number; n: number }[]
}

const emptyAcc = (): Acc => ({
  n: 0,
  logLoss: 0,
  brier: 0,
  hits: 0,
  points: 0,
  bins: Array.from({ length: CALIBRATION_BINS }, () => ({ n: 0, sumP: 0, hits: 0 })),
})

function addPrediction(acc: Acc, probs: OutcomeProbs, outcome: Outcome, tipPoints: number | null) {
  const p = Math.max(probs[outcome] || 0, 1e-6)
  acc.n++
  acc.logLoss += -Math.log(p)
  acc.brier += OUTCOMES.reduce((s, k) => s + ((probs[k] || 0) - (k === outcome ? 1 : 0)) ** 2, 0)
  const best = OUTCOMES.reduce((a, b) => ((probs[b] || 0) > (probs[a] || 0) ? b : a))
  if (best === outcome) acc.hits++
  if (tipPoints != null) acc.points += tipPoints
  // calibration: each of the three outcome probabilities is one forecast
  for (const k of OUTCOMES) {
    const pk = probs[k] || 0
    const bin = acc.bins[Math.min(CALIBRATION_BINS - 1, Math.floor(pk * CALIBRATION_BINS))]
    bin.n++
    bin.sumP += pk
    if (k === outcome) bin.hits++
  }
}

const finish = (acc: Acc): QualityResult => ({
  n: acc.n,
  logLoss: acc.n ? acc.logLoss / acc.n : null,
  brier: acc.n ? acc.brier / acc.n : null,
  hitRate: acc.n ? acc.hits / acc.n : null,
  points: acc.points,
  calibration: acc.bins
    .map((b, bin) => ({ bin, predicted: b.n ? b.sumP / b.n : 0, observed: b.n ? b.hits / b.n : 0, n: b.n }))
    .filter((b) => b.n > 0),
})

// Forecast quality of every agent over a season, walk-forward: each matchday
// is predicted only from the matches before it (the same way the Kicktipp
// backtest works). Metrics per agent:
//   logLoss  – mean −log p(actual outcome)            (lower is better)
//   brier    – mean Σ (p_k − o_k)² over 1/X/2         (lower is better, 0…2)
//   hitRate  – share where the most likely outcome happened
//   points   – Kicktipp points of the recommended tip
//   calibration – predicted vs. observed frequency in 10 probability bins
// Reference row BASE_RATE: the 1/X/2 frequencies of the season so far
// (Laplace-smoothed), i.e. a forecast without any team information.
// `paramsFor(agent)` returns the calcStats params (preset, dyn tuning, …).
export function computeModelQuality(
  matchs: Match[],
  agents: string[],
  paramsFor: (agent: string) => PredictParams | null | undefined = () => ({}),
  scheme: PointsScheme = DEFAULT_SCHEME
): Record<string, QualityResult> {
  const played = (matchs || []).filter(hasResult)
  const days = [...new Set(played.map((m) => m.matchDayId))].sort((a, b) => a - b)
  const acc: Record<string, Acc> = Object.fromEntries([...agents, BASE_RATE].map((a) => [a, emptyAcc()]))

  for (const day of days) {
    const prev = played.filter((m) => m.matchDayId < day)
    const seasonInfo = aggregateSeasonInfo(prev)
    const counts: OutcomeProbs = { win: 1, tie: 1, loss: 1 }
    for (const m of prev) counts[outcomeOf(m)]++
    const total = counts.win + counts.tie + counts.loss
    const baseProbs = { win: counts.win / total, tie: counts.tie / total, loss: counts.loss / total }

    for (const m of played.filter((x) => x.matchDayId === day)) {
      const outcome = outcomeOf(m)
      const hg = Number(m.fullTimeHome)
      const ag = Number(m.fullTimeAway)
      addPrediction(acc[BASE_RATE], baseProbs, outcome, null)
      for (const agent of agents) {
        const stats = calcStats(seasonInfo, m.teamHomeId, m.teamAwayId, agent, prev, paramsFor(agent))
        if (stats.home == null || stats.away == null) continue
        const tipp = getRecommendedTipp(stats, scheme)
        const pts = tipp ? getPointsForTipp(hg, ag, tipp.fullTimeHome, tipp.fullTimeAway, scheme) : null
        addPrediction(acc[agent], calcWinLossTieProbs(stats.home, stats.away), outcome, pts)
      }
    }
  }
  return Object.fromEntries(Object.entries(acc).map(([k, v]) => [k, finish(v)]))
}
