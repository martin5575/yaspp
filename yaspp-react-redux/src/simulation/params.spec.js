import { computeTeamParams, presetEntryFor } from './params'
import { orderGroupsByKickoff } from './tournament'

const m = (h, a, hg, ag, date) => ({ teamHomeId: h, teamAwayId: a, fullTimeHome: hg, fullTimeAway: ag, isFinished: true, matchDateTime: date })
const matches = [
  m(1, 2, 3, 0, '2025-08-01'), m(2, 1, 0, 2, '2025-08-08'), m(1, 2, 0, 1, '2025-08-15'),
]

test('team ids as strings (getSeasonTeamIds) match numeric match ids', () => {
  const { teamParams } = computeTeamParams(matches, ['1', '2'], { alpha: 0, recentN: 10 })
  // team 1 scored 5 in 3 games, league avg = 6 goals / (2·3) = 1.0
  expect(teamParams['1'].attack).toBeCloseTo(5 / 3, 6)
  expect(teamParams['2'].attack).toBeCloseTo(1 / 3, 6)
})

test('alpha mixes recent form and long-term value', () => {
  const recentOnly = computeTeamParams(matches, ['1'], { alpha: 1, recentN: 1 }).teamParams['1']
  const longOnly = computeTeamParams(matches, ['1'], { alpha: 0, recentN: 1 }).teamParams['1']
  const half = computeTeamParams(matches, ['1'], { alpha: 0.5, recentN: 1 }).teamParams['1']
  expect(recentOnly.attack).toBeCloseTo(0, 6) // last game 0:1
  expect(longOnly.attack).toBeCloseTo(5 / 3, 6)
  expect(half.attack).toBeCloseTo(5 / 6, 6)
})

test('preset is the long-term baseline and the start value', () => {
  const longTerm = { 1: { attack: 1.0, defense: 1.0 }, 3: { attack: 1.4, defense: 0.7 } }
  const { teamParams } = computeTeamParams(matches, ['1', '3'], { alpha: 0, longTerm, priorWeight: 3 })
  // 3 games at 5/3, 3 pseudo games at 1.0 → 4/3
  expect(teamParams['1'].attack).toBeCloseTo(4 / 3, 6)
  // no games: preset as is
  expect(teamParams['3']).toEqual({ attack: 1.4, defense: 0.7 })
})

test('no matches: league avg falls back to the preset value', () => {
  expect(computeTeamParams([], ['1'], { fallbackAvg: 1.55 }).leagueAvg).toBe(1.55)
})

test('presetEntryFor: tournament codes, league ids, template', () => {
  const wc = { teamIdMap: { 139: 'DEU' }, codeMap: { RSA: 'ZAF' }, teams: { DEU: { attack: 1.2 }, ZAF: { attack: 0.8 } } }
  expect(presetEntryFor(wc, 139, { shortName: 'GER' }).attack).toBe(1.2)
  expect(presetEntryFor(wc, 677, { shortName: 'RSA' }).attack).toBe(0.8)
  const bl = { teams: { 40: { attack: 2.3 } }, promotedTeamTemplate: { attack: 0.7 } }
  expect(presetEntryFor(bl, '40', { shortName: 'FCB' }).attack).toBe(2.3)
  expect(presetEntryFor(bl, '9', { shortName: 'S04' }).attack).toBe(0.7)
  expect(presetEntryFor(null, '9')).toBeNull()
})

test('groups ordered by first kickoff', () => {
  const gs = [
    { teamHomeId: 5, teamAwayId: 6, matchDateTime: '2026-06-11T18:00' },
    { teamHomeId: 1, teamAwayId: 2, matchDateTime: '2026-06-12T18:00' },
  ]
  expect(orderGroupsByKickoff([['1', '2'], ['5', '6']], gs)).toEqual([['5', '6'], ['1', '2']])
})
