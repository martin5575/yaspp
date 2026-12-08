import {
  getSelectedLeague,
  getSelectedYear,
  getSelectedMatchDay,
} from '../reducers/selectors/uiSelector'
import {
  getAllMatchs
} from '../reducers/selectors/modelSelector'
import {
  groupByArray,
  sortByField,
  sum
} from '../utils/listUtils'

import * as stats from './statsType';
import { isTournamentLeague } from '../simulation/params';

const getPoints = (gf, ga) => {
  if (gf > ga) return 3
  if (gf === ga) return 1
  return 0
}

const getHomePoints = (match) =>
  getPoints(match.fullTimeHome, match.fullTimeAway)
const getAwayPoints = (match) =>
  getPoints(match.fullTimeAway, match.fullTimeHome)


  const sumFields = (teamInfo, key1, key2) => {
    return !teamInfo ?
      undefined :
      teamInfo[key1] && teamInfo[key2] ?
      teamInfo[key1] + teamInfo[key2] :
      teamInfo[key1] ?
      teamInfo[key1] :
      teamInfo[key2]
  }
  
  const tgf = (teamInfo) => {
    return sumFields(teamInfo, 'hgf', 'agf')
  }
  
  const tga = (teamInfo) => {
    return sumFields(teamInfo, 'hga', 'aga')
  }
  
  const tp = (teamInfo) => {
    return sumFields(teamInfo, 'hp', 'ap')
  }
  
  const tm = (teamInfo) => {
    return sumFields(teamInfo, 'hm', 'am')
  }

export const getPreviousMatchs = (state) => {
  const league = getSelectedLeague(state)
  const year = getSelectedYear(state)
  const matchDay = getSelectedMatchDay(state)
  const allMatchs = getAllMatchs(state)

  return !allMatchs ? [] :
    // @ts-ignore
    allMatchs.filter(
      (m) => m.year === year && m.league === league && m.isFinished &&
      m.matchDayId < matchDay
    )
}

export const getSeasonInfo = (state) => {
  const previousMatchs = getPreviousMatchs(state)
  const aggSeasonInfo = aggregateSeasonInfo(previousMatchs)
  return sortByField(aggSeasonInfo, ["tp", "tgf", "tga"]).reverse()
}

export const aggregateSeasonInfo = (matchs) => {
  const home = groupByArray(matchs, 'teamHomeId').map((x) => {
    const hgf =sum(x.values.map((y) => y.fullTimeHome));
    const hga = sum(x.values.map((y) => y.fullTimeAway));
    return ({
    team: x.key,
    hgf: hgf,
    hga: hga,
    hgd: hgf - hga,
    hp: sum(x.values.map((y) => getHomePoints(y))),
    hm: x.values.length,
  })})
  const away = groupByArray(matchs, 'teamAwayId').map((x) => { 
    const agf = sum(x.values.map((y) => y.fullTimeAway));
    const aga = sum(x.values.map((y) => y.fullTimeHome));
    return ({
    team: x.key,
    agf: agf,
    aga: aga,
    agd: agf - aga,
    ap: sum(x.values.map((y) => getAwayPoints(y))),
    am: x.values.length,
  })})
  
  const fullByTeam = groupByArray([...home, ...away], 'team')
  const full = fullByTeam.map((x) =>
    x.values.reduce((res, x) => ({ ...res,
      ...x
    }), {hgf:0, hga:0, hp:0, hm:0, agf:0, aga:0, ap:0, am:0})
  )

  const fullWithTotal = full.map(x=>{
    var res = {...x}
    res.tgf = tgf(x)
    res.tga = tga(x)
    res.tp = tp(x)
    res.tm = tm(x)
    res.tgd = res.tgf - res.tga
    return res    
  })

  const totalGA = fullWithTotal.reduce((res,x)=>{
    var aggregate = { ...res };
    aggregate.hga += x.hga;
    aggregate.hm += x.hm;
    aggregate.aga += x.aga;
    aggregate.am += x.am;
    aggregate.tga += x.tga;
    aggregate.tm += x.tm;
    return aggregate;
  }, {hga:0, hm:0, aga:0, am:0, tga:0, tm:0, gd:0})

  const avgGA = {
    hga: totalGA.hm > 0 ? totalGA.hga / totalGA.hm : undefined,
    aga: totalGA.am > 0 ? totalGA.aga / totalGA.am : undefined,
    tga: totalGA.tm > 0 ? totalGA.tga / totalGA.tm : undefined
  }

  const fullWithDefenseFactor = fullWithTotal.map(x => ({...x, 
    hdf: avgGA.hga ? (x.hga/x.hm) / avgGA.hga : 1.0,
    adf: avgGA.aga ? (x.aga/x.am) / avgGA.aga : 1.0,
    tdf: avgGA.tga ? (x.tga/x.tm) / avgGA.tga : 1.0
    })
  )

  return fullWithDefenseFactor
}



const getDynAvg = (infoHome, infoAway, previousMatchs, params, teamHomeId, teamAwayId, homeFactor = 1) => {
  const { alpha = 0.35, recentN = 6, useDefenseFactor = true } = params || {}

  // infoHome / infoAway already contain the preset prior (see applyPrior), so
  // teams without any game in this season still get a long-term value.
  const getLt = (info) => (info && info.tm > 0 ? info.tgf / info.tm : undefined)

  const ltHome = getLt(infoHome)
  const ltAway = getLt(infoAway)

  if (ltHome === undefined || ltAway === undefined) return { home: ltHome, away: ltAway }

  const sorted = (previousMatchs || []).slice().sort((a, b) => {
    const da = a.matchDateTime ? new Date(a.matchDateTime).getTime() : a.matchDayId
    const db = b.matchDateTime ? new Date(b.matchDateTime).getTime() : b.matchDayId
    return da - db
  })

  const recentGoals = (teamId) => {
    const teamMatches = sorted
      .filter(m => m.teamHomeId === teamId || m.teamAwayId === teamId)
      .slice(-recentN)
    return teamMatches.length > 0
      ? sum(teamMatches.map(m => m.teamHomeId === teamId ? m.fullTimeHome : m.fullTimeAway)) / teamMatches.length
      : null
  }

  const resolvedHomeId = infoHome?.team ?? teamHomeId
  const resolvedAwayId = infoAway?.team ?? teamAwayId

  const rfHome = recentGoals(resolvedHomeId) ?? ltHome
  const rfAway = recentGoals(resolvedAwayId) ?? ltAway

  // Season and form averages mix home and away games, i.e. they are neutral
  // rates. The venue effect is applied explicitly via homeFactor.
  const effHome = (1 - alpha) * ltHome + alpha * rfHome
  const effAway = (1 - alpha) * ltAway + alpha * rfAway

  const tdfAway = infoAway?.tdf || null
  const tdfHome = infoHome?.tdf || null

  return {
    home: (useDefenseFactor && tdfAway ? effHome * tdfAway : effHome) * homeFactor,
    away: (useDefenseFactor && tdfHome ? effAway * tdfHome : effAway) / homeFactor,
  }
}

const getHG_AG_AVG = (infoHome, infoAway) => {
  const goalsHome =
    infoHome && infoHome.hm ? infoHome.hgf / infoHome.hm : undefined
  const goalsAway =
    infoAway && infoAway.am ? infoAway.agf / infoAway.am : undefined
  return {
    home: goalsHome,
    away: goalsAway
  }
}

const getHGDF_AGDF_AVG = (infoHome, infoAway) => {
  const goals = getHG_AG_AVG(infoHome, infoAway)
  return {
    home: goals.home && infoAway.adf ? goals.home * infoAway.adf :undefined,
    away: goals.away && infoHome.hdf ? goals.away * infoHome.hdf: undefined
  }
}

const getTG_TG_AVG = (infoHome, infoAway) => {
  const goalsHome =
    infoHome && infoHome.tm ? infoHome.tgf / infoHome.tm : undefined
  const goalsAway =
    infoAway && infoAway.tm ? infoAway.tgf / infoAway.tm : undefined
  return {
    home: goalsHome,
    away: goalsAway
  }
}

const getTGDF_TGDF_AVG = (infoHome, infoAway) => {
  const goals = getTG_TG_AVG(infoHome, infoAway)
  return {
    home: goals.home && infoAway.tdf ? goals.home * infoAway.tdf :undefined,
    away: goals.away && infoHome.tdf ? goals.away * infoHome.tdf :undefined,
  }
}

const getStats = (infoHome, infoAway, statsType, previousMatchs, params, teamHomeId, teamAwayId, homeFactor) => {
  switch (statsType) {
    case stats.HomeGoalsVsAwayGoalsWithDefenseFactor:
      return getHGDF_AGDF_AVG(infoHome, infoAway)
    case stats.HomeGoalsVsAwayGoals:
      return getHG_AG_AVG(infoHome, infoAway)
    case stats.TotalGoalsVsTotalGoalsWithDefenseFactor:
      return getTGDF_TGDF_AVG(infoHome, infoAway)
    case stats.TotalGoalsVsTotalGoals:
      return getTG_TG_AVG(infoHome, infoAway)
    case stats.Dynamic:
      return getDynAvg(infoHome, infoAway, previousMatchs, params, teamHomeId, teamAwayId, homeFactor)
    case stats.TwoToOne:
      return { home: 2, away: 1, isFixed: true }
    case stats.OneToZero:
      return { home: 1, away: 0, isFixed: true }
    case stats.OneToOne:
      return { home: 1, away: 1, isFixed: true }
    case stats.TotalPointsVsTotalPoints:
      if (!infoHome || !infoAway) return { home: 2, away: 1, isFixed: true }
      if (infoHome.tp > infoAway.tp) return { home: 2, away: 1, isFixed: true }
      if (infoHome.tp < infoAway.tp) return { home: 1, away: 2, isFixed: true }
      return { home: 1, away: 1, isFixed: true }
    default:
      throw new Error("statsType not defined")
  }
}

// ── Home advantage ─────────────────────────────────────────────────────────
// Convention (same as research/bl1/calibrate.py and the simulator):
//   λ_home = neutral rate × HA,   λ_away = neutral rate / HA
//   HA = sqrt(avg home goals / avg away goals)
export const DEFAULT_HOME_ADVANTAGE = 1.1
export const DEFAULT_HOST_ADVANTAGE = 1.08
// Weight (in matches) of the default when estimating HA from the season itself
const HOME_ADVANTAGE_PRIOR_MATCHES = 60

export const estimateHomeAdvantage = (matchs) => {
  const played = (matchs || []).filter(m => m.fullTimeHome != null && m.fullTimeAway != null)
  const k = HOME_ADVANTAGE_PRIOR_MATCHES
  const n = played.length
  if (n === 0) return DEFAULT_HOME_ADVANTAGE
  const home = sum(played.map(m => Number(m.fullTimeHome) || 0))
  const away = sum(played.map(m => Number(m.fullTimeAway) || 0))
  const avg = (home + away) / (2 * n)
  // shrink both rates towards a split that reproduces the default HA
  const d = DEFAULT_HOME_ADVANTAGE
  const homeRate = (home + k * avg * d) / (n + k)
  const awayRate = (away + k * avg / d) / (n + k)
  return awayRate > 0 ? Math.sqrt(homeRate / awayRate) : DEFAULT_HOME_ADVANTAGE
}

const presetKey = (preset, teamId) =>
  // Tournaments (e.g. wc26) key teams by 3-letter FIFA code; use teamIdMap to translate
  preset?.teamIdMap
    ? (preset.teamIdMap[String(teamId)] ?? String(teamId))
    : String(teamId)

export const getPresetEntry = (preset, teamId) => {
  if (!preset?.teams || teamId == null) return null
  return preset.teams[presetKey(preset, teamId)] ?? preset.promotedTeamTemplate ?? null
}

const isTournament = (preset, previousMatchs) =>
  !!preset?.isTournament ||
  isTournamentLeague(preset?.league) ||
  (previousMatchs || []).some(m => isTournamentLeague(m.league))

// Multiplier for the home team's expected goals (away team gets 1/x).
// League: calibrated home advantage. Tournament: neutral ground, except when a
// host nation plays.
export const getHomeFactor = (preset, previousMatchs, teamHomeId, teamAwayId) => {
  if (isTournament(preset, previousMatchs)) {
    const hosts = preset?.hosts || []
    if (!hosts.length) return 1
    const hostAdv = preset.hostAdvantage ?? DEFAULT_HOST_ADVANTAGE
    if (hosts.includes(presetKey(preset, teamHomeId))) return hostAdv
    if (hosts.includes(presetKey(preset, teamAwayId))) return 1 / hostAdv
    return 1
  }
  return preset?.homeAdvantage ?? estimateHomeAdvantage(previousMatchs)
}

// ── Preset prior ───────────────────────────────────────────────────────────
// The preset (previous season's ratings) is added as `priorWeight` pseudo
// matches to the observed season stats. At matchday 1 the prediction comes
// entirely from the preset; with n played games its weight is k / (n + k).
// k = 10 from a backtest over BL1+BL2 2016–2025 (k = 3/6/10/15/20): best
// Kicktipp points for dyn, log-loss gains flatten out beyond 10.
export const DEFAULT_PRIOR_WEIGHT = 10

export const applyPrior = (info, teamId, preset, priorWeight = DEFAULT_PRIOR_WEIGHT) => {
  const entry = getPresetEntry(preset, info?.team ?? teamId)
  const L = preset?.leagueAvg
  const k = priorWeight
  if (!entry || !L || !(k > 0)) return info
  const ha = isTournament(preset) ? 1 : (preset.homeAdvantage ?? DEFAULT_HOME_ADVANTAGE)
  const a = entry.attack
  const d = entry.defense
  const kh = k / 2

  const base = {
    team: teamId, hgf: 0, hga: 0, hm: 0, agf: 0, aga: 0, am: 0,
    tgf: 0, tga: 0, tm: 0, tp: 0, hp: 0, ap: 0, tgd: 0, hgd: 0, agd: 0,
    ...(info || {}),
  }
  const blend = (obs, n, prior, w) => (obs != null && n > 0 ? (n * obs + w * prior) / (n + w) : prior)

  return {
    ...base,
    tm: base.tm + k,
    tgf: base.tgf + k * a * L,
    tga: base.tga + k * d * L,
    hm: base.hm + kh,
    hgf: base.hgf + kh * a * L * ha,
    hga: base.hga + kh * d * L / ha,
    am: base.am + kh,
    agf: base.agf + kh * a * L / ha,
    aga: base.aga + kh * d * L * ha,
    tdf: blend(base.tdf, base.tm, d, k),
    hdf: blend(base.hdf, base.hm, d, kh),
    adf: blend(base.adf, base.am, d, kh),
    hasPrior: true,
  }
}

// A preset belongs to exactly one league season. Backtests over other seasons
// (e.g. the multi-season agent view) must not use it.
export const presetFitsSeason = (preset, league, year) =>
  !!preset &&
  (preset.league == null || preset.league === league) &&
  (preset.targetYear == null || preset.targetYear === year)

export const calcStats = (seasonInfo, teamHomeId, teamAwayId, statsType, previousMatchs, params) => {
  const resolvedParams = params ?? stats.getParams(statsType)
  const preset = resolvedParams?.preset
  const priorWeight = resolvedParams?.priorWeight ?? preset?.priorWeight ?? DEFAULT_PRIOR_WEIGHT
  const rawHome = seasonInfo.find((x) => x.team === teamHomeId)
  const rawAway = seasonInfo.find((x) => x.team === teamAwayId)
  // Fixed models (2:1, p-p, …) work on the real table, not on goal rates
  const isFixed = !!stats.getDefinitions().find((d) => d.key === statsType)?.isFixed
  const infoHome = isFixed ? rawHome : applyPrior(rawHome, teamHomeId, preset, priorWeight)
  const infoAway = isFixed ? rawAway : applyPrior(rawAway, teamAwayId, preset, priorWeight)
  const homeFactor = getHomeFactor(preset, previousMatchs, teamHomeId, teamAwayId)
  // dyn tuning params (alpha, recentN, …) fall back to the model defaults
  const modelParams = { ...(stats.getParams(statsType) || {}), ...(resolvedParams || {}) }
  return getStats(infoHome, infoAway, statsType, previousMatchs || [], modelParams, teamHomeId, teamAwayId, homeFactor)
}

const formatNumber = (n, digits) => (n ? n.toFixed(digits) : '0.0')
export const formatStats = (stats, digits = 2) => {
  return `${formatNumber(stats.home, digits)}:${formatNumber(
    stats.away,
    digits
  )}`
}