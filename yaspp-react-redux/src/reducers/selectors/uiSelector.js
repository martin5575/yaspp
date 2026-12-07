import { prop, pipe } from 'ramda'

export const getUi = prop('ui')

export const getSelectedLeague = pipe(
  getUi,
  prop('selectedLeague')
)

export const getSelectedYear = pipe(
  getUi,
  prop('selectedYear')
)

export const getSelectedMatchDay = pipe(
  getUi,
  prop('selectedMatchDay')
)

export const getIsInitializing = pipe(
  getUi,
  prop('isInitializing')
)

export const getIsLoadingLeagues = pipe(
  getUi,
  prop('isLoadingLeagues')
)

export const getIsLoadingYears = pipe(
  getUi,
  prop('isLoadingYears')
)

export const getIsLoadingTeams = pipe(
  getUi,
  prop('isLoadingTeams')
)

export const getIsLoadingAllMatchDays = pipe(
  getUi,
  prop('isLoadingAllMatchDays')
)

export const getIsLoadingMatchDay = pipe(
  getUi,
  prop('isLoadingMatchDay')
)

export const getIsLoadingMatchs = pipe(
  getUi,
  prop('isLoadingMatchs')
)

export const getError = pipe(
  getUi,
  prop('error')
)

// Blocks the whole page only while the (synchronous) league/year setup runs;
// match data is loaded in the background on top of cached data.
export const getIsLoading = (state) =>
  !!(
    getIsInitializing(state) ||
    getIsLoadingLeagues(state) ||
    getIsLoadingYears(state)
  )
