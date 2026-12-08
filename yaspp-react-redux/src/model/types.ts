// Shared types of the model core. The core is pure: no React, Redux or DOM.

export type TeamId = number | string

// A match as stored by the app (see services/mapOpenLigaDB.js). Goals are '-'
// while there is no result.
export interface Match {
  id?: number | string
  teamHomeId: TeamId
  teamAwayId: TeamId
  matchDayId: number
  matchDateTime?: string
  isFinished?: boolean
  fullTimeHome: number | string | null
  fullTimeAway: number | string | null
  league?: string
  year?: number
}

export interface PresetEntry {
  attack: number
  defense: number
  name?: string
  n?: number
  source?: string
}

// Long-term team ratings, e.g. public/data/bl1-2026-params.json
export interface Preset {
  league?: string
  targetYear?: number
  sourceYear?: number
  leagueAvg?: number
  homeAdvantage?: number
  hostAdvantage?: number
  hosts?: string[]
  isTournament?: boolean
  priorWeight?: number
  teams?: Record<string, PresetEntry>
  teamIdMap?: Record<string, string>
  codeMap?: Record<string, string>
  promotedTeamTemplate?: PresetEntry | null
  relegatedTeamTemplate?: PresetEntry | null
}

// Expected goals of a match
export interface ExpectedGoals {
  home: number | undefined
  away: number | undefined
  isFixed?: boolean
  // full score distribution when the model has its own (match-flow model);
  // otherwise it is Poisson + Dixon-Coles from home/away (see statsMatrix)
  matrix?: number[][]
}

export interface OutcomeProbs {
  win: number
  tie: number
  loss: number
}

export const hasResult = (m: Match | null | undefined): boolean =>
  !!m &&
  !!m.isFinished &&
  m.fullTimeHome !== '-' &&
  m.fullTimeAway !== '-' &&
  Number.isFinite(Number(m.fullTimeHome)) &&
  Number.isFinite(Number(m.fullTimeAway))

export const goals = (v: number | string | null | undefined): number => Number(v) || 0

// Kickoff time for sorting; falls back to the matchday
export const kickoff = (m: Match): number =>
  m.matchDateTime ? new Date(m.matchDateTime).getTime() : m.matchDayId

export const sameTeam = (a: TeamId | null | undefined, b: TeamId | null | undefined): boolean =>
  a != null && b != null && String(a) === String(b)
