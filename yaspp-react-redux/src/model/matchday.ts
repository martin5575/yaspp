// Kicktipp points per model and matchday (walk-forward) and the matchday
// summary of the cockpit.
import type { Match } from './types.ts'
import { hasResult } from './types.ts'
import { aggregateSeasonInfo } from './seasonStats.ts'
import { calcStats, type PredictParams } from './predict.ts'
import { getRecommendedTipp, getEarnedPoints, DEFAULT_SCHEME, type PointsScheme, type Tipp } from './tipp.ts'

export interface AgentPoints {
  // every matchday of the input, ascending
  days: number[]
  // points[agent][matchDayId]: Kicktipp points of the agent's tips on that day
  points: Record<string, Record<number, number>>
  // played[matchDayId]: number of matches with a result on that day
  played: Record<number, number>
}

// Each matchday is predicted only from the results before it, the way the
// match list shows it. Days without results score 0.
export function computeAgentPoints(
  matchs: Match[],
  agents: string[],
  paramsFor: (agent: string) => PredictParams | null | undefined = () => ({}),
  scheme: PointsScheme = DEFAULT_SCHEME
): AgentPoints {
  const all = matchs || []
  const playedMatchs = all.filter(hasResult)
  const days = [...new Set(all.map((m) => m.matchDayId))].sort((a, b) => a - b)
  const points: Record<string, Record<number, number>> = Object.fromEntries(agents.map((a) => [a, {}]))
  const played: Record<number, number> = {}

  for (const day of days) {
    const ofDay = playedMatchs.filter((m) => m.matchDayId === day)
    played[day] = ofDay.length
    for (const agent of agents) points[agent][day] = 0
    if (ofDay.length === 0) continue
    const prev = playedMatchs.filter((m) => m.matchDayId < day)
    const seasonInfo = aggregateSeasonInfo(prev)
    for (const agent of agents) {
      const params = paramsFor(agent)
      for (const m of ofDay) {
        const stats = calcStats(seasonInfo, m.teamHomeId, m.teamAwayId, agent, prev, params)
        const pts = getEarnedPoints(m, getRecommendedTipp(stats, scheme), scheme)
        if (pts != null) points[agent][day] += pts
      }
    }
  }
  return { days, points, played }
}

export interface MatchdaySummary {
  matchDayId: number
  played: number
  // points of the selected model on this matchday
  points: number
  // mean points of all agents on this matchday
  average: number
  // rank of the selected model among all agents on this matchday (1 = best)
  rank: number
  agents: number
  // points of the selected model up to and including this matchday
  seasonPoints: number
  // mean season points of all agents up to and including this matchday
  seasonAverage: number
}

export function summarizeMatchday(ap: AgentPoints, model: string, matchDayId: number): MatchdaySummary | null {
  const own = ap.points[model]
  if (!own) return null
  const agents = Object.keys(ap.points)
  const daysUntil = ap.days.filter((d) => d <= matchDayId)
  const dayPoints = agents.map((a) => ap.points[a][matchDayId] ?? 0)
  const seasonOf = (a: string) => daysUntil.reduce((s, d) => s + (ap.points[a][d] ?? 0), 0)
  const points = own[matchDayId] ?? 0
  return {
    matchDayId,
    played: ap.played[matchDayId] ?? 0,
    points,
    average: dayPoints.reduce((s, x) => s + x, 0) / agents.length,
    rank: 1 + dayPoints.filter((x) => x > points).length,
    agents: agents.length,
    seasonPoints: seasonOf(model),
    seasonAverage: agents.reduce((s, a) => s + seasonOf(a), 0) / agents.length,
  }
}

export interface TippLine {
  home: string
  away: string
  tipp: Pick<Tipp, 'result'> | null
}

// Tips as text for the Kicktipp round, one match per line in match order
export const formatTippsForCopy = (lines: TippLine[]): string =>
  lines.map((l) => `${l.home} – ${l.away}  ${l.tipp ? l.tipp.result : '-:-'}`).join('\n')
