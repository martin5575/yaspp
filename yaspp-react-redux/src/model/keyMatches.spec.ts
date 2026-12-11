import { rankKeyMatches, keyMatchSentence, goalShare, simulateLeagueDetailed, MIN_OUTCOME_PATHS } from '.'

// deterministic RNG (mulberry32)
const rng = (seed) => () => {
  seed |= 0
  seed = (seed + 0x6d2b79f5) | 0
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}

const champion = { id: 'p1', from: 1, to: 1 }
const relegation = { id: 'down', from: 4, to: 4 }
const counts = (n, byTeam) => ({ n, positionCounts: byTeam })

test('goalShare sums the positions of the goal', () => {
  const t = counts(100, { a: [0, 30, 20, 50] })
  expect(goalShare(t, 'a', { id: 'x', from: 1, to: 2 })).toBeCloseTo(0.5, 10)
  expect(goalShare(t, 'b', champion)).toBe(0)
  expect(goalShare(counts(0, {}), 'a', champion)).toBe(0)
})

test('ranking: the match with the larger swing comes first', () => {
  const tracked = {
    // match 1: team a's title depends on it
    1: {
      H: counts(100, { a: [0, 80, 20, 0, 0], b: [0, 20, 80, 0, 0] }),
      D: counts(100, { a: [0, 50, 50, 0, 0], b: [0, 50, 50, 0, 0] }),
      A: counts(100, { a: [0, 20, 80, 0, 0], b: [0, 80, 20, 0, 0] }),
    },
    // match 2: hardly matters
    2: {
      H: counts(100, { a: [0, 52, 48, 0, 0], b: [0, 48, 52, 0, 0] }),
      D: counts(100, { a: [0, 50, 50, 0, 0], b: [0, 50, 50, 0, 0] }),
      A: counts(100, { a: [0, 50, 50, 0, 0], b: [0, 50, 50, 0, 0] }),
    },
    // match 3: away win never happens (set to a home win)
    3: {
      H: counts(300, { a: [0, 100, 200, 0, 0] }),
      D: counts(0, { a: [0, 0, 0, 0, 0] }),
      A: counts(0, { a: [0, 0, 0, 0, 0] }),
    },
  }
  const ranked = rankKeyMatches(tracked, [champion])
  expect(ranked.map((k) => k.matchId)).toEqual(['1', '2', '3'])
  expect(ranked[0].importance).toBeCloseTo(0.6 + 0.6, 10)
  expect(ranked[0].top).toMatchObject({ team: 'a', ifHome: 0.8, ifAway: 0.2, ifDraw: 0.5 })
  expect(ranked[2]).toEqual({ matchId: '3', importance: 0, top: null })
})

test('sentence from the view of the team that is affected most', () => {
  const name = (id) => ({ a: 'Bochum', b: 'Kiel', c: 'Bayern' })[id]
  const phrase = (g) => (g.id === 'down' ? 'den Abstieg' : 'die Meisterschaft')
  const km = (team, ifHome, ifAway) => ({ matchId: '1', importance: 1, top: { team, goal: relegation, ifHome, ifAway, ifDraw: null } })
  expect(keyMatchSentence(km('a', 0.19, 0.41), 'a', 'b', name, phrase))
    .toBe('Entscheidet vor allem den Abstieg: Bochum 19 % bei Sieg, 41 % bei Niederlage')
  expect(keyMatchSentence(km('b', 0.41, 0.19), 'a', 'b', name, phrase))
    .toBe('Entscheidet vor allem den Abstieg: Kiel 19 % bei Sieg, 41 % bei Niederlage')
  expect(keyMatchSentence(km('c', 0.5, 0.3), 'a', 'b', name, phrase))
    .toBe('Entscheidet vor allem den Abstieg: Bayern 50 % bei Heimsieg Bochum, 30 % bei Sieg Kiel')
  expect(keyMatchSentence(km('a', 0.3, 0.31), 'a', 'b', name, phrase)).toBe('Ändert an den Saisonzielen kaum etwas.')
  expect(keyMatchSentence({ matchId: '1', importance: 0, top: null }, 'a', 'b', name, phrase)).toBe('Ändert an den Saisonzielen kaum etwas.')
})

test('end to end: a direct duel at the top beats a match between two weak teams', () => {
  const strong = { attack: 1.6, defense: 0.7 }
  const weak = { attack: 0.8, defense: 1.3 }
  const teamParams = { 1: strong, 2: strong, 3: weak, 4: weak }
  const remainingMatches: any[] = [
    { id: 10, teamHomeId: 1, teamAwayId: 2, matchDayId: 1 },
    { id: 11, teamHomeId: 3, teamAwayId: 4, matchDayId: 1 },
  ]
  const sim = simulateLeagueDetailed({
    teamParams, remainingMatches, leagueAvg: 1.4, gamma: 0, nPaths: 4000, trackMatches: [10, 11],
    venue: { isTournament: false, homeAdvantage: 1.1, hostAdvantage: 1, hostIds: [] },
    currentStandings: { 1: { pts: 30, gf: 30, ga: 10 }, 2: { pts: 30, gf: 30, ga: 10 }, 3: { pts: 10, gf: 10, ga: 30 }, 4: { pts: 10, gf: 10, ga: 30 } },
  }, rng(11))
  expect(sim.tracked['10'].H.n).toBeGreaterThan(MIN_OUTCOME_PATHS)
  const ranked = rankKeyMatches(sim.tracked, [champion])
  expect(ranked[0].matchId).toBe('10')
  expect(ranked[0].top.goal.id).toBe('p1')
  // match 11 cannot change the title: only sampling noise is left
  expect(ranked[1].importance).toBeLessThan(0.05)
  expect(ranked[0].importance).toBeGreaterThan(0.3)
})
