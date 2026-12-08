// Helpers for components that hold the store itself (not via hooks)
import type { AppStore } from './index.ts'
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
} from './actions.ts'
import { getSelectedLeague, getSelectedYear } from './selectors.ts'

export const dispatchFetchTeams = (store: AppStore, league: string, year: number) => store.dispatch(fetchTeams(league, year))
export const dispatchFetchAllMatchs = (store: AppStore, league: string, year: number) => store.dispatch(fetchAllMatchs(league, year))
export const dispatchFetchMatchs = (store: AppStore, league: string, year: number, matchDay: number) =>
  store.dispatch(fetchMatchs(league, year, matchDay))
export const dispatchFetchMatchDays = (store: AppStore, league: string, year: number) => store.dispatch(fetchMatchDays(league, year))
export const dispatchFetchInitial = (store: AppStore) => store.dispatch(fetchInitial())
export const dispatchFetchLeagues = (store: AppStore) => store.dispatch(fetchLeagues())
export const dispatchFetchYears = (store: AppStore, league: string) => store.dispatch(fetchYears(league))
export const dispatchSelectMatchDay = (store: AppStore, matchDay: number) => store.dispatch(selectMatchDay(matchDay))
export const dispatchSelectLeague = (store: AppStore, league: string) => store.dispatch(selectLeague(league))
export const dispatchSelectYear = (store: AppStore, _league: string, year: number) => store.dispatch(selectYear(year))
export const dispatchSwitchMenu = (store: AppStore, id: string) => store.dispatch(switchMenu(id))

// Loads (or refreshes) the currently selected league/season
export const updateMatchDaysIfNecessary = (store: AppStore) => {
  const s = store.getState()
  return store.dispatch(loadSeason(getSelectedLeague(s), getSelectedYear(s)))
}
