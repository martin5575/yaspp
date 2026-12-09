// "Warum dieser Tipp?": the dyn prediction of one match, taken apart into the
// pieces that make up the expected goals λ. Uses the same functions as
// calcStats, so the numbers add up to what the match list shows.
import type { Match, OutcomeProbs, Preset, TeamId } from './types.ts'
import { sameTeam, kickoff, goals, hasResult } from './types.ts'
import type { TeamSeasonInfo } from './seasonStats.ts'
import { getParams, Dynamic } from './models.ts'
import {
  applyPrior,
  dynLambda,
  dynRating,
  getLeagueAvg,
  getPresetEntry,
  getVenue,
  presetKey,
  venueFactor,
  DEFAULT_PRIOR_WEIGHT,
  DEFAULT_ALPHA,
  DEFAULT_RECENT_N,
  DEFAULT_SHRINK,
  DEFAULT_PRESET_SHRINK,
  DEFAULT_ADJUSTED,
  DEFAULT_HALF_LIFE,
} from './strength.ts'
import { adjustedRatings } from './ratings.ts'
import { calcResultProbs, calcWinLossTieProbs, calcTieProbs, DEFAULT_RHO } from './probs.ts'
import type { PredictParams } from './predict.ts'

export interface TeamExplanation {
  // finished games of the season so far
  played: number
  // goals per game in the season so far (null before the first game)
  seasonRate: number | null
  // goals per game from the preset (last season), null without preset entry
  presetRate: number | null
  // weight of the preset in the long-term values: k / (played + k)
  presetShare: number
  // long-term goals per game (season blended with the preset)
  longTermRate: number
  // goals per game in the last `formGames` games
  formRate: number | null
  formGames: number
  // dyn attack: (1 − α) · long term + α · form
  attack: number
  // goals conceded relative to the league (1 = average, < 1 = better)
  defense: number | null
  seasonDefense: number | null
  presetDefense: number | null
  // opponent-adjusted model: values before the adjustment and the average
  // defence of the opponents so far (1 = league average, < 1 = strong
  // opponents); attack/defense above are then the adjusted values
  plainAttack?: number
  plainDefense?: number | null
  opponentDefense?: number | null
  opponentAttack?: number | null
}

export type VenueKind = 'home' | 'host-home' | 'host-away' | 'neutral'

export interface DynExplanation {
  alpha: number
  recentN: number
  priorWeight: number
  useDefenseFactor: boolean
  // exponent pulling the ratings towards the league average (1 = none)
  shrink: number
  presetShrink: number
  // opponent-adjusted ratings (ratings.ts)
  adjusted: boolean
  home: TeamExplanation
  away: TeamExplanation
  venue: { kind: VenueKind; factor: number }
  // attack · defense(opponent), before shrink and venue
  raw: { home: number; away: number }
  // after pulling towards the league average (= raw when shrink is 1)
  damped: { home: number; away: number }
  // λ = damped · venue factor (away: ÷ venue factor)
  lambda: { home: number; away: number }
  probs: OutcomeProbs
  // goals per team and game in the league so far (preset before the first game)
  leagueRate: number
  dixonColes: { rho: number; tie: number; tieWithout: number }
}

const rate = (gf: number, n: number) => (n > 0 ? gf / n : null)

function explainTeam(
  raw: TeamSeasonInfo | undefined,
  teamId: TeamId,
  previousMatchs: Match[],
  preset: Preset | null | undefined,
  k: number,
  alpha: number,
  recentN: number,
  presetShrink: number
): TeamExplanation | null {
  const withPrior = applyPrior(raw, teamId, preset, k, null, presetShrink)
  const rating = dynRating(withPrior, teamId, previousMatchs, { alpha, recentN })
  if (!withPrior || !rating) return null
  const entry = getPresetEntry(preset, raw?.team ?? teamId)
  const L = preset?.leagueAvg
  const played = raw?.tm ?? 0
  const hasPreset = !!(entry && L && k > 0)
  const id = raw?.team ?? teamId
  // same selection as dynRating
  const recent = previousMatchs
    .filter((m) => sameTeam(m.teamHomeId, id) || sameTeam(m.teamAwayId, id))
    .slice()
    .sort((a, b) => kickoff(a) - kickoff(b))
    .slice(-recentN)
  return {
    played,
    seasonRate: raw ? rate(raw.tgf, raw.tm) : null,
    presetRate: hasPreset ? entry!.attack ** presetShrink * L! : null,
    presetShare: hasPreset ? k / (played + k) : 0,
    longTermRate: withPrior.tgf / withPrior.tm,
    formRate: recent.length
      ? recent.reduce((s, m) => s + goals(sameTeam(m.teamHomeId, id) ? m.fullTimeHome : m.fullTimeAway), 0) / recent.length
      : null,
    formGames: recent.length,
    attack: rating.attack,
    defense: rating.defense,
    seasonDefense: raw?.tdf ?? null,
    presetDefense: hasPreset ? entry!.defense ** presetShrink : null,
  }
}

// null when dyn has no prediction for the match (neither games nor preset)
export function explainDyn(
  seasonInfo: TeamSeasonInfo[],
  teamHomeId: TeamId,
  teamAwayId: TeamId,
  previousMatchs?: Match[] | null,
  params?: PredictParams | null
): DynExplanation | null {
  const p = { ...(getParams(Dynamic) || {}), ...(params || {}) }
  const preset = p.preset
  const k = p.priorWeight ?? preset?.priorWeight ?? DEFAULT_PRIOR_WEIGHT
  const alpha = p.alpha ?? DEFAULT_ALPHA
  const recentN = p.recentN ?? DEFAULT_RECENT_N
  const useDefenseFactor = p.useDefenseFactor ?? true
  const shrink = p.shrink ?? DEFAULT_SHRINK
  const presetShrink = p.presetShrink ?? DEFAULT_PRESET_SHRINK
  const prev = previousMatchs || []
  const rawHome = seasonInfo.find((x) => sameTeam(x.team, teamHomeId))
  const rawAway = seasonInfo.find((x) => sameTeam(x.team, teamAwayId))
  const home = explainTeam(rawHome, teamHomeId, prev, preset, k, alpha, recentN, presetShrink)
  const away = explainTeam(rawAway, teamAwayId, prev, preset, k, alpha, recentN, presetShrink)
  if (!home || !away) return null
  const adjusted = p.adjusted ?? DEFAULT_ADJUSTED
  // same league average as calcStats / simulationStrengths
  const leagueAvg = getLeagueAvg(prev.filter(hasResult), preset?.leagueAvg ?? 1.3)
  if (adjusted) {
    const r = adjustedRatings(prev, [String(teamHomeId), String(teamAwayId)], { preset, priorWeight: k, presetShrink, alpha, recentN, leagueAvg, halfLife: p.halfLife ?? DEFAULT_HALF_LIFE })
    const adjust = (t: TeamExplanation, id: TeamId) => {
      const own = r.get(String(id))!
      const games = prev.filter(hasResult).filter((m) => sameTeam(m.teamHomeId, id) || sameTeam(m.teamAwayId, id))
      const opp = games.map((m) => r.get(String(sameTeam(m.teamHomeId, id) ? m.teamAwayId : m.teamHomeId)))
      const mean = (xs: number[]) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : null)
      t.plainAttack = t.attack
      t.plainDefense = t.defense
      t.opponentDefense = mean(opp.map((o) => o?.defense ?? 1))
      t.opponentAttack = mean(opp.map((o) => o?.attack ?? 1))
      t.attack = leagueAvg * own.attack
      t.defense = own.defense
    }
    adjust(home, teamHomeId)
    adjust(away, teamAwayId)
  }

  const venue = getVenue(preset, prev)
  const hk = presetKey(preset, teamHomeId)
  const ak = presetKey(preset, teamAwayId)
  const factor = venueFactor(venue, hk, ak)
  const kind: VenueKind = !venue.isTournament
    ? 'home'
    : venue.hostIds.includes(String(hk))
      ? 'host-home'
      : venue.hostIds.includes(String(ak))
        ? 'host-away'
        : 'neutral'

  const opts = { useDefenseFactor, shrink }
  const raw = dynLambda(home, away, leagueAvg, 1, { useDefenseFactor, shrink: 1 })
  const damped = dynLambda(home, away, leagueAvg, 1, opts)
  const lambda = dynLambda(home, away, leagueAvg, factor, opts)
  return {
    alpha,
    recentN,
    priorWeight: k,
    useDefenseFactor,
    shrink,
    presetShrink,
    adjusted,
    home,
    away,
    venue: { kind, factor },
    raw,
    damped,
    lambda,
    probs: calcWinLossTieProbs(lambda.home, lambda.away),
    leagueRate: leagueAvg,
    dixonColes: {
      rho: DEFAULT_RHO,
      tie: calcTieProbs(calcResultProbs(lambda.home, lambda.away)),
      tieWithout: calcTieProbs(calcResultProbs(lambda.home, lambda.away, 20, 0.01, 0)),
    },
  }
}
