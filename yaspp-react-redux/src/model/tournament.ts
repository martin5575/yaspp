// Tournament formats (group stage + knockout). A new tournament only needs an
// entry in TOURNAMENTS (or a league id matching one of the prefixes).
import type { Match } from './types.ts'
import { kickoff } from './types.ts'

export interface TournamentConfig {
  nGroups: number
  teamsPerGroup: number
  // matchdays 1…nGroupRounds are the group stage
  nGroupRounds: number
  // direct qualifiers per group (1st, 2nd, …)
  nQualifiedPerGroup: number
  // best third-placed teams that also advance
  nBestThirds: number
  // knockout rounds from the first to the final, e.g. ['R32', 'R16', 'QF', 'SF', 'Final']
  knockoutRounds: string[]
  // name fragments of the host nations (OpenLigaDB has no host flag)
  hostTerms: string[]
}

type Format = Omit<TournamentConfig, 'knockoutRounds' | 'hostTerms'>

const FORMATS: Record<string, Format> = {
  // World Cup since 2026: 12 groups of 4, top 2 + 8 best thirds → 32
  wc48: { nGroups: 12, teamsPerGroup: 4, nGroupRounds: 3, nQualifiedPerGroup: 2, nBestThirds: 8 },
  // World Cup 1998–2022: 8 groups of 4, top 2 → 16
  wc32: { nGroups: 8, teamsPerGroup: 4, nGroupRounds: 3, nQualifiedPerGroup: 2, nBestThirds: 0 },
  // EURO since 2016: 6 groups of 4, top 2 + 4 best thirds → 16
  euro24: { nGroups: 6, teamsPerGroup: 4, nGroupRounds: 3, nQualifiedPerGroup: 2, nBestThirds: 4 },
}

const TOURNAMENTS: Record<string, { format: string; hostTerms?: string[] }> = {
  wm26: { format: 'wc48', hostTerms: ['usa', 'united states', 'vereinigte staaten', 'kanada', 'canada', 'mexiko', 'mexico'] },
  fifa18: { format: 'wc32', hostTerms: ['russland', 'russia'] },
  em24: { format: 'euro24', hostTerms: ['deutschland', 'germany'] },
}

// Fallback for tournaments without an entry, by league id prefix
const PREFIX_FORMATS: [RegExp, string][] = [
  [/^(wm|wc)/i, 'wc48'],
  [/^(em|euro)/i, 'euro24'],
]

// Leagues that are knockout/group tournaments rather than home-and-away leagues
export function isTournamentLeague(leagueId: string | null | undefined): boolean {
  return /^(wm|wc|em|euro|copa|ucl|uel|fifa)/i.test(leagueId || '')
}

const ROUND_NAMES = ['Final', 'SF', 'QF', 'R16', 'R32', 'R64']

// Round names for a knockout stage with `nTeams` teams (a power of two)
export function knockoutRoundNames(nTeams: number): string[] {
  const n = Math.round(Math.log2(Math.max(2, nTeams)))
  return ROUND_NAMES.slice(0, n).reverse()
}

export function getTournamentConfig(leagueId: string | null | undefined): TournamentConfig | null {
  const id = (leagueId || '').toLowerCase()
  const entry = TOURNAMENTS[id]
  const formatId = entry?.format ?? PREFIX_FORMATS.find(([re]) => re.test(id))?.[1]
  if (!formatId) return null
  const f = FORMATS[formatId]
  const nKnockout = f.nGroups * f.nQualifiedPerGroup + f.nBestThirds
  return { ...f, knockoutRounds: knockoutRoundNames(nKnockout), hostTerms: entry?.hostTerms ?? [] }
}

// Host nations among `teamIds`, matched by team name
export function detectHostNations(
  teams: Record<string, { name?: string; shortName?: string }>,
  teamIds: string[],
  leagueId: string
): string[] {
  const terms = getTournamentConfig(leagueId)?.hostTerms ?? []
  if (!terms.length) return []
  return teamIds.filter((id) => {
    const t = teams[id] || {}
    const haystack = `${t.name || ''} ${t.shortName || ''}`.toLowerCase()
    return terms.some((term) => haystack.includes(term))
  })
}

// Derive which teams belong to each group using Union-Find on group-stage matches
export function deriveGroups(groupStageMatches: Match[]): string[][] {
  const parent: Record<string, string> = {}
  const find = (x: string): string => {
    if (!parent[x]) parent[x] = x
    if (parent[x] !== x) parent[x] = find(parent[x])
    return parent[x]
  }
  const union = (a: string, b: string) => {
    const pa = find(a)
    const pb = find(b)
    if (pa !== pb) parent[pa] = pb
  }
  for (const m of groupStageMatches) {
    if (m.teamHomeId && m.teamAwayId) union(String(m.teamHomeId), String(m.teamAwayId))
  }
  const buckets: Record<string, Set<string>> = {}
  for (const m of groupStageMatches) {
    const hid = String(m.teamHomeId)
    const root = find(hid)
    if (!buckets[root]) buckets[root] = new Set()
    buckets[root].add(hid)
    buckets[root].add(String(m.teamAwayId))
  }
  return Object.values(buckets)
    .map((s) => [...s].sort()) // stable alphabetic sort of IDs within each group
    .filter((g) => g.length >= 2)
    .sort((a, b) => a[0].localeCompare(b[0])) // stable group order
}

// Orders groups by their first kickoff (OpenLigaDB has no group letters, so
// the app numbers groups "Gruppe 1 …" in this order everywhere).
export function orderGroupsByKickoff(groups: string[][], groupStageMatches: Match[]): string[][] {
  const first = (ids: string[]) =>
    Math.min(...groupStageMatches.filter((m) => ids.includes(String(m.teamHomeId))).map(kickoff))
  return [...groups].sort((a, b) => first(a) - first(b))
}
