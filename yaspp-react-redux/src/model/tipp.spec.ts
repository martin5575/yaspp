import { getRecommendedTipp, getEarnedPoints } from '.'

test('recommended tipp for goal-based model has expected points', () => {
  const t = getRecommendedTipp({ home: 2.2, away: 0.8 })
  expect(t.fullTimeHome).toBeGreaterThan(t.fullTimeAway)
  expect(t.expectedPoints).toBeGreaterThan(0)
  expect(t.result).toBe(`${t.fullTimeHome}:${t.fullTimeAway}`)
})

test('fixed models tip their fixed result', () => {
  expect(getRecommendedTipp({ home: 2, away: 1, isFixed: true })).toMatchObject({ result: '2:1', expectedPoints: null })
})

test('no prediction → no tipp', () => {
  expect(getRecommendedTipp({ home: undefined, away: undefined })).toBeNull()
})

test('earned points only for finished matches with a result', () => {
  const tipp = { fullTimeHome: 2, fullTimeAway: 1 }
  expect(getEarnedPoints({ isFinished: true, fullTimeHome: 2, fullTimeAway: 1 } as any, tipp)).toBe(4)
  expect(getEarnedPoints({ isFinished: true, fullTimeHome: 3, fullTimeAway: 2 } as any, tipp)).toBe(3)
  expect(getEarnedPoints({ isFinished: true, fullTimeHome: 1, fullTimeAway: 0 } as any, tipp)).toBe(3)
  expect(getEarnedPoints({ isFinished: true, fullTimeHome: 3, fullTimeAway: 0 } as any, tipp)).toBe(2)
  expect(getEarnedPoints({ isFinished: true, fullTimeHome: 0, fullTimeAway: 0 } as any, tipp)).toBe(0)
  expect(getEarnedPoints({ isFinished: false, fullTimeHome: '-', fullTimeAway: '-' } as any, tipp)).toBeNull()
  expect(getEarnedPoints({ isFinished: true, fullTimeHome: 2, fullTimeAway: 1 } as any, null)).toBeNull()
})

import { getPointsForTipp, getTippAdvice, getTopTippResults, isValidScheme, schemeLabel, POINTS_SCHEMES, TIPP_GOALS } from '.'

test('points scheme: exact, difference, tendency, draws', () => {
  const s = { exact: 5, diff: 3, tendency: 1 }
  expect(getPointsForTipp(2, 1, 2, 1, s)).toBe(5)
  expect(getPointsForTipp(3, 2, 2, 1, s)).toBe(3)
  expect(getPointsForTipp(3, 0, 2, 1, s)).toBe(1)
  expect(getPointsForTipp(2, 2, 1, 1, s)).toBe(1) // other draw → tendency
  expect(getPointsForTipp(0, 1, 2, 1, s)).toBe(0)
  // default is Kicktipp 4/3/2
  expect(getPointsForTipp(2, 2, 1, 1)).toBe(2)
  expect(getPointsForTipp(3, 2, 2, 1)).toBe(3)
})

test('the best tip depends on the scheme', () => {
  // without difference points (3/1) an exact-result-heavy tip wins less often
  const best = (scheme) => getTopTippResults(1.6, 1.2, TIPP_GOALS, 1, scheme)[0].result
  const results = new Set(POINTS_SCHEMES.map((p) => best(p.scheme)))
  for (const r of results) expect(r).toMatch(/^\d:\d$/)
  // expected points scale with the scheme
  const ep = (scheme) => getTopTippResults(1.6, 1.2, TIPP_GOALS, 1, scheme)[0].expectedPoints
  expect(ep({ exact: 8, diff: 6, tendency: 4 })).toBeCloseTo(2 * ep({ exact: 4, diff: 3, tendency: 2 }), 10)
})

test('close tips: alternative only when within the margin', () => {
  const stats = { home: 1.3, away: 1.25 }
  const [a, b] = getTopTippResults(1.3, 1.25, TIPP_GOALS, 2)
  const gap = a.expectedPoints - b.expectedPoints
  expect(getTippAdvice(stats, undefined, gap + 1e-9).alternative).toMatchObject({ result: b.result })
  expect(getTippAdvice(stats, undefined, gap - 1e-9).alternative).toBeNull()
  expect(getTippAdvice(stats).tipp.result).toBe(a.result)
  expect(getTippAdvice({ home: 2, away: 1, isFixed: true }).alternative).toBeNull()
  expect(getTippAdvice(null)).toBeNull()
})

test('scheme validation and labels', () => {
  expect(isValidScheme({ exact: 4, diff: 3, tendency: 2 })).toBe(true)
  expect(isValidScheme({ exact: 2, diff: 3, tendency: 2 })).toBe(false)
  expect(isValidScheme({ exact: 4, diff: 3 })).toBe(false)
  expect(isValidScheme(null)).toBe(false)
  expect(schemeLabel({ exact: 4, diff: 3, tendency: 2 })).toBe('4/3/2')
  expect(schemeLabel({ exact: 3, diff: 1, tendency: 1 })).toBe('3/1')
})
