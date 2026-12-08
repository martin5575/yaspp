import * as actions from '../actions/actions'

/******************* State ******************/

export const initialState = {
  leagues: [],
  yearsByLeague: {},
  teams: {},
  matchDays: [],
  matchs: [],
  teamsByLeagueAndYear: [],
  // last complete fetch per season ("bl1-2026": ms), see data/refresh.ts
  fetchedAt: {},
}

/******************* Helpers ******************/

const isOtherSeason = (league, year) => (x) =>
  !(x.league === league && x.year === year)

const mergeMatchs = (existing, incoming) => {
  const matchDict = {}
  for (const m of existing) matchDict[m.id] = m
  for (const m of incoming) matchDict[m.id] = m
  return Object.values(matchDict)
}

/******************* Reducer ******************/

export const modelReducer = (state = initialState, action) => {
  switch (action.type) {
    case actions.ReceiveLeagues: {
      const leagues = [...action.leagues]
      return {
        ...state,
        leagues,
      }
    }
    case actions.ReceiveYears: {
      const yearsByLeague = { ...state.yearsByLeague, ...action.yearsByLeague }
      return {
        ...state,
        yearsByLeague,
      }
    }
    case actions.ReceiveTeams: {
      const teams = {
        ...state.teams,
        ...action.teams,
      }
      // replace this season's entries instead of appending duplicates
      const teamsByLeagueAndYear = [
        ...state.teamsByLeagueAndYear.filter(
          isOtherSeason(action.selectedLeague, action.selectedYear)
        ),
        ...action.teamsByLeagueAndYear,
      ]
      return { ...state, teams, teamsByLeagueAndYear }
    }
    case actions.ReceiveMatchDays: {
      const matchDays = [
        ...state.matchDays.filter(
          isOtherSeason(action.selectedLeague, action.selectedYear)
        ),
        ...action.matchDays,
      ]

      return {
        ...state,
        matchDays,
      }
    }
    case actions.ReceiveCurrentMatchDay: {
      const currentMatchDay = action.currentMatchDay

      return {
        ...state,
        currentMatchDay,
      }
      
    }
    case actions.ReceiveMatchs:
    case actions.ReceiveAllMatchs: {
      return {
        ...state,
        matchs: mergeMatchs(state.matchs, action.matchs),
        teams: { ...state.teams, ...action.teams },
        ...(action.fetchedAt
          ? { fetchedAt: { ...state.fetchedAt, [`${action.selectedLeague}-${action.selectedYear}`]: action.fetchedAt } }
          : {}),
      }
    }
    case actions.clearAll: {
      return initialState
    }
    case actions.clearSeason: {
      const { league, year } = action.payload
      return {
        ...state,
        matchDays: state.matchDays.filter(
          (x) => !(x.league === league && x.year === year)
        ),
        matchs: state.matchs.filter(
          (x) => !(x.league === league && x.year === year)
        ),
        teamsByLeagueAndYear: state.teamsByLeagueAndYear.filter(
          (x) => !(x.league === league && x.year === year)
        ),
        fetchedAt: Object.fromEntries(
          Object.entries(state.fetchedAt || {}).filter(([k]) => k !== `${league}-${year}`)
        ),
      }
    }

    default:
      return state
  }
}
