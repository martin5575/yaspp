import { computeAgentPoints, summarizeMatchday, formatTippsForCopy, computeModelQuality, TwoToOne, OneToOne, TotalGoalsVsTotalGoals } from '.'

let id = 0
const m = (md, h, a, hg, ag, isFinished = true) => ({ id: ++id, matchDayId: md, teamHomeId: h, teamAwayId: a, fullTimeHome: isFinished ? hg : '-', fullTimeAway: isFinished ? ag : '-', isFinished, matchDateTime: `2025-08-${10 + md}` })
const season = [
  m(1, 1, 2, 2, 1), m(1, 3, 4, 1, 1),
  m(2, 2, 3, 0, 0), m(2, 4, 1, 3, 1),
  m(3, 1, 3, 1, 0), m(3, 2, 4, 2, 2),
  m(4, 3, 1, 0, 0, false), m(4, 4, 2, 0, 0, false),
]

test('fixed models: points per matchday', () => {
  const ap = computeAgentPoints(season, [TwoToOne, OneToOne])
  expect(ap.days).toEqual([1, 2, 3, 4])
  // 2:1 → 4 (2:1) + 0 (1:1) on day 1; 0 + 2 (3:1) on day 2; 3 (1:0) + 0 on day 3
  expect(ap.points[TwoToOne]).toEqual({ 1: 4, 2: 2, 3: 3, 4: 0 })
  // 1:1 → 0 + 4; 2 (0:0) + 0; 0 + 2 (2:2)
  expect(ap.points[OneToOne]).toEqual({ 1: 4, 2: 2, 3: 2, 4: 0 })
  expect(ap.played).toEqual({ 1: 2, 2: 2, 3: 2, 4: 0 })
})

test('matchday summary: points, average, rank and season sum', () => {
  const ap = computeAgentPoints(season, [TwoToOne, OneToOne])
  const s = summarizeMatchday(ap, TwoToOne, 3)
  expect(s).toMatchObject({ points: 3, average: 2.5, rank: 1, agents: 2, played: 2, seasonPoints: 9, seasonAverage: 8.5 })
  expect(summarizeMatchday(ap, OneToOne, 2).rank).toBe(1)
  expect(summarizeMatchday(ap, TwoToOne, 2).rank).toBe(1) // tie: both 2 points
  expect(summarizeMatchday(ap, OneToOne, 3).rank).toBe(2)
  expect(summarizeMatchday(ap, 'unknown', 2)).toBeNull()
})

test('agent points equal the Kicktipp points of the quality walk-forward', () => {
  const agents = [TwoToOne, TotalGoalsVsTotalGoals]
  const scheme = { exact: 3, diff: 2, tendency: 1 }
  const ap = computeAgentPoints(season, agents, undefined, scheme)
  const q = computeModelQuality(season, agents, undefined, scheme)
  for (const a of agents) {
    const total = Object.values(ap.points[a]).reduce((s, x) => s + x, 0)
    expect(total).toBe(q[a].points)
  }
})

test('copy text: one line per match in order', () => {
  const text = formatTippsForCopy([
    { home: 'FCB', away: 'BVB', tipp: { result: '2:1' } },
    { home: 'S04', away: 'HSV', tipp: null },
  ])
  expect(text).toBe('FCB – BVB  2:1\nS04 – HSV  -:-')
})
