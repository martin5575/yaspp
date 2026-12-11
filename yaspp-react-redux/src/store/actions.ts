// Thunks: loading leagues, seasons and matches from OpenLigaDB, plus the
// plain actions the UI dispatches.
import * as service from '../services/index.ts'
import * as mapper from '../services/mapOpenLigaDB.ts'
import type { OlGroup, OlMatch, OlTeam } from '../services/mapOpenLigaDB.ts'
import { planSeasonRefresh } from '../data/refresh.ts'
import { getId } from '../model/models.ts'
import { seasonKey, type MatchDay, type StoredMatch, type Team } from '../data/schema.ts'
import { modelActions } from './modelSlice.ts'
import { uiActions } from './uiSlice.ts'
import {
  existsMatchDay,
  existTeams,
  existMatchDays,
  getSelectedMatchDays,
  getSelectedMatchs,
  getLatestUpdate,
  getAllMatchs,
  getAllYearsByLeague,
  getCurrentMatchDay,
  getSelectedLeague,
  getSelectedYear,
  getSelectedMatchDay,
} from './selectors.ts'
import type { AppThunk } from './index.ts'
import type { LoadingFlag } from './types.ts'

/******************* errors ******************/

const failed = (flag: LoadingFlag, what: string, error: unknown) => {
  console.error(`Laden fehlgeschlagen (${what}):`, error)
  return uiActions.fetchFailed({
    flag,
    message: `${what} konnten nicht geladen werden. Bitte Verbindung prüfen und erneut versuchen.`,
  })
}

/******************* selection ******************/

// Selects a matchday of the selected season; falls back to the current
// selection or the first matchday when it does not exist.
export const selectMatchDay =
  (matchDay: number): AppThunk =>
  (dispatch, getState) => {
    const state = getState()
    let id = matchDay
    if (!existsMatchDay(state, id)) {
      const days = getSelectedMatchDays(state)
      const current = getSelectedMatchDay(state)
      id = existsMatchDay(state, current) ? current : days.length > 0 ? days[0].id : current
    }
    dispatch(uiActions.selectMatchDay(id))
  }

export const selectLeague = (league: string) => uiActions.selectLeague(league)
export const selectYear = (year: number) => uiActions.selectYear(year)

/******************* fetching ******************/

export const fetchMatchDays =
  (league: string, year: number): AppThunk<Promise<void>> =>
  async (dispatch) => {
    dispatch(uiActions.setLoading({ flag: 'isLoadingMatchDays', value: true }))
    try {
      const json = await service.getMatchDays(league, year)
      const matchDays: MatchDay[] = json.map((x: OlGroup) => mapper.mapMatchDay(x, league, year))
      dispatch(modelActions.receiveMatchDays({ league, year, matchDays }))
    } catch (err) {
      dispatch(failed('isLoadingMatchDays', 'Spieltage', err))
    }
  }

export const fetchCurrentMatchDay =
  (league: string, year: number): AppThunk<Promise<void>> =>
  async (dispatch) => {
    try {
      const json = await service.getCurrentMatchDay(league)
      dispatch(modelActions.receiveCurrentMatchDay(mapper.mapMatchDay(json, league, year)))
    } catch (err) {
      // not critical: without it we simply don't jump to the current matchday
      console.warn('current matchday unavailable', err)
    }
  }

const toMatchs = (json: OlMatch[], league: string, year: number): { matchs: StoredMatch[]; teams: Record<string, Team> } => ({
  matchs: json.map((x) => mapper.mapMatch(x, league, year)),
  teams: mapper.mapTeamFromMatchs(json),
})

export const fetchMatchs =
  (league: string, year: number, matchDay: number): AppThunk<Promise<void>> =>
  async (dispatch) => {
    dispatch(uiActions.setLoading({ flag: 'isLoadingMatchs', value: true }))
    try {
      const json = await service.getMatchs(league, year, matchDay)
      dispatch(modelActions.receiveMatchs({ league, year, ...toMatchs(json, league, year) }))
    } catch (err) {
      dispatch(failed('isLoadingMatchs', 'Spiele', err))
    }
  }

export const fetchAllMatchs =
  (league: string, year: number): AppThunk<Promise<void>> =>
  async (dispatch) => {
    dispatch(uiActions.setLoading({ flag: 'isLoadingMatchs', value: true }))
    try {
      const json = await service.getAllMatchs(league, year)
      dispatch(modelActions.receiveMatchs({ league, year, ...toMatchs(json, league, year), fetchedAt: Date.now() }))
    } catch (err) {
      dispatch(failed('isLoadingMatchs', 'Spiele', err))
    }
  }

export const fetchTeams =
  (league: string, year: number): AppThunk<Promise<void>> =>
  async (dispatch) => {
    dispatch(uiActions.setLoading({ flag: 'isLoadingTeams', value: true }))
    try {
      const json = await service.getTeams(league, year)
      const teamList: Team[] = json.map((x: OlTeam) => mapper.mapTeam(x))
      dispatch(
        modelActions.receiveTeams({
          league,
          year,
          teams: Object.fromEntries(teamList.map((t) => [String(t.id), t])),
          teamsOfSeason: teamList.map((t) => ({ teamId: t.id, league, year })),
        })
      )
    } catch (err) {
      dispatch(failed('isLoadingTeams', 'Teams', err))
    }
  }

// Leagues and years come from the static configuration (services/leagues.js)
export const fetchLeagues = (): AppThunk => (dispatch) => {
  dispatch(modelActions.receiveLeagues(service.getLeagues()))
}

export const fetchYears =
  (league: string): AppThunk =>
  (dispatch) => {
    dispatch(modelActions.receiveYears({ league, years: service.getYears(league) }))
  }

// Re-fetches the selected matchday if OpenLigaDB reports newer data.
export const refreshMatchs = (): AppThunk<Promise<void>> => async (dispatch, getState) => {
  const state = getState()
  const league = getSelectedLeague(state)
  const year = getSelectedYear(state)
  const matchDay = getSelectedMatchDay(state)
  if (!league || !year || !matchDay) return
  dispatch(uiActions.setRefreshing(true))
  try {
    const date: string = await service.getMatchsLastChangeDate(league, year, matchDay)
    const last = getLatestUpdate(getSelectedMatchs(getState()))
    if (!last || last < date) await dispatch(fetchMatchs(league, year, matchDay))
  } catch (err) {
    dispatch(failed('isLoadingMatchs', 'Spiele', err))
  } finally {
    dispatch(uiActions.setRefreshing(false))
  }
}

/******************* season ******************/

const isLatestYear = (state: Parameters<typeof getAllYearsByLeague>[0], league: string, year: number) => {
  const years = getAllYearsByLeague(state)[league] || []
  return years.length > 0 && years[0].id === year
}

// Loads what a season needs (see data/refresh.ts) and selects a sensible
// matchday. Cached data is shown immediately.
export const loadSeason =
  (league: string, year: number | ''): AppThunk<Promise<void>> =>
  async (dispatch, getState) => {
    if (!league || !year) return
    const state = getState()
    const plan = planSeasonRefresh({
      matchs: getAllMatchs(state).filter((x) => x.league === league && x.year === year),
      hasTeams: existTeams(state, league, year),
      hasMatchDays: existMatchDays(state, league, year),
      isCurrentSeason: isLatestYear(state, league, year),
      fetchedAt: state.model.fetchedAt?.[seasonKey(league, year)] ?? null,
      now: Date.now(),
    })

    const pending: Promise<unknown>[] = []
    if (plan.teams) pending.push(dispatch(fetchTeams(league, year)))
    if (plan.matchDays) pending.push(dispatch(fetchMatchDays(league, year)))
    if (plan.all) pending.push(dispatch(fetchAllMatchs(league, year)))
    for (const day of plan.days) pending.push(dispatch(fetchMatchs(league, year, day)))
    if (plan.currentMatchDay) pending.push(dispatch(fetchCurrentMatchDay(league, year)))

    // the user may pick a matchday from the cache in the meantime
    const selectedBefore = getSelectedMatchDay(getState())
    await Promise.all(pending)

    const after = getState()
    // the user moved on to another league/season while we were loading
    if (getSelectedLeague(after) !== league || getSelectedYear(after) !== year) return

    const userPicked = getSelectedMatchDay(after) !== selectedBefore
    const current = getCurrentMatchDay(after)
    if (
      !userPicked &&
      plan.currentMatchDay &&
      current &&
      current.league === league &&
      current.year === year &&
      existsMatchDay(after, current.id)
    ) {
      dispatch(selectMatchDay(current.id))
    } else if (!existsMatchDay(after, getSelectedMatchDay(after))) {
      dispatch(selectMatchDay(1))
    }
  }

export const fetchInitial = (): AppThunk<Promise<void>> => (dispatch, getState) => {
  dispatch(uiActions.setInitializing(true))
  dispatch(fetchLeagues())
  dispatch(fetchYears(getSelectedLeague(getState())))
  dispatch(uiActions.setInitializing(false))
  const s = getState()
  return dispatch(loadSeason(getSelectedLeague(s), getSelectedYear(s)))
}

/******************* plain UI actions ******************/

export const {
  dismissError,
  switchMenu,
  showPercentage,
  setPointsScheme,
  setTableOutlook,
  setDynParams,
  setDynPreset,
  toggleProbabilityDetails,
  setFixedResult,
  clearFixedResults,
} = uiActions

export const { clearAll, clearSeason } = modelActions

// by model key ("dyn", "tg_vs_tg", …)
export const selectModel = (modelKey: string) => uiActions.selectModelId(getId(modelKey))
