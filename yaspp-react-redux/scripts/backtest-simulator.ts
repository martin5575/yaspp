// Backtest of the season simulator (zielbild-v3.md §3.3): how good were the
// chances for champion and relegation from matchday 17 on? For every
// BL1/BL2 season 2016–2025 and every matchday 17…34 the end of season is
// simulated with only what was known before that matchday (seasonAsOf,
// previous season as preset), and compared with the real final table.
//
//   npm run backtest:sim             → table + check against the baseline
//   npm run backtest:sim -- --update → write the current values as the baseline
//
// Measure: Brier score per team and matchday, (p − outcome)² with outcome
// 1 or 0. Reference: the table at that time (leader = champion, the bottom
// teams = relegated, with certainty). Fails (exit 1) when the simulator gets
// worse than the baseline. Seeded random numbers, so runs are repeatable.
import { readFileSync, writeFileSync } from 'node:fs'
import { chancesBefore, chanceOf, finalPositions, seasonAsOf, getSeasonTeamIds } from '../src/model/index.ts'
import { getZones } from '../src/services/leagues.ts'
import { buildPreset, season, range, FIRST_YEAR, LAST_YEAR, LEAGUES } from './backtest-lib.ts'

const FROM_MATCHDAY = 17
const N_PATHS = 1000
// relative slack before the check fails (only platform differences)
const TOLERANCE = 0.02
const baselineUrl = new URL('./backtest-simulator-baseline.json', import.meta.url)

const mulberry32 = (seed: number) => () => {
  seed |= 0
  seed = (seed + 0x6d2b79f5) | 0
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}

type Goal = 'champion' | 'relegation'
interface Acc { n: number; sim: number; table: number }
const acc = () => ({ n: 0, sim: 0, table: 0 })
const total: Record<Goal, Acc> = { champion: acc(), relegation: acc() }
const byLeague: Record<string, Record<Goal, Acc>> = {}
const byPhase: Record<string, Record<Goal, Acc>> = {}
const PHASES = [[17, 22], [23, 28], [29, 34]]
const phaseOf = (d: number) => PHASES.find(([a, b]) => d >= a && d <= b)!.join('–')

const started = Date.now()
for (const league of LEAGUES) {
  byLeague[league] = { champion: acc(), relegation: acc() }
  const down = getZones(league).find((z) => z.id === 'down')!
  for (const year of range(FIRST_YEAR, LAST_YEAR)) {
    const matches = season(league, year)
    const teamIds = getSeasonTeamIds(matches)
    const final = finalPositions(matches)
    const rankOf = (order: string[], id: string) => order.indexOf(id) + 1
    const preset = buildPreset(league, year)
    const lastDay = Math.max(...matches.map((m) => m.matchDayId))
    for (let day = FROM_MATCHDAY; day <= lastDay; day++) {
      const c = chancesBefore(matches, day, { preset, nPaths: N_PATHS }, mulberry32(year * 100 + day + (league === 'bl2' ? 7 : 0)))!
      const table = finalPositions(seasonAsOf(matches, day))
      for (const id of teamIds) {
        const goals: [Goal, number, number][] = [['champion', 1, 1], ['relegation', down.from, down.to]]
        for (const [goal, from, to] of goals) {
          const y = rankOf(final, id) >= from && rankOf(final, id) <= to ? 1 : 0
          const p = chanceOf(c, id, from, to)
          const t = rankOf(table, id) >= from && rankOf(table, id) <= to ? 1 : 0
          for (const a of [total[goal], byLeague[league][goal], (byPhase[phaseOf(day)] ??= { champion: acc(), relegation: acc() })[goal]]) {
            a.n++
            a.sim += (p - y) ** 2
            a.table += (t - y) ** 2
          }
        }
      }
    }
  }
}
const seconds = ((Date.now() - started) / 1000).toFixed(1)

const brier = (a: Acc) => a.sim / a.n
const tableBrier = (a: Acc) => a.table / a.n
const f = (x: number) => x.toFixed(4)
const skill = (a: Acc) => `${Math.round(100 * (1 - a.sim / a.table))} %`
const row = (label: string, r: Record<Goal, Acc>) =>
  `  ${label.padEnd(10)}${f(brier(r.champion)).padStart(9)}${f(tableBrier(r.champion)).padStart(9)}${skill(r.champion).padStart(8)}` +
  `${f(brier(r.relegation)).padStart(11)}${f(tableBrier(r.relegation)).padStart(9)}${skill(r.relegation).padStart(8)}`

console.log(`Simulator-Backtest ${LEAGUES.join('+').toUpperCase()} ${FIRST_YEAR}–${LAST_YEAR}, ab Spieltag ${FROM_MATCHDAY}, ${N_PATHS} Pfade (${seconds} s)`)
console.log(`Brier-Score pro Team und Spieltag (kleiner = besser); Tabelle = Stand zu dem Zeitpunkt als sichere Prognose\n`)
console.log(`  ${''.padEnd(10)}${'Meister'.padStart(9)}${'Tabelle'.padStart(9)}${'besser'.padStart(8)}${'Abstieg'.padStart(11)}${'Tabelle'.padStart(9)}${'besser'.padStart(8)}`)
console.log(row('gesamt', total))
for (const [l, r] of Object.entries(byLeague)) console.log(row(l.toUpperCase(), r))
for (const [p, r] of Object.entries(byPhase)) console.log(row(`Sp. ${p}`, r))

const current = { champion: +f(brier(total.champion)), relegation: +f(brier(total.relegation)) }
if (process.argv.includes('--update')) {
  writeFileSync(baselineUrl, JSON.stringify({ firstYear: FIRST_YEAR, lastYear: LAST_YEAR, fromMatchDay: FROM_MATCHDAY, nPaths: N_PATHS, brier: current }, null, 2) + '\n')
  console.log('\nBaseline updated.')
  process.exit(0)
}
let base: { brier: Record<Goal, number> }
try {
  base = JSON.parse(readFileSync(baselineUrl, 'utf8'))
} catch {
  console.error('\nNo baseline yet – run with --update.')
  process.exit(1)
}
const failures = (Object.keys(current) as Goal[]).filter((g) => current[g] > base.brier[g] * (1 + TOLERANCE))
if (failures.length) {
  console.error(`\n✗ Simulator schlechter: ${failures.map((g) => `${g} ${current[g]} > ${base.brier[g]}`).join(', ')}`)
  process.exit(1)
}
console.log(`\n✓ Simulator: Meister ${current.champion} (Baseline ${base.brier.champion}), Abstieg ${current.relegation} (Baseline ${base.brier.relegation})`)
