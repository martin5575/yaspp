// Chances in the course of a season (zielbild-v3.md §3.3): for every played
// matchday the simulated end of season with only what was known then
// (seasonAsOf), as in the backtest. Also used by the simulator backtest
// (scripts/backtest-simulator.ts).
import { hasResult } from './types.ts'
import {
  getCurrentStandings, getSeasonTeamIds, leagueOutlookInput, rankShare, simulateLeague,
  type LeagueTeamResult, type OutlookOptions,
} from './simulate.ts'
import type { Rng } from './probs.ts'
import type { Match } from './types.ts'

// paths per point of the curve: 35 points stay within a few seconds
export const COURSE_PATHS = 2000

export interface Chances {
  teams: Record<string, LeagueTeamResult>
  nPaths: number
  // true: the season was over, the positions are the final table
  final: boolean
}

// Final table: points → goal difference → goals → team id (as the simulator)
export function finalPositions(seasonMatches: Match[]): string[] {
  const teamIds = getSeasonTeamIds(seasonMatches)
  const st = getCurrentStandings(seasonMatches, teamIds)
  return [...teamIds].sort((a, b) => {
    const x = st[a], y = st[b]
    return y.pts - x.pts || y.gf - y.ga - (x.gf - x.ga) || y.gf - x.gf || a.localeCompare(b)
  })
}

const finalChances = (seasonMatches: Match[]): Chances => {
  const order = finalPositions(seasonMatches)
  const st = getCurrentStandings(seasonMatches, order)
  const teams: Record<string, LeagueTeamResult> = {}
  order.forEach((id, i) => {
    const positionCounts = new Array(order.length + 1).fill(0)
    positionCounts[i + 1] = 1
    const { pts, gf, ga } = st[id]
    teams[id] = { positionCounts, avgPoints: pts, minPoints: pts, maxPoints: pts, avgGoalDiff: gf - ga }
  })
  return { teams, nPaths: 1, final: true }
}

// Chances before the first kickoff of `matchDay` (matchDay beyond the last
// matchday: as of now). A season that was over by then gives the final table.
export function chancesBefore(seasonMatches: Match[], matchDay: number, opts: OutlookOptions, rng: Rng = Math.random): Chances | null {
  const input = leagueOutlookInput(seasonMatches, { ...opts, fromMatchDay: matchDay })
  if (input) return { teams: simulateLeague(input, rng), nPaths: input.nPaths, final: false }
  return getSeasonTeamIds(seasonMatches).length ? finalChances(seasonMatches) : null
}

// Points of the curve: k = 0 (before the season, needs a preset) … the last
// matchday whose matches are all played. Point k = chances after matchday k,
// i.e. chancesBefore(k + 1).
export function courseMatchDays(seasonMatches: Match[], withStart: boolean): number[] {
  const days = [...new Set(seasonMatches.map((m) => m.matchDayId))].sort((a, b) => a - b)
  const complete = days.filter((d) => seasonMatches.every((m) => m.matchDayId !== d || hasResult(m)))
  const last = complete.length ? complete[complete.length - 1] : 0
  const out = withStart ? [0] : []
  for (const d of days) if (d <= last) out.push(d)
  return out
}

// Share of the paths in which `team` finished in from…to
export const chanceOf = (c: Chances, team: string, from: number, to: number) => rankShare(c.teams[team], from, to, c.nPaths)
