import { computeGroupTables, computeKnockoutRounds, getWinner } from './tournamentTable'
import { mapMatch } from '../services/mapOpenLigaDB'

const cfg = { nGroupRounds: 3, nBestThirds: 1, teamsPerGroup: 4 }
let id = 0
const m = (md, h, a, hg, ag, date?, extra = {}): any => ({
  id: ++id, matchDayId: md, teamHomeId: h, teamAwayId: a,
  fullTimeHome: hg, fullTimeAway: ag, isFinished: hg !== '-', matchDateTime: date, ...extra,
})

// Group X (teams 1-4) kicks off first, group Y (5-8) second
const groupStage = [
  m(1, 1, 2, 2, 0, '2026-06-11T18:00'), m(1, 3, 4, 1, 1, '2026-06-11T21:00'),
  m(1, 5, 6, 0, 0, '2026-06-12T18:00'), m(1, 7, 8, 3, 0, '2026-06-12T21:00'),
  m(2, 1, 3, 1, 0, '2026-06-15T18:00'), m(2, 2, 4, 0, 2, '2026-06-15T21:00'),
  m(2, 5, 7, 0, 1, '2026-06-16T18:00'), m(2, 6, 8, 1, 1, '2026-06-16T21:00'),
  m(3, 1, 4, '-', '-', '2026-06-19T18:00'), m(3, 2, 3, '-', '-', '2026-06-19T21:00'),
  m(3, 5, 8, '-', '-', '2026-06-20T18:00'), m(3, 6, 7, '-', '-', '2026-06-20T21:00'),
]

test('group tables: groups ordered by first kickoff, standings and qualification', () => {
  const { groups } = computeGroupTables(groupStage, groupStage, cfg)
  expect(groups.map((g) => g.name)).toEqual(['Gruppe 1', 'Gruppe 2'])
  expect(groups[0].rows.map((r) => r.team)).toEqual(['1', '4', '3', '2'])
  expect(groups[0].rows[0]).toMatchObject({ m: 2, w: 2, pts: 6, gf: 3, ga: 0, gd: 3, status: 'q' })
  expect(groups[0].complete).toBe(false)
  // thirds: group 1 → team 3 (1 pt, -1), group 2 → team 5 or 6 (1 pt); only 1 best third
  const thirds = groups.map((g) => g.rows[2])
  expect(thirds.filter((r) => r.status === 'q3')).toHaveLength(1)
  expect(groups[0].rows[3].status).toBe('out')
})

test('group tables: only played matches before the matchday count', () => {
  const before = groupStage.filter((x) => x.matchDayId < 2)
  const { groups } = computeGroupTables(groupStage, before, cfg)
  expect(groups[0].rows.find((r) => r.team === '1').m).toBe(1)
  expect(groups[0].rows.every((r) => r.m <= 1)).toBe(true)
})

test('getWinner uses penalties for draws', () => {
  expect(getWinner(m(4, 1, 2, 2, 1))).toBe(1)
  expect(getWinner(m(4, 1, 2, 1, 1, null, { penaltyHome: 3, penaltyAway: 4 }))).toBe(2)
  expect(getWinner(m(4, 1, 2, '-', '-'))).toBeNull()
})

test('knockout rounds are ordered as a bracket, third place split off', () => {
  const qf = [
    m(4, 1, 2, 1, 0, '2026-07-01'), m(4, 3, 4, 0, 2, '2026-07-02'),
    m(4, 5, 6, 1, 1, '2026-07-03', { penaltyHome: 5, penaltyAway: 4 }), m(4, 7, 8, 0, 1, '2026-07-04'),
  ]
  // semis in "wrong" date order: (5 vs 8) first, (1 vs 4) second
  const sf = [m(5, 5, 8, 2, 0, '2026-07-08'), m(5, 1, 4, 0, 1, '2026-07-09')]
  const fin = [m(6, 4, 5, 1, 0, '2026-07-13'), m(6, 1, 8, 2, 2, '2026-07-12', { penaltyHome: 4, penaltyAway: 2 })]
  const rounds = computeKnockoutRounds([...groupStage, ...qf, ...sf, ...fin], cfg, [{ id: 6, name: 'Finale' } as any])
  expect(rounds.map((r) => r.id)).toEqual([4, 5, 6])
  const final = rounds[2]
  expect(final.name).toBe('Finale')
  expect(final.matches).toHaveLength(1)
  expect(final.matches[0].match.teamHomeId).toBe(4)
  expect(final.matches[0].winner).toBe(4)
  expect(final.thirdPlace.winner).toBe(1)
  // semis follow the final's home/away order: 4's semi first, then 5's
  expect(rounds[1].matches.map((x) => x.winner)).toEqual([4, 5])
  // quarter-finals: feeders of semi (1 vs 4), then of semi (5 vs 8)
  expect(rounds[0].matches.map((x) => x.winner)).toEqual([1, 4, 5, 8])
  expect(rounds[0].name).toBe('Runde 4')
})

const olMatch = (results): any => ({
  matchID: 1, matchDateTime: '2026-06-29T22:30:00', team1: { teamId: 1 }, team2: { teamId: 2 },
  matchIsFinished: true, group: { groupOrderID: 4 }, leagueId: 1, lastUpdateDateTime: '',
  matchResults: results.map(([resultName, resultTypeID, pointsTeam1, pointsTeam2]) => ({ resultName, resultTypeID, pointsTeam1, pointsTeam2 })),
})

test('mapMatch: penalty shoot-out score is not taken as the final result', () => {
  const mm = mapMatch(olMatch([
    ['Halbzeit', 1, 0, 1], ['nach 90 Minuten', 3, 1, 1], ['nach Verlängerung', 4, 1, 1],
    ['nach Elfmeterschießen', 5, 4, 5], ['Endergebnis', 2, 4, 5],
  ]), 'wm26', 2026)
  expect([mm.fullTimeHome, mm.fullTimeAway]).toEqual([1, 1])
  expect([mm.penaltyHome, mm.penaltyAway]).toEqual([4, 5])
  expect(mm.afterExtraTime).toBe(true)
})

test('mapMatch: regular match unchanged', () => {
  const mm = mapMatch(olMatch([['Halbzeit', 1, 0, 0], ['Endergebnis', 2, 2, 1]]), 'bl1', 2025)
  expect([mm.fullTimeHome, mm.fullTimeAway]).toEqual([2, 1])
  expect(mm.penaltyHome).toBeUndefined()
  expect(mm.afterExtraTime).toBeUndefined()
})
