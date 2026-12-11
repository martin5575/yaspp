import { surpriseMatches, teamSurprises } from './surprises'
import { computeExpectedPoints } from './tableInsights'
import { Dynamic } from '../model'

let id = 0
const m = (md, h, a, hg, ag): any => ({
  id: ++id, matchDayId: md, teamHomeId: h, teamAwayId: a, fullTimeHome: hg, fullTimeAway: ag,
  isFinished: hg !== '-', matchDateTime: `2025-08-${String(md).padStart(2, '0')}T15:30:00`,
})
// team 1 strong (scores a lot), team 4 weak; on matchday 5 team 4 wins 3:0 at team 1
const season = [
  m(1, 1, 2, 3, 0), m(1, 3, 4, 2, 0),
  m(2, 1, 3, 4, 0), m(2, 2, 4, 1, 0),
  m(3, 1, 4, 5, 0), m(3, 2, 3, 1, 1),
  m(4, 2, 1, 0, 3), m(4, 4, 3, 0, 2),
  m(5, 1, 4, 0, 3), m(5, 3, 2, 1, 1),
  m(6, 4, 1, '-', '-'),
]

test('the most unlikely result comes first, open matches are ignored', () => {
  const s = surpriseMatches(season, Dynamic, {}, 3)
  expect(s).toHaveLength(3)
  expect(s[0].match.matchDayId).toBe(5)
  expect(s[0].match.teamAwayId).toBe(4)
  expect(s[0].pOutcome).toBeLessThan(0.2)
  expect(s[0].pScore).toBeLessThan(s[0].pOutcome)
  // sorted by the probability of the outcome
  expect(s[1].pOutcome).toBeGreaterThanOrEqual(s[0].pOutcome)
  expect(s[2].pOutcome).toBeGreaterThanOrEqual(s[1].pOutcome)
  for (const x of s) expect(x.match.isFinished).toBe(true)
})

test('all rated matches when n is large', () => {
  const s = surpriseMatches(season, Dynamic, {}, 100)
  const xp = computeExpectedPoints(season, Dynamic, {})
  // every rated match counts for both teams in xP
  expect(Object.values(xp).reduce((a, r) => a + r.n, 0)).toBe(2 * s.length)
})

test('teams by points minus expected points', () => {
  const t = teamSurprises({ a: { pts: 10, xp: 7.5, n: 5 }, b: { pts: 3, xp: 6, n: 5 }, c: { pts: 5, xp: 5, n: 5 } })
  expect(t.map((x) => x.team)).toEqual(['a', 'c', 'b'])
  expect(t[0].diff).toBeCloseTo(2.5, 10)
  expect(t[2].diff).toBeCloseTo(-3, 10)
  expect(teamSurprises({})).toEqual([])
})
