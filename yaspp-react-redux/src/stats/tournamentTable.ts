import { deriveGroups, orderGroupsByKickoff, hasResult, type TeamId, type TournamentConfig } from '../model'
import type { StoredMatch, MatchDay } from '../data/schema.ts'

export interface GroupRow {
  team: string
  m: number
  w: number
  d: number
  l: number
  gf: number
  ga: number
  gd: number
  pts: number
  pos: number
  status?: 'q' | 'q3' | 'out'
}
export interface GroupTable { index: number; name: string; rows: GroupRow[]; complete: boolean }
export interface KnockoutMatch { match: StoredMatch; winner: TeamId | null }
export interface KnockoutRound { id: number; name: string; matches: KnockoutMatch[]; thirdPlace?: KnockoutMatch }
type GroupCfg = Pick<TournamentConfig, 'nGroupRounds' | 'nBestThirds'>

export { hasResult }

const toTime = (m: StoredMatch) => (m.matchDateTime ? new Date(m.matchDateTime).getTime() : m.matchDayId)
const byDate = (a: StoredMatch, b: StoredMatch) => toTime(a) - toTime(b)

// Simplified ranking: points, goal difference, goals scored. (FIFA also uses
// head-to-head and fair-play criteria, which the data does not cover.)
const compareRows = (a: GroupRow, b: GroupRow) => b.pts - a.pts || b.gd - a.gd || b.gf - a.gf

const emptyRow = (team: string): GroupRow => ({ team, m: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, gd: 0, pts: 0, pos: 0 })

// Group tables for a tournament.
//   seasonMatches: all matches of the season (used to find the groups, also
//                  for groups that have not played yet)
//   playedMatches: matches that count for the standings (e.g. all finished
//                  matches before the selected matchday)
// Returns { groups: [{ index, name, rows, complete }], bestThirds: Set }
// Each row: { team, m, w, d, l, gf, ga, gd, pts, pos, status } with status
// 'q' (top 2), 'q3' (among the best thirds), 'out'.
export function computeGroupTables(
  seasonMatches: StoredMatch[] | null | undefined,
  playedMatches: StoredMatch[] | null | undefined,
  cfg: GroupCfg
): { groups: GroupTable[]; bestThirds: Set<string> } {
  const groupStage = (seasonMatches || []).filter((m) => m.matchDayId <= cfg.nGroupRounds)
  const played = (playedMatches || []).filter((m) => m.matchDayId <= cfg.nGroupRounds && hasResult(m))

  // OpenLigaDB has no group letters; groups are numbered by their first kickoff
  const groupIds = orderGroupsByKickoff(deriveGroups(groupStage), groupStage)

  const groups: GroupTable[] = groupIds.map((ids, index) => {
    const rows = Object.fromEntries(ids.map((id) => [id, emptyRow(id)]))
    const matches = groupStage.filter((m) => ids.includes(String(m.teamHomeId)))
    for (const m of played) {
      const h = rows[String(m.teamHomeId)]
      const a = rows[String(m.teamAwayId)]
      if (!h || !a) continue
      const hg = Number(m.fullTimeHome)
      const ag = Number(m.fullTimeAway)
      h.m++; a.m++
      h.gf += hg; h.ga += ag; a.gf += ag; a.ga += hg
      if (hg > ag) { h.w++; a.l++; h.pts += 3 }
      else if (hg < ag) { a.w++; h.l++; a.pts += 3 }
      else { h.d++; a.d++; h.pts++; a.pts++ }
    }
    const sorted = Object.values(rows)
      .map((r) => ({ ...r, gd: r.gf - r.ga }))
      .sort(compareRows)
      .map((r, i) => ({ ...r, pos: i + 1 }))
    const complete = matches.length > 0 && matches.every((m) => played.includes(m))
    return { index, name: `Gruppe ${index + 1}`, rows: sorted, complete }
  })

  const thirds = groups.map((g) => g.rows[2]).filter(Boolean).sort(compareRows)
  const bestThirds = new Set(thirds.slice(0, cfg.nBestThirds).map((r) => r.team))

  for (const g of groups) {
    for (const r of g.rows) {
      r.status = r.pos <= 2 ? 'q' : r.pos === 3 && bestThirds.has(r.team) ? 'q3' : 'out'
    }
  }
  return { groups, bestThirds }
}

// Winner of a knockout match (penalties decide a draw), null if open/unknown
export function getWinner(m: StoredMatch): TeamId | null {
  if (!hasResult(m)) return null
  const hg = Number(m.fullTimeHome)
  const ag = Number(m.fullTimeAway)
  if (hg !== ag) return hg > ag ? m.teamHomeId : m.teamAwayId
  if (m.penaltyHome != null && m.penaltyAway != null && m.penaltyHome !== m.penaltyAway)
    return m.penaltyHome > m.penaltyAway ? m.teamHomeId : m.teamAwayId
  return null
}

const involves = (m: StoredMatch, teamId: TeamId) => m.teamHomeId === teamId || m.teamAwayId === teamId

// Knockout rounds in bracket order: each round lists its matches so that
// matches [2i, 2i+1] feed match i of the next round. The order is rebuilt
// backwards from the final via the teams that advanced; matches that cannot
// be linked (round not played yet) follow in kickoff order.
// Returns [{ id, name, matches: [{ match, winner }], thirdPlace? }]
export function computeKnockoutRounds(
  seasonMatches: StoredMatch[] | null | undefined,
  cfg: Pick<TournamentConfig, 'nGroupRounds'>,
  matchDays: MatchDay[] | null | undefined
): KnockoutRound[] {
  const ko = (seasonMatches || []).filter((m) => m.matchDayId > cfg.nGroupRounds)
  const roundIds = [...new Set(ko.map((m) => m.matchDayId))].sort((a, b) => a - b)
  if (!roundIds.length) return []

  const nameOf = (id: number) => (matchDays || []).find((d) => d.id === id)?.name || `Runde ${id}`
  const raw: Record<number, StoredMatch[]> = Object.fromEntries(roundIds.map((id) => [id, ko.filter((m) => m.matchDayId === id).sort(byDate)]))

  // Final round may also hold the third-place match: the final is the match
  // between two semi-final winners (or, without results, the later one).
  const lastId = roundIds[roundIds.length - 1]
  const prevId = roundIds[roundIds.length - 2]
  let thirdPlace: StoredMatch | null = null
  if (raw[lastId].length > 1) {
    const semiWinners = prevId ? raw[prevId].map(getWinner).filter((x) => x != null) : []
    const final =
      raw[lastId].find((m) => semiWinners.includes(m.teamHomeId) && semiWinners.includes(m.teamAwayId)) ||
      raw[lastId][raw[lastId].length - 1]
    thirdPlace = raw[lastId].find((m) => m !== final) || null
    raw[lastId] = [final]
  }

  const ordered: Record<number, StoredMatch[]> = { [lastId]: raw[lastId] }
  for (let i = roundIds.length - 2; i >= 0; i--) {
    const id = roundIds[i]
    const next = ordered[roundIds[i + 1]]
    const pool = [...raw[id]]
    const out: StoredMatch[] = []
    for (const nm of next) {
      for (const teamId of [nm.teamHomeId, nm.teamAwayId]) {
        const idx = pool.findIndex((m) => involves(m, teamId) && getWinner(m) === teamId)
        if (idx >= 0) out.push(pool.splice(idx, 1)[0])
      }
    }
    ordered[id] = [...out, ...pool.sort(byDate)]
  }

  return roundIds.map((id) => ({
    id,
    name: nameOf(id),
    matches: ordered[id].map((match) => ({ match, winner: getWinner(match) })),
    ...(id === lastId && thirdPlace ? { thirdPlace: { match: thirdPlace, winner: getWinner(thirdPlace) } } : {}),
  }))
}
