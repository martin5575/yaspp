// Monte Carlo simulation of the rest of a league season or a tournament.
// Scores are drawn from the same Dixon-Coles distribution as the match
// predictions; team strengths come from simulationStrengths (strength.ts).
// After every simulated match both teams' strengths move towards the result
// (EMA with rate γ), so hot and cold streaks carry through a path.
import type { Match, Preset, TeamId } from './types.ts'
import { goals, hasResult, kickoff } from './types.ts'
import { DEFAULT_RHO, sampleScore, samplePoisson, type Rng } from './probs.ts'
import { venueFactor, simulationStrengths, type TeamStrength, type Venue } from './strength.ts'
import type { TournamentConfig } from './tournament.ts'

export interface SimulationSettings {
  teamParams: Record<string, TeamStrength>
  leagueAvg: number
  venue: Venue
  gamma: number
  rho?: number
  nPaths: number
}

export type Progress = (completed: number, total: number) => void

const PROGRESS_EVERY = 200

// ── Season helpers ─────────────────────────────────────────────────────────

// IDs of all teams that appear in the given season matches
export function getSeasonTeamIds(seasonMatches: Match[]): string[] {
  const ids = new Set<string>()
  for (const m of seasonMatches) {
    if (m.teamHomeId != null) ids.add(String(m.teamHomeId))
    if (m.teamAwayId != null) ids.add(String(m.teamAwayId))
  }
  return [...ids]
}

export function getRemainingMatches(seasonMatches: Match[]): Match[] {
  return seasonMatches.filter((m) => !hasResult(m)).sort((a, b) => kickoff(a) - kickoff(b))
}

export function getCurrentPoints(seasonMatches: Match[], teamIds: TeamId[]): Record<string, number> {
  const pts: Record<string, number> = Object.fromEntries(teamIds.map((id) => [String(id), 0]))
  for (const m of seasonMatches) {
    if (!hasResult(m)) continue
    const h = String(m.teamHomeId)
    const a = String(m.teamAwayId)
    const hg = goals(m.fullTimeHome)
    const ag = goals(m.fullTimeAway)
    if (hg > ag) pts[h] = (pts[h] || 0) + 3
    else if (hg < ag) pts[a] = (pts[a] || 0) + 3
    else {
      pts[h] = (pts[h] || 0) + 1
      pts[a] = (pts[a] || 0) + 1
    }
  }
  return pts
}

// ── One match ──────────────────────────────────────────────────────────────

const MIN_LAMBDA = 0.05

const lambdas = (p: Record<string, TeamStrength>, hid: string, aid: string, s: SimulationSettings): [number, number] => {
  const adv = venueFactor(s.venue, hid, aid)
  return [
    Math.max(MIN_LAMBDA, p[hid].attack * p[aid].defense * adv * s.leagueAvg),
    Math.max(MIN_LAMBDA, (p[aid].attack * p[hid].defense * s.leagueAvg) / adv),
  ]
}

// Strengths move towards the observed result
const updateStrengths = (p: Record<string, TeamStrength>, hid: string, aid: string, hg: number, ag: number, s: SimulationSettings) => {
  const g = s.gamma
  const nH = hg / s.leagueAvg
  const nA = ag / s.leagueAvg
  const ph = p[hid]
  const pa = p[aid]
  p[hid] = { attack: (1 - g) * ph.attack + g * nH, defense: (1 - g) * ph.defense + g * nA }
  p[aid] = { attack: (1 - g) * pa.attack + g * nA, defense: (1 - g) * pa.defense + g * nH }
}

export function simulateMatch(p: Record<string, TeamStrength>, hid: string, aid: string, s: SimulationSettings, rng: Rng): [number, number] {
  const [lH, lA] = lambdas(p, hid, aid, s)
  const [hg, ag] = sampleScore(lH, lA, s.rho ?? DEFAULT_RHO, rng)
  updateStrengths(p, hid, aid, hg, ag, s)
  return [hg, ag]
}

// Knockout: 90 minutes, extra time (≈ ⅓ of the 90-minute rate), then a
// 50/50 penalty shoot-out
function simulateKnockoutMatch(p: Record<string, TeamStrength>, hid: string, aid: string, s: SimulationSettings, rng: Rng) {
  const [lH, lA] = lambdas(p, hid, aid, s)
  let [hg, ag] = sampleScore(lH, lA, s.rho ?? DEFAULT_RHO, rng)
  if (hg === ag) {
    hg += samplePoisson(lH / 3, rng)
    ag += samplePoisson(lA / 3, rng)
  }
  const winnerId = hg > ag ? hid : hg < ag ? aid : rng() < 0.5 ? hid : aid
  updateStrengths(p, hid, aid, hg, ag, s)
  return { winnerId, loserId: winnerId === hid ? aid : hid }
}

const copyParams = (teamIds: string[], teamParams: Record<string, TeamStrength>) => {
  const p: Record<string, TeamStrength> = {}
  for (const id of teamIds) p[id] = { ...(teamParams[id] || { attack: 1, defense: 1 }) }
  return p
}

// ── League ─────────────────────────────────────────────────────────────────

export interface LeagueTeamResult {
  positionCounts: number[] // index 1…n: how often the team finished there
  avgPoints: number
  minPoints: number
  maxPoints: number
}

export function simulateLeague(
  { remainingMatches, currentPoints, ...s }: SimulationSettings & { remainingMatches: Match[]; currentPoints: Record<string, number> },
  rng: Rng = Math.random,
  onProgress?: Progress
): Record<string, LeagueTeamResult> {
  const teamIds = Object.keys(s.teamParams)
  const nTeams = teamIds.length
  const { nPaths } = s
  const finalPoints: Record<string, number[]> = {}
  for (const id of teamIds) finalPoints[id] = new Array(nPaths)

  for (let path = 0; path < nPaths; path++) {
    const pts: Record<string, number> = {}
    for (const id of teamIds) pts[id] = currentPoints[id] || 0
    const p = copyParams(teamIds, s.teamParams)

    for (const m of remainingMatches) {
      const hid = String(m.teamHomeId)
      const aid = String(m.teamAwayId)
      if (!p[hid] || !p[aid]) continue
      const [hg, ag] = simulateMatch(p, hid, aid, s, rng)
      if (hg > ag) pts[hid] += 3
      else if (hg < ag) pts[aid] += 3
      else {
        pts[hid]++
        pts[aid]++
      }
    }

    for (const id of teamIds) finalPoints[id][path] = pts[id]
    if ((path + 1) % PROGRESS_EVERY === 0) onProgress?.(path + 1, nPaths)
  }

  const posCounts: Record<string, number[]> = {}
  const ptStats: Record<string, { min: number; max: number; sum: number }> = {}
  for (const id of teamIds) {
    posCounts[id] = new Array(nTeams + 1).fill(0)
    ptStats[id] = { min: Infinity, max: -Infinity, sum: 0 }
  }
  const buf = teamIds.map((id) => ({ id, pts: 0, tie: 0 }))
  for (let path = 0; path < nPaths; path++) {
    // buf is re-sorted every path, so look up each entry by its own id
    for (const b of buf) {
      b.pts = finalPoints[b.id][path]
      b.tie = rng()
    }
    // equal points: random order (goal difference is not simulated per path)
    buf.sort((a, b) => b.pts - a.pts || a.tie - b.tie)
    for (let pos = 0; pos < nTeams; pos++) {
      const { id, pts } = buf[pos]
      posCounts[id][pos + 1]++
      ptStats[id].sum += pts
      if (pts < ptStats[id].min) ptStats[id].min = pts
      if (pts > ptStats[id].max) ptStats[id].max = pts
    }
  }

  const results: Record<string, LeagueTeamResult> = {}
  for (const id of teamIds) {
    results[id] = {
      positionCounts: posCounts[id],
      avgPoints: Math.round((ptStats[id].sum / nPaths) * 10) / 10,
      minPoints: ptStats[id].min,
      maxPoints: ptStats[id].max,
    }
  }
  return results
}

// ── Tournament ─────────────────────────────────────────────────────────────

interface Standing {
  id: string
  pts: number
  gf: number
  ga: number
  gd: number
}

const rankBy = (rng: Rng) => (a: Standing, b: Standing) => b.pts - a.pts || b.gd - a.gd || b.gf - a.gf || rng() - 0.5

function groupStanding(teamIds: string[], groupMatches: Match[], simResults: Record<string, [number, number]>, rng: Rng): Standing[] {
  const s: Record<string, Standing> = {}
  for (const id of teamIds) s[id] = { id, pts: 0, gf: 0, ga: 0, gd: 0 }
  for (const m of groupMatches) {
    const hid = String(m.teamHomeId)
    const aid = String(m.teamAwayId)
    let hg: number
    let ag: number
    if (hasResult(m)) {
      hg = goals(m.fullTimeHome)
      ag = goals(m.fullTimeAway)
    } else if (String(m.id) in simResults) {
      ;[hg, ag] = simResults[String(m.id)]
    } else continue
    if (!s[hid] || !s[aid]) continue
    s[hid].gf += hg; s[hid].ga += ag; s[hid].gd += hg - ag
    s[aid].gf += ag; s[aid].ga += hg; s[aid].gd += ag - hg
    if (hg > ag) s[hid].pts += 3
    else if (hg < ag) s[aid].pts += 3
    else {
      s[hid].pts++
      s[aid].pts++
    }
  }
  // random tiebreak on equal records
  return Object.values(s).sort(rankBy(rng))
}

export interface KnockoutFixture {
  home: string
  away: string
  winner: string | null
}

export interface TournamentTeamResult {
  groupPos: number[] // how often 1st, 2nd, … in the group
  rounds: Record<string, number> // groupExit, <round> = out in that round, Champion
}

// groupsWithMatches: groups in display order with their group-stage matches
// knockout: knockout rounds whose fixtures are already known (bracket order)
export function simulateTournament(
  {
    groupsWithMatches,
    knockout = [],
    cfg,
    ...s
  }: SimulationSettings & {
    groupsWithMatches: { teamIds: string[]; matches: Match[] }[]
    knockout?: KnockoutFixture[][]
    cfg: Pick<TournamentConfig, 'teamsPerGroup' | 'nQualifiedPerGroup' | 'nBestThirds' | 'knockoutRounds'>
  },
  rng: Rng = Math.random,
  onProgress?: Progress
): Record<string, TournamentTeamResult> {
  const allTeamIds = groupsWithMatches.flatMap((g) => g.teamIds)
  const { nPaths } = s
  const rank = rankBy(rng)
  const nQ = cfg.nQualifiedPerGroup

  const groupPos: Record<string, number[]> = {}
  const rounds: Record<string, Record<string, number>> = {}
  for (const id of allTeamIds) {
    groupPos[id] = new Array(cfg.teamsPerGroup).fill(0)
    rounds[id] = { groupExit: 0, ...Object.fromEntries(cfg.knockoutRounds.map((r) => [r, 0])), Champion: 0 }
  }

  for (let path = 0; path < nPaths; path++) {
    const p = copyParams(allTeamIds, s.teamParams)

    // 1. remaining group matches
    const simResults: Record<string, [number, number]> = {}
    for (const group of groupsWithMatches) {
      for (const m of group.matches) {
        if (hasResult(m)) continue
        const hid = String(m.teamHomeId)
        const aid = String(m.teamAwayId)
        if (!p[hid] || !p[aid]) continue
        simResults[String(m.id)] = simulateMatch(p, hid, aid, s, rng)
      }
    }

    // 2. standings and group positions
    const standings = groupsWithMatches.map((g) => groupStanding(g.teamIds, g.matches, simResults, rng))
    for (const st of standings) {
      for (let pos = 0; pos < Math.min(st.length, cfg.teamsPerGroup); pos++) groupPos[st[pos].id][pos]++
    }

    // 3. qualifiers: top nQ of each group + best of the next place
    const bestThirds = standings
      .map((st) => st[nQ])
      .filter(Boolean)
      .sort(rank)
      .slice(0, cfg.nBestThirds)
    const advancing = new Set(bestThirds.map((t) => t.id))
    for (const st of standings) for (let pos = 0; pos < nQ && pos < st.length; pos++) advancing.add(st[pos].id)
    for (const st of standings) for (const t of st) if (!advancing.has(t.id)) rounds[t.id].groupExit++

    // 4. seeding: group winners (ranked), runners-up (ranked), …, best thirds
    const qualified: string[] = []
    for (let pos = 0; pos < nQ; pos++) {
      qualified.push(...standings.map((st) => st[pos]).filter(Boolean).sort(rank).map((t) => t.id))
    }
    qualified.push(...bestThirds.map((t) => t.id))

    // 5. knockout. Once the first knockout round's fixtures are known, the
    // real pairings (and real winners where played) are used and later rounds
    // pair neighbours (bracket order). Before that: protection bracket, seed
    // i vs seed n−1−i, so seeds 1 and 2 can only meet in the final.
    const useReal = knockout.length > 0 && knockout[0].length * 2 === qualified.length
    let current = qualified
    for (let r = 0; r < cfg.knockoutRounds.length && current.length > 1; r++) {
      const roundName = cfg.knockoutRounds[r]
      const n = current.length
      let pairs: [string, string, string | null][]
      if (useReal && knockout[r]) pairs = knockout[r].map((m) => [m.home, m.away, m.winner])
      else {
        pairs = []
        for (let i = 0; i < n / 2; i++) {
          pairs.push(useReal ? [current[2 * i], current[2 * i + 1], null] : [current[i], current[n - 1 - i], null])
        }
      }
      const next: string[] = []
      for (const [hid, aid, realWinner] of pairs) {
        if (realWinner) {
          rounds[realWinner === hid ? aid : hid][roundName]++
          next.push(realWinner)
        } else if (!p[hid] || !p[aid]) {
          next.push(p[hid] ? hid : aid) // bye
        } else {
          const { winnerId, loserId } = simulateKnockoutMatch(p, hid, aid, s, rng)
          rounds[loserId][roundName]++
          next.push(winnerId)
        }
      }
      current = next
    }
    if (current.length === 1) rounds[current[0]].Champion++

    if ((path + 1) % PROGRESS_EVERY === 0) onProgress?.(path + 1, nPaths)
  }

  const results: Record<string, TournamentTeamResult> = {}
  for (const id of allTeamIds) results[id] = { groupPos: groupPos[id], rounds: rounds[id] }
  return results
}

// ── Season outlook for the league table ───────────────────────────────────

// Strength update after each simulated match (see SimulationView "γ")
export const DEFAULT_GAMMA = 0.08

export interface OutlookOptions {
  preset?: Preset | null
  alpha?: number
  recentN?: number
  shrink?: number
  presetShrink?: number
  teams?: Record<string, { shortName?: string }>
  nPaths?: number
}

// Worker input for simulating the rest of a league season with the dyn
// defaults, or null when the season is over (or has no matches).
export function leagueOutlookInput(seasonMatches: Match[], opts: OutlookOptions = {}) {
  const teamIds = getSeasonTeamIds(seasonMatches)
  const remainingMatches = getRemainingMatches(seasonMatches)
  if (!teamIds.length || !remainingMatches.length) return null
  const { teamParams, leagueAvg, venue } = simulationStrengths(seasonMatches, teamIds, {
    preset: opts.preset,
    alpha: opts.alpha,
    recentN: opts.recentN,
    shrink: opts.shrink,
    presetShrink: opts.presetShrink,
    teams: opts.teams,
  })
  return {
    isTournament: false as const,
    teamParams,
    leagueAvg,
    venue,
    gamma: DEFAULT_GAMMA,
    nPaths: opts.nPaths ?? 5000,
    remainingMatches,
    currentPoints: getCurrentPoints(seasonMatches, teamIds),
  }
}

// Share of the paths in which a team finished on a rank in from…to
export const rankShare = (r: LeagueTeamResult | undefined, from: number, to: number, nPaths: number): number => {
  if (!r || !nPaths) return 0
  let n = 0
  for (let p = from; p <= to; p++) n += r.positionCounts[p] || 0
  return n / nPaths
}
