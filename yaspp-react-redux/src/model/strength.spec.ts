import {
  simulationStrengths,
  getPresetEntry,
  orderGroupsByKickoff,
  aggregateSeasonInfo,
  calcStats,
  venueFactor,
  dynLambda,
  applyPrior,
  Dynamic,
} from '.'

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

// λ of the simulator for one match (same formula as model/simulate.ts)
const simLambdas = (s, h, a) => {
  const adv = venueFactor(s.venue, h, a)
  const ph = s.teamParams[h]
  const pa = s.teamParams[a]
  return [ph.attack * pa.defense * adv * s.leagueAvg, (pa.attack * ph.defense * s.leagueAvg) / adv]
}

describe('simulator and match prediction use the same strengths', () => {
  const cases: [string, any][] = [
    ['with preset', { preset }],
    ['without preset', {}],
    ['other α / N', { preset, alpha: 0.6, recentN: 2 }],
    ['shrink', { preset, shrink: 0.7 }],
    ['shrink + preset shrink', { preset, shrink: 0.6, presetShrink: 0.8 }],
    ['shrink without preset', { shrink: 0.7 }],
  ]
  for (const [name, opts] of cases) {
    test(name, () => {
      const s = simulationStrengths(season, ['1', '2', '3', '4'], opts)
      const info = aggregateSeasonInfo(season)
      for (const [h, a] of [[1, 2], [4, 3], [2, 1], [3, 4]]) {
        const pred = calcStats(info, h, a, Dynamic, season, { ...opts })
        const [lh, la] = simLambdas(s, String(h), String(a))
        expect(lh).toBeCloseTo(pred.home, 10)
        expect(la).toBeCloseTo(pred.away, 10)
      }
    })
  }
})

test('team ids as strings match numeric match ids', () => {
  const s = simulationStrengths(season, ['1', '2'], { alpha: 0, shrink: 1, adjusted: false })
  // league avg 17 goals / 16 team games; team 1: 7 goals in 4 games
  expect(s.leagueAvg).toBeCloseTo(17 / 16, 10)
  expect(s.teamParams['1'].attack).toBeCloseTo(7 / 4 / (17 / 16), 10)
})

test('teams without games start from the preset, unknown ones from 1.0', () => {
  const s = simulationStrengths([], ['1', '9'], { preset: { ...preset, promotedTeamTemplate: null }, shrink: 1, presetShrink: 1 })
  expect(s.leagueAvg).toBe(1.5)
  expect(s.teamParams['1'].attack).toBeCloseTo(1.4, 10)
  expect(s.teamParams['1'].defense).toBeCloseTo(0.7, 10)
  expect(s.teamParams['9']).toEqual({ attack: 1, defense: 1 })
})

test('venue: preset home advantage, else estimated from the season', () => {
  expect(simulationStrengths(season, ['1'], { preset }).venue.homeAdvantage).toBe(1.12)
  const est = simulationStrengths(season, ['1'], {}).venue
  expect(est.isTournament).toBe(false)
  expect(est.homeAdvantage).toBeGreaterThan(1)
})

test('tournament: preset hosts (FIFA codes) become team ids', () => {
  const wc: any = { league: 'wm26', leagueAvg: 1.3, hosts: ['USA'], hostAdvantage: 1.1, teamIdMap: { 7: 'USA' }, teams: { USA: { attack: 1, defense: 1 } } }
  const games = [{ ...m(1, 7, 8, 1, 0), league: 'wm26' }]
  const { venue } = simulationStrengths(games, ['7', '8'], { preset: wc })
  expect(venue.isTournament).toBe(true)
  expect(venue.hostIds).toEqual(['7'])
  expect(venueFactor(venue, '7', '8')).toBe(1.1)
  expect(venueFactor(venue, '8', '7')).toBeCloseTo(1 / 1.1, 10)
})

test('getPresetEntry: tournament codes, league ids, template', () => {
  const wc: any = { teamIdMap: { 139: 'DEU' }, codeMap: { RSA: 'ZAF' }, teams: { DEU: { attack: 1.2 }, ZAF: { attack: 0.8 } } }
  expect(getPresetEntry(wc, 139, { shortName: 'GER' }).attack).toBe(1.2)
  expect(getPresetEntry(wc, 677, { shortName: 'RSA' }).attack).toBe(0.8)
  const bl: any = { teams: { 40: { attack: 2.3 } }, promotedTeamTemplate: { attack: 0.7 } }
  expect(getPresetEntry(bl, '40', { shortName: 'FCB' }).attack).toBe(2.3)
  expect(getPresetEntry(bl, '9', { shortName: 'S04' }).attack).toBe(0.7)
  expect(getPresetEntry(null, '9')).toBeNull()
})

test('groups ordered by first kickoff', () => {
  const gs: any[] = [
    { teamHomeId: 5, teamAwayId: 6, matchDateTime: '2026-06-11T18:00' },
    { teamHomeId: 1, teamAwayId: 2, matchDateTime: '2026-06-12T18:00' },
  ]
  expect(orderGroupsByKickoff([['1', '2'], ['5', '6']], gs)).toEqual([['5', '6'], ['1', '2']])
})

describe('dynLambda', () => {
  const home = { attack: 2.0, defense: 0.8 }
  const away = { attack: 1.0, defense: 1.25 }
  test('shrink 1: attack × opponent defense × venue', () => {
    const l = dynLambda(home, away, 1.5, 1.1, { shrink: 1 })
    expect(l.home).toBeCloseTo(2.0 * 1.25 * 1.1, 10)
    expect(l.away).toBeCloseTo((1.0 * 0.8) / 1.1, 10)
  })
  test('shrink < 1 pulls both teams towards the league average', () => {
    const l = dynLambda(home, away, 1.5, 1, { shrink: 0.5 })
    expect(l.home).toBeCloseTo(1.5 * Math.sqrt(2.0 / 1.5) * Math.sqrt(1.25), 10)
    expect(l.home).toBeLessThan(2.0 * 1.25)
    expect(l.away).toBeGreaterThan(1.0 * 0.8)
  })
  test('shrink 0: league average for everyone', () => {
    const l = dynLambda(home, away, 1.5, 1.2, { shrink: 0 })
    expect(l.home).toBeCloseTo(1.5 * 1.2, 10)
    expect(l.away).toBeCloseTo(1.5 / 1.2, 10)
  })
  test('without defense factor only the attack counts', () => {
    const l = dynLambda(home, away, 1.5, 1, { useDefenseFactor: false, shrink: 0.5 })
    expect(l.home).toBeCloseTo(1.5 * Math.sqrt(2.0 / 1.5), 10)
  })
})

test('preset shrink regresses last season towards the average', () => {
  const full = applyPrior(undefined, 1, preset, 10)
  const half = applyPrior(undefined, 1, preset, 10, null, 0.5)
  expect(full.tgf / full.tm).toBeCloseTo(1.4 * 1.5, 10)
  expect(half.tgf / half.tm).toBeCloseTo(Math.sqrt(1.4) * 1.5, 10)
  expect(half.tdf).toBeCloseTo(Math.sqrt(0.7), 10)
})
