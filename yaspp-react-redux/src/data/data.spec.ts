import { IDBFactory } from 'fake-indexeddb'
import { openSeasonDb } from './db.ts'
import { loadModelData, createModelPersister, LEGACY_STATE_KEY } from './persist.ts'
import { splitSeasons, joinSeasons, diffSeasons, seasonSignature, fromLegacyState } from './seasons.ts'
import { SCHEMA_VERSION, isValidSeasonRecord } from './schema.ts'
import { planSeasonRefresh, openMatchDays, FULL_REFRESH_MS, MAX_SINGLE_DAYS } from './refresh.ts'
import { loadSettings, updateSettings, SETTINGS_KEY, defaultSettings } from './settings.ts'

const memoryStorage = (init = {}) => {
  const data = { ...init }
  return {
    data,
    getItem: (k) => (k in data ? data[k] : null),
    setItem: (k, v) => { data[k] = String(v) },
    removeItem: (k) => { delete data[k] },
  }
}

let id = 0
const match = (league, year, day, h, a, extra = {}) => ({
  id: ++id, league, year, matchDayId: day, teamHomeId: h, teamAwayId: a,
  fullTimeHome: 1, fullTimeAway: 0, isFinished: true, lastUpdate: '2026-01-01T00:00:00',
  matchDateTime: '2026-01-01T15:30:00', ...extra,
})
const model = () => ({
  teams: { 1: { id: 1, shortName: 'A' }, 2: { id: 2, shortName: 'B' }, 3: { id: 3, shortName: 'C' } },
  matchs: [match('bl1', 2025, 1, 1, 2), match('bl1', 2026, 1, 2, 1), match('bl2', 2026, 1, 3, 3)],
  matchDays: [{ id: 1, league: 'bl1', year: 2026, name: '1. Spieltag' }],
  teamsByLeagueAndYear: [{ teamId: 1, league: 'bl1', year: 2026 }, { teamId: 2, league: 'bl1', year: 2026 }],
  fetchedAt: { 'bl1-2026': 1000 },
})

test('split and join seasons round-trip', () => {
  const m = model()
  const seasons = splitSeasons(m)
  expect([...seasons.keys()].sort()).toEqual(['bl1-2025', 'bl1-2026', 'bl2-2026'])
  const bl2 = seasons.get('bl2-2026')
  expect(Object.keys(bl2.teams)).toEqual(['3'])
  expect(seasons.get('bl1-2026').fetchedAt).toBe(1000)
  for (const r of seasons.values()) expect(isValidSeasonRecord(r)).toBe(true)
  const back = joinSeasons([...seasons.values()])
  expect(back.matchs.map((x) => x.id).sort()).toEqual(m.matchs.map((x) => x.id).sort())
  expect(back.teams).toEqual(m.teams)
  expect(back.matchDays).toEqual(m.matchDays)
  expect(back.teamsByLeagueAndYear).toEqual(m.teamsByLeagueAndYear)
  expect(back.fetchedAt).toEqual({ 'bl1-2026': 1000 })
})

test('diff writes only changed seasons and removes cleared ones', () => {
  const m = model()
  const first = diffSeasons(splitSeasons(m), new Map())
  expect(first.put).toHaveLength(3)
  // a new result in bl1-2026, bl2 cleared
  m.matchs[1] = { ...m.matchs[1], fullTimeHome: 3, lastUpdate: '2026-01-02T00:00:00' }
  m.matchs = m.matchs.filter((x) => x.league !== 'bl2')
  const second = diffSeasons(splitSeasons(m), first.signatures)
  expect(second.put.map((r) => r.key)).toEqual(['bl1-2026'])
  expect(second.remove).toEqual(['bl2-2026'])
})

test('signature changes with results', () => {
  const r = splitSeasons(model()).get('bl1-2025')
  const before = seasonSignature(r)
  r.matchs[0] = { ...r.matchs[0], fullTimeAway: 2 }
  expect(seasonSignature(r)).not.toBe(before)
})

test('legacy state: invalid matches are dropped', () => {
  expect(fromLegacyState(null)).toBeNull()
  expect(fromLegacyState({ model: {} })).toBeNull()
  const d = fromLegacyState({ model: { ...model(), matchs: [...model().matchs, { id: 99 }] } })
  expect(d.matchs).toHaveLength(3)
})

test('IndexedDB: migrate legacy localStorage once, persist changes, drop old schema', async () => {
  const factory = new IDBFactory()
  const storage = memoryStorage({ [LEGACY_STATE_KEY]: JSON.stringify({ model: model() }) })

  let db = await openSeasonDb(factory)
  const first = await loadModelData(db, storage)
  expect(first.migratedSeasons).toBe(3)
  expect(storage.getItem(LEGACY_STATE_KEY)).toBeNull()
  expect(first.data.matchs).toHaveLength(3)

  // a change is written, an unchanged save writes nothing
  const persist = createModelPersister(db, first.saved)
  const changed = { ...first.data, matchs: [...first.data.matchs, match('bl1', 2026, 2, 1, 2)] }
  await persist(changed)
  db.close()

  db = await openSeasonDb(factory)
  const second = await loadModelData(db, storage)
  expect(second.migratedSeasons).toBe(0)
  expect(second.data.matchs).toHaveLength(4)

  // a record of another schema version is dropped
  await db.write([{ ...splitSeasons(model()).get('bl2-2026'), schemaVersion: SCHEMA_VERSION + 1 }], [])
  const third = await loadModelData(db, storage)
  expect(third.droppedSeasons).toEqual(['bl2-2026'])
  expect(third.data.matchs.some((m) => m.league === 'bl2')).toBe(false)
  db.close()
})

describe('refresh plan', () => {
  const now = new Date('2026-12-08T12:00:00').getTime()
  const base = { hasTeams: true, hasMatchDays: true, isCurrentSeason: true, fetchedAt: now - 1000, now }
  const m = (day, isFinished, when) => match('bl1', 2026, day, 1, 2, { isFinished, matchDateTime: when })

  test('nothing cached: load everything', () => {
    const p = planSeasonRefresh({ ...base, matchs: [], hasTeams: false, hasMatchDays: false })
    expect(p).toMatchObject({ all: true, teams: true, matchDays: true, currentMatchDay: true })
  })

  test('running season, fresh cache: only matchdays with open results', () => {
    const matchs = [
      m(13, true, '2026-12-05T15:30:00'),
      m(14, false, '2026-12-08T11:30:00'), // kicked off, no result yet
      m(15, false, '2026-12-12T15:30:00'), // future
    ]
    expect(openMatchDays(matchs, now)).toEqual([14])
    expect(planSeasonRefresh({ ...base, matchs })).toMatchObject({ all: false, days: [14], teams: false })
  })

  test('running season, stale cache: full reload', () => {
    const matchs = [m(13, true, '2026-12-05T15:30:00')]
    expect(planSeasonRefresh({ ...base, matchs, fetchedAt: now - FULL_REFRESH_MS - 1 }).all).toBe(true)
    expect(planSeasonRefresh({ ...base, matchs, fetchedAt: null }).all).toBe(true)
  })

  test('past season: nothing, unless results are missing', () => {
    const past = { ...base, isCurrentSeason: false, fetchedAt: null }
    expect(planSeasonRefresh({ ...past, matchs: [m(1, true, '2025-08-01T15:30:00')] })).toMatchObject({ all: false, days: [], currentMatchDay: false })
    const many = Array.from({ length: MAX_SINGLE_DAYS + 1 }, (_, i) => m(i + 1, false, '2025-08-01T15:30:00'))
    expect(planSeasonRefresh({ ...past, matchs: many }).all).toBe(true)
  })
})

describe('settings', () => {
  test('defaults: dyn, 4/3/2', () => {
    const s = loadSettings(memoryStorage())
    expect(s).toEqual(defaultSettings())
    expect(s.modelKey).toBe('dyn')
    expect(s.scheme).toEqual({ exact: 4, diff: 3, tendency: 2 })
  })

  test('migrates the V2.1 keys into one entry', () => {
    const storage = memoryStorage({
      yaspp_tipp_settings: JSON.stringify({ modelKey: 'hg_vs_ag', scheme: { exact: 3, diff: 1, tendency: 1 } }),
      yaspp_dyn_params: JSON.stringify({ alpha: 0.5, recentN: 8, useDefenseFactor: false }),
    })
    const s = loadSettings(storage)
    expect(s).toMatchObject({ modelKey: 'hg_vs_ag', scheme: { exact: 3, diff: 1, tendency: 1 }, dynParams: { alpha: 0.5, recentN: 8, useDefenseFactor: false } })
    expect(storage.getItem('yaspp_tipp_settings')).toBeNull()
    expect(storage.getItem('yaspp_dyn_params')).toBeNull()
    expect(JSON.parse(storage.getItem(SETTINGS_KEY)).version).toBe(1)
  })

  test('invalid values fall back field by field', () => {
    const storage = memoryStorage({ [SETTINGS_KEY]: JSON.stringify({ modelKey: '2_1', scheme: { exact: 1, diff: 3, tendency: 2 }, showPercentage: true }) })
    const s = loadSettings(storage)
    expect(s.modelKey).toBe('dyn') // fixed models are not selectable
    expect(s.scheme).toEqual({ exact: 4, diff: 3, tendency: 2 })
    expect(s.showPercentage).toBe(true)
  })

  test('update keeps other fields', () => {
    const storage = memoryStorage()
    updateSettings({ showPercentage: true }, storage)
    updateSettings({ modelKey: 'tg_vs_tg' }, storage)
    expect(loadSettings(storage)).toMatchObject({ showPercentage: true, modelKey: 'tg_vs_tg' })
  })
})
