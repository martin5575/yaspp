import {
  fetchTeams,
  fetchAllMatchs,
  fetchMatchs,
  fetchMatchDays,
  fetchInitial,
  fetchLeagues,
  fetchYears,
  selectMatchDay,
  selectLeague,
  selectYear,
  switchMenu,
  loadSeason,
} from './ActionBuilder'
import {
  getSelectedLeague,
  getSelectedYear,
} from '../reducers/selectors/uiSelector'

/******************* ActionBuilder with store ******************/
const dispatchFetchTeams = function(store, league, year) {
  return store.dispatch(fetchTeams(league, year))
}

const dispatchFetchAllMatchs = function(store, league, year) {
  return store.dispatch(fetchAllMatchs(league, year))
}

const dispatchFetchMatchs = function(store, league, year, matchDay) {
  return store.dispatch(fetchMatchs(league, year, matchDay))
}

const dispatchFetchMatchDays = function(store, league, year) {
  return store.dispatch(fetchMatchDays(league, year))
}

const dispatchFetchInitial = function(store) {
  return store.dispatch(fetchInitial())
}

const dispatchFetchLeagues = function(store) {
  return store.dispatch(fetchLeagues())
}

const dispatchFetchYears = function(store, league) {
  return store.dispatch(fetchYears(league))
}

const dispatchSelectMatchDay = function(store, matchDay) {
  return store.dispatch(selectMatchDay(store.getState(), matchDay))
}

const dispatchSelectLeague = function(store, league) {
  return store.dispatch(selectLeague(league))
}

const dispatchSelectYear = function(store, league, year) {
  return store.dispatch(selectYear(league, year))
}

// Loads (or refreshes) the currently selected league/season.
const updateMatchDaysIfNecessary = (store) => {
  const state = store.getState()
  return store.dispatch(
    loadSeason(getSelectedLeague(state), getSelectedYear(state))
  )
}

const dispatchSwitchMenu = (store, id) => store.dispatch(switchMenu(id))

export {
  dispatchSwitchMenu,
  dispatchFetchInitial,
  dispatchFetchLeagues,
  dispatchFetchTeams,
  dispatchFetchMatchDays,
  dispatchFetchMatchs,
  dispatchFetchAllMatchs,
  dispatchFetchYears,
  dispatchSelectMatchDay,
  dispatchSelectLeague,
  dispatchSelectYear,
  updateMatchDaysIfNecessary,
}
