import { createStore, applyMiddleware } from 'redux'
import thunk from 'redux-thunk'
import { reducer } from './index'
import { modelReducer, initialState } from './modelReducer'
import { uiReducer } from './uiReducer'
import * as actions from '../actions/actions'
import { loadSeason, refreshMatchs } from '../actions/ActionBuilder'
import * as service from '../services'

jest.mock('../services')

const md = (id, league = 'bl1', year = 2026) => ({ id, name: `${id}. Spieltag`, key: id, league, year })

describe('modelReducer', () => {
  it('replaces matchdays of a season on re-fetch instead of duplicating them', () => {
    const action = {
      type: actions.ReceiveMatchDays,
      selectedLeague: 'bl1',
      selectedYear: 2026,
      matchDays: [md(1), md(2)],
    }
    const once = modelReducer(initialState, action)
    const twice = modelReducer(once, action)
    expect(twice.matchDays).toHaveLength(2)
  })

  it('keeps matchdays of other seasons', () => {
    const state = { ...initialState, matchDays: [md(1, 'bl2', 2026)] }
    const next = modelReducer(state, {
      type: actions.ReceiveMatchDays,
      selectedLeague: 'bl1',
      selectedYear: 2026,
      matchDays: [md(1)],
    })
    expect(next.matchDays).toHaveLength(2)
  })

  it('replaces teamsByLeagueAndYear entries of a season on re-fetch', () => {
    const action = {
      type: actions.ReceiveTeams,
      selectedLeague: 'bl1',
      selectedYear: 2026,
      teams: { 1: { id: 1 } },
      teamsByLeagueAndYear: [{ teamId: 1, league: 'bl1', year: 2026 }],
    }
    const twice = modelReducer(modelReducer(initialState, action), action)
    expect(twice.teamsByLeagueAndYear).toHaveLength(1)
  })

  it('merges matches by id', () => {
    const s1 = modelReducer(initialState, {
      type: actions.ReceiveAllMatchs,
      matchs: [{ id: 1, fullTimeHome: '-' }, { id: 2 }],
      teams: {},
    })
    const s2 = modelReducer(s1, {
      type: actions.ReceiveMatchs,
      matchs: [{ id: 1, fullTimeHome: 2 }],
      teams: {},
    })
    expect(s2.matchs).toHaveLength(2)
    expect(s2.matchs.find((m) => m.id === 1).fullTimeHome).toBe(2)
  })
})

describe('uiReducer', () => {
  it('does not crash when a season has no matchdays yet', () => {
    expect(() =>
      uiReducer(undefined, { type: actions.ReceiveMatchDays, matchDays: [] })
    ).not.toThrow()
  })

  it('resets the loading flag and stores a message on FetchFailed', () => {
    const loading = uiReducer(undefined, { type: actions.RequestTeams, isLoadingTeams: true })
    const failed = uiReducer(loading, {
      type: actions.FetchFailed,
      loadingFlag: 'isLoadingTeams',
      message: 'boom',
    })
    expect(failed.isLoadingTeams).toBe(false)
    expect(failed.error).toBe('boom')
    expect(uiReducer(failed, { type: actions.DismissError }).error).toBeNull()
  })
})

const olGroup = (n) => ({ groupOrderID: n, groupName: `${n}. Spieltag`, groupID: 1000 + n })
const olTeam = (id) => ({ teamId: id, shortName: `T${id}`, teamIconUrl: '', teamName: `Team ${id}` })
const olMatch = (id, day, lastUpdate = '2026-12-01T00:00:00') => ({
  matchID: id,
  matchDateTime: '2026-12-01T15:30:00',
  team1: olTeam(1),
  team2: olTeam(2),
  matchIsFinished: false,
  group: { groupOrderID: day },
  leagueId: 1,
  lastUpdateDateTime: lastUpdate,
  matchResults: [],
})

function makeStore(model = {}) {
  const base = reducer(undefined, { type: '@@init' })
  return createStore(
    reducer,
    {
      ui: { ...base.ui, selectedLeague: 'bl1', selectedYear: 2026, selectedMatchDay: 0 },
      model: {
        ...base.model,
        yearsByLeague: { bl1: [{ id: 2026 }, { id: 2025 }] },
        ...model,
      },
    },
    applyMiddleware(thunk)
  )
}

describe('loadSeason', () => {
  beforeEach(() => {
    jest.resetAllMocks()
    service.getTeams.mockResolvedValue([olTeam(1), olTeam(2)])
    service.getMatchDays.mockResolvedValue([olGroup(1), olGroup(2), olGroup(3)])
    service.getAllMatchs.mockResolvedValue([olMatch(10, 1), olMatch(20, 2), olMatch(30, 3)])
    service.getCurrentMatchDay.mockResolvedValue(olGroup(2))
  })

  it('selects the current matchday of the running season', async () => {
    const store = makeStore()
    await store.dispatch(loadSeason('bl1', 2026))
    expect(store.getState().ui.selectedMatchDay).toBe(2)
    expect(store.getState().model.matchs).toHaveLength(3)
  })

  it('refreshes cached matches of the running season', async () => {
    const store = makeStore({
      matchDays: [md(1), md(2), md(3)],
      matchs: [{ id: 10, league: 'bl1', year: 2026, matchDayId: 1 }],
      teamsByLeagueAndYear: [{ teamId: 1, league: 'bl1', year: 2026 }],
    })
    await store.dispatch(loadSeason('bl1', 2026))
    expect(service.getAllMatchs).toHaveBeenCalledWith('bl1', 2026)
    expect(service.getMatchDays).not.toHaveBeenCalled()
    expect(service.getTeams).not.toHaveBeenCalled()
  })

  it('surfaces network errors instead of leaving the app loading', async () => {
    service.getAllMatchs.mockRejectedValue(new Error('offline'))
    jest.spyOn(console, 'error').mockImplementation(() => {})
    const store = makeStore()
    await store.dispatch(loadSeason('bl1', 2026))
    expect(store.getState().ui.isLoadingMatchs).toBe(false)
    expect(store.getState().ui.error).toMatch(/Spiele/)
    console.error.mockRestore()
  })

  it('falls back to the first matchday for past seasons', async () => {
    const store = makeStore()
    store.dispatch({ type: actions.SelectYear, selectedYear: 2025 })
    await store.dispatch(loadSeason('bl1', 2025))
    expect(service.getCurrentMatchDay).not.toHaveBeenCalled()
    expect(store.getState().ui.selectedMatchDay).toBe(1)
  })
})

describe('refreshMatchs', () => {
  it('is a no-op without a selected matchday', async () => {
    const store = makeStore()
    await store.dispatch(refreshMatchs())
    expect(service.getMatchsLastChangeDate).not.toHaveBeenCalled()
  })

  it('re-fetches the matchday when the server has newer data', async () => {
    jest.resetAllMocks()
    const store = makeStore({
      matchDays: [md(1)],
      matchs: [{ id: 10, league: 'bl1', year: 2026, matchDayId: 1, lastUpdate: '2026-12-01T00:00:00' }],
    })
    store.dispatch({ type: actions.SelectMatchDay, selectedMatchDay: 1 })
    service.getMatchsLastChangeDate.mockResolvedValue('2026-12-02T00:00:00')
    service.getMatchs.mockResolvedValue([olMatch(10, 1, '2026-12-02T00:00:00')])
    await store.dispatch(refreshMatchs())
    expect(service.getMatchs).toHaveBeenCalledWith('bl1', 2026, 1)
    expect(store.getState().ui.isRefreshingMatchs).toBe(false)
  })
})
