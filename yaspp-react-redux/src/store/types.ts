// State shape of the Redux store
import type { MatchDay, StoredMatch, Team, TeamOfSeason } from '../data/schema.ts'
import type { PointsScheme } from '../model/tipp.ts'
import type { Preset } from '../model/types.ts'
import type { DynParams } from '../data/settings.ts'
import type { FixedResult } from '../model/simulate.ts'

export interface League {
  id: string
  name: string
}

export interface Year {
  id: number
  name: number | string
  leagueId?: string
}

export interface ModelState {
  leagues: League[]
  yearsByLeague: Record<string, Year[]>
  teams: Record<string, Team>
  matchDays: MatchDay[]
  matchs: StoredMatch[]
  teamsByLeagueAndYear: TeamOfSeason[]
  currentMatchDay?: MatchDay
  // last complete fetch per season ("bl1-2026": ms), see data/refresh.ts
  fetchedAt: Record<string, number>
}

export type LoadingFlag =
  | 'isLoadingLeagues'
  | 'isLoadingYears'
  | 'isLoadingTeams'
  | 'isLoadingMatchDays'
  | 'isLoadingMatchs'

export interface UiState {
  menuId: string
  selectedLeague: string
  selectedYear: number | ''
  selectedMatchDay: number

  isInitializing: boolean
  isLoadingLeagues: boolean
  isLoadingYears: boolean
  isLoadingTeams: boolean
  isLoadingMatchDays: boolean
  isLoadingMatchs: boolean
  isRefreshingMatchs: boolean
  error: string | null

  showPercentage: boolean
  selectedModelId: number
  pointsScheme: PointsScheme
  tableOutlook: boolean
  dynParams: DynParams
  dynPreset: Preset | null
  probabilityDetailsMatchId?: number | string | null
  // "what if": open matches set to a result, per season ("bl1-2026") and
  // match id. Session only, not saved.
  whatIf: Record<string, Record<string, FixedResult>>
}

export interface RootState {
  ui: UiState
  model: ModelState
}
