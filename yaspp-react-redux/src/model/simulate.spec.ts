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
  simulateLeagueDetailed,
  MAX_LAMBDA,
  DEFAULT_RHO,
  getCurrentStandings,
  seasonAsOf,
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
    expect(input.currentStandings).toEqual({
      1: { pts: 3, gf: 2, ga: 0 }, 2: { pts: 0, gf: 0, ga: 2 }, 3: { pts: 1, gf: 1, ga: 1 }, 4: { pts: 1, gf: 1, ga: 1 },
    })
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

// ── V3.1: goal difference, set results, tracked matches, start matchday ──

describe('league simulator core (V3.1)', () => {
  const even = { attack: 1, defense: 1 }
  const base = { leagueAvg: 1.4, venue, gamma: 0.05, nPaths: 2000 }
  // round robin of four teams, ids 1…12
  const fixtures = () => {
    const ms = []
    let id = 0
    for (const h of ['1', '2', '3', '4']) for (const a of ['1', '2', '3', '4']) if (h !== a) ms.push({ id: ++id, teamHomeId: h, teamAwayId: a, matchDayId: id })
    return ms
  }

  test('equal points: goal difference, then goals scored decide', () => {
    const res = simulateLeagueDetailed({
      ...base, nPaths: 500,
      teamParams: { 1: even, 2: even, 3: even },
      remainingMatches: [],
      currentStandings: { 1: { pts: 10, gf: 8, ga: 6 }, 2: { pts: 10, gf: 12, ga: 7 }, 3: { pts: 10, gf: 10, ga: 5 } },
    }, rng(3)).teams
    // 2 and 3 both +5, 2 scored more; 1 only +2
    expect(res['2'].positionCounts[1]).toBe(500)
    expect(res['3'].positionCounts[2]).toBe(500)
    expect(res['1'].positionCounts[3]).toBe(500)
    expect(res['2'].avgGoalDiff).toBe(5)
  })

  test('identical records: lots, about half each', () => {
    const res = simulateLeagueDetailed({
      ...base,
      teamParams: { 1: even, 2: even },
      remainingMatches: [],
      currentStandings: { 1: { pts: 5, gf: 4, ga: 4 }, 2: { pts: 5, gf: 4, ga: 4 } },
    }, rng(4)).teams
    expect(res['1'].positionCounts[1] / 2000).toBeCloseTo(0.5, 1)
  })

  test('without goals in the input only points count from the start', () => {
    const res = simulateLeague({ ...base, nPaths: 50, teamParams: { 1: even, 2: even }, remainingMatches: [], currentPoints: { 1: 3, 2: 1 } }, rng(5))
    expect(res['1'].positionCounts[1]).toBe(50)
  })

  test('set results: exact score and outcome only', () => {
    const ms = fixtures()
    const sim = simulateLeagueDetailed({
      ...base, nPaths: 300,
      teamParams: { 1: even, 2: even, 3: even, 4: even },
      remainingMatches: ms,
      fixedResults: { 1: { home: 3, away: 0 }, 2: { outcome: 'A' } },
      trackMatches: [1, 2, 3],
    }, rng(6))
    expect(sim.tracked['1'].H.n).toBe(300)
    expect(sim.tracked['2'].A.n).toBe(300)
    const free = sim.tracked['3']
    expect(free.H.n + free.D.n + free.A.n).toBe(300)
    expect(free.H.n).toBeGreaterThan(0)
    expect(free.A.n).toBeGreaterThan(0)
  })

  test('a set result moves the chances the right way', () => {
    const ms = fixtures()
    const teamParams = { 1: even, 2: even, 3: even, 4: even }
    const run = (fixedResults) => simulateLeague({ ...base, teamParams, remainingMatches: ms, fixedResults }, rng(7))
    const free = run({})
    // team 1 wins all its home games
    const fixed = run({ 1: { home: 2, away: 0 }, 2: { home: 2, away: 0 }, 3: { home: 2, away: 0 } })
    expect(fixed['1'].positionCounts[1]).toBeGreaterThan(free['1'].positionCounts[1] + 300)
  })

  test('tracked matches: per-outcome positions add up and point the right way', () => {
    const ms = fixtures()
    const sim = simulateLeagueDetailed({
      ...base, teamParams: { 1: even, 2: even, 3: even, 4: even }, remainingMatches: ms, trackMatches: [1],
    }, rng(8))
    const t = sim.tracked['1']
    expect(t.H.n + t.D.n + t.A.n).toBe(2000)
    for (const o of ['H', 'D', 'A']) {
      for (const id of ['1', '2', '3', '4']) {
        expect(t[o].positionCounts[id].reduce((a, b) => a + b, 0)).toBe(t[o].n)
      }
    }
    // match 1 is 1 vs 2: a home win makes 1 champion more often than an away win
    expect(t.H.positionCounts['1'][1] / t.H.n).toBeGreaterThan(t.A.positionCounts['1'][1] / t.A.n + 0.1)
    // the plain result matches the detailed one
    expect(simulateLeague({ ...base, teamParams: { 1: even, 2: even, 3: even, 4: even }, remainingMatches: ms, trackMatches: [1] }, rng(8)))
      .toEqual(sim.teams)
  })

  test('getCurrentStandings counts points and goals', () => {
    const ms = [
      { teamHomeId: 1, teamAwayId: 2, matchDayId: 1, isFinished: true, fullTimeHome: 2, fullTimeAway: 1 },
      { teamHomeId: 2, teamAwayId: 1, matchDayId: 2, isFinished: true, fullTimeHome: 0, fullTimeAway: 0 },
      { teamHomeId: 1, teamAwayId: 3, matchDayId: 3, isFinished: false, fullTimeHome: '-', fullTimeAway: '-' },
    ]
    expect(getCurrentStandings(ms, [1, 2, 3])).toEqual({
      1: { pts: 4, gf: 2, ga: 1 }, 2: { pts: 1, gf: 1, ga: 2 }, 3: { pts: 0, gf: 0, ga: 0 },
    })
  })

  describe('start from an earlier matchday', () => {
    const mk = (id, day, date, h, a, hg, ag) => ({
      id, matchDayId: day, matchDateTime: date, teamHomeId: h, teamAwayId: a, fullTimeHome: hg, fullTimeAway: ag,
      isFinished: true, league: 'bl1', year: 2025,
    })
    const season = [
      mk(1, 1, '2025-08-01T15:30', 1, 2, 1, 0),
      mk(2, 1, '2025-09-20T15:30', 3, 4, 2, 2), // matchday 1, postponed past matchday 2
      mk(3, 2, '2025-08-08T15:30', 2, 3, 0, 1),
      mk(4, 2, '2025-08-08T18:30', 4, 1, 1, 1),
      mk(5, 3, '2025-08-15T15:30', 1, 3, 3, 0),
      mk(6, 3, '2025-08-15T15:30', 2, 4, 0, 2),
    ]

    test('seasonAsOf keeps only results known before the matchday', () => {
      const asOf = seasonAsOf(season, 2)
      const open = asOf.filter((m) => !m.isFinished).map((m) => m.id)
      expect(open).toEqual([2, 3, 4, 5, 6])
      expect(asOf[0]).toBe(season[0])
      expect(asOf[1].fullTimeHome).toBe('-')
      // a matchday that does not exist changes nothing
      expect(seasonAsOf(season, 9)).toBe(season)
    })

    test('leagueOutlookInput from a matchday', () => {
      expect(leagueOutlookInput(season)).toBeNull()
      const input = leagueOutlookInput(season, { fromMatchDay: 3, nPaths: 100 })
      expect(input.remainingMatches.map((m) => m.id)).toEqual([5, 6, 2])
      expect(input.currentStandings['1']).toEqual({ pts: 4, gf: 2, ga: 1 })
      const res = simulateLeague(input, rng(9))
      expect(rankShare(res['1'], 1, 4, 100)).toBeCloseTo(1, 10)
    })
  })
})

test('sampleScore ends for infinite or NaN λ', () => {
  for (const [l, m] of [[Infinity, Infinity], [NaN, 1], [1e9, 0], [Infinity, NaN]]) {
    const [hg, ag] = sampleScore(l, m, DEFAULT_RHO, rng(3))
    expect(Number.isFinite(hg)).toBe(true)
    expect(Number.isFinite(ag)).toBe(true)
  }
})

test('a whole season with a strong strength update does not run away', () => {
  // goals feed back into λ (γ): without the cap a path could reach λ = ∞
  const ids = [1, 2, 3, 4, 5, 6]
  const remainingMatches: any[] = []
  let id = 0
  for (let round = 0; round < 20; round++)
    for (const h of ids) for (const a of ids) if (h !== a) remainingMatches.push({ id: ++id, teamHomeId: h, teamAwayId: a, matchDayId: round + 1 })
  const teamParams = Object.fromEntries(ids.map((i) => [i, { attack: 4, defense: 4 }]))
  const res = simulateLeague({ teamParams, remainingMatches, leagueAvg: 1.5, venue, gamma: 0.3, nPaths: 20 }, rng(5))
  const games = (2 * remainingMatches.length) / ids.length
  for (const r of Object.values(res)) {
    expect(Number.isFinite(r.avgPoints)).toBe(true)
    // at most MAX_LAMBDA expected goals per match: the goal difference stays bounded
    expect(Math.abs(r.avgGoalDiff)).toBeLessThan(games * MAX_LAMBDA)
  }
})
