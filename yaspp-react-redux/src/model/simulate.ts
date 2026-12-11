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

export interface TableStanding {
  pts: number
  gf: number
  ga: number
}

// Points and goals of every team from the matches with a result
export function getCurrentStandings(seasonMatches: Match[], teamIds: TeamId[]): Record<string, TableStanding> {
  const st: Record<string, TableStanding> = Object.fromEntries(teamIds.map((id) => [String(id), { pts: 0, gf: 0, ga: 0 }]))
  for (const m of seasonMatches) {
    if (!hasResult(m)) continue
    const h = (st[String(m.teamHomeId)] ??= { pts: 0, gf: 0, ga: 0 })
    const a = (st[String(m.teamAwayId)] ??= { pts: 0, gf: 0, ga: 0 })
    const hg = goals(m.fullTimeHome)
    const ag = goals(m.fullTimeAway)
    h.gf += hg; h.ga += ag
    a.gf += ag; a.ga += hg
    if (hg > ag) h.pts += 3
    else if (hg < ag) a.pts += 3
    else {
      h.pts++
      a.pts++
    }
  }
  return st
}

export function getCurrentPoints(seasonMatches: Match[], teamIds: TeamId[]): Record<string, number> {
  const st = getCurrentStandings(seasonMatches, teamIds)
  return Object.fromEntries(Object.entries(st).map(([id, x]) => [id, x.pts]))
}

// The season as it was known before `matchDay`: results of matches that
// kicked off before the first match of that matchday are kept, all later
// ones are open again (including matches of earlier matchdays that were
// postponed past that date). Used to simulate from an earlier matchday.
export function seasonAsOf<M extends Match>(seasonMatches: M[], matchDay: number): M[] {
  const day = seasonMatches.filter((m) => m.matchDayId === matchDay)
  if (!day.length) return seasonMatches
  const cutoff = Math.min(...day.map(kickoff))
  return seasonMatches.map((m) =>
    hasResult(m) && (m.matchDayId >= matchDay || kickoff(m) >= cutoff)
      ? { ...m, isFinished: false, fullTimeHome: '-', fullTimeAway: '-' }
      : m
  )
}

// ── One match ──────────────────────────────────────────────────────────────

const MIN_LAMBDA = 0.05
// The strength update (γ) feeds goals back into λ: over a whole season a
// path could run away (λ → ∞). No real team expects more goals than this.
export const MAX_LAMBDA = 8

const lambdas = (p: Record<string, TeamStrength>, hid: string, aid: string, s: SimulationSettings): [number, number] => {
  const adv = venueFactor(s.venue, hid, aid)
  return [
    Math.min(MAX_LAMBDA, Math.max(MIN_LAMBDA, p[hid].attack * p[aid].defense * adv * s.leagueAvg)),
    Math.min(MAX_LAMBDA, Math.max(MIN_LAMBDA, (p[aid].attack * p[hid].defense * s.leagueAvg) / adv)),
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
  avgGoalDiff: number
}

// H: home win, D: draw, A: away win
export type Outcome = 'H' | 'D' | 'A'
export const OUTCOMES: Outcome[] = ['H', 'D', 'A']
export const outcomeOf = (hg: number, ag: number): Outcome => (hg > ag ? 'H' : hg < ag ? 'A' : 'D')

// An open match set to a result ("what if"): an exact score, or only the
// outcome (the score is then drawn from the model, given that outcome)
export type FixedResult = { home: number; away: number } | { outcome: Outcome }

export interface LeagueInput extends SimulationSettings {
  remainingMatches: Match[]
  // table so far; without goals (currentPoints only) the goal difference
  // counts from the simulated matches alone
  currentStandings?: Record<string, TableStanding>
  currentPoints?: Record<string, number>
  // open matches set to a result, by match id
  fixedResults?: Record<string, FixedResult>
  // match ids whose outcome is recorded per path (key matches, V3.2)
  trackMatches?: (string | number)[]
}

// Final positions of the paths in which a tracked match ended with an outcome
export interface TrackedOutcome {
  n: number
  positionCounts: Record<string, number[]>
}

export interface LeagueSimulation {
  teams: Record<string, LeagueTeamResult>
  tracked: Record<string, Record<Outcome, TrackedOutcome>>
}

// draws for a score with a given outcome; after that the outcome's plainest score
const MAX_OUTCOME_DRAWS = 200
const FALLBACK_SCORE: Record<Outcome, [number, number]> = { H: [1, 0], D: [1, 1], A: [0, 1] }

function fixedScore(
  p: Record<string, TeamStrength>, hid: string, aid: string, fixed: FixedResult, s: SimulationSettings, rng: Rng
): [number, number] {
  let score: [number, number]
  if ('outcome' in fixed) {
    const [lH, lA] = lambdas(p, hid, aid, s)
    score = FALLBACK_SCORE[fixed.outcome]
    for (let i = 0; i < MAX_OUTCOME_DRAWS; i++) {
      const sc = sampleScore(lH, lA, s.rho ?? DEFAULT_RHO, rng)
      if (outcomeOf(sc[0], sc[1]) === fixed.outcome) {
        score = sc
        break
      }
    }
  } else score = [fixed.home, fixed.away]
  // a set result counts like a played one, also for the strengths
  updateStrengths(p, hid, aid, score[0], score[1], s)
  return score
}

// Table order: points, goal difference, goals scored, then lots
// (the usual league rule; head-to-head is left out, zielbild-v3.md §7)
export function simulateLeagueDetailed(input: LeagueInput, rng: Rng = Math.random, onProgress?: Progress): LeagueSimulation {
  const { remainingMatches, currentStandings, currentPoints, fixedResults = {}, trackMatches = [], ...s } = input
  const teamIds = Object.keys(s.teamParams)
  const nTeams = teamIds.length
  const idx: Record<string, number> = Object.fromEntries(teamIds.map((id, i) => [id, i]))
  const { nPaths } = s

  const startPts = teamIds.map((id) => currentStandings?.[id]?.pts ?? currentPoints?.[id] ?? 0)
  const startGf = teamIds.map((id) => currentStandings?.[id]?.gf ?? 0)
  const startGa = teamIds.map((id) => currentStandings?.[id]?.ga ?? 0)

  const trackKeys = trackMatches.map(String)
  const trackIdx: Record<string, number> = Object.fromEntries(trackKeys.map((k, i) => [k, i]))
  const matches = remainingMatches
    .map((m) => {
      const hid = String(m.teamHomeId)
      const aid = String(m.teamAwayId)
      const key = String(m.id)
      return { hid, aid, hi: idx[hid], ai: idx[aid], fixed: fixedResults[key], track: trackIdx[key] ?? -1 }
    })
    .filter((m) => m.hi !== undefined && m.ai !== undefined)

  const posCounts = teamIds.map(() => new Array<number>(nTeams + 1).fill(0))
  const ptSum = new Array<number>(nTeams).fill(0)
  const gdSum = new Array<number>(nTeams).fill(0)
  const ptMin = new Array<number>(nTeams).fill(Infinity)
  const ptMax = new Array<number>(nTeams).fill(-Infinity)
  const tracked = trackKeys.map(() => ({
    H: { n: 0, pos: teamIds.map(() => new Array<number>(nTeams + 1).fill(0)) },
    D: { n: 0, pos: teamIds.map(() => new Array<number>(nTeams + 1).fill(0)) },
    A: { n: 0, pos: teamIds.map(() => new Array<number>(nTeams + 1).fill(0)) },
  }))
  const pathOutcome = new Array<Outcome>(trackKeys.length).fill('D')
  const pts = new Array<number>(nTeams)
  const gf = new Array<number>(nTeams)
  const ga = new Array<number>(nTeams)
  const tie = new Array<number>(nTeams)
  const order = teamIds.map((_, i) => i)
  const byTable = (a: number, b: number) =>
    pts[b] - pts[a] || gf[b] - ga[b] - (gf[a] - ga[a]) || gf[b] - gf[a] || tie[a] - tie[b]

  for (let path = 0; path < nPaths; path++) {
    for (let i = 0; i < nTeams; i++) {
      pts[i] = startPts[i]
      gf[i] = startGf[i]
      ga[i] = startGa[i]
    }
    const p = copyParams(teamIds, s.teamParams)

    for (const m of matches) {
      const [hg, ag] = m.fixed ? fixedScore(p, m.hid, m.aid, m.fixed, s, rng) : simulateMatch(p, m.hid, m.aid, s, rng)
      gf[m.hi] += hg; ga[m.hi] += ag
      gf[m.ai] += ag; ga[m.ai] += hg
      if (hg > ag) pts[m.hi] += 3
      else if (hg < ag) pts[m.ai] += 3
      else {
        pts[m.hi]++
        pts[m.ai]++
      }
      if (m.track >= 0) pathOutcome[m.track] = outcomeOf(hg, ag)
    }

    for (let i = 0; i < nTeams; i++) tie[i] = rng()
    order.sort(byTable)
    for (let pos = 0; pos < nTeams; pos++) {
      const i = order[pos]
      posCounts[i][pos + 1]++
      ptSum[i] += pts[i]
      gdSum[i] += gf[i] - ga[i]
      if (pts[i] < ptMin[i]) ptMin[i] = pts[i]
      if (pts[i] > ptMax[i]) ptMax[i] = pts[i]
    }
    for (let t = 0; t < trackKeys.length; t++) {
      const c = tracked[t][pathOutcome[t]]
      c.n++
      for (let pos = 0; pos < nTeams; pos++) c.pos[order[pos]][pos + 1]++
    }
    if ((path + 1) % PROGRESS_EVERY === 0) onProgress?.(path + 1, nPaths)
  }

  const round1 = (x: number) => Math.round(x * 10) / 10
  const teams: Record<string, LeagueTeamResult> = {}
  teamIds.forEach((id, i) => {
    teams[id] = {
      positionCounts: posCounts[i],
      avgPoints: round1(ptSum[i] / nPaths),
      minPoints: ptMin[i],
      maxPoints: ptMax[i],
      avgGoalDiff: round1(gdSum[i] / nPaths),
    }
  })
  const byId = (pos: number[][]) => Object.fromEntries(teamIds.map((id, i) => [id, pos[i]]))
  const trackedOut: LeagueSimulation['tracked'] = {}
  trackKeys.forEach((k, t) => {
    trackedOut[k] = {
      H: { n: tracked[t].H.n, positionCounts: byId(tracked[t].H.pos) },
      D: { n: tracked[t].D.n, positionCounts: byId(tracked[t].D.pos) },
      A: { n: tracked[t].A.n, positionCounts: byId(tracked[t].A.pos) },
    }
  })
  return { teams, tracked: trackedOut }
}

export function simulateLeague(input: LeagueInput, rng: Rng = Math.random, onProgress?: Progress): Record<string, LeagueTeamResult> {
  return simulateLeagueDetailed(input, rng, onProgress).teams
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
  // simulate from this matchday on, with what was known then (seasonAsOf)
  fromMatchDay?: number
  // "what if": open matches set to a result
  fixedResults?: Record<string, FixedResult>
}

// Worker input for simulating the rest of a league season with the dyn
// defaults, or null when the season is over (or has no matches).
export function leagueOutlookInput(allSeasonMatches: Match[], opts: OutlookOptions = {}) {
  const seasonMatches = opts.fromMatchDay ? seasonAsOf(allSeasonMatches, opts.fromMatchDay) : allSeasonMatches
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
    currentStandings: getCurrentStandings(seasonMatches, teamIds),
    fixedResults: opts.fixedResults,
  } satisfies LeagueInput & { isTournament: false }
}

// Share of the paths in which a team finished on a rank in from…to
export const rankShare = (r: LeagueTeamResult | undefined, from: number, to: number, nPaths: number): number => {
  if (!r || !nPaths) return 0
  let n = 0
  for (let p = from; p <= to; p++) n += r.positionCounts[p] || 0
  return n / nPaths
}
