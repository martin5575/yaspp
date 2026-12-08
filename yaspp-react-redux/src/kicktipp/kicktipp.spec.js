import { getRecommendedTipp, getEarnedPoints } from './index'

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
  expect(getEarnedPoints({ isFinished: true, fullTimeHome: 2, fullTimeAway: 1 }, tipp)).toBe(4)
  expect(getEarnedPoints({ isFinished: true, fullTimeHome: 3, fullTimeAway: 2 }, tipp)).toBe(3)
  expect(getEarnedPoints({ isFinished: true, fullTimeHome: 1, fullTimeAway: 0 }, tipp)).toBe(3)
  expect(getEarnedPoints({ isFinished: true, fullTimeHome: 3, fullTimeAway: 0 }, tipp)).toBe(2)
  expect(getEarnedPoints({ isFinished: true, fullTimeHome: 0, fullTimeAway: 0 }, tipp)).toBe(0)
  expect(getEarnedPoints({ isFinished: false, fullTimeHome: '-', fullTimeAway: '-' }, tipp)).toBeNull()
  expect(getEarnedPoints({ isFinished: true, fullTimeHome: 2, fullTimeAway: 1 }, null)).toBeNull()
})
