import { computeModelQuality, BASE_RATE } from './modelQuality'
import { TotalGoalsVsTotalGoals, TwoToOne } from './statsType'

let id = 0
const m = (md, h, a, hg, ag) => ({ id: ++id, matchDayId: md, teamHomeId: h, teamAwayId: a, fullTimeHome: hg, fullTimeAway: ag, isFinished: true, matchDateTime: `2025-08-${10 + md}` })
const season = [
  m(1, 1, 2, 2, 0), m(1, 3, 4, 1, 1),
  m(2, 2, 3, 0, 0), m(2, 4, 1, 3, 1),
  m(3, 1, 3, 1, 0), m(3, 2, 4, 2, 2),
  m(4, 3, 1, 0, 2), m(4, 4, 2, 1, 0),
]

test('quality metrics are in range and computed walk-forward', () => {
  const q = computeModelQuality(season, [TotalGoalsVsTotalGoals, TwoToOne])
  // t-t has no data on matchday 1 (no preset) → 6 rated matches; 2:1 rates all 8
  expect(q[TotalGoalsVsTotalGoals].n).toBe(6)
  expect(q[TwoToOne].n).toBe(8)
  expect(q[BASE_RATE].n).toBe(8)
  for (const r of Object.values(q)) {
    expect(r.logLoss).toBeGreaterThan(0)
    expect(r.brier).toBeGreaterThanOrEqual(0)
    expect(r.brier).toBeLessThanOrEqual(2)
    expect(r.hitRate).toBeGreaterThanOrEqual(0)
    expect(r.hitRate).toBeLessThanOrEqual(1)
  }
  // base rate on matchday 1 is uniform: −ln(1/3)
  const q1 = computeModelQuality(season.slice(0, 2), [])
  expect(q1[BASE_RATE].logLoss).toBeCloseTo(Math.log(3), 6)
})

test('calibration bins: 3 forecasts per match, observed frequency in [0,1]', () => {
  const q = computeModelQuality(season, [TwoToOne])
  const cal = q[TwoToOne].calibration
  expect(cal.reduce((s, b) => s + b.n, 0)).toBe(3 * 8)
  for (const b of cal) {
    expect(b.observed).toBeGreaterThanOrEqual(0)
    expect(b.observed).toBeLessThanOrEqual(1)
    expect(b.predicted).toBeGreaterThanOrEqual(0)
    expect(b.predicted).toBeLessThanOrEqual(1)
  }
  // every match had exactly one actual outcome → hits sum to the match count
  expect(cal.reduce((s, b) => s + b.observed * b.n, 0)).toBeCloseTo(8, 6)
})

test('kicktipp points of the recommended tip are summed', () => {
  const q = computeModelQuality([m(1, 1, 2, 2, 1), m(1, 3, 4, 0, 0)], [TwoToOne])
  expect(q[TwoToOne].points).toBe(4)
})
