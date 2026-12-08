import { aggregateSeasonInfo, calcStats } from './seasonInfo'
import { calcWinLossTieProbs } from '../maths/probabilities'
import { hasResult } from './tournamentTable'

const toTime = (m) => (m.matchDateTime ? new Date(m.matchDateTime).getTime() : m.matchDayId)

// Last `n` results of a team as 'W' | 'D' | 'L', oldest first
export function computeForm(matchs, teamId, n = 5) {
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

const points = (gf, ga) => (gf > ga ? 3 : gf === ga ? 1 : 0)

// Expected points (xP) per team: for every played match the selected model's
// win/draw/loss probabilities, computed only from the matches before that
// matchday (as the prediction looked at the time). xP = 3·P(win) + P(draw).
// Returns { [teamId]: { xp, pts, n } } over the matches the model could rate,
// so pts − xp compares like with like.
export function computeExpectedPoints(matchs, modelKey, params) {
  const played = (matchs || []).filter(hasResult)
  const days = [...new Set(played.map((m) => m.matchDayId))].sort((a, b) => a - b)
  const out = {}
  const add = (team, xp, pts) => {
    const r = (out[team] = out[team] || { xp: 0, pts: 0, n: 0 })
    r.xp += xp
    r.pts += pts
    r.n++
  }
  for (const day of days) {
    const prev = played.filter((m) => m.matchDayId < day)
    const seasonInfo = aggregateSeasonInfo(prev)
    for (const m of played.filter((x) => x.matchDayId === day)) {
      const s = calcStats(seasonInfo, m.teamHomeId, m.teamAwayId, modelKey, prev, params)
      if (s.home == null || s.away == null) continue
      const p = calcWinLossTieProbs(s.home, s.away)
      const hg = Number(m.fullTimeHome)
      const ag = Number(m.fullTimeAway)
      add(m.teamHomeId, 3 * p.win + p.tie, points(hg, ag))
      add(m.teamAwayId, 3 * p.loss + p.tie, points(ag, hg))
    }
  }
  return out
}

export const zoneForRank = (zones, rank) => (zones || []).find((z) => rank >= z.from && rank <= z.to) || null
