import { computeForm, computeExpectedPoints, zoneForRank } from './tableInsights'
import { computeHeadToHead, missingSeasons } from './headToHead'
import { TotalGoalsVsTotalGoals, TwoToOne } from '../model'

let id = 0
const m = (md, h, a, hg, ag, date?, extra = {}): any => ({
  id: ++id, matchDayId: md, teamHomeId: h, teamAwayId: a, fullTimeHome: hg, fullTimeAway: ag,
  isFinished: hg !== '-', matchDateTime: date, ...extra,
})

const season = [
  m(1, 1, 2, 2, 0, '2025-08-01'), m(1, 3, 4, 1, 1, '2025-08-01'),
  m(2, 2, 3, 0, 0, '2025-08-08'), m(2, 4, 1, 3, 1, '2025-08-08'),
  m(3, 1, 3, 1, 0, '2025-08-15'), m(3, 2, 4, 2, 2, '2025-08-15'),
  m(4, 3, 1, '-', '-', '2025-08-22'),
]

test('form: last results oldest first, open matches ignored', () => {
  expect(computeForm(season, 1)).toEqual(['W', 'L', 'W'])
  expect(computeForm(season, 1, 2)).toEqual(['L', 'W'])
  expect(computeForm(season, 99)).toEqual([])
})

test('xP: probabilities only from earlier matchdays, sums consistent', () => {
  const xp = computeExpectedPoints(season, TotalGoalsVsTotalGoals, {})
  // matchday 1 has no data and no preset → not rated; days 2 and 3 rated
  expect(xp[1].n).toBe(2)
  expect(xp[1].pts).toBe(3) // L at day 2, W at day 3
  const total = Object.values(xp).reduce((s, r) => s + r.xp, 0)
  const totalPts = Object.values(xp).reduce((s, r) => s + r.pts, 0)
  // per match xP sums to 2 + P(win)+P(loss) ∈ (2, 3]; real points 2 or 3
  expect(total).toBeGreaterThan(2 * 4)
  expect(total).toBeLessThanOrEqual(3 * 4 + 1e-9)
  expect(totalPts).toBe(3 + 2 + 3 + 2)
})

test('xP with a fixed model rates every match', () => {
  const xp = computeExpectedPoints(season, TwoToOne, {})
  expect(xp[1].n).toBe(3)
  // home side of 2:1 expectation gets more xP than away side
  expect(xp[1].xp).toBeGreaterThan(0)
})

test('zones', () => {
  const zones = [{ from: 1, to: 4, id: 'cl' }, { from: 17, to: 18, id: 'down' }]
  expect(zoneForRank(zones, 3).id).toBe('cl')
  expect(zoneForRank(zones, 10)).toBeNull()
  expect(zoneForRank(zones, 18).id).toBe('down')
})

test('head-to-head: both venues, only before the match, from A perspective', () => {
  const all = [
    m(5, 1, 2, 2, 1, '2023-03-01', { league: 'bl1', year: 2022 }),
    m(20, 2, 1, 3, 0, '2023-10-01', { league: 'bl1', year: 2023 }),
    m(9, 1, 2, 1, 1, '2024-11-01', { league: 'bl2', year: 2024 }),
    m(1, 1, 3, 5, 0, '2024-12-01', { league: 'bl2', year: 2024 }),
  ]
  const current = m(10, 2, 1, 1, 0, '2025-01-10')
  const future = m(30, 1, 2, 4, 0, '2025-05-01')
  const h = computeHeadToHead([...all, current, future], 1, 2, current)
  expect(h.matches).toHaveLength(3)
  expect(h.matches[0].matchDateTime).toBe('2024-11-01')
  expect([h.aWins, h.draws, h.bWins]).toEqual([1, 1, 1])
  expect([h.aGoals, h.bGoals]).toEqual([3, 5])
})

test('missing seasons: only earlier seasons within depth that are not loaded', () => {
  const leagues = [{ id: 'bl1', years: [2026, 2025, 2024, 2023, 2020] }, { id: 'bl2', years: [2025] }]
  const loaded: any[] = Array.from({ length: 306 }, () => ({ league: 'bl1', year: 2025 }))
  expect(missingSeasons(loaded, leagues, 2026, 3)).toEqual([
    { league: 'bl1', year: 2024 },
    { league: 'bl1', year: 2023 },
    { league: 'bl2', year: 2025 },
  ])
})
