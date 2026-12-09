// Expected goals of a match for each model, computed only from the data
// before the match (walk-forward).
import type { ExpectedGoals, Match, Preset, TeamId } from './types.ts'
import { hasResult, sameTeam } from './types.ts'
import type { TeamSeasonInfo } from './seasonStats.ts'
import * as models from './models.ts'
import { applyPrior, DEFAULT_PRIOR_WEIGHT, dynLambda, dynRating, getHomeFactor, getLeagueAvg } from './strength.ts'
import { flowResultProbs, expectedGoals } from './flow.ts'
import { adjustedRatings } from './ratings.ts'
import { FLOW_PARAMS } from './flowParams.ts'

type Info = TeamSeasonInfo | undefined

const getDynAvg = (
  infoHome: Info,
  infoAway: Info,
  previousMatchs: Match[],
  params: PredictParams,
  teamHomeId: TeamId,
  teamAwayId: TeamId,
  homeFactor: number,
  leagueAvg: number
): ExpectedGoals => {
  // infoHome / infoAway already contain the preset prior (see applyPrior), so
  // teams without any game in this season still get a long-term value.
  if (params.adjusted) {
    // opponent-adjusted ratings, all teams fitted together (ratings.ts)
    const r = adjustedRatings(previousMatchs, [String(teamHomeId), String(teamAwayId)], {
      preset: params.preset,
      priorWeight: params.priorWeight ?? params.preset?.priorWeight ?? DEFAULT_PRIOR_WEIGHT,
      presetShrink: params.presetShrink,
      alpha: params.alpha ?? 0,
      recentN: params.recentN ?? 6,
      leagueAvg,
      halfLife: params.halfLife,
    })
    const h = r.get(String(teamHomeId))!
    const a = r.get(String(teamAwayId))!
    return dynLambda({ attack: leagueAvg * h.attack, defense: h.defense }, { attack: leagueAvg * a.attack, defense: a.defense }, leagueAvg, homeFactor, params)
  }
  const home = dynRating(infoHome, teamHomeId, previousMatchs, params)
  const away = dynRating(infoAway, teamAwayId, previousMatchs, params)
  if (!home || !away) {
    const lt = (info: Info) => (info && info.tm > 0 ? info.tgf / info.tm : undefined)
    return { home: lt(infoHome), away: lt(infoAway) }
  }
  // Ratings are neutral rates; the venue effect is applied via homeFactor.
  return dynLambda(home, away, leagueAvg, homeFactor, params)
}

const getHG_AG_AVG = (infoHome: Info, infoAway: Info): ExpectedGoals => ({
  home: infoHome && infoHome.hm ? infoHome.hgf / infoHome.hm : undefined,
  away: infoAway && infoAway.am ? infoAway.agf / infoAway.am : undefined,
})

const getHGDF_AGDF_AVG = (infoHome: Info, infoAway: Info): ExpectedGoals => {
  const g = getHG_AG_AVG(infoHome, infoAway)
  return {
    home: g.home && infoAway!.adf ? g.home * infoAway!.adf : undefined,
    away: g.away && infoHome!.hdf ? g.away * infoHome!.hdf : undefined,
  }
}

const getTG_TG_AVG = (infoHome: Info, infoAway: Info): ExpectedGoals => ({
  home: infoHome && infoHome.tm ? infoHome.tgf / infoHome.tm : undefined,
  away: infoAway && infoAway.tm ? infoAway.tgf / infoAway.tm : undefined,
})

const getTGDF_TGDF_AVG = (infoHome: Info, infoAway: Info): ExpectedGoals => {
  const g = getTG_TG_AVG(infoHome, infoAway)
  return {
    home: g.home && infoAway!.tdf ? g.home * infoAway!.tdf : undefined,
    away: g.away && infoHome!.tdf ? g.away * infoHome!.tdf : undefined,
  }
}

const getStats = (
  infoHome: Info,
  infoAway: Info,
  statsType: string,
  previousMatchs: Match[],
  params: PredictParams,
  teamHomeId: TeamId,
  teamAwayId: TeamId,
  homeFactor: number,
  leagueAvg: number
): ExpectedGoals => {
  switch (statsType) {
    case models.HomeGoalsVsAwayGoalsWithDefenseFactor:
      return getHGDF_AGDF_AVG(infoHome, infoAway)
    case models.HomeGoalsVsAwayGoals:
      return getHG_AG_AVG(infoHome, infoAway)
    case models.TotalGoalsVsTotalGoalsWithDefenseFactor:
      return getTGDF_TGDF_AVG(infoHome, infoAway)
    case models.TotalGoalsVsTotalGoals:
      return getTG_TG_AVG(infoHome, infoAway)
    case models.Dynamic:
      return getDynAvg(infoHome, infoAway, previousMatchs, params, teamHomeId, teamAwayId, homeFactor, leagueAvg)
    case models.Flow: {
      // dyn expected goals as the base, then the match played slice by slice
      const base = getDynAvg(infoHome, infoAway, previousMatchs, params, teamHomeId, teamAwayId, homeFactor, leagueAvg)
      if (base.home == null || base.away == null) return base
      const matrix = flowResultProbs(base.home, base.away, FLOW_PARAMS)
      return { ...expectedGoals(matrix), matrix }
    }
    case models.TwoToOne:
      return { home: 2, away: 1, isFixed: true }
    case models.OneToZero:
      return { home: 1, away: 0, isFixed: true }
    case models.OneToOne:
      return { home: 1, away: 1, isFixed: true }
    case models.TotalPointsVsTotalPoints:
      if (!infoHome || !infoAway) return { home: 2, away: 1, isFixed: true }
      if (infoHome.tp > infoAway.tp) return { home: 2, away: 1, isFixed: true }
      if (infoHome.tp < infoAway.tp) return { home: 1, away: 2, isFixed: true }
      return { home: 1, away: 1, isFixed: true }
    default:
      throw new Error('statsType not defined')
  }
}

export interface PredictParams extends models.ModelParams {
  preset?: Preset | null
  priorWeight?: number
}

// Expected goals of teamHomeId vs teamAwayId for model `statsType`.
//   seasonInfo:     aggregateSeasonInfo(previousMatchs)
//   previousMatchs: the season's finished matches before this one
export const calcStats = (
  seasonInfo: TeamSeasonInfo[],
  teamHomeId: TeamId,
  teamAwayId: TeamId,
  statsType: string,
  previousMatchs?: Match[] | null,
  params?: PredictParams | null
): ExpectedGoals => {
  const resolvedParams: PredictParams = params ?? models.getParams(statsType) ?? {}
  const preset = resolvedParams.preset
  const priorWeight = resolvedParams.priorWeight ?? preset?.priorWeight ?? DEFAULT_PRIOR_WEIGHT
  const rawHome = seasonInfo.find((x) => sameTeam(x.team, teamHomeId))
  const rawAway = seasonInfo.find((x) => sameTeam(x.team, teamAwayId))
  // Fixed models (2:1, p-p, …) work on the real table, not on goal rates
  const isFixed = models.isFixedModel(statsType)
  // dyn tuning params (alpha, recentN, …) fall back to the model defaults
  const modelParams = { ...(models.getParams(statsType) || {}), ...resolvedParams }
  const dynFamily = models.usesDynRating(statsType)
  const presetShrink = dynFamily ? modelParams.presetShrink : undefined
  const infoHome = isFixed ? rawHome : applyPrior(rawHome, teamHomeId, preset, priorWeight, null, presetShrink)
  const infoAway = isFixed ? rawAway : applyPrior(rawAway, teamAwayId, preset, priorWeight, null, presetShrink)
  const prev = previousMatchs || []
  const homeFactor = getHomeFactor(preset, prev, teamHomeId, teamAwayId)
  // same league average as simulationStrengths, so simulator and prediction agree
  const leagueAvg = dynFamily ? getLeagueAvg(prev.filter(hasResult), preset?.leagueAvg ?? 1.3) : 1
  return getStats(infoHome, infoAway, statsType, prev, modelParams, teamHomeId, teamAwayId, homeFactor, leagueAvg)
}
