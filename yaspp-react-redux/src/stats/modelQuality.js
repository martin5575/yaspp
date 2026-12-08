import { aggregateSeasonInfo, calcStats } from './seasonInfo'
import { calcWinLossTieProbs } from '../maths/probabilities'
import { getRecommendedTipp, getPointsForTipp } from '../kicktipp'
import { hasResult } from './tournamentTable'

export const BASE_RATE = 'base'
export const CALIBRATION_BINS = 10
const OUTCOMES = ['win', 'tie', 'loss']

const outcomeOf = (m) => {
  const hg = Number(m.fullTimeHome)
  const ag = Number(m.fullTimeAway)
  return hg > ag ? 'win' : hg === ag ? 'tie' : 'loss'
}

const emptyAcc = () => ({
  n: 0,
  logLoss: 0,
  brier: 0,
  hits: 0,
  points: 0,
  bins: Array.from({ length: CALIBRATION_BINS }, () => ({ n: 0, sumP: 0, hits: 0 })),
})

function addPrediction(acc, probs, outcome, tipPoints) {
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

const finish = (acc) => ({
  n: acc.n,
  logLoss: acc.n ? acc.logLoss / acc.n : null,
  brier: acc.n ? acc.brier / acc.n : null,
  hitRate: acc.n ? acc.hits / acc.n : null,
  points: acc.points,
  calibration: acc.bins
    .filter((b) => b.n > 0)
    .map((b) => ({ predicted: b.sumP / b.n, observed: b.hits / b.n, n: b.n })),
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
export function computeModelQuality(matchs, agents, paramsFor = () => ({})) {
  const played = (matchs || []).filter(hasResult)
  const days = [...new Set(played.map((m) => m.matchDayId))].sort((a, b) => a - b)
  const acc = Object.fromEntries([...agents, BASE_RATE].map((a) => [a, emptyAcc()]))

  for (const day of days) {
    const prev = played.filter((m) => m.matchDayId < day)
    const seasonInfo = aggregateSeasonInfo(prev)
    const counts = { win: 1, tie: 1, loss: 1 }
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
        const tipp = getRecommendedTipp(stats)
        const pts = tipp ? getPointsForTipp(hg, ag, tipp.fullTimeHome, tipp.fullTimeAway) : null
        addPrediction(acc[agent], calcWinLossTieProbs(stats.home, stats.away), outcome, pts)
      }
    }
  }
  return Object.fromEntries(Object.entries(acc).map(([k, v]) => [k, finish(v)]))
}
