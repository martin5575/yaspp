import { explainDyn, aggregateSeasonInfo, calcStats, calcWinLossTieProbs, Dynamic } from '.'

let id = 0
const m = (md, h, a, hg, ag) => ({
  id: ++id, matchDayId: md, teamHomeId: h, teamAwayId: a, fullTimeHome: hg, fullTimeAway: ag,
  isFinished: true, matchDateTime: `2025-08-${String(md).padStart(2, '0')}T15:30`, league: 'bl1', year: 2025,
})
const season = [
  m(1, 1, 2, 3, 0), m(1, 3, 4, 1, 1),
  m(2, 2, 3, 0, 0), m(2, 4, 1, 3, 1),
  m(3, 1, 3, 1, 0), m(3, 2, 4, 2, 2),
  m(4, 3, 1, 0, 2), m(4, 4, 2, 1, 0),
]
const preset = {
  league: 'bl1', targetYear: 2025, leagueAvg: 1.5, homeAdvantage: 1.12,
  teams: { 1: { attack: 1.4, defense: 0.7 }, 2: { attack: 0.8, defense: 1.2 }, 3: { attack: 1.0, defense: 1.0 } },
  promotedTeamTemplate: { attack: 0.75, defense: 1.25 },
}
const tournamentPreset = { ...preset, league: 'wm26', isTournament: true, hosts: ['1'], hostAdvantage: 1.08 }

describe('explanation adds up to the dyn prediction', () => {
  const cases: [string, any[], any][] = [
    ['preset, matchday 5', season, { preset }],
    ['preset, matchday 1', [], { preset }],
    ['no preset', season, {}],
    ['other α / N', season, { preset, alpha: 0.7, recentN: 2 }],
    ['tournament host', season, { preset: tournamentPreset }],
    ['shrink', season, { preset, shrink: 0.7, presetShrink: 0.8 }],
    ['shrink, matchday 1', [], { preset, shrink: 0.5 }],
  ]
  for (const [name, prev, params] of cases) {
    test(name, () => {
      const info = aggregateSeasonInfo(prev)
      for (const [h, a] of [[1, 2], [2, 1], [3, 4], [4, 1]]) {
        const stats = calcStats(info, h, a, Dynamic, prev, params)
        const ex = explainDyn(info, h, a, prev, params)
        if (stats.home == null || !ex) {
          // no rating for a team without games and without preset entry
          continue
        }
        expect(ex.lambda.home).toBeCloseTo(stats.home, 12)
        expect(ex.lambda.away).toBeCloseTo(stats.away, 12)
        const p = calcWinLossTieProbs(stats.home, stats.away)
        expect(ex.probs.win).toBeCloseTo(p.win, 12)
      }
    })
  }
})

test('pieces: preset share, form, attack blend, venue', () => {
  const info = aggregateSeasonInfo(season)
  const ex = explainDyn(info, 1, 2, season, { preset, adjusted: false, presetShrink: 1 })
  // team 1 played 4 games, k = 10
  expect(ex.home.played).toBe(4)
  expect(ex.home.presetShare).toBeCloseTo(10 / 14, 12)
  expect(ex.home.seasonRate).toBeCloseTo((3 + 1 + 1 + 2) / 4, 12)
  expect(ex.home.presetRate).toBeCloseTo(1.4 * 1.5, 12)
  expect(ex.home.longTermRate).toBeCloseTo((7 + 10 * 2.1) / 14, 12)
  expect(ex.home.formGames).toBe(4)
  expect(ex.home.attack).toBeCloseTo((1 - ex.alpha) * ex.home.longTermRate + ex.alpha * ex.home.formRate, 12)
  expect(ex.venue).toEqual({ kind: 'home', factor: 1.12 })
  // Dixon-Coles with ρ < 0 adds draws
  expect(ex.dixonColes.tie).toBeGreaterThan(ex.dixonColes.tieWithout)

  const host = explainDyn(info, 2, 1, season, { preset: tournamentPreset })
  expect(host.venue).toEqual({ kind: 'host-away', factor: 1 / 1.08 })
  expect(explainDyn(info, 2, 3, season, { preset: tournamentPreset }).venue.kind).toBe('neutral')
})

test('no data at all → null', () => {
  expect(explainDyn([], 1, 2, [], {})).toBeNull()
})

test('opponent-adjusted: adds the schedule and matches calcStats', () => {
  const info = aggregateSeasonInfo(season)
  const ex = explainDyn(info, 1, 2, season, { preset })
  expect(ex.adjusted).toBe(true)
  expect(ex.home.plainAttack).toBeCloseTo((1 - ex.alpha) * ex.home.longTermRate + ex.alpha * ex.home.formRate, 12)
  expect(ex.home.opponentDefense).toBeGreaterThan(0)
  const s = calcStats(info, 1, 2, Dynamic, season, { preset })
  expect(ex.lambda.home).toBeCloseTo(s.home, 10)
  expect(ex.lambda.away).toBeCloseTo(s.away, 10)
})
