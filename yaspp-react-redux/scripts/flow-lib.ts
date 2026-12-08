// Match-flow model (src/model/flow.ts): estimating the factors from the goal
// times and comparing the model with dyn, walk-forward like the backtest.
import { readFileSync } from 'node:fs'
import {
  aggregateSeasonInfo,
  calcStats,
  calcResultProbs,
  calcWinLossTieProbs,
  getTopTippResults,
  getTopTippsFromMatrix,
  getPointsForTipp,
  goalSlices,
  flowResultProbs,
  outcomeProbs,
  stakesOf,
  zoneBoundaries,
  hasResult,
  Dynamic,
  SLICES,
  phaseOf,
  MAX_DIFF,
  CALIBRATION_BINS,
  TIPP_GOALS,
  DEFAULT_SCHEME,
  type FlowParams,
  type GoalRow,
  type Match,
  type OutcomeProbs,
  type PredictParams,
  type ResultMatrix,
} from '../src/model/index.ts'
import { getZones } from '../src/services/leagues.ts'
import { season, buildPreset, LEAGUES, CALIBRATION_MIN_N } from './backtest-lib.ts'

const goalData = JSON.parse(readFileSync(new URL('../research/data/goals-bl.json', import.meta.url), 'utf8')) as {
  matches: Record<string, { halfTime: [number, number] | null; goals: GoalRow[] }>
}

export const slicesOf = (m: Match) => {
  const g = goalData.matches[String(m.id)]
  if (!g) return null
  return goalSlices(g.halfTime, g.goals, [Number(m.fullTimeHome), Number(m.fullTimeAway)])
}

// One match, walk-forward: dyn expected goals (the base of the flow model)
// and whether each team's table position is at stake.
export interface MatchCase {
  match: Match
  league: string
  year: number
  baseHome: number
  baseAway: number
  homeStakes: boolean
  awayStakes: boolean
}

export function matchCases(years: number[], dynParams: PredictParams = {}, leagues = LEAGUES): MatchCase[] {
  const out: MatchCase[] = []
  for (const league of leagues) {
    for (const year of years) {
      const preset = buildPreset(league, year)
      const played = season(league, year).filter(hasResult)
      const days = [...new Set(played.map((m) => m.matchDayId))].sort((a, b) => a - b)
      const teams = new Set(played.flatMap((m) => [String(m.teamHomeId), String(m.teamAwayId)])).size
      const boundaries = zoneBoundaries(getZones(league), teams)
      const totalDays = days.length
      for (const day of days) {
        const prev = played.filter((m) => m.matchDayId < day)
        const info = aggregateSeasonInfo(prev)
        const stakes = stakesOf(prev, day, totalDays, boundaries)
        for (const m of played.filter((x) => x.matchDayId === day)) {
          const s = calcStats(info, m.teamHomeId, m.teamAwayId, Dynamic, prev, { ...dynParams, preset })
          if (s.home == null || s.away == null) continue
          out.push({
            match: m, league, year, baseHome: s.home, baseAway: s.away,
            homeStakes: stakes.has(String(m.teamHomeId)), awayStakes: stakes.has(String(m.teamAwayId)),
          })
        }
      }
    }
  }
  return out
}

// ── Estimation ─────────────────────────────────────────────────────────────

interface Obs {
  n: number // goals of the team in the slice
  base: number
  t: number
  half: number
  di: number // goal difference index (d + 3) at the start of the slice
  stakes: boolean // stakes flag and d ∈ {0, −1}
}

export interface FitOptions {
  score?: boolean
  phases?: number
  stakes?: boolean
  iterations?: number
}

// Maximum likelihood for μ = base · time[t] · score[half][d] · stakes, by
// iterative scaling (each factor group in closed form given the others).
// Only matches whose goal times are complete are used.
export function fitFlow(cases: MatchCase[], { score = true, phases = 2, stakes = false, iterations = 200 }: FitOptions = {}) {
  const obs: Obs[] = []
  let used = 0
  for (const c of cases) {
    const sl = slicesOf(c.match)
    if (!sl) continue
    used++
    const nh = new Array(SLICES).fill(0)
    const na = new Array(SLICES).fill(0)
    for (const g of sl) (g.home ? nh : na)[g.slice]++
    let h = 0
    let a = 0
    for (let t = 0; t < SLICES; t++) {
      const half = phaseOf(t, phases)
      const dh = Math.max(-MAX_DIFF, Math.min(MAX_DIFF, h - a))
      obs.push({ n: nh[t], base: c.baseHome, t, half, di: dh + MAX_DIFF, stakes: c.homeStakes && (dh === 0 || dh === -1) })
      obs.push({ n: na[t], base: c.baseAway, t, half, di: -dh + MAX_DIFF, stakes: c.awayStakes && (-dh === 0 || -dh === -1) })
      h += nh[t]
      a += na[t]
    }
  }
  const p: FlowParams = {
    time: Array(SLICES).fill(1 / SLICES),
    score: Array.from({ length: phases }, () => Array(2 * MAX_DIFF + 1).fill(1)),
    stakes: 1,
  }
  const k = (o: Obs) => (o.stakes ? p.stakes! : 1)
  for (let it = 0; it < iterations; it++) {
    const num = Array(SLICES).fill(0)
    const den = Array(SLICES).fill(0)
    for (const o of obs) {
      num[o.t] += o.n
      den[o.t] += o.base * p.score[o.half][o.di] * k(o)
    }
    for (let t = 0; t < SLICES; t++) p.time[t] = num[t] / den[t]
    if (score) {
      const sn = Array.from({ length: phases }, () => Array(7).fill(0))
      const sd = Array.from({ length: phases }, () => Array(7).fill(0))
      for (const o of obs) {
        sn[o.half][o.di] += o.n
        sd[o.half][o.di] += o.base * p.time[o.t] * k(o)
      }
      for (let half = 0; half < phases; half++) {
        for (let i = 0; i < 7; i++) if (i !== MAX_DIFF && sd[half][i] > 0) p.score[half][i] = sn[half][i] / sd[half][i]
      }
    }
    if (stakes) {
      let sn = 0
      let sd = 0
      for (const o of obs) if (o.stakes) {
        sn += o.n
        sd += o.base * p.time[o.t] * p.score[o.half][o.di]
      }
      p.stakes = sd > 0 ? sn / sd : 1
    }
  }
  const stakeObs = obs.filter((o) => o.stakes).length
  return { params: p, matches: used, observations: obs.length, stakeObs }
}

// ── Evaluation ─────────────────────────────────────────────────────────────

export interface EvalResult {
  n: number
  logLoss: number
  pointsPerMatch: number
  calibrationError: number
  drawShare: number // predicted draw probability, mean
  exactHits: number // share of exact tips
}

interface Acc { n: number; ll: number; pts: number; exact: number; draw: number; bins: { n: number; p: number; hit: number }[] }
const newAcc = (): Acc => ({ n: 0, ll: 0, pts: 0, exact: 0, draw: 0, bins: Array.from({ length: CALIBRATION_BINS }, () => ({ n: 0, p: 0, hit: 0 })) })

function add(acc: Acc, probs: OutcomeProbs, m: Match, matrix: ResultMatrix | null, lambda: [number, number] | null) {
  const hg = Number(m.fullTimeHome)
  const ag = Number(m.fullTimeAway)
  const outcome = hg > ag ? 'win' : hg === ag ? 'tie' : 'loss'
  acc.n++
  acc.ll -= Math.log(Math.max(probs[outcome], 1e-6))
  acc.draw += probs.tie
  for (const k of ['win', 'tie', 'loss'] as const) {
    const b = acc.bins[Math.min(CALIBRATION_BINS - 1, Math.floor(probs[k] * CALIBRATION_BINS))]
    b.n++
    b.p += probs[k]
    if (k === outcome) b.hit++
  }
  const tipp = matrix
    ? getTopTippsFromMatrix(matrix, TIPP_GOALS, 1, DEFAULT_SCHEME)[0]
    : getTopTippResults(lambda![0], lambda![1], TIPP_GOALS, 1, DEFAULT_SCHEME)[0]
  const pts = getPointsForTipp(hg, ag, tipp.fullTimeHome, tipp.fullTimeAway)
  acc.pts += pts
  if (pts === DEFAULT_SCHEME.exact) acc.exact++
}

const finish = (a: Acc): EvalResult => ({
  n: a.n,
  logLoss: a.ll / a.n,
  pointsPerMatch: a.pts / a.n,
  calibrationError: Math.max(0, ...a.bins.filter((b) => b.n >= CALIBRATION_MIN_N).map((b) => Math.abs(b.hit / b.n - b.p / b.n))),
  drawShare: a.draw / a.n,
  exactHits: a.exact / a.n,
})

// dyn (Poisson + Dixon-Coles from the same base) and the flow model on the
// same matches. Also returns the per-match points for a paired comparison.
export function compare(cases: MatchCase[], params: FlowParams) {
  const dyn = newAcc()
  const flow = newAcc()
  const diff: number[] = []
  for (const c of cases) {
    const before = flow.pts - dyn.pts
    add(dyn, calcWinLossTieProbs(c.baseHome, c.baseAway), c.match, null, [c.baseHome, c.baseAway])
    const m = flowResultProbs(c.baseHome, c.baseAway, params, { homeStakes: c.homeStakes, awayStakes: c.awayStakes })
    add(flow, outcomeProbs(m), c.match, m, null)
    diff.push(flow.pts - dyn.pts - before)
  }
  const mean = diff.reduce((s, x) => s + x, 0) / diff.length
  const sd = Math.sqrt(diff.reduce((s, x) => s + (x - mean) ** 2, 0) / (diff.length - 1))
  return { dyn: finish(dyn), flow: finish(flow), pointsDiff: { mean, se: sd / Math.sqrt(diff.length) } }
}

// observed draw share of the cases (for comparison with drawShare)
export const observedDraws = (cases: MatchCase[]) =>
  cases.filter((c) => Number(c.match.fullTimeHome) === Number(c.match.fullTimeAway)).length / cases.length

export { calcResultProbs }
