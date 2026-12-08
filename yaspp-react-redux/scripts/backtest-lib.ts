// Shared parts of the backtest (scripts/backtest.ts) and the parameter search
// (scripts/tune.ts): match data, presets built from the previous season the
// same way research/bl1/calibrate.py builds public/data/*-params.json, and an
// evaluation of any set of models over any seasons.
import { readFileSync } from 'node:fs'
import { computeModelQuality, BASE_RATE, CALIBRATION_BINS } from '../src/model/index.ts'
import type { Match, Preset, PresetEntry, PredictParams, QualityResult, PointsScheme } from '../src/model/index.ts'

export const FIRST_YEAR = 2016
export const LAST_YEAR = 2025
export const LEAGUES = ['bl1', 'bl2']
// Parameter search only looks at these seasons; the rest is the hold-out
// that shows whether a change generalises.
export const TRAIN_YEARS = [2016, 2017, 2018, 2019, 2020]
export const TEST_YEARS = [2021, 2022, 2023, 2024, 2025]
const HIGHER: Record<string, string | undefined> = { bl2: 'bl1' }

// Calibration: bins with fewer forecasts are too noisy to judge
export const CALIBRATION_MIN_N = 100

type Row = [number, number, string, number, number, number, number]
const data = JSON.parse(readFileSync(new URL('../research/data/matches-bl.json', import.meta.url), 'utf8')) as {
  seasons: Record<string, Row[]>
}

const seasonCache = new Map<string, Match[]>()
export const season = (league: string, year: number): Match[] => {
  const key = `${league}-${year}`
  let matchs = seasonCache.get(key)
  if (!matchs) {
    const rows = data.seasons[key]
    if (!rows) throw new Error(`no data for ${league} ${year} – run scripts/fetch-backtest-data.mjs`)
    matchs = rows.map(([id, matchDayId, matchDateTime, teamHomeId, teamAwayId, fullTimeHome, fullTimeAway]) => ({
      id, matchDayId, matchDateTime, teamHomeId, teamAwayId, fullTimeHome, fullTimeAway, isFinished: true, league, year,
    }))
    seasonCache.set(key, matchs)
  }
  return matchs
}

const teamsOf = (matchs: Match[]) => new Set(matchs.flatMap((m) => [String(m.teamHomeId), String(m.teamAwayId)]))

const geoMean = (xs: number[]) => Math.exp(xs.reduce((s, x) => s + Math.log(Math.max(x, 1e-9)), 0) / xs.length)

// Port of research/bl1/calibrate.py
const presetCache = new Map<string, Preset>()
export function buildPreset(league: string, year: number): Preset {
  const key = `${league}-${year}`
  const cached = presetCache.get(key)
  if (cached) return cached
  const source = season(league, year - 1)
  const targetTeams = teamsOf(season(league, year))
  const st: Record<string, { scored: number; conceded: number; games: number }> = {}
  let homeGoals = 0
  let awayGoals = 0
  for (const m of source) {
    const h = String(m.teamHomeId)
    const a = String(m.teamAwayId)
    const hg = Number(m.fullTimeHome)
    const ag = Number(m.fullTimeAway)
    for (const t of [h, a]) st[t] ??= { scored: 0, conceded: 0, games: 0 }
    st[h].scored += hg; st[h].conceded += ag; st[h].games++
    st[a].scored += ag; st[a].conceded += hg; st[a].games++
    homeGoals += hg
    awayGoals += ag
  }
  const leagueAvg = (homeGoals + awayGoals) / (2 * source.length)
  const homeAdvantage = Math.sqrt(homeGoals / awayGoals)

  const raw: Record<string, PresetEntry> = {}
  for (const [t, s] of Object.entries(st)) {
    raw[t] = { attack: s.scored / s.games / leagueAvg, defense: s.conceded / s.games / leagueAvg }
  }
  const gmA = geoMean(Object.values(raw).map((p) => p.attack))
  const gmD = geoMean(Object.values(raw).map((p) => p.defense))
  for (const p of Object.values(raw)) {
    p.attack /= gmA
    p.defense /= gmD
  }
  const mean = (ids: string[]): PresetEntry | null => {
    const ps = ids.filter((t) => raw[t]).map((t) => raw[t])
    if (!ps.length) return null
    return { attack: ps.reduce((s, p) => s + p.attack, 0) / ps.length, defense: ps.reduce((s, p) => s + p.defense, 0) / ps.length }
  }

  const sourceTeams = new Set(Object.keys(st))
  const left = [...sourceTeams].filter((t) => !targetTeams.has(t))
  const higher = HIGHER[league]
  const wentUp = higher ? left.filter((t) => teamsOf(season(higher, year)).has(t)) : []
  const wentDown = left.filter((t) => !wentUp.includes(t))
  const fromAbove = higher
    ? [...targetTeams].filter((t) => !sourceTeams.has(t) && teamsOf(season(higher, year - 1)).has(t))
    : []

  const teams: Record<string, PresetEntry> = { ...raw }
  const relegated = higher ? mean(wentUp) : null
  if (relegated) for (const t of fromAbove) teams[t] = relegated
  const preset: Preset = {
    league, targetYear: year, sourceYear: year - 1, leagueAvg, homeAdvantage,
    promotedTeamTemplate: mean(wentDown), teams,
  }
  presetCache.set(key, preset)
  return preset
}

export interface Summary {
  n: number
  logLoss: number
  brier: number
  hitRate: number
  pointsPerMatch: number | null
  // largest |observed − predicted| over the 10-% bins with ≥ CALIBRATION_MIN_N forecasts
  calibrationError: number
  calibration: { bin: number; predicted: number; observed: number; n: number }[]
}

interface Acc { n: number; logLoss: number; brier: number; hits: number; points: number; bins: { n: number; sumP: number; hits: number }[] }

const round = (x: number, d = 4) => +x.toFixed(d)

// Quality of `agents` over the given seasons, walk-forward per matchday with
// the previous season as preset. `paramsFor` may add model parameters (dyn
// tuning); the preset is always set here.
export function evaluate(
  agents: string[],
  {
    years = range(FIRST_YEAR, LAST_YEAR),
    leagues = LEAGUES,
    paramsFor = () => ({}),
    scheme,
    preset: presetFor = buildPreset,
  }: {
    years?: number[]
    leagues?: string[]
    paramsFor?: (agent: string) => PredictParams
    scheme?: PointsScheme
    preset?: (league: string, year: number) => Preset
  } = {}
): Record<string, Summary> {
  const total: Record<string, Acc> = {}
  for (const a of [...agents, BASE_RATE]) {
    total[a] = { n: 0, logLoss: 0, brier: 0, hits: 0, points: 0, bins: Array.from({ length: CALIBRATION_BINS }, () => ({ n: 0, sumP: 0, hits: 0 })) }
  }
  const add = (a: string, q: QualityResult) => {
    const t = total[a]
    t.n += q.n
    t.logLoss += (q.logLoss ?? 0) * q.n
    t.brier += (q.brier ?? 0) * q.n
    t.hits += (q.hitRate ?? 0) * q.n
    t.points += q.points
    for (const c of q.calibration) {
      const b = t.bins[c.bin]
      b.n += c.n
      b.sumP += c.predicted * c.n
      b.hits += c.observed * c.n
    }
  }
  for (const league of leagues) {
    for (const year of years) {
      const preset = presetFor(league, year)
      const q = computeModelQuality(season(league, year), agents, (a) => ({ ...paramsFor(a), preset }), scheme)
      for (const [a, r] of Object.entries(q)) add(a, r)
    }
  }
  return Object.fromEntries(
    Object.entries(total).map(([a, t]) => {
      const calibration = t.bins
        .map((b, bin) => ({ bin, predicted: b.n ? b.sumP / b.n : 0, observed: b.n ? b.hits / b.n : 0, n: b.n }))
        .filter((b) => b.n > 0)
      const judged = calibration.filter((b) => b.n >= CALIBRATION_MIN_N)
      return [
        a,
        {
          n: t.n,
          logLoss: round(t.logLoss / t.n),
          brier: round(t.brier / t.n),
          hitRate: round(t.hits / t.n),
          pointsPerMatch: a === BASE_RATE ? null : round(t.points / t.n),
          calibrationError: round(Math.max(0, ...judged.map((b) => Math.abs(b.observed - b.predicted)))),
          calibration: calibration.map((b) => ({ ...b, predicted: round(b.predicted), observed: round(b.observed) })),
        },
      ]
    })
  )
}

export function range(from: number, to: number): number[] {
  return Array.from({ length: to - from + 1 }, (_, i) => from + i)
}
