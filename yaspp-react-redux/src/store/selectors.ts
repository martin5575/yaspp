// Selectors on the store state (replace the ramda pipes and utils/filter.js)
import type { RootState } from './types.ts'

export const getModel = (s: RootState) => s.model
export const getAllLeagues = (s: RootState) => s.model.leagues
export const getAllTeams = (s: RootState) => s.model.teams
export const getTeamsByLeagueAndYear = (s: RootState) => s.model.teamsByLeagueAndYear
export const getAllMatchDays = (s: RootState) => s.model.matchDays
export const getAllMatchs = (s: RootState) => s.model.matchs
export const getAllYearsByLeague = (s: RootState) => s.model.yearsByLeague
export const getCurrentMatchDay = (s: RootState) => s.model.currentMatchDay

export const getUi = (s: RootState) => s.ui
export const getSelectedLeague = (s: RootState) => s.ui.selectedLeague
export const getSelectedYear = (s: RootState) => s.ui.selectedYear
export const getSelectedMatchDay = (s: RootState) => s.ui.selectedMatchDay
export const getIsInitializing = (s: RootState) => s.ui.isInitializing
export const getIsLoadingLeagues = (s: RootState) => s.ui.isLoadingLeagues
export const getIsLoadingYears = (s: RootState) => s.ui.isLoadingYears
export const getIsLoadingMatchDays = (s: RootState) => s.ui.isLoadingMatchDays
export const getIsLoadingTeams = (s: RootState) => s.ui.isLoadingTeams
export const getIsLoadingMatchs = (s: RootState) => s.ui.isLoadingMatchs
export const getError = (s: RootState) => s.ui.error

// Blocks the whole page only while the (synchronous) league/year setup runs;
// match data is loaded in the background on top of cached data.
export const getIsLoading = (s: RootState): boolean =>
  !!(s.ui.isInitializing || s.ui.isLoadingLeagues || s.ui.isLoadingYears)

const inSeason = (league: string, year: number | '') => (x: { league: string; year: number }) =>
  x.league === league && x.year === year

export const getSelectedMatchs = (s: RootState) => {
  const { selectedLeague, selectedYear, selectedMatchDay } = s.ui
  return s.model.matchs.filter((x) => inSeason(selectedLeague, selectedYear)(x) && x.matchDayId === selectedMatchDay)
}

export const getSelectedYears = (s: RootState) => s.model.yearsByLeague[s.ui.selectedLeague]

export const getSelectedMatchDays = (s: RootState) =>
  s.model.matchDays.filter(inSeason(s.ui.selectedLeague, s.ui.selectedYear))

export const existsMatchDay = (s: RootState, matchDayId: number): boolean =>
  getSelectedMatchDays(s).some((x) => x.id === matchDayId)

export const existTeams = (s: RootState, league: string, year: number): boolean =>
  s.model.teamsByLeagueAndYear.some(inSeason(league, year))

export const existMatchDays = (s: RootState, league: string, year: number): boolean =>
  s.model.matchDays.some(inSeason(league, year))

export const areSelectedMatchsPresent = (s: RootState): boolean => getSelectedMatchs(s).length > 0

// newest lastUpdate of the given matches (ISO strings compare as dates)
export const getLatestUpdate = (matchs: { lastUpdate?: string }[]): string | undefined =>
  matchs.reduce<string | undefined>((max, m) => (m.lastUpdate && (!max || m.lastUpdate > max) ? m.lastUpdate : max), undefined)

// "what if": key of the selected season and its set results
export const seasonKey = (league: string, year: number | string) => `${league}-${year}`
const NO_FIXED = {}
export const getFixedResults = (s: RootState) =>
  s.ui.whatIf[seasonKey(s.ui.selectedLeague, s.ui.selectedYear)] ?? NO_FIXED
