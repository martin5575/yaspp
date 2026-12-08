// Match data from OpenLigaDB (persisted per season in IndexedDB, see src/data)
import { createSlice, type PayloadAction } from '@reduxjs/toolkit'
import type { MatchDay, StoredMatch, Team, TeamOfSeason } from '../data/schema.ts'
import { seasonKey } from '../data/schema.ts'
import type { League, ModelState, Year } from './types.ts'

export const initialModelState: ModelState = {
  leagues: [],
  yearsByLeague: {},
  teams: {},
  matchDays: [],
  matchs: [],
  teamsByLeagueAndYear: [],
  fetchedAt: {},
}

interface Season {
  league: string
  year: number
}

const isOtherSeason = ({ league, year }: Season) => (x: { league: string; year: number }) =>
  !(x.league === league && x.year === year)

// incoming matches replace stored ones with the same id
const mergeMatchs = (existing: StoredMatch[], incoming: StoredMatch[]): StoredMatch[] => {
  const byId = new Map<string, StoredMatch>()
  for (const m of existing) byId.set(String(m.id), m)
  for (const m of incoming) byId.set(String(m.id), m)
  return [...byId.values()]
}

const modelSlice = createSlice({
  name: 'model',
  initialState: initialModelState,
  reducers: {
    receiveLeagues(state, action: PayloadAction<League[]>) {
      state.leagues = action.payload
    },
    receiveYears(state, action: PayloadAction<{ league: string; years: Year[] }>) {
      state.yearsByLeague[action.payload.league] = action.payload.years
    },
    // replaces this season's team list instead of appending duplicates
    receiveTeams(state, action: PayloadAction<Season & { teams: Record<string, Team>; teamsOfSeason: TeamOfSeason[] }>) {
      const { teams, teamsOfSeason } = action.payload
      Object.assign(state.teams, teams)
      state.teamsByLeagueAndYear = [...state.teamsByLeagueAndYear.filter(isOtherSeason(action.payload)), ...teamsOfSeason]
    },
    receiveMatchDays(state, action: PayloadAction<Season & { matchDays: MatchDay[] }>) {
      state.matchDays = [...state.matchDays.filter(isOtherSeason(action.payload)), ...action.payload.matchDays]
    },
    receiveCurrentMatchDay(state, action: PayloadAction<MatchDay>) {
      state.currentMatchDay = action.payload
    },
    // matches of one matchday, or of the whole season when `fetchedAt` is set
    receiveMatchs(
      state,
      action: PayloadAction<Season & { matchs: StoredMatch[]; teams: Record<string, Team>; fetchedAt?: number }>
    ) {
      const { matchs, teams, fetchedAt, league, year } = action.payload
      state.matchs = mergeMatchs(state.matchs, matchs)
      Object.assign(state.teams, teams)
      if (fetchedAt) state.fetchedAt[seasonKey(league, year)] = fetchedAt
    },
    clearAll() {
      return initialModelState
    },
    clearSeason(state, action: PayloadAction<Season>) {
      const keep = isOtherSeason(action.payload)
      state.matchDays = state.matchDays.filter(keep)
      state.matchs = state.matchs.filter(keep)
      state.teamsByLeagueAndYear = state.teamsByLeagueAndYear.filter(keep)
      delete state.fetchedAt[seasonKey(action.payload.league, action.payload.year)]
    },
  },
})

export const modelActions = modelSlice.actions
export const modelReducer = modelSlice.reducer
