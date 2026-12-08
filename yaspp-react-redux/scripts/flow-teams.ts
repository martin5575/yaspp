// Do some teams behave differently in certain match situations than the
// match-flow model expects? Per team and season, goals observed vs expected:
//
//   comeback  – own goals while behind
//   holding   – goals conceded while ahead (fewer = more stable)
//   late      – own goals from minute 76 on (76–90+)
//   lateConc  – goals conceded from minute 76 on
//
// Expected values come from the fitted flow model (dyn strength as base) and
// are scaled with the team's overall observed/expected ratio of that season,
// so a team that dyn underrates in general (e.g. a surprise champion) does
// not look strong in every situation. z = (O − E) / √E.
// Stability: does the deviation repeat in the next season (correlation)?
//
//   node scripts/flow-teams.ts [team id or name …]
import { readFileSync } from 'node:fs'
import { sliceRate, phaseOf, SLICES, type FlowParams } from '../src/model/index.ts'
import { matchCases, fitFlow, slicesOf } from './flow-lib.ts'
import { range } from './backtest-lib.ts'

const names = JSON.parse(readFileSync(new URL('../research/data/teams-bl.json', import.meta.url), 'utf8')) as Record<string, string>
const YEARS = range(2016, 2025)
const MIN_E = 5 // situations with fewer expected goals are not judged

const cases = matchCases(YEARS)
const fit = fitFlow(cases, { score: true, phases: 3, stakes: true })
const params: FlowParams = fit.params

type Metric = 'comeback' | 'holding' | 'late' | 'lateConc'
const METRICS: { key: Metric; label: string; good: 'high' | 'low' }[] = [
  { key: 'comeback', label: 'Tore bei Rückstand', good: 'high' },
  { key: 'holding', label: 'Gegentore bei Führung', good: 'low' },
  { key: 'late', label: 'Tore ab 76.', good: 'high' },
  { key: 'lateConc', label: 'Gegentore ab 76.', good: 'low' },
]
interface Cell { o: number; e: number }
interface TeamSeason {
  team: string
  league: string
  year: number
  matches: number
  for: Cell
  against: Cell
  m: Record<Metric, Cell>
}
const newCell = (): Cell => ({ o: 0, e: 0 })
const table = new Map<string, TeamSeason>()
const get = (team: string, league: string, year: number) => {
  const k = `${team}|${league}|${year}`
  let ts = table.get(k)
  if (!ts) {
    ts = { team, league, year, matches: 0, for: newCell(), against: newCell(), m: { comeback: newCell(), holding: newCell(), late: newCell(), lateConc: newCell() } }
    table.set(k, ts)
  }
  return ts
}

for (const c of cases) {
  const sl = slicesOf(c.match)
  if (!sl) continue
  const home = get(String(c.match.teamHomeId), c.league, c.year)
  const away = get(String(c.match.teamAwayId), c.league, c.year)
  home.matches++
  away.matches++
  const nh = new Array(SLICES).fill(0)
  const na = new Array(SLICES).fill(0)
  for (const g of sl) (g.home ? nh : na)[g.slice]++
  let h = 0
  let a = 0
  for (let t = 0; t < SLICES; t++) {
    const muH = sliceRate(c.baseHome, t, h - a, params, c.homeStakes)
    const muA = sliceRate(c.baseAway, t, a - h, params, c.awayStakes)
    const late = phaseOf(t, 3) === 2
    for (const [ts, d, oFor, eFor, oAg, eAg] of [
      [home, h - a, nh[t], muH, na[t], muA],
      [away, a - h, na[t], muA, nh[t], muH],
    ] as [TeamSeason, number, number, number, number, number][]) {
      ts.for.o += oFor; ts.for.e += eFor
      ts.against.o += oAg; ts.against.e += eAg
      if (d < 0) { ts.m.comeback.o += oFor; ts.m.comeback.e += eFor }
      if (d > 0) { ts.m.holding.o += oAg; ts.m.holding.e += eAg }
      if (late) {
        ts.m.late.o += oFor; ts.m.late.e += eFor
        ts.m.lateConc.o += oAg; ts.m.lateConc.e += eAg
      }
    }
    h += nh[t]
    a += na[t]
  }
}

// expected value of a situation, scaled with the team's overall ratio
const adjE = (ts: TeamSeason, k: Metric) => {
  const own = k === 'comeback' || k === 'late'
  const r = own ? ts.for.o / ts.for.e : ts.against.o / ts.against.e
  return ts.m[k].e * r
}
const z = (o: number, e: number) => (o - e) / Math.sqrt(e)
const name = (id: string) => names[id] ?? id
const seasonLabel = (y: number) => `${y}/${String(y + 1).slice(2)}`
const fmt = (ts: TeamSeason, k: Metric) => {
  const e = adjE(ts, k)
  return `${String(ts.m[k].o).padStart(3)} statt ${e.toFixed(1).padStart(5)}  (${(ts.m[k].o / e).toFixed(2)}×, z ${z(ts.m[k].o, e).toFixed(1).padStart(5)})`
}

const all = [...table.values()].filter((ts) => ts.matches >= 20)
const nTests = all.length * METRICS.length
console.log(`${all.length} Team-Saisons (${YEARS[0]}–${YEARS.at(-1)}, BL1+BL2, nur Spiele mit vollständigen Torminuten), ${fit.matches} Spiele\n`)

// ── 1. Signifikanz ─────────────────────────────────────────────────────────
console.log('1) Wie viele Abweichungen sind größer als Zufall?')
const BONF = 3.4 // |z| for p < 0.05 / ~1000 tests (Bonferroni)
for (const met of METRICS) {
  const zs = all.filter((ts) => adjE(ts, met.key) >= MIN_E).map((ts) => z(ts.m[met.key].o, adjE(ts, met.key)))
  const over2 = zs.filter((x) => Math.abs(x) > 1.96).length
  const sd = Math.sqrt(zs.reduce((s, x) => s + x * x, 0) / zs.length)
  console.log(`   ${met.label.padEnd(24)} |z| > 1,96: ${String(over2).padStart(3)} von ${zs.length} (Zufall: ≈ ${(0.05 * zs.length).toFixed(0)}), Streuung der z ${sd.toFixed(2)} (Zufall: 1,00), |z| > ${BONF}: ${zs.filter((x) => Math.abs(x) > BONF).length}`)
}
console.log(`   (${nTests} Tests: einzelne |z| > 1,96 sind bei so vielen Tests normal; erst |z| > ${BONF} hält einer Bonferroni-Korrektur stand.)`)

// ── 2. Stabilität ──────────────────────────────────────────────────────────
console.log('\n2) Wiederholt sich die Abweichung in der Folgesaison? (Korrelation der log-Verhältnisse)')
const byTeamYear = new Map(all.map((ts) => [`${ts.team}|${ts.year}`, ts]))
for (const met of METRICS) {
  const xs: number[] = []
  const ys: number[] = []
  for (const ts of all) {
    const next = byTeamYear.get(`${ts.team}|${ts.year + 1}`)
    if (!next) continue
    const e1 = adjE(ts, met.key)
    const e2 = adjE(next, met.key)
    if (e1 < MIN_E || e2 < MIN_E) continue
    xs.push(Math.log((ts.m[met.key].o + 0.5) / e1))
    ys.push(Math.log((next.m[met.key].o + 0.5) / e2))
  }
  const r = corr(xs, ys)
  const t = (r * Math.sqrt(xs.length - 2)) / Math.sqrt(1 - r * r)
  console.log(`   ${met.label.padEnd(24)} r = ${r.toFixed(2).padStart(5)}  (n = ${xs.length} Paare, t = ${t.toFixed(1)}${Math.abs(t) > 1.96 ? ', signifikant' : ', nicht signifikant'})`)
}

// ── 3. Teams über alle Saisons ─────────────────────────────────────────────
console.log('\n3) Teams über alle Saisons zusammen (mind. 4 Saisons), stärkste Abweichungen:')
const pooled = new Map<string, { seasons: number; m: Record<Metric, Cell> }>()
for (const ts of all) {
  const p = pooled.get(ts.team) ?? { seasons: 0, m: { comeback: newCell(), holding: newCell(), late: newCell(), lateConc: newCell() } }
  p.seasons++
  for (const met of METRICS) {
    p.m[met.key].o += ts.m[met.key].o
    p.m[met.key].e += adjE(ts, met.key)
  }
  pooled.set(ts.team, p)
}
for (const met of METRICS) {
  const list = [...pooled.entries()].filter(([, p]) => p.seasons >= 4).map(([id, p]) => ({ id, ...p.m[met.key], z: z(p.m[met.key].o, p.m[met.key].e) }))
  list.sort((a, b) => b.z - a.z)
  const show = (x: (typeof list)[0]) => `${name(x.id)} ${(x.o / x.e).toFixed(2)}× (z ${x.z.toFixed(1)})`
  console.log(`   ${met.label}: oben ${list.slice(0, 3).map(show).join(', ')} · unten ${list.slice(-3).reverse().map(show).join(', ')}`)
}

// ── 4. Ausgewählte Teams ───────────────────────────────────────────────────
const wanted = process.argv.slice(2)
const ids = wanted.length
  ? wanted.map((w) => (names[w] ? w : Object.keys(names).find((id) => names[id].toLowerCase() === w.toLowerCase()) ?? w))
  : ['40', '6']
for (const id of ids) {
  console.log(`\n4) ${name(id)} je Saison (Tore tatsächlich statt erwartet, bereinigt um die Gesamtleistung):`)
  for (const ts of all.filter((x) => x.team === id).sort((a, b) => a.year - b.year)) {
    const overall = `gesamt ${(ts.for.o / ts.for.e).toFixed(2)}× Tore, ${(ts.against.o / ts.against.e).toFixed(2)}× Gegentore`
    console.log(`   ${seasonLabel(ts.year)} ${ts.league.toUpperCase()} (${ts.matches} Sp., ${overall})`)
    for (const met of METRICS) console.log(`      ${met.label.padEnd(24)} ${fmt(ts, met.key)}`)
  }
}

function corr(x: number[], y: number[]): number {
  const n = x.length
  const mx = x.reduce((s, v) => s + v, 0) / n
  const my = y.reduce((s, v) => s + v, 0) / n
  let sxy = 0
  let sxx = 0
  let syy = 0
  for (let i = 0; i < n; i++) {
    sxy += (x[i] - mx) * (y[i] - my)
    sxx += (x[i] - mx) ** 2
    syy += (y[i] - my) ** 2
  }
  return sxy / Math.sqrt(sxx * syy)
}
