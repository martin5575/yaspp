// Stored data: one record per league season, versioned. A record with another
// schema version is dropped and the season is loaded again from OpenLigaDB.
import type { Match } from '../model/types.ts'

// Bump when the shape of stored seasons changes. Old records are discarded.
export const SCHEMA_VERSION = 1

export interface Team {
  id: number | string
  shortName?: string
  name?: string
  iconUrl?: string
}

export interface MatchDay {
  id: number
  name?: string
  key?: number
  league: string
  year: number
}

export interface StoredMatch extends Match {
  id: number | string
  league: string
  year: number
  lastUpdate?: string
  // OpenLigaDB league id
  leagueKey?: number
  halfTimeHome?: number | string
  halfTimeAway?: number | string
  afterExtraTime?: boolean
  penaltyHome?: number
  penaltyAway?: number
  // running match: score after the last goal and its minute (OpenLigaDB goals)
  liveHome?: number
  liveAway?: number
  liveMinute?: number
}

export interface TeamOfSeason {
  teamId: number | string
  league: string
  year: number
}

export interface SeasonRecord {
  key: string
  schemaVersion: number
  league: string
  year: number
  // when the season was last fetched completely (ms since epoch)
  fetchedAt: number | null
  matchs: StoredMatch[]
  matchDays: MatchDay[]
  teamsOfSeason: TeamOfSeason[]
  // teams of this season (matches and team list)
  teams: Record<string, Team>
}

// The persisted part of the Redux model state
export interface ModelData {
  teams: Record<string, Team>
  matchDays: MatchDay[]
  matchs: StoredMatch[]
  teamsByLeagueAndYear: TeamOfSeason[]
  fetchedAt?: Record<string, number>
}

export const seasonKey = (league: string, year: number | string): string => `${league}-${year}`

const isObj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object'

export const isValidMatch = (m: unknown): m is StoredMatch =>
  isObj(m) &&
  m.id != null &&
  m.teamHomeId != null &&
  m.teamAwayId != null &&
  typeof m.matchDayId === 'number' &&
  typeof m.league === 'string' &&
  m.year != null

export const isValidMatchDay = (d: unknown): d is MatchDay =>
  isObj(d) && typeof d.id === 'number' && typeof d.league === 'string' && d.year != null

export function isValidSeasonRecord(r: unknown): r is SeasonRecord {
  return (
    isObj(r) &&
    r.schemaVersion === SCHEMA_VERSION &&
    typeof r.key === 'string' &&
    Array.isArray(r.matchs) &&
    Array.isArray(r.matchDays) &&
    Array.isArray(r.teamsOfSeason) &&
    isObj(r.teams) &&
    r.matchs.every(isValidMatch) &&
    r.matchDays.every(isValidMatchDay)
  )
}
