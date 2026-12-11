import { aggregateSeasonInfo, calcStats, statsOutcomes } from '../model'
import { hasResult } from './tournamentTable'
import type { ExpectedGoals, Match, TeamId, PredictParams } from '../model'

export type FormResult = 'W' | 'D' | 'L'
export interface ExpectedPointsRow { xp: number; pts: number; n: number }
export interface Zone { from: number; to: number }
type LeagueZone = Zone & { id: string; label: string }

const toTime = (m: Match) => (m.matchDateTime ? new Date(m.matchDateTime).getTime() : m.matchDayId)

// Last `n` results of a team as 'W' | 'D' | 'L', oldest first
export function computeForm(matchs: Match[] | null | undefined, teamId: TeamId, n = 5): FormResult[] {
  return (matchs || [])
    .filter((m) => (m.teamHomeId === teamId || m.teamAwayId === teamId) && hasResult(m))
    .sort((a, b) => toTime(a) - toTime(b))
    .slice(-n)
    .map((m) => {
      const home = m.teamHomeId === teamId
      const gf = Number(home ? m.fullTimeHome : m.fullTimeAway)
      const ga = Number(home ? m.fullTimeAway : m.fullTimeHome)
      return gf > ga ? 'W' : gf < ga ? 'L' : 'D'
    })
}

const points = (gf: number, ga: number) => (gf > ga ? 3 : gf === ga ? 1 : 0)

// Expected points (xP) per team: for every played match the selected model's
// win/draw/loss probabilities, computed only from the matches before that
// matchday (as the prediction looked at the time). xP = 3·P(win) + P(draw).
// Returns { [teamId]: { xp, pts, n } } over the matches the model could rate,
// so pts − xp compares like with like.
// Every played match with the model's prediction before it: computed only
// from the matches of earlier matchdays (as the prediction looked at the
// time). Matches the model cannot rate (no data, no preset) are skipped.
export function forEachRatedMatch(
  matchs: Match[] | null | undefined,
  modelKey: string,
  params: PredictParams | null | undefined,
  fn: (m: Match, stats: ExpectedGoals) => void
): void {
  const played = (matchs || []).filter(hasResult)
  const days = [...new Set(played.map((m) => m.matchDayId))].sort((a, b) => a - b)
  for (const day of days) {
    const prev = played.filter((m) => m.matchDayId < day)
    const seasonInfo = aggregateSeasonInfo(prev)
    for (const m of played.filter((x) => x.matchDayId === day)) {
      const s = calcStats(seasonInfo, m.teamHomeId, m.teamAwayId, modelKey, prev, params)
      if (s.home == null || s.away == null) continue
      fn(m, s)
    }
  }
}

export function computeExpectedPoints(
  matchs: Match[] | null | undefined,
  modelKey: string,
  params?: PredictParams | null
): Record<string, ExpectedPointsRow> {
  const out: Record<string, ExpectedPointsRow> = {}
  const add = (team: TeamId, xp: number, pts: number) => {
    const r = (out[team] = out[team] || { xp: 0, pts: 0, n: 0 })
    r.xp += xp
    r.pts += pts
    r.n++
  }
  forEachRatedMatch(matchs, modelKey, params, (m, s) => {
    const p = statsOutcomes(s)
    const hg = Number(m.fullTimeHome)
    const ag = Number(m.fullTimeAway)
    add(m.teamHomeId, 3 * p.win + p.tie, points(hg, ag))
    add(m.teamAwayId, 3 * p.loss + p.tie, points(ag, hg))
  })
  return out
}

export const zoneForRank = <Z extends Zone>(zones: Z[] | null | undefined, rank: number): Z | null => (zones || []).find((z) => rank >= z.from && rank <= z.to) || null

// Columns of the season outlook: champion, the first zone (CL / promotion)
// and the bottom zone (relegation)
export interface OutlookColumn {
  id: string
  label: string
  title: string
  from: number
  to: number
  // for sentences: "Entscheidet vor allem den Abstieg"
  phrase: string
}

const PHRASES: Record<string, string> = {
  p1: 'die Meisterschaft',
  cl: 'die Champions League',
  up: 'den Aufstieg',
  down: 'den Abstieg',
}

export function outlookColumns(zones: LeagueZone[], nTeams: number): OutlookColumn[] {
  const cols: OutlookColumn[] = [{ id: 'p1', label: '1.', title: 'Meister', from: 1, to: 1, phrase: PHRASES.p1 }]
  const top = zones.find((z) => z.from === 1 && z.to > 1)
  if (top) cols.push({ id: top.id, label: top.id === 'cl' ? 'CL' : top.id === 'up' ? 'Auf' : top.label, title: top.label, from: top.from, to: top.to, phrase: PHRASES[top.id] ?? top.label })
  const down = zones.find((z) => z.id === 'down')
  if (down && down.to <= nTeams) cols.push({ id: 'down', label: 'Ab', title: down.label, from: down.from, to: down.to, phrase: PHRASES.down })
  return cols
}
