// What to load from OpenLigaDB when a season is opened. Cached seasons are
// shown immediately; only what can have changed is fetched again.
import type { StoredMatch } from './schema.ts'

// A complete reload of the running season at most this often: catches
// rescheduled kick-offs and late corrections.
export const FULL_REFRESH_MS = 12 * 60 * 60 * 1000
// More open matchdays than this: one request for the whole season is cheaper.
export const MAX_SINGLE_DAYS = 3

export interface RefreshInput {
  matchs: StoredMatch[]
  hasTeams: boolean
  hasMatchDays: boolean
  isCurrentSeason: boolean
  // last complete fetch of the season (ms), null if never
  fetchedAt: number | null
  now: number
}

export interface RefreshPlan {
  teams: boolean
  matchDays: boolean
  // reload all matches of the season
  all: boolean
  // else reload these matchdays
  days: number[]
  currentMatchDay: boolean
}

const kickoffMs = (m: StoredMatch) => (m.matchDateTime ? new Date(m.matchDateTime).getTime() : NaN)

// Matchdays with a match that has kicked off but has no final result yet
export function openMatchDays(matchs: StoredMatch[], now: number): number[] {
  const days = new Set<number>()
  for (const m of matchs) {
    if (!m.isFinished && kickoffMs(m) <= now) days.add(m.matchDayId)
  }
  return [...days].sort((a, b) => a - b)
}

export function planSeasonRefresh(input: RefreshInput): RefreshPlan {
  const { matchs, hasTeams, hasMatchDays, isCurrentSeason, fetchedAt, now } = input
  const plan: RefreshPlan = {
    teams: !hasTeams,
    matchDays: !hasMatchDays,
    all: false,
    days: [],
    currentMatchDay: isCurrentSeason,
  }
  if (matchs.length === 0) {
    plan.all = true
    return plan
  }
  if (isCurrentSeason && (fetchedAt == null || now - fetchedAt > FULL_REFRESH_MS)) {
    plan.all = true
    return plan
  }
  const days = openMatchDays(matchs, now)
  if (days.length > MAX_SINGLE_DAYS) plan.all = true
  else plan.days = days
  return plan
}
