// Team strengths: season data + preset prior + recent form + home advantage.
// Used by the match predictions (predict.ts) and by the simulator
// (simulationStrengths → simulate.ts), so both rate teams the same way.
import { adjustedRatings } from './ratings.ts'
import type { Match, Preset, PresetEntry, TeamId } from './types.ts'
import { goals, hasResult, kickoff, sameTeam } from './types.ts'
import { aggregateSeasonInfo, type TeamSeasonInfo } from './seasonStats.ts'
import { isTournamentLeague } from './tournament.ts'

// ── Presets ────────────────────────────────────────────────────────────────

// Preset entry of a team. Leagues key teams by numeric team id, tournaments
// by FIFA code (via teamIdMap, codeMap or the short name). Unknown teams fall
// back to the promoted-team template.
export const getPresetEntry = (
  preset: Preset | null | undefined,
  teamId: TeamId | null | undefined,
  team?: { shortName?: string } | null
): PresetEntry | null => {
  if (!preset?.teams || teamId == null) return null
  const code = presetKey(preset, teamId, team)
  return preset.teams[code] ?? preset.teams[String(teamId)] ?? preset.promotedTeamTemplate ?? null
}

// Key of a team in preset.teams / preset.hosts
export const presetKey = (preset: Preset | null | undefined, teamId: TeamId, team?: { shortName?: string } | null): string =>
  preset?.teamIdMap?.[String(teamId)] ||
  (team?.shortName ? preset?.codeMap?.[team.shortName] || team.shortName : undefined) ||
  String(teamId)

// A preset belongs to exactly one league season. Backtests over other seasons
// (e.g. the multi-season agent view) must not use it.
export const presetFitsSeason = (preset: Preset | null | undefined, league: string, year: number): boolean =>
  !!preset &&
  (preset.league == null || preset.league === league) &&
  (preset.targetYear == null || preset.targetYear === year)

const isTournament = (preset: Preset | null | undefined, matchs?: Match[]): boolean =>
  !!preset?.isTournament ||
  isTournamentLeague(preset?.league) ||
  (matchs || []).some((m) => isTournamentLeague(m.league))

// ── Home advantage ─────────────────────────────────────────────────────────
// Convention (same as research/bl1/calibrate.py):
//   λ_home = neutral rate × HA,   λ_away = neutral rate / HA
//   HA = sqrt(avg home goals / avg away goals)
export const DEFAULT_HOME_ADVANTAGE = 1.1
export const DEFAULT_HOST_ADVANTAGE = 1.08
// Weight (in matches) of the default when estimating HA from the season itself
const HOME_ADVANTAGE_PRIOR_MATCHES = 60

export const estimateHomeAdvantage = (matchs: Match[] | null | undefined): number => {
  const played = (matchs || []).filter((m) => m.fullTimeHome != null && m.fullTimeAway != null)
  const k = HOME_ADVANTAGE_PRIOR_MATCHES
  const n = played.length
  if (n === 0) return DEFAULT_HOME_ADVANTAGE
  let home = 0
  let away = 0
  for (const m of played) {
    home += goals(m.fullTimeHome)
    away += goals(m.fullTimeAway)
  }
  const avg = (home + away) / (2 * n)
  // shrink both rates towards a split that reproduces the default HA
  const d = DEFAULT_HOME_ADVANTAGE
  const homeRate = (home + k * avg * d) / (n + k)
  const awayRate = (away + (k * avg) / d) / (n + k)
  return awayRate > 0 ? Math.sqrt(homeRate / awayRate) : DEFAULT_HOME_ADVANTAGE
}

// Where a match is played. League: every home team has the home advantage.
// Tournament: neutral ground, except for host nations.
export interface Venue {
  isTournament: boolean
  homeAdvantage: number
  hostAdvantage: number
  hostIds: string[]
}

// Multiplier for the home team's expected goals (away team gets 1/x)
export const venueFactor = (venue: Venue, teamHomeId: TeamId, teamAwayId: TeamId): number => {
  if (!venue.isTournament) return venue.homeAdvantage
  if (venue.hostIds.includes(String(teamHomeId))) return venue.hostAdvantage
  if (venue.hostIds.includes(String(teamAwayId))) return 1 / venue.hostAdvantage
  return 1
}

export const getVenue = (preset: Preset | null | undefined, previousMatchs: Match[] | undefined): Venue => ({
  isTournament: isTournament(preset, previousMatchs),
  homeAdvantage: preset?.homeAdvantage ?? estimateHomeAdvantage(previousMatchs),
  hostAdvantage: preset?.hostAdvantage ?? DEFAULT_HOST_ADVANTAGE,
  hostIds: preset?.hosts || [],
})

export const getHomeFactor = (
  preset: Preset | null | undefined,
  previousMatchs: Match[] | undefined,
  teamHomeId: TeamId,
  teamAwayId: TeamId
): number => venueFactor(getVenue(preset, previousMatchs), presetKey(preset, teamHomeId), presetKey(preset, teamAwayId))

// ── Preset prior ───────────────────────────────────────────────────────────
// The preset (previous season's ratings) is added as `priorWeight` pseudo
// matches to the observed season stats. At matchday 1 the prediction comes
// entirely from the preset; with n played games its weight is k / (n + k).
// k = 10 from a backtest over BL1+BL2 2016–2025 (k = 3/6/10/15/20): best
// Kicktipp points for dyn, log-loss gains flatten out beyond 10.
export const DEFAULT_PRIOR_WEIGHT = 10
// Exponent on the preset ratings: last season's strengths regressed towards
// the league average (1 = taken as they are). V2.8: 0.8 with time decay
// (plan.md §19).
export const DEFAULT_PRESET_SHRINK = 0.8

export const applyPrior = (
  info: TeamSeasonInfo | undefined,
  teamId: TeamId,
  preset: Preset | null | undefined,
  priorWeight = DEFAULT_PRIOR_WEIGHT,
  team?: { shortName?: string } | null,
  presetShrink = 1
): TeamSeasonInfo | undefined => {
  const entry = getPresetEntry(preset, info?.team ?? teamId, team)
  const L = preset?.leagueAvg
  const k = priorWeight
  if (!entry || !L || !(k > 0)) return info
  const ha = isTournament(preset) ? 1 : (preset!.homeAdvantage ?? DEFAULT_HOME_ADVANTAGE)
  const a = entry.attack ** presetShrink
  const d = entry.defense ** presetShrink
  const kh = k / 2

  const base: TeamSeasonInfo = {
    team: teamId, hgf: 0, hga: 0, hm: 0, agf: 0, aga: 0, am: 0,
    tgf: 0, tga: 0, tm: 0, tp: 0, hp: 0, ap: 0, tgd: 0, hgd: 0, agd: 0,
    ...(info || {}),
  }
  const blend = (obs: number | undefined, n: number, prior: number, w: number): number =>
    obs != null && n > 0 ? (n * obs + w * prior) / (n + w) : prior

  return {
    ...base,
    tm: base.tm + k,
    tgf: base.tgf + k * a * L,
    tga: base.tga + k * d * L,
    hm: base.hm + kh,
    hgf: base.hgf + kh * a * L * ha,
    hga: base.hga + (kh * d * L) / ha,
    am: base.am + kh,
    agf: base.agf + (kh * a * L) / ha,
    aga: base.aga + kh * d * L * ha,
    tdf: blend(base.tdf, base.tm, d, k),
    hdf: blend(base.hdf, base.hm, d, kh),
    adf: blend(base.adf, base.am, d, kh),
    hasPrior: true,
  }
}

// ── Dynamic rating (model "dyn") ───────────────────────────────────────────

// Extra weight of the last N games. V2.8: 0 – the time decay (halfLife)
// already makes recent games count more (plan.md §19)
export const DEFAULT_ALPHA = 0
// opponent-adjusted ratings (ratings.ts) instead of plain season averages
export const DEFAULT_ADJUSTED = true
// half-life of a game's weight in days, 0 = no time decay (ratings.ts).
// V2.8: 120 days, chosen on 2016–2020 (plan.md §19)
export const DEFAULT_HALF_LIFE = 120
export const DEFAULT_RECENT_N = 6
// Exponent on the ratings relative to the league average (1 = as measured).
// Measured ratings spread wider than the true strengths (noise), so values
// below 1 pull the expected goals towards the average. Backtest BL1+BL2
// 2016–2025 (scripts/tune.ts, plan.md §16): 0.7 is best for log-loss and
// calibration, but Kicktipp points drop slightly; 0.9 keeps the points
// (1.261) and still cuts log-loss from 1.0442 to 1.0381.
export const DEFAULT_SHRINK = 0.9

export interface DynOptions {
  alpha?: number
  recentN?: number
}

// Neutral-venue strength of one team:
//   attack  = goals per game: (1 − α) · season average (incl. prior) + α · last N games
//   defense = goals conceded relative to the league (incl. prior), null if unknown
// Returns undefined when nothing is known about the team (no game, no preset).
export const dynRating = (
  info: TeamSeasonInfo | undefined,
  teamId: TeamId,
  previousMatchs: Match[],
  { alpha = DEFAULT_ALPHA, recentN = DEFAULT_RECENT_N }: DynOptions = {}
): { attack: number; defense: number | null } | undefined => {
  if (!info || !(info.tm > 0)) return undefined
  const longTerm = info.tgf / info.tm
  const id = info.team ?? teamId
  const recent = previousMatchs
    .filter((m) => sameTeam(m.teamHomeId, id) || sameTeam(m.teamAwayId, id))
    .slice()
    .sort((a, b) => kickoff(a) - kickoff(b))
    .slice(-recentN)
  const form = recent.length
    ? recent.reduce((s, m) => s + goals(sameTeam(m.teamHomeId, id) ? m.fullTimeHome : m.fullTimeAway), 0) / recent.length
    : longTerm
  return { attack: (1 - alpha) * longTerm + alpha * form, defense: info.tdf || null }
}

// Expected goals of a match from the two dyn ratings:
//   λ_home = L · (attack_home / L)^s · defense_away^s · venue
//   λ_away = L · (attack_away / L)^s · defense_home^s / venue
// L = league average goals per team and game, s = shrink. With s = 1 this is
// attack · defense · venue.
export const dynLambda = (
  home: { attack: number; defense: number | null },
  away: { attack: number; defense: number | null },
  leagueAvg: number,
  homeFactor: number,
  { useDefenseFactor = true, shrink = DEFAULT_SHRINK }: { useDefenseFactor?: boolean; shrink?: number } = {}
): { home: number; away: number } => {
  const rel = (attack: number, defense: number | null) =>
    shrink === 1
      ? attack * (useDefenseFactor && defense ? defense : 1)
      : leagueAvg * (attack / leagueAvg) ** shrink * (useDefenseFactor && defense ? defense : 1) ** shrink
  return { home: rel(home.attack, away.defense) * homeFactor, away: rel(away.attack, home.defense) / homeFactor }
}

// ── Strengths for the simulator ────────────────────────────────────────────

export interface TeamStrength {
  // λ = attack(home) · defense(away) · leagueAvg · venue factor
  attack: number
  defense: number
}

export interface SimulationStrengths {
  teamParams: Record<string, TeamStrength>
  leagueAvg: number
  venue: Venue
}

export const getLeagueAvg = (played: Match[], fallback = 1.3): number => {
  if (!played.length) return fallback
  const total = played.reduce((s, m) => s + goals(m.fullTimeHome) + goals(m.fullTimeAway), 0)
  return total / (2 * played.length)
}

// The dyn rating of every team, expressed relative to the league average so
// the simulator can update it match by match. For a single match this gives
// exactly the expected goals of calcStats(…, Dynamic, …).
export const simulationStrengths = (
  seasonMatches: Match[],
  teamIds: TeamId[],
  {
    preset = null,
    priorWeight,
    alpha,
    recentN,
    useDefenseFactor = true,
    shrink = DEFAULT_SHRINK,
    presetShrink = DEFAULT_PRESET_SHRINK,
    adjusted = DEFAULT_ADJUSTED,
    halfLife = DEFAULT_HALF_LIFE,
    teams = {},
  }: DynOptions & {
    adjusted?: boolean
    halfLife?: number
    preset?: Preset | null
    priorWeight?: number
    useDefenseFactor?: boolean
    shrink?: number
    presetShrink?: number
    teams?: Record<string, { shortName?: string }>
  } = {}
): SimulationStrengths => {
  const played = seasonMatches.filter(hasResult)
  const leagueAvg = getLeagueAvg(played, preset?.leagueAvg ?? 1.3)
  const k = priorWeight ?? preset?.priorWeight ?? DEFAULT_PRIOR_WEIGHT
  const seasonInfo = aggregateSeasonInfo(played)
  const teamParams: Record<string, TeamStrength> = {}
  if (adjusted) {
    const r = adjustedRatings(played, teamIds.map(String), {
      preset, priorWeight: k, presetShrink, alpha: alpha ?? DEFAULT_ALPHA, recentN: recentN ?? DEFAULT_RECENT_N, leagueAvg, teams, halfLife,
    })
    for (const id of teamIds) {
      const t = r.get(String(id))!
      teamParams[String(id)] = { attack: t.attack ** shrink, defense: (useDefenseFactor ? t.defense : 1) ** shrink }
    }
  }
  for (const id of adjusted ? [] : teamIds) {
    const raw = seasonInfo.find((x) => sameTeam(x.team, id))
    const info = applyPrior(raw, id, preset, k, teams[String(id)], presetShrink)
    const r = dynRating(info, id, played, { alpha, recentN })
    teamParams[String(id)] = r
      ? { attack: (r.attack / leagueAvg) ** shrink, defense: (useDefenseFactor && r.defense ? r.defense : 1) ** shrink }
      : { attack: 1, defense: 1 }
  }
  const venue = getVenue(preset, played)
  // preset.hosts holds preset keys (FIFA codes); the simulator works with team ids
  venue.hostIds = teamIds
    .filter((id) => venue.hostIds.includes(presetKey(preset, id, teams[String(id)])))
    .map(String)
  return { teamParams, leagueAvg, venue }
}
