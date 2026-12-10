import { groupByArray, sortByField } from './listUtils'
import type { RootState } from '../store/types.ts'

export interface StorageStats {
  teamCount: number
  leagues: { league: string; name: string | undefined; seasons: { year: number; count: number }[] }[]
}

const getTeamCount = (state: RootState) => Object.keys(state.model.teams).length

const getSeasonsCount = (state: RootState): StorageStats['leagues'] =>
  groupByArray(state.model.matchs, (x) => x.league).map((x) => ({
    league: x.key,
    name: state.model.leagues.find((y) => y.id === x.key)?.name,
    seasons: sortByField(
      groupByArray(x.values, (y) => y.year).map((z) => ({
        year: z.key,
        count: groupByArray(z.values, (z1) => z1.matchDayId).length,
      })),
      'year'
    ),
  }))

export const getStorageStats = (state: RootState): StorageStats => ({
  teamCount: getTeamCount(state),
  leagues: getSeasonsCount(state),
})
