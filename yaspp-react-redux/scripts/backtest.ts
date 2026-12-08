// Backtest of all prediction models over BL1 + BL2, walk-forward per matchday,
// with the previous season as preset (the same way research/bl1/calibrate.py
// builds public/data/*-params.json).
//
//   npm run backtest            → table + check against scripts/backtest-baseline.json
//   npm run backtest -- --update → write the current values as the new baseline
//
// Fails (exit 1) when dyn gets worse than the baseline. Data:
// research/data/matches-bl.json (scripts/fetch-backtest-data.mjs).
import { readFileSync, writeFileSync } from 'node:fs'
import { computeModelQuality, getKeys, getShort, BASE_RATE, Dynamic } from '../src/model/index.ts'
import type { Match, Preset, PresetEntry, QualityResult } from '../src/model/index.ts'

const FIRST_YEAR = 2016
const LAST_YEAR = 2025
const LEAGUES = ['bl1', 'bl2']
const HIGHER: Record<string, string | undefined> = { bl2: 'bl1' }

// Allowed noise before the check fails
const TOLERANCE = { logLoss: 0.0005, pointsPerMatch: 0.002 }

type Row = [number, number, string, number, number, number, number]
const data = JSON.parse(readFileSync(new URL('../research/data/matches-bl.json', import.meta.url), 'utf8')) as {
  seasons: Record<string, Row[]>
}
const baselineUrl = new URL('./backtest-baseline.json', import.meta.url)

const season = (league: string, year: number): Match[] => {
  const rows = data.seasons[`${league}-${year}`]
  if (!rows) throw new Error(`no data for ${league} ${year} – run scripts/fetch-backtest-data.mjs`)
  return rows.map(([id, matchDayId, matchDateTime, teamHomeId, teamAwayId, fullTimeHome, fullTimeAway]) => ({
    id, matchDayId, matchDateTime, teamHomeId, teamAwayId, fullTimeHome, fullTimeAway, isFinished: true, league, year,
  }))
}

const teamsOf = (matchs: Match[]) => new Set(matchs.flatMap((m) => [String(m.teamHomeId), String(m.teamAwayId)]))

const geoMean = (xs: number[]) => Math.exp(xs.reduce((s, x) => s + Math.log(Math.max(x, 1e-9)), 0) / xs.length)

// Port of research/bl1/calibrate.py
function buildPreset(league: string, year: number): Preset {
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
  return {
    league, targetYear: year, sourceYear: year - 1, leagueAvg, homeAdvantage,
    promotedTeamTemplate: mean(wentDown), teams,
  }
}

// ── Run ─────────────────────────────────────────────────────────────────────

const agents = getKeys()
const total: Record<string, { n: number; logLoss: number; brier: number; hits: number; points: number }> = {}
for (const a of [...agents, BASE_RATE]) total[a] = { n: 0, logLoss: 0, brier: 0, hits: 0, points: 0 }

const add = (a: string, q: QualityResult) => {
  const t = total[a]
  t.n += q.n
  t.logLoss += (q.logLoss ?? 0) * q.n
  t.brier += (q.brier ?? 0) * q.n
  t.hits += (q.hitRate ?? 0) * q.n
  t.points += q.points
}

const started = Date.now()
for (const league of LEAGUES) {
  for (let year = FIRST_YEAR; year <= LAST_YEAR; year++) {
    const preset = buildPreset(league, year)
    const q = computeModelQuality(season(league, year), agents, () => ({ preset }))
    for (const [a, r] of Object.entries(q)) add(a, r)
  }
}

const summary = Object.fromEntries(
  Object.entries(total).map(([a, t]) => [
    a,
    {
      n: t.n,
      logLoss: +(t.logLoss / t.n).toFixed(4),
      brier: +(t.brier / t.n).toFixed(4),
      hitRate: +(t.hits / t.n).toFixed(4),
      pointsPerMatch: a === BASE_RATE ? null : +(t.points / t.n).toFixed(4),
    },
  ])
)

const pad = (s: string | number, n: number) => String(s).padStart(n)
console.log(`Backtest ${LEAGUES.join('+').toUpperCase()} ${FIRST_YEAR}–${LAST_YEAR}, ${summary[Dynamic].n} matches (${((Date.now() - started) / 1000).toFixed(1)} s)\n`)
console.log(`${'Modell'.padEnd(8)}${pad('Log-Loss', 10)}${pad('Brier', 8)}${pad('Treffer', 9)}${pad('Pkt/Sp', 8)}`)
for (const [a, s] of Object.entries(summary)) {
  const name = a === BASE_RATE ? 'Basis' : getShort(a)
  console.log(
    `${name.padEnd(8)}${pad(s.logLoss.toFixed(4), 10)}${pad(s.brier.toFixed(4), 8)}${pad((s.hitRate * 100).toFixed(1) + ' %', 9)}${pad(s.pointsPerMatch?.toFixed(3) ?? '–', 8)}`
  )
}

if (process.argv.includes('--update')) {
  writeFileSync(baselineUrl, JSON.stringify({ firstYear: FIRST_YEAR, lastYear: LAST_YEAR, leagues: LEAGUES, models: summary }, null, 2) + '\n')
  console.log('\nBaseline updated.')
  process.exit(0)
}

let baseline: { models: Record<string, { logLoss: number; pointsPerMatch: number | null }> }
try {
  baseline = JSON.parse(readFileSync(baselineUrl, 'utf8'))
} catch {
  console.error('\nNo baseline yet – run with --update.')
  process.exit(1)
}
const b = baseline.models[Dynamic]
const d = summary[Dynamic]
const failures: string[] = []
if (d.logLoss > b.logLoss + TOLERANCE.logLoss) failures.push(`log-loss ${d.logLoss} > baseline ${b.logLoss}`)
if ((d.pointsPerMatch ?? 0) < (b.pointsPerMatch ?? 0) - TOLERANCE.pointsPerMatch)
  failures.push(`points/match ${d.pointsPerMatch} < baseline ${b.pointsPerMatch}`)
if (failures.length) {
  console.error(`\n✗ dyn got worse: ${failures.join(', ')}`)
  process.exit(1)
}
console.log(`\n✓ dyn: log-loss ${d.logLoss} (baseline ${b.logLoss}), points/match ${d.pointsPerMatch} (baseline ${b.pointsPerMatch})`)
