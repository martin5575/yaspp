import * as actions from './actions'
import * as statsType from '../model'
import * as service from '../services'
import * as mapper from '../services/mapOpenLigaDB'
import { updateSettings } from '../data/settings.ts'
import { planSeasonRefresh } from '../data/refresh.ts'
import { seasonKey } from '../data/schema.ts'
import {
  existsMatchDay,
  existTeams,
  getSelectedMatchDays,
  existMatchDays,
  getSelectedMatchs,
  getLatestUpdate,
} from '../utils/filter'
import {
  getSelectedMatchDay,
  getSelectedLeague,
  getSelectedYear,
} from '../reducers/selectors/uiSelector'
import {
  dictionarize
} from '../utils/listUtils'
import {
  getAllMatchs,
  getAllYearsByLeague,
  getCurrentMatchDay,
} from '../reducers/selectors/modelSelector'

/******************* ERRORS ******************/

// Resets the given loading flag and records a user-visible message, so a
// failed request never leaves the UI stuck in a loading state.
function fetchFailed(loadingFlag, what, error) {
  console.error(`Laden fehlgeschlagen (${what}):`, error)
  return {
    type: actions.FetchFailed,
    loadingFlag,
    message: `${what} konnten nicht geladen werden. Bitte Verbindung prüfen und erneut versuchen.`,
  }
}

const dismissError = () => ({ type: actions.DismissError })

/******************* SELECT in UI ******************/

function selectMatchDay(state, selectedMatchDay) {
  if (!existsMatchDay(state, selectedMatchDay)) {
    const days = getSelectedMatchDays(state)
    selectedMatchDay = existsMatchDay(state, getSelectedMatchDay(state))
      ? getSelectedMatchDay(state)
      : days.length > 0
        ? days[0].id
        : getSelectedMatchDay(state)
  }
  return {
    type: actions.SelectMatchDay,
    selectedMatchDay,
  }
}

function selectLeague(selectedLeague) {
  return {
    type: actions.SelectLeague,
    selectedLeague,
  }
}

function selectYear(selectedLeague, selectedYear) {
  return {
    type: actions.SelectYear,
    selectedLeague,
    selectedYear,
  }
}

/***************** MATCHDAYS  *********************/

function requestMatchDays(selectedLeague, selectedYear) {
  return {
    type: actions.RequestMatchDays,
    isLoadingMatchDays: true,
    selectedLeague,
    selectedYear,
  }
}

function receiveMatchDays(selectedLeague, selectedYear, json) {
  return {
    type: actions.ReceiveMatchDays,
    isLoadingMatchDays: false,
    selectedLeague,
    selectedYear,
    matchDays: json.map((x) =>
      mapper.mapMatchDay(x, selectedLeague, selectedYear)
    ),
  }
}

function fetchMatchDays(selectedLeague, selectedYear) {
  return function (dispatch) {
    dispatch(requestMatchDays(selectedLeague, selectedYear))
    return service
      .getMatchDays(selectedLeague, selectedYear)
      .then((json) =>
        dispatch(receiveMatchDays(selectedLeague, selectedYear, json))
      )
      .catch((err) =>
        dispatch(fetchFailed('isLoadingMatchDays', 'Spieltage', err))
      )
  }
}

function requestCurrentMatchDay(selectedLeague, selectedYear) {
  return {
    type: actions.RequestCurrentMatchDay,
    isLoadingCurrentMatchDay: true,
    selectedLeague,
    selectedYear,
  }
}

function receiveCurrentMatchDay(selectedLeague, selectedYear, json) {
  return {
    type: actions.ReceiveCurrentMatchDay,
    isLoadingCurrentMatchDay: false,
    selectedLeague,
    currentMatchDay: mapper.mapMatchDay(json, selectedLeague, selectedYear),
  }
}

function fetchCurrentMatchDay(selectedLeague, selectedYear) {
  return function (dispatch) {
    dispatch(requestCurrentMatchDay(selectedLeague, selectedYear))
    return service
      .getCurrentMatchDay(selectedLeague)
      .then((json) =>
        dispatch(receiveCurrentMatchDay(selectedLeague, selectedYear, json))
      )
      // not critical: without it we simply don't jump to the current matchday
      .catch((err) => console.warn('current matchday unavailable', err))
  }
}

/***************** MATCHS  *********************/

function requestMatchs(selectedLeague, selectedYear, selectedMatchDay) {
  return {
    type: actions.RequestMatchs,
    isLoadingMatchs: true,
    selectedLeague,
    selectedYear,
    selectedMatchDay,
  }
}

function receiveMatchs(selectedLeague, selectedYear, selectedMatchDay, json) {
  const teams = mapper.mapTeamFromMatchs(json)
  return {
    type: actions.ReceiveMatchs,
    isLoadingMatchs: false,
    selectedLeague,
    selectedYear,
    selectedMatchDay,
    matchs: json.map((x) => mapper.mapMatch(x, selectedLeague, selectedYear)),
    teams,
  }
}

function fetchMatchs(selectedLeague, selectedYear, selectedMatchDay) {
  return function (dispatch) {
    dispatch(requestMatchs(selectedLeague, selectedYear, selectedMatchDay))
    return service
      .getMatchs(selectedLeague, selectedYear, selectedMatchDay)
      .then((json) =>
        dispatch(
          receiveMatchs(selectedLeague, selectedYear, selectedMatchDay, json)
        )
      )
      .catch((err) => dispatch(fetchFailed('isLoadingMatchs', 'Spiele', err)))
  }
}

function requestAllMatchs(selectedLeague, selectedYear) {
  return {
    type: actions.RequestMatchs,
    isLoadingMatchs: true,
    selectedLeague,
    selectedYear,
  }
}

function receiveAllMatchs(selectedLeague, selectedYear, json) {
  const teams = mapper.mapTeamFromMatchs(json)
  return {
    type: actions.ReceiveAllMatchs,
    isLoadingMatchs: false,
    selectedLeague,
    selectedYear,
    matchs: json.map((x) => mapper.mapMatch(x, selectedLeague, selectedYear)),
    teams,
    fetchedAt: Date.now(),
  }
}

function fetchAllMatchs(selectedLeague, selectedYear) {
  return function (dispatch) {
    dispatch(requestAllMatchs(selectedLeague, selectedYear))
    return service
      .getAllMatchs(selectedLeague, selectedYear)
      .then((json) =>
        dispatch(receiveAllMatchs(selectedLeague, selectedYear, json))
      )
      .catch((err) => dispatch(fetchFailed('isLoadingMatchs', 'Spiele', err)))
  }
}

// Re-fetches the selected matchday if OpenLigaDB reports newer data.
function refreshMatchs() {
  return function (dispatch, getState) {
    const state = getState()
    const selectedLeague = getSelectedLeague(state)
    const selectedYear = getSelectedYear(state)
    const selectedMatchDay = getSelectedMatchDay(state)
    if (!selectedLeague || !selectedYear || !selectedMatchDay)
      return Promise.resolve()

    dispatch(startRefreshMatchs())
    return service
      .getMatchsLastChangeDate(selectedLeague, selectedYear, selectedMatchDay)
      .then((date) => {
        if (updateMatchsRequired(getState(), date)) {
          return dispatch(
            fetchMatchs(selectedLeague, selectedYear, selectedMatchDay)
          )
        }
      })
      .catch((err) => dispatch(fetchFailed('isLoadingMatchs', 'Spiele', err)))
      .finally(() => dispatch(endRefreshMatchs()))
  }
}

function updateMatchsRequired(state, date) {
  const matchs = getSelectedMatchs(state)
  const lastUpdate = getLatestUpdate(matchs)
  return !lastUpdate || lastUpdate < date
}

function startRefreshMatchs() {
  return {
    type: actions.StartRefreshMatchs,
    isRefreshingMatchs: true,
  }
}

function endRefreshMatchs() {
  return {
    type: actions.EndRefreshMatchs,
    isRefreshingMatchs: false,
  }
}

/***************** TEAMS  *********************/

function requestTeams(selectedLeague, selectedYear) {
  return {
    type: actions.RequestTeams,
    isLoadingTeams: true,
    selectedLeague,
    selectedYear,
  }
}

function receiveTeams(selectedLeague, selectedYear, json) {
  const teamData = json.map((x) => mapper.mapTeam(x))
  const teams = dictionarize(teamData)
  const teamsByLeagueAndYear = teamData.map((x) => ({
    teamId: x.id,
    league: selectedLeague,
    year: selectedYear,
  }))

  return {
    type: actions.ReceiveTeams,
    isLoadingTeams: false,
    selectedLeague,
    selectedYear,
    teams,
    teamsByLeagueAndYear,
  }
}

function fetchTeams(selectedLeague, selectedYear) {
  return function (dispatch) {
    dispatch(requestTeams(selectedLeague, selectedYear))
    return service
      .getTeams(selectedLeague, selectedYear)
      .then((json) =>
        dispatch(receiveTeams(selectedLeague, selectedYear, json))
      )
      .catch((err) => dispatch(fetchFailed('isLoadingTeams', 'Teams', err)))
  }
}

/***************** LEAGUES  *********************/

function requestLeagues() {
  return {
    type: actions.RequestLeagues,
    isLoadingLeagues: true
  }
}

function receiveLeagues(json) {
  return {
    type: actions.ReceiveLeagues,
    isLoadingLeagues: false,
    leagues: json.map((x) => x),
  }
}

function fetchLeagues() {
  return function (dispatch) {
    dispatch(requestLeagues())
    const leagues = service.getLeagues()
    dispatch(receiveLeagues(leagues))
  }
}

/***************** YEARS  *********************/

function requestYears(selectedLeague) {
  return {
    type: actions.RequestYears,
    isLoadingYears: true,
    selectedLeague,
  }
}

function receiveYears(selectedLeague, json) {
  const years = json.map((x) => x)
  let yearsByLeague = {}
  yearsByLeague[selectedLeague] = years
  return {
    type: actions.ReceiveYears,
    selectedLeague: selectedLeague,
    isLoadingYears: false,
    yearsByLeague,
  }
}

function fetchYears(selectedLeague) {
  if (selectedLeague === undefined)
    throw new Error('selectedLeague is undefined')

  return function (dispatch) {
    dispatch(requestYears(selectedLeague))
    const years = service.getYears(selectedLeague)
    dispatch(receiveYears(selectedLeague, years))
  }
}

/***************** INIT  *********************/

/***************** SEASON  *********************/

const isLatestYear = (state, league, year) => {
  const years = getAllYearsByLeague(state)[league] || []
  return years.length > 0 && years[0].id === year
}

// Loads everything needed to show a season and selects a sensible matchday.
// Cached data is shown immediately; the running season is always refreshed
// in the background so returning visitors don't see stale results.
function loadSeason(league, year) {
  return async function (dispatch, getState) {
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

    const pending = []
    if (plan.teams) pending.push(dispatch(fetchTeams(league, year)))
    if (plan.matchDays) pending.push(dispatch(fetchMatchDays(league, year)))
    if (plan.all) pending.push(dispatch(fetchAllMatchs(league, year)))
    for (const day of plan.days) pending.push(dispatch(fetchMatchs(league, year, day)))
    if (plan.currentMatchDay) pending.push(dispatch(fetchCurrentMatchDay(league, year)))
    const isCurrentSeason = plan.currentMatchDay

    // the user may have selected a matchday from cache in the meantime
    const selectedBefore = getSelectedMatchDay(getState())
    await Promise.all(pending)

    const after = getState()
    // the user moved on to another league/season while we were loading
    if (getSelectedLeague(after) !== league || getSelectedYear(after) !== year)
      return

    const userPicked = getSelectedMatchDay(after) !== selectedBefore
    const current = getCurrentMatchDay(after)
    if (
      !userPicked &&
      isCurrentSeason &&
      current &&
      current.league === league &&
      current.year === year &&
      existsMatchDay(after, current.id)
    ) {
      dispatch(selectMatchDay(after, current.id))
    } else if (!existsMatchDay(after, getSelectedMatchDay(after))) {
      dispatch(selectMatchDay(after, 1))
    }
  }
}

/***************** INIT  *********************/

function fetchInitial() {
  return function (dispatch, getState) {
    dispatch(startInitializing())
    fetchLeagues()(dispatch)
    const selectedLeague = getSelectedLeague(getState())
    fetchYears(selectedLeague)(dispatch)
    const selectedYear = getSelectedYear(getState())
    dispatch(endInitializing())
    return dispatch(loadSeason(selectedLeague, selectedYear))
  }
}

const startInitializing = () => ({
  type: actions.StartInitializing,
  isInitializing: true,
})
const endInitializing = () => ({
  type: actions.EndInitializing,
  isInitializing: false,
})

/* ----------- Menu ----------- */
const switchMenu = (id) => ({
  type: actions.SwitchMenu,
  menuId: id,
})

/* ----------- Clear ----------- */

const clearAll = () => ({
  type: actions.clearAll,
})

const clearSeason = (league, year) => ({
  type: actions.clearSeason,
  payload: {
    league,
    year
  },
})


/* ----------- Visualize ----------- */

const showPercentage = (flag) => {
  updateSettings({ showPercentage: flag })
  return { type: actions.ShowPercentage, payload: flag }
}

// Settings survive a reload (data/settings.ts)
const selectModel = (modelKey) => {
  updateSettings({ modelKey })
  return { type: actions.SelectModel, payload: statsType.getId(modelKey) }
}

const setTableOutlook = (flag) => {
  updateSettings({ tableOutlook: flag })
  return { type: actions.SetTableOutlook, payload: flag }
}

const setPointsScheme = (scheme) => {
  updateSettings({ scheme })
  return { type: actions.SetPointsScheme, payload: scheme }
}

const toggleProbabilityDetails = (matchId) => ({
  type: actions.ToggleProbabilityDetails,
  payload: matchId
})

const setDynParams = (params) => {
  updateSettings({ dynParams: params })
  return { type: actions.SetDynParams, payload: params }
}

const setDynPreset = (presetData) => ({
  type: actions.SetDynPreset,
  payload: presetData,
})

export {
  dismissError,
  loadSeason,
  clearAll,
  clearSeason,
  switchMenu,
  fetchTeams,
  fetchMatchs,
  fetchAllMatchs,
  fetchMatchDays,
  fetchInitial,
  fetchLeagues,
  fetchYears,
  selectMatchDay,
  selectLeague,
  selectYear,
  refreshMatchs,
  showPercentage,
  selectModel,
  setPointsScheme,
  setTableOutlook,
  toggleProbabilityDetails,
  setDynParams,
  setDynPreset,
}