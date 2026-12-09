// Match-flow model (zielbild-v2.md §9): a match is played in 20 slices
// (per half 9 × 5 minutes and the stoppage time). The goals expected in a
// slice depend on the time and on the score at the start of the slice:
//
//   μ_team(t) = base_team · time[t] · score[half][d] · phase
//
// base = expected goals of the team for the whole match (from dyn),
// d = goal difference from the team's point of view (clamped to ±3).
// The score distribution is propagated exactly over all scores, slice by
// slice, so the Dixon-Coles correction is not needed.
import type { Match, OutcomeProbs, TeamId } from './types.ts'
import { goals as goalsOf, hasResult } from './types.ts'
import { calcWinProbs, calcTieProbs, calcLossProbs, type ResultMatrix } from './probs.ts'

export const SLICES = 20
export const SLICES_PER_HALF = 10
// slice index of the stoppage time of each half (45+x, 90+x)
export const STOPPAGE_SLICES = [9, 19]
export const MAX_DIFF = 3
const DIFFS = 2 * MAX_DIFF + 1
export const sliceLabel = (t: number): string => {
  const half = t < SLICES_PER_HALF ? 0 : 1
  const i = t - half * SLICES_PER_HALF
  if (i === 9) return half ? '90+' : '45+'
  const from = half * 45 + i * 5 + 1
  return `${from}–${from + 4}`
}

// ── Goals → slices ─────────────────────────────────────────────────────────

// [minute, score home, score away, isOvertime (0/1)] as in research/data/goals-bl.json
export type GoalRow = [number | null, number, number, number]

export interface SlicedGoal {
  slice: number
  home: boolean
}

// Slice of every goal, or null when the data is not usable (minute missing,
// goals do not add up to the final score, no half-time score).
// Stoppage time is recorded inconsistently (45+2 as 45, 47 or with
// isOvertime), so the half comes from the half-time score: the first n goals
// belong to the first half. Then minute ≥ 45 (≥ 90) or isOvertime is the
// stoppage slice of that half.
export function goalSlices(
  halfTime: [number, number] | null | undefined,
  goals: GoalRow[],
  final: [number, number]
): SlicedGoal[] | null {
  if (!halfTime) return null
  if (goals.length !== final[0] + final[1]) return null
  const htGoals = halfTime[0] + halfTime[1]
  if (htGoals > goals.length) return null
  const out: SlicedGoal[] = []
  let ph = 0
  let pa = 0
  for (let i = 0; i < goals.length; i++) {
    const [minute, sh, sa, ot] = goals[i]
    if (minute == null) return null
    let home: boolean
    if (sh === ph + 1 && sa === pa) home = true
    else if (sa === pa + 1 && sh === ph) home = false
    else return null
    ph = sh
    pa = sa
    const firstHalf = i < htGoals
    let slice: number
    if (firstHalf) slice = minute >= 45 || ot ? 9 : clamp(Math.floor((minute - 1) / 5), 0, 8)
    else slice = minute >= 90 || ot ? 19 : 10 + clamp(Math.floor((minute - 46) / 5), 0, 8)
    out.push({ slice, home })
  }
  if (ph !== final[0] || pa !== final[1]) return null
  return out
}

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x))

// ── Parameters ─────────────────────────────────────────────────────────────

export interface FlowParams {
  // goals per slice relative to the whole match: base · time[t] (20 values)
  time: number[]
  // factor by goal difference from the team's view, index d + 3 (d = −3…+3),
  // per match phase (see phaseOf): 2 phases = halves, 3 phases = first half,
  // 46–75, 76–90+. score[p][3] = 1.
  score: number[][]
  // late-season factor for a team whose table position is at stake, applied
  // while it is level or one goal behind (1 = no effect)
  stakes?: number
}

// Neutral parameters: goals spread evenly, no score effect
export const neutralFlowParams = (): FlowParams => ({
  time: Array.from({ length: SLICES }, () => 1 / SLICES),
  score: [Array(DIFFS).fill(1), Array(DIFFS).fill(1)],
  stakes: 1,
})

export interface FlowContext {
  // late season and the table position of the team is at stake (see stakesOf)
  homeStakes?: boolean
  awayStakes?: boolean
}

// Match phase of slice t for the score factors: 1 phase = whole match,
// 2 = halves, 3 = first half / 46–75 / 76–90+
export const phaseOf = (t: number, phases: number): number => {
  if (phases <= 1) return 0
  if (phases === 2) return t < SLICES_PER_HALF ? 0 : 1
  return t < SLICES_PER_HALF ? 0 : t < 16 ? 1 : 2
}

// μ of one team in slice t with goal difference d (team's view)
export const sliceRate = (
  base: number,
  t: number,
  d: number,
  params: FlowParams,
  stakes = false
): number => {
  const s = params.score[phaseOf(t, params.score.length)][clamp(d, -MAX_DIFF, MAX_DIFF) + MAX_DIFF]
  const k = stakes && (d === 0 || d === -1) ? (params.stakes ?? 1) : 1
  return base * params.time[t] * s * k
}

// ── Score distribution ─────────────────────────────────────────────────────

const MAX_GOALS = 12
// goals of one team within one slice that are still considered
const MAX_PER_SLICE = 4

const poissonRow = (mu: number, out: number[]) => {
  let p = Math.exp(-mu)
  let sum = 0
  for (let k = 0; k < MAX_PER_SLICE; k++) {
    out[k] = p
    sum += p
    p *= mu / (k + 1)
  }
  out[MAX_PER_SLICE] = Math.max(0, 1 - sum)
}

// Probability of every final score, from the score `from` at the start of
// slice `fromSlice` (default: kick-off). probs[i][j] = P(home i, away j).
export function flowResultProbs(
  baseHome: number,
  baseAway: number,
  params: FlowParams,
  ctx: FlowContext = {},
  { fromSlice = 0, from = [0, 0] as [number, number] } = {}
): ResultMatrix {
  const n = MAX_GOALS + 1
  let cur = Array.from({ length: n }, () => new Float64Array(n))
  let next = Array.from({ length: n }, () => new Float64Array(n))
  cur[Math.min(from[0], MAX_GOALS)][Math.min(from[1], MAX_GOALS)] = 1
  const ph = new Array(MAX_PER_SLICE + 1).fill(0)
  const pa = new Array(MAX_PER_SLICE + 1).fill(0)
  for (let t = fromSlice; t < SLICES; t++) {
    for (const row of next) row.fill(0)
    for (let h = 0; h < n; h++) {
      for (let a = 0; a < n; a++) {
        const p = cur[h][a]
        if (p < 1e-12) continue
        poissonRow(sliceRate(baseHome, t, h - a, params, ctx.homeStakes), ph)
        poissonRow(sliceRate(baseAway, t, a - h, params, ctx.awayStakes), pa)
        for (let x = 0; x <= MAX_PER_SLICE; x++) {
          const px = p * ph[x]
          if (px < 1e-14) continue
          const hh = Math.min(h + x, MAX_GOALS)
          for (let y = 0; y <= MAX_PER_SLICE; y++) next[hh][Math.min(a + y, MAX_GOALS)] += px * pa[y]
        }
      }
    }
    ;[cur, next] = [next, cur]
  }
  return cur.map((row) => Array.from(row))
}

export const outcomeProbs = (m: ResultMatrix): OutcomeProbs => ({
  win: calcWinProbs(m),
  tie: calcTieProbs(m),
  loss: calcLossProbs(m),
})

export const expectedGoals = (m: ResultMatrix): { home: number; away: number } => {
  let home = 0
  let away = 0
  for (let i = 0; i < m.length; i++) for (let j = 0; j < m[i].length; j++) {
    home += i * m[i][j]
    away += j * m[i][j]
  }
  return { home, away }
}

// ── Season phase ───────────────────────────────────────────────────────────

// Share of the season after which a table position can be "at stake"
export const LATE_SEASON = 0.7
// A win instead of a draw is worth 2 points: a team within this many points
// of the first team across a zone boundary can still gain or lose the zone
export const STAKES_GAP = 2

// Teams whose table position is at stake before `matchDay`: late in the
// season and close to a zone boundary (rank b | b + 1). `boundaries` are the
// last ranks of the zones (e.g. BL1: 1 title, 4 CL, 5, 6, 15, 16).
export function stakesOf(
  previousMatchs: Match[],
  matchDay: number,
  totalMatchDays: number,
  boundaries: number[]
): Set<string> {
  const out = new Set<string>()
  if (!boundaries.length || matchDay <= LATE_SEASON * totalMatchDays) return out
  const t: Record<string, { pts: number; gd: number; gf: number }> = {}
  for (const m of previousMatchs) {
    if (!hasResult(m)) continue
    const h = String(m.teamHomeId)
    const a = String(m.teamAwayId)
    const hg = goalsOf(m.fullTimeHome)
    const ag = goalsOf(m.fullTimeAway)
    for (const id of [h, a]) t[id] ??= { pts: 0, gd: 0, gf: 0 }
    t[h].pts += hg > ag ? 3 : hg === ag ? 1 : 0
    t[a].pts += ag > hg ? 3 : hg === ag ? 1 : 0
    t[h].gd += hg - ag
    t[a].gd += ag - hg
    t[h].gf += hg
    t[a].gf += ag
  }
  const table = Object.entries(t).sort(([, x], [, y]) => y.pts - x.pts || y.gd - x.gd || y.gf - x.gf)
  for (const b of boundaries) {
    if (b < 1 || b >= table.length) continue
    const above = table[b - 1][1].pts
    const below = table[b][1].pts
    for (const [id, x] of table) {
      const across = table.findIndex(([i]) => i === id) < b ? below : above
      if (Math.abs(x.pts - across) <= STAKES_GAP) out.add(id)
    }
  }
  return out
}

// Last ranks of the zones of a league table, plus the title (rank 1)
export const zoneBoundaries = (zones: { from: number; to: number }[], teams: number): number[] => {
  const b = new Set<number>([1])
  for (const z of zones) {
    if (z.from > 1) b.add(z.from - 1)
    if (z.to < teams) b.add(z.to)
  }
  return [...b].sort((x, y) => x - y)
}

export const isTeamAtStake = (stakes: Set<string>, id: TeamId): boolean => stakes.has(String(id))

// ── Live state ─────────────────────────────────────────────────────────────

// Label for the state at the start of slice t (0 = kick-off, 10 = half time,
// 20 = final whistle)
export const sliceStartLabel = (t: number): string => {
  if (t <= 0) return 'Anpfiff'
  if (t < 9) return `${t * 5}. Minute`
  if (t === 9) return '45. Minute, Nachspielzeit'
  if (t === 10) return 'Halbzeit'
  if (t < 19) return `${45 + (t - 10) * 5}. Minute`
  if (t === 19) return '90. Minute, Nachspielzeit'
  return 'Abpfiff'
}

// Slice that is being played in match minute m of the given half
export const sliceOfMinute = (minute: number, half: 1 | 2): number => {
  if (half === 1) return minute >= 45 ? 9 : clamp(Math.floor(Math.max(0, minute) / 5), 0, 8)
  return minute >= 90 ? 19 : 10 + clamp(Math.floor((minute - 45) / 5), 0, 8)
}

// Typical timing of a match in minutes after kick-off
const FIRST_HALF_END = 48 // 45 + stoppage
const SECOND_HALF_START = 63 // + 15 minutes break

export interface LiveState {
  // slice that is played now (10 at half time, 20 when over)
  slice: number
  score: [number, number]
  // estimated match minute (null before kick-off / at half time / after)
  minute: number | null
  // pending: kick-off long past, but no final result yet (postponed or not
  // entered); nothing is known about the score
  status: 'before' | 'running' | 'halftime' | 'over' | 'pending'
}

// later than this after kick-off an unfinished match is no longer running
const MAX_RUNNING_MINUTES = 150

// Where a match stands now. The minute is estimated from the kick-off time
// (OpenLigaDB has no live clock); the minute of the last goal is a lower bound.
export function liveState(
  match: {
    matchDateTime?: string
    isFinished?: boolean
    fullTimeHome?: number | string | null
    fullTimeAway?: number | string | null
    liveHome?: number
    liveAway?: number
    liveMinute?: number
  },
  now: number = Date.now()
): LiveState {
  const final: [number, number] = [goalsOf(match.fullTimeHome), goalsOf(match.fullTimeAway)]
  if (match.isFinished) return { slice: SLICES, score: final, minute: null, status: 'over' }
  const kickoff = match.matchDateTime ? Date.parse(match.matchDateTime) : NaN
  const elapsed = (now - kickoff) / 60000
  if (!Number.isFinite(elapsed) || elapsed < 0) return { slice: 0, score: [0, 0], minute: null, status: 'before' }
  if (elapsed > MAX_RUNNING_MINUTES) return { slice: 0, score: [0, 0], minute: null, status: 'pending' }
  const score: [number, number] = [match.liveHome ?? 0, match.liveAway ?? 0]
  const goalMinute = match.liveMinute ?? 0
  if (elapsed < FIRST_HALF_END && goalMinute <= 45) {
    const minute = Math.max(Math.floor(elapsed), goalMinute)
    return { slice: sliceOfMinute(minute, 1), score, minute, status: 'running' }
  }
  if (elapsed < SECOND_HALF_START && goalMinute <= 45) return { slice: 10, score, minute: null, status: 'halftime' }
  const minute = Math.max(45 + Math.floor(elapsed - SECOND_HALF_START), goalMinute, 46)
  if (minute > 100) return { slice: 19, score, minute: 90, status: 'running' }
  return { slice: sliceOfMinute(minute, 2), score, minute, status: 'running' }
}
