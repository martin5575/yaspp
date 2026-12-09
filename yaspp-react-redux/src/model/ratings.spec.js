import { fitAdjustedRatings, adjustedRatings } from './ratings.ts'
import { calcStats, aggregateSeasonInfo, Dynamic } from '.'

let id = 0
const m = (h, a, hg, ag, day) => ({ id: ++id, teamHomeId: h, teamAwayId: a, fullTimeHome: hg, fullTimeAway: ag, matchDayId: day, isFinished: true, matchDateTime: `2025-08-${String(day).padStart(2, '0')}T15:30:00` })
const opts = { priorWeight: 0, alpha: 0, recentN: 6, leagueAvg: 1, preset: { homeAdvantage: 1 } }

test('goals against a strong defence count more', () => {
  // 1 and 2 both score 2 against 4; 1 also scores 2 against strong 3, 2 scores 2 against weak 4 again
  const games = [m(1, 4, 2, 1, 1), m(2, 4, 2, 1, 2), m(1, 3, 2, 0, 3), m(2, 4, 2, 1, 4), m(3, 4, 0, 1, 5), m(3, 2, 0, 1, 6)]
  const r = fitAdjustedRatings(games, ['1', '2', '3', '4'], opts)
  // plain averages: both 2 goals per game; adjusted, team 1 faced the better defence
  expect(r.get('1').attack).toBeGreaterThan(r.get('2').attack)
  expect(r.get('3').defense).toBeLessThan(r.get('4').defense)
})

test('without games: the preset values (with preset shrink)', () => {
  const preset = { leagueAvg: 1.5, homeAdvantage: 1.1, teams: { 1: { attack: 1.2, defense: 0.8 } } }
  const r = fitAdjustedRatings([], ['1', '2'], { ...opts, priorWeight: 10, preset, presetShrink: 0.5 })
  expect(r.get('1').attack).toBeCloseTo(Math.sqrt(1.2), 10)
  expect(r.get('1').defense).toBeCloseTo(Math.sqrt(0.8), 10)
  expect(r.get('2')).toEqual({ attack: 1, defense: 1 })
})

test('cached per data state and options', () => {
  const games = [m(1, 2, 1, 0, 1)]
  const a = adjustedRatings(games, ['1', '2'], opts)
  expect(adjustedRatings(games, ['1', '2'], opts)).toBe(a)
  expect(adjustedRatings(games, ['1', '2'], { ...opts, alpha: 0.2 })).not.toBe(a)
})

test('dyn uses them by default, adjusted: false gives the plain season averages', () => {
  const games = [m(1, 2, 3, 0, 1), m(3, 4, 1, 1, 1), m(2, 3, 0, 1, 2), m(4, 1, 1, 2, 2)]
  const info = aggregateSeasonInfo(games)
  const adj = calcStats(info, 1, 3, Dynamic, games, { shrink: 1 })
  const plain = calcStats(info, 1, 3, Dynamic, games, { shrink: 1, adjusted: false })
  expect(adj.home).not.toBeCloseTo(plain.home, 3)
})

test('defence normalised to a league average of 1, expected goals unchanged', () => {
  const games = [m(1, 2, 3, 0, 1), m(3, 4, 1, 1, 1), m(2, 3, 0, 1, 2), m(4, 1, 1, 2, 2), m(1, 3, 2, 2, 3), m(2, 4, 1, 0, 3)]
  const r = fitAdjustedRatings(games, ['1', '2', '3', '4'], opts)
  const mean = ['1', '2', '3', '4'].reduce((s, id) => s + r.get(id).defense, 0) / 4
  expect(mean).toBeCloseTo(1, 10)
})

test('time decay: recent games count more', () => {
  // team 1 scores 0 early, 4 late; with decay its attack leans to the late games
  const games = [m(1, 2, 0, 1, 1), m(2, 1, 1, 0, 2), m(1, 2, 4, 1, 28), m(2, 1, 1, 4, 29)]
  const flat = fitAdjustedRatings(games, ['1', '2'], opts)
  const decay = fitAdjustedRatings(games, ['1', '2'], { ...opts, halfLife: 7 })
  expect(decay.get('1').attack / decay.get('2').attack).toBeGreaterThan(flat.get('1').attack / flat.get('2').attack)
})
