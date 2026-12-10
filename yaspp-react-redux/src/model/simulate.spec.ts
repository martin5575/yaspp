import {
  sampleScore,
  calcResultProbs,
  simulateLeague,
  simulateTournament,
  getTournamentConfig,
  knockoutRoundNames,
  detectHostNations,
  leagueOutlookInput,
  rankShare,
  DEFAULT_GAMMA,
} from '.'

// deterministic RNG (mulberry32)
const rng = (seed) => () => {
  seed |= 0
  seed = (seed + 0x6d2b79f5) | 0
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}

test('sampleScore follows the Dixon-Coles distribution', () => {
  const r = rng(1)
  const n = 200000
  const counts = {}
  for (let i = 0; i < n; i++) {
    const [h, a] = sampleScore(1.6, 1.1, -0.105, r)
    counts[`${h}:${a}`] = (counts[`${h}:${a}`] || 0) + 1
  }
  const p = calcResultProbs(1.6, 1.1)
  for (const [h, a] of [[0, 0], [1, 0], [0, 1], [1, 1], [2, 1], [3, 0]]) {
    expect(counts[`${h}:${a}`] / n).toBeCloseTo(p[h][a], 2)
  }
})

const venue = { isTournament: false, homeAdvantage: 1.1, hostAdvantage: 1, hostIds: [] }

test('league: a much stronger team mostly finishes first', () => {
  const teams = ['1', '2', '3', '4']
  const remaining = []
  for (const h of teams) for (const a of teams) if (h !== a) remaining.push({ teamHomeId: h, teamAwayId: a, matchDayId: 1 })
  const res = simulateLeague({
    remainingMatches: remaining,
    currentPoints: {},
    teamParams: { 1: { attack: 2, defense: 0.5 }, 2: { attack: 1, defense: 1 }, 3: { attack: 1, defense: 1 }, 4: { attack: 1, defense: 1 } },
    leagueAvg: 1.4, venue, gamma: 0.05, nPaths: 2000,
  }, rng(2))
  expect(res['1'].positionCounts[1] / 2000).toBeGreaterThan(0.6)
  const total = teams.reduce((s, id) => s + res[id].positionCounts[1], 0)
  expect(total).toBe(2000)
})

test('tournament config: formats and round names', () => {
  expect(getTournamentConfig('wm26')).toMatchObject({ nGroups: 12, nBestThirds: 8, knockoutRounds: ['R32', 'R16', 'QF', 'SF', 'Final'] })
  expect(getTournamentConfig('em24')).toMatchObject({ nGroups: 6, nBestThirds: 4, knockoutRounds: ['R16', 'QF', 'SF', 'Final'] })
  expect(getTournamentConfig('fifa18')).toMatchObject({ nBestThirds: 0, knockoutRounds: ['R16', 'QF', 'SF', 'Final'] })
  expect(getTournamentConfig('em28').nBestThirds).toBe(4) // by prefix
  expect(getTournamentConfig('bl1')).toBeNull()
  expect(knockoutRoundNames(8)).toEqual(['QF', 'SF', 'Final'])
  expect(detectHostNations({ 1: { name: 'Kanada' }, 2: { name: 'Brasilien' } }, ['1', '2'], 'wm26')).toEqual(['1'])
})

test('tournament: EURO format with 6 groups and 4 best thirds', () => {
  const cfg = getTournamentConfig('em24')
  const groupsWithMatches = []
  let mid = 0
  for (let g = 0; g < 6; g++) {
    const ids = [0, 1, 2, 3].map((i) => String(g * 4 + i + 1))
    const matches = []
    for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) matches.push({ id: ++mid, teamHomeId: ids[i], teamAwayId: ids[j], matchDayId: 1 })
    groupsWithMatches.push({ teamIds: ids, matches })
  }
  const teamParams = {}
  for (let i = 1; i <= 24; i++) teamParams[String(i)] = { attack: 1, defense: 1 }
  const nPaths = 500
  const res = simulateTournament({
    groupsWithMatches, cfg, teamParams, leagueAvg: 1.3,
    venue: { isTournament: true, homeAdvantage: 1, hostAdvantage: 1, hostIds: [] }, gamma: 0.05, nPaths,
  }, rng(3))
  const sum = (k) => Object.values(res).reduce((s, r) => s + r.rounds[k], 0)
  expect(sum('Champion')).toBe(nPaths)
  expect(sum('groupExit')).toBe(8 * nPaths) // 24 teams, 16 advance
  expect(sum('R16')).toBe(8 * nPaths)
  expect(sum('Final')).toBe(nPaths)
  expect(res['1'].groupPos).toHaveLength(4)
})

describe('season outlook', () => {
  const mk = (id, day, h, a, hg, ag, fin) => ({
    id, matchDayId: day, teamHomeId: h, teamAwayId: a, fullTimeHome: fin ? hg : '-', fullTimeAway: fin ? ag : '-',
    isFinished: fin, matchDateTime: `2025-08-${String(day).padStart(2, '0')}T15:30`, league: 'bl1', year: 2025,
  })
  const season = [mk(1, 1, 1, 2, 2, 0, true), mk(2, 1, 3, 4, 1, 1, true), mk(3, 2, 2, 3, 0, 0, false), mk(4, 2, 4, 1, 0, 0, false)]

  test('input from the dyn defaults; null when the season is over', () => {
    const input = leagueOutlookInput(season, { nPaths: 100 })
    expect(input.remainingMatches).toHaveLength(2)
    expect(input.currentPoints).toEqual({ 1: 3, 2: 0, 3: 1, 4: 1 })
    expect(input.gamma).toBe(DEFAULT_GAMMA)
    expect(leagueOutlookInput(season.slice(0, 2))).toBeNull()
  })

  test('rank shares sum to 1 per team', () => {
    const input = leagueOutlookInput(season, { nPaths: 200 })
    const res = simulateLeague(input, Math.random)
    for (const id of ['1', '2', '3', '4']) expect(rankShare(res[id], 1, 4, 200)).toBeCloseTo(1, 10)
    expect(rankShare(undefined, 1, 1, 200)).toBe(0)
  })
})
