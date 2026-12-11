// Props shared by the match and table views
import type { StoredMatch, Team } from '../data/schema.ts'
import type { DynParams } from '../data/settings.ts'
import type { FixedResult, PointsScheme, Preset, TeamSeasonInfo } from '../model'

export type Teams = Record<string, Team>
export type MatchId = number | string

export interface DynSettings {
  dynParams: DynParams
  dynPreset: Preset | null
}

export interface MatchListProps extends DynSettings {
  teams: Teams
  seasonInfo: TeamSeasonInfo[]
  previousMatchs: StoredMatch[]
  showPercentage: boolean
  selectedModelId: number
  probabilityDetailsMatchId?: MatchId | null
  toggleProbabilityDetails: (matchId: MatchId | null) => void
  scheme: PointsScheme
  // "what if" (simulator): open matches set to a result, by match id
  fixedResults?: Record<string, FixedResult>
  onReleaseFixed?: (matchId: string) => void
}

// Props shared by the match details tabs
export interface MatchContext {
  teams: Teams
  match: StoredMatch
  seasonInfo: TeamSeasonInfo[]
  previousMatchs: StoredMatch[]
}
