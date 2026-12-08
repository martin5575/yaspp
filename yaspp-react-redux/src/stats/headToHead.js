import { hasResult } from './tournamentTable'

const toTime = (m) => (m.matchDateTime ? new Date(m.matchDateTime).getTime() : 0)

// All finished duels between two teams (any league / season loaded) that took
// place before `before` (a match: its own result is never part of its facts).
// Returns { matches (newest first), aWins, draws, bWins, aGoals, bGoals }
// seen from team A's perspective.
export function computeHeadToHead(allMatches, teamA, teamB, before) {
  const limit = before ? toTime(before) : Infinity
  const matches = (allMatches || [])
    .filter(
      (m) =>
        ((m.teamHomeId === teamA && m.teamAwayId === teamB) ||
          (m.teamHomeId === teamB && m.teamAwayId === teamA)) &&
        hasResult(m) &&
        (!before || m.id !== before.id) &&
        toTime(m) < limit
    )
    .sort((x, y) => toTime(y) - toTime(x))

  const summary = { matches, aWins: 0, draws: 0, bWins: 0, aGoals: 0, bGoals: 0 }
  for (const m of matches) {
    const aHome = m.teamHomeId === teamA
    const a = Number(aHome ? m.fullTimeHome : m.fullTimeAway)
    const b = Number(aHome ? m.fullTimeAway : m.fullTimeHome)
    summary.aGoals += a
    summary.bGoals += b
    if (a > b) summary.aWins++
    else if (a < b) summary.bWins++
    else summary.draws++
  }
  return summary
}

// Seasons that should be loaded for a meaningful head-to-head: the previous
// `depth` seasons of all given leagues that are not (fully) in the store yet.
export function missingSeasons(allMatches, leagues, currentYear, depth, minMatches = 300) {
  const counts = {}
  for (const m of allMatches || []) {
    const k = `${m.league}-${m.year}`
    counts[k] = (counts[k] || 0) + 1
  }
  const out = []
  for (const l of leagues) {
    for (const y of l.years || []) {
      if (y >= currentYear || y < currentYear - depth) continue
      if ((counts[`${l.id}-${y}`] || 0) < minMatches) out.push({ league: l.id, year: y })
    }
  }
  return out
}
