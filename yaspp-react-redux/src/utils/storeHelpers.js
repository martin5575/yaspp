import {
  getSelectedLeague,
  getSelectedYear,
  getSelectedMatchDay,
} from '../reducers/selectors/uiSelector'
import {
  getAllMatchs,
} from '../reducers/selectors/modelSelector'

export function areSelectedMatchsPresent(store) {
  const state = store.getState()
  const selectedLeague = getSelectedLeague(state)
  const selectedYear = getSelectedYear(state)
  const selectedMatchDay = getSelectedMatchDay(state)
  const allMatchs = getAllMatchs(state)
  // @ts-ignore
  return allMatchs.find(
    (x) =>
    x.league === selectedLeague &&
    x.year === selectedYear &&
    x.matchDayId === selectedMatchDay
  )
}