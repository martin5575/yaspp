import { chancesBefore, chanceOf, courseMatchDays, finalPositions } from '.'

const rng = (seed) => () => {
  seed |= 0
  seed = (seed + 0x6d2b79f5) | 0
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}

// 4 teams, double round robin: 6 matchdays with 2 matches each.
// scores[k] = [home goals, away goals] of match k, undefined = open
const PAIRS = [[[1, 2], [3, 4]], [[1, 3], [2, 4]], [[1, 4], [2, 3]]]
function season(scores) {
  const out = []
  let k = 0
  for (let d = 1; d <= 6; d++) {
    for (const [h, a] of PAIRS[(d - 1) % 3]) {
      const [home, away] = d > 3 ? [a, h] : [h, a]
      const s = scores[k]
      out.push({
        id: 100 + k, matchDayId: d, matchDateTime: `2025-08-${String(d * 2).padStart(2, '0')}T15:30:00`,
        teamHomeId: home, teamAwayId: away,
        fullTimeHome: s ? s[0] : '-', fullTimeAway: s ? s[1] : '-', isFinished: !!s,
      })
      k++
    }
  }
  return out
}
// team 1 wins everything, team 4 loses everything; 2 and 3 draw
const result = (m) => {
  const w = (t) => ({ 1: 3, 2: 1, 3: 1, 4: 0 })[t]
  const h = w(m.teamHomeId), a = w(m.teamAwayId)
  return h > a ? [2, 0] : h < a ? [0, 2] : [1, 1]
}
const full = () => season([]).map((m) => result(m))
const opts = { nPaths: 400 }

test('final table: points, then goal difference, then goals', () => {
  // all draws except team 2 winning 3:0 once and team 3 winning 1:0 once
  const scores = Array.from({ length: 12 }, () => [1, 1])
  scores[0] = [0, 3] // 1 – 2
  scores[1] = [1, 0] // 3 – 4
  expect(finalPositions(season(scores))).toEqual(['2', '3', '4', '1'])
})

test('curve points: from the start (with preset) to the last complete matchday', () => {
  const scores = full()
  const half = scores.map((s, k) => (k < 7 ? s : undefined)) // day 4 half played
  expect(courseMatchDays(season(half), false)).toEqual([1, 2, 3])
  expect(courseMatchDays(season(half), true)).toEqual([0, 1, 2, 3])
  expect(courseMatchDays(season(scores), false)).toEqual([1, 2, 3, 4, 5, 6])
  expect(courseMatchDays(season([]), false)).toEqual([])
})

test('chances before a matchday use only what was known then', () => {
  const matches = season(full())
  const early = chancesBefore(matches, 2, opts, rng(1))
  const late = chancesBefore(matches, 6, opts, rng(1))
  expect(early.final).toBe(false)
  expect(early.nPaths).toBe(400)
  // each team: positions sum to the number of paths
  for (const id of ['1', '2', '3', '4']) expect(early.teams[id].positionCounts.reduce((a, b) => a + b, 0)).toBe(400)
  // team 1 wins every match: its title chance grows during the season
  expect(chanceOf(late, '1', 1, 1)).toBeGreaterThan(chanceOf(early, '1', 1, 1))
  expect(chanceOf(late, '1', 1, 1)).toBeGreaterThan(0.95)
  expect(chanceOf(late, '4', 4, 4)).toBeGreaterThan(0.95)
})

test('after the season: the final table, certain', () => {
  const c = chancesBefore(season(full()), 7, opts, rng(1))
  expect(c.final).toBe(true)
  expect(c.nPaths).toBe(1)
  expect(chanceOf(c, '1', 1, 1)).toBe(1)
  expect(chanceOf(c, '4', 4, 4)).toBe(1)
  expect(c.teams['1'].avgPoints).toBe(18)
  expect(chancesBefore([], 1, opts)).toBeNull()
})
