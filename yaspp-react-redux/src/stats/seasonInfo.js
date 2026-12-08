// Selectors: the matches before the selected matchday and the table built
// from them. The calculations live in the model core (src/model).
import { getSelectedLeague, getSelectedYear, getSelectedMatchDay } from '../reducers/selectors/uiSelector'
import { getAllMatchs } from '../reducers/selectors/modelSelector'
import { sortByField } from '../utils/listUtils'
import { aggregateSeasonInfo } from '../model'

export const getPreviousMatchs = (state) => {
  const league = getSelectedLeague(state)
  const year = getSelectedYear(state)
  const matchDay = getSelectedMatchDay(state)
  const allMatchs = getAllMatchs(state)
  return !allMatchs
    ? []
    : allMatchs.filter((m) => m.year === year && m.league === league && m.isFinished && m.matchDayId < matchDay)
}

export const getSeasonInfo = (state) =>
  sortByField(aggregateSeasonInfo(getPreviousMatchs(state)), ['tp', 'tgf', 'tga']).reverse()
