import { makeStore, reducer, persistSettings, settingsOf } from './index.ts'
import { modelReducer, modelActions, initialModelState } from './modelSlice.ts'
import { uiReducer, uiActions } from './uiSlice.ts'
import { loadSeason, refreshMatchs, selectModel, setPointsScheme } from './actions.ts'
import * as service from '../services/index.ts'

vi.mock('../services/index.ts', async (importOriginal) => {
  const real = await importOriginal<typeof import('../services/index.ts')>()
  return {
    ...real,
    getTeams: vi.fn(),
    getMatchDays: vi.fn(),
    getAllMatchs: vi.fn(),
    getMatchs: vi.fn(),
    getCurrentMatchDay: vi.fn(),
    getMatchsLastChangeDate: vi.fn(),
  }
})

const md = (id, league = 'bl1', year = 2026) => ({ id, name: `${id}. Spieltag`, key: id, league, year })

describe('model slice', () => {
  it('replaces matchdays of a season on re-fetch instead of duplicating them', () => {
    const action = modelActions.receiveMatchDays({ league: 'bl1', year: 2026, matchDays: [md(1), md(2)] })
    const twice = modelReducer(modelReducer(initialModelState, action), action)
    expect(twice.matchDays).toHaveLength(2)
  })

  it('keeps matchdays of other seasons', () => {
    const state = { ...initialModelState, matchDays: [md(1, 'bl2', 2026)] }
    const next = modelReducer(state, modelActions.receiveMatchDays({ league: 'bl1', year: 2026, matchDays: [md(1)] }))
    expect(next.matchDays).toHaveLength(2)
  })

  it('replaces teamsByLeagueAndYear entries of a season on re-fetch', () => {
    const action = modelActions.receiveTeams({
      league: 'bl1',
      year: 2026,
      teams: { 1: { id: 1 } },
      teamsOfSeason: [{ teamId: 1, league: 'bl1', year: 2026 }],
    })
    const twice = modelReducer(modelReducer(initialModelState, action), action)
    expect(twice.teamsByLeagueAndYear).toHaveLength(1)
  })

  it('merges matches by id and records full fetches', () => {
    const s1 = modelReducer(
      initialModelState,
      modelActions.receiveMatchs({ league: 'bl1', year: 2026, matchs: [{ id: 1, fullTimeHome: '-' }, { id: 2 }] as any, teams: {}, fetchedAt: 5 })
    )
    const s2 = modelReducer(s1, modelActions.receiveMatchs({ league: 'bl1', year: 2026, matchs: [{ id: 1, fullTimeHome: 2 }] as any, teams: {} }))
    expect(s2.matchs).toHaveLength(2)
    expect(s2.matchs.find((m) => m.id === 1).fullTimeHome).toBe(2)
    expect(s2.fetchedAt).toEqual({ 'bl1-2026': 5 })
    const cleared = modelReducer(s2, modelActions.clearSeason({ league: 'bl1', year: 2026 }))
    expect(cleared.fetchedAt).toEqual({})
  })
})

describe('ui slice', () => {
  it('does not crash when a season has no matchdays yet', () => {
    expect(() => uiReducer(undefined, modelActions.receiveMatchDays({ league: 'bl1', year: 2026, matchDays: [] }))).not.toThrow()
  })

  it('resets the loading flag and stores a message on fetchFailed', () => {
    const loading = uiReducer(undefined, uiActions.setLoading({ flag: 'isLoadingTeams', value: true }))
    const failed = uiReducer(loading, uiActions.fetchFailed({ flag: 'isLoadingTeams', message: 'boom' }))
    expect(failed.isLoadingTeams).toBe(false)
    expect(failed.error).toBe('boom')
    expect(uiReducer(failed, uiActions.dismissError()).error).toBeNull()
  })

  it('keeps the selected league if it still exists, else takes the first', () => {
    const base = { ...uiReducer(undefined, { type: '@@init' }), selectedLeague: 'bl2' }
    const leagues = [{ id: 'bl1', name: '1' }, { id: 'bl2', name: '2' }]
    expect(uiReducer(base, modelActions.receiveLeagues(leagues)).selectedLeague).toBe('bl2')
    expect(uiReducer(base, modelActions.receiveLeagues([leagues[0]])).selectedLeague).toBe('bl1')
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

function storeWith(model = {}) {
  return makeStore({
    ui: { selectedLeague: 'bl1', selectedYear: 2026, selectedMatchDay: 0 },
    model: { yearsByLeague: { bl1: [{ id: 2026 }, { id: 2025 }] }, ...model } as any,
  })
}

describe('loadSeason', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    vi.mocked(service.getTeams).mockResolvedValue([olTeam(1), olTeam(2)])
    vi.mocked(service.getMatchDays).mockResolvedValue([olGroup(1), olGroup(2), olGroup(3)])
    vi.mocked(service.getAllMatchs).mockResolvedValue([olMatch(10, 1), olMatch(20, 2), olMatch(30, 3)])
    vi.mocked(service.getCurrentMatchDay).mockResolvedValue(olGroup(2))
  })

  it('selects the current matchday of the running season', async () => {
    const store = storeWith()
    await store.dispatch(loadSeason('bl1', 2026))
    expect(store.getState().ui.selectedMatchDay).toBe(2)
    expect(store.getState().model.matchs).toHaveLength(3)
    expect(store.getState().model.fetchedAt['bl1-2026']).toBeGreaterThan(0)
  })

  it('refreshes cached matches of the running season that were never fetched completely', async () => {
    const store = storeWith({
      matchDays: [md(1), md(2), md(3)],
      matchs: [{ id: 10, league: 'bl1', year: 2026, matchDayId: 1 }] as any,
      teamsByLeagueAndYear: [{ teamId: 1, league: 'bl1', year: 2026 }],
    })
    await store.dispatch(loadSeason('bl1', 2026))
    expect(service.getAllMatchs).toHaveBeenCalledWith('bl1', 2026)
    expect(service.getMatchDays).not.toHaveBeenCalled()
    expect(service.getTeams).not.toHaveBeenCalled()
  })

  it('with a fresh cache only open matchdays are fetched', async () => {
    vi.mocked(service.getMatchs).mockResolvedValue([olMatch(10, 1)])
    const store = storeWith({
      matchDays: [md(1), md(2)],
      matchs: [
        { id: 10, league: 'bl1', year: 2026, matchDayId: 1, isFinished: false, matchDateTime: '2020-01-01T15:30:00' },
        { id: 20, league: 'bl1', year: 2026, matchDayId: 2, isFinished: false, matchDateTime: '2999-01-01T15:30:00' },
      ],
      teamsByLeagueAndYear: [{ teamId: 1, league: 'bl1', year: 2026 }],
      fetchedAt: { 'bl1-2026': Date.now() },
    })
    await store.dispatch(loadSeason('bl1', 2026))
    expect(service.getAllMatchs).not.toHaveBeenCalled()
    expect(service.getMatchs).toHaveBeenCalledWith('bl1', 2026, 1)
    expect(service.getMatchs).toHaveBeenCalledTimes(1)
  })

  it('surfaces network errors instead of leaving the app loading', async () => {
    vi.mocked(service.getAllMatchs).mockRejectedValue(new Error('offline'))
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const store = storeWith()
    await store.dispatch(loadSeason('bl1', 2026))
    expect(store.getState().ui.isLoadingMatchs).toBe(false)
    expect(store.getState().ui.error).toMatch(/Spiele/)
    vi.mocked(console.error).mockRestore()
  })

  it('falls back to the first matchday for past seasons', async () => {
    const store = storeWith()
    store.dispatch(uiActions.selectYear(2025))
    await store.dispatch(loadSeason('bl1', 2025))
    expect(service.getCurrentMatchDay).not.toHaveBeenCalled()
    expect(store.getState().ui.selectedMatchDay).toBe(1)
  })
})

describe('refreshMatchs', () => {
  beforeEach(() => vi.resetAllMocks())

  it('is a no-op without a selected matchday', async () => {
    const store = storeWith()
    await store.dispatch(refreshMatchs())
    expect(service.getMatchsLastChangeDate).not.toHaveBeenCalled()
  })

  it('re-fetches the matchday when the server has newer data', async () => {
    const store = storeWith({
      matchDays: [md(1)],
      matchs: [{ id: 10, league: 'bl1', year: 2026, matchDayId: 1, lastUpdate: '2026-12-01T00:00:00' }] as any,
    })
    store.dispatch(uiActions.selectMatchDay(1))
    vi.mocked(service.getMatchsLastChangeDate).mockResolvedValue('2026-12-02T00:00:00')
    vi.mocked(service.getMatchs).mockResolvedValue([olMatch(10, 1, '2026-12-02T00:00:00')])
    await store.dispatch(refreshMatchs())
    expect(service.getMatchs).toHaveBeenCalledWith('bl1', 2026, 1)
    expect(store.getState().ui.isRefreshingMatchs).toBe(false)
  })
})

describe('settings', () => {
  it('are saved when they change, not on other actions', () => {
    const store = makeStore()
    const saved = []
    persistSettings(store, (s) => saved.push(s))
    store.dispatch(uiActions.selectMatchDay(3))
    expect(saved).toHaveLength(0)
    store.dispatch(selectModel('tg_vs_tg'))
    store.dispatch(setPointsScheme({ exact: 3, diff: 2, tendency: 1 }))
    expect(saved).toHaveLength(2)
    expect(saved[1]).toMatchObject({ modelKey: 'tg_vs_tg', scheme: { exact: 3, diff: 2, tendency: 1 } })
    expect(settingsOf(store.getState().ui).modelKey).toBe('tg_vs_tg')
  })

  it('the root reducer has both slices', () => {
    const s = reducer(undefined, { type: '@@init' })
    expect(Object.keys(s).sort()).toEqual(['model', 'ui'])
    expect(s.ui.selectedModelId).toBeGreaterThanOrEqual(0)
  })
})
