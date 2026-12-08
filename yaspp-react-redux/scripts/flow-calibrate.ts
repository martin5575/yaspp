// Fits the match-flow factors on the training seasons and compares the model
// with dyn on training and hold-out seasons.
//
//   node scripts/flow-calibrate.ts            → steps: time → + score → + stakes
//   node scripts/flow-calibrate.ts --write    → also writes research/flow/flow-params.json
import { writeFileSync, mkdirSync } from 'node:fs'
import { sliceLabel, SLICES } from '../src/model/index.ts'
import { matchCases, fitFlow, compare, observedDraws, type EvalResult } from './flow-lib.ts'
import { TRAIN_YEARS, TEST_YEARS } from './backtest-lib.ts'

const shrink = Number(process.argv.find((a) => a.startsWith('shrink='))?.slice(7) ?? NaN)
const dynParams = Number.isFinite(shrink) ? { shrink } : {}
const t0 = Date.now()
const train = matchCases(TRAIN_YEARS, dynParams)
const test = matchCases(TEST_YEARS, dynParams)
console.log(`Spiele: Training ${train.length}, Prüfung ${test.length}${Number.isFinite(shrink) ? `, shrink ${shrink}` : ''} (${((Date.now() - t0) / 1000).toFixed(1)} s)`)
console.log(`Unentschieden tatsächlich: Training ${(observedDraws(train) * 100).toFixed(1)} %, Prüfung ${(observedDraws(test) * 100).toFixed(1)} %\n`)

const f = (r: EvalResult) =>
  `${r.logLoss.toFixed(4)}  ${r.pointsPerMatch.toFixed(3)}  ${(r.calibrationError * 100).toFixed(1).padStart(4)} pp  X ${(r.drawShare * 100).toFixed(1)} %  exakt ${(r.exactHits * 100).toFixed(1)} %`

const steps = [
  { name: 'nur Zeit', opts: { score: false, stakes: false } },
  { name: '+ Spielstand', opts: { score: true, stakes: false } },
  { name: '+ Saisonphase', opts: { score: true, stakes: true } },
  { name: '3 Spielphasen', opts: { score: true, phases: 3, stakes: true } },
]
let last
for (const step of steps) {
  const fit = fitFlow(train, step.opts)
  const tr = compare(train, fit.params)
  const te = compare(test, fit.params)
  if (step === steps[0]) {
    console.log(`${'Modell'.padEnd(16)}Training: LL      Pkt    Kalib.            | Prüfung`)
    console.log(`${'dyn'.padEnd(16)}${f(tr.dyn)} | ${f(te.dyn)}`)
  }
  console.log(`${step.name.padEnd(16)}${f(tr.flow)} | ${f(te.flow)}   ΔPkt Prüfung ${te.pointsDiff.mean.toFixed(4)} ± ${te.pointsDiff.se.toFixed(4)}`)
  last = { fit, step }
}

// Rolling: the factors for season y come from the three seasons before it
// (walk-forward), so the longer stoppage times since 2023 are picked up.
const ROLL = 3
const allCases = matchCases([...TRAIN_YEARS, ...TEST_YEARS], dynParams)
const rollOpts = { score: true, stakes: process.argv.includes('--stakes') }
const rolled = TEST_YEARS.map((y) => {
  const fit = fitFlow(allCases.filter((c) => c.year >= y - ROLL && c.year < y), rollOpts)
  return { y, cases: allCases.filter((c) => c.year === y), params: fit.params }
})
{
  // merge per-year comparisons by recomputing on all test cases with their year's params
  let dynLL = 0, flowLL = 0, n = 0, dynPts = 0, flowPts = 0
  const diffs: number[] = []
  for (const r of rolled) {
    const c = compare(r.cases, r.params)
    dynLL += c.dyn.logLoss * c.dyn.n; flowLL += c.flow.logLoss * c.flow.n; n += c.dyn.n
    dynPts += c.dyn.pointsPerMatch * c.dyn.n; flowPts += c.flow.pointsPerMatch * c.flow.n
    diffs.push(c.pointsDiff.mean)
    console.log(`  ${r.y}: dyn ${c.dyn.logLoss.toFixed(4)} / ${c.dyn.pointsPerMatch.toFixed(3)}   Spielverlauf ${c.flow.logLoss.toFixed(4)} / ${c.flow.pointsPerMatch.toFixed(3)}   90+ ${(r.params.time[19] / r.params.time.reduce((a, b) => a + b) * 100).toFixed(1)} %`)
  }
  console.log(`Rollierend (${ROLL} Vorsaisons${rollOpts.stakes ? ', mit Saisonphase' : ''}), Prüfung ${TEST_YEARS[0]}–${TEST_YEARS.at(-1)}: dyn ${(dynLL / n).toFixed(4)} / ${(dynPts / n).toFixed(3)}   Spielverlauf ${(flowLL / n).toFixed(4)} / ${(flowPts / n).toFixed(3)}`)
}

const p = last!.fit.params
console.log(`\nKalibriert auf ${last!.fit.matches} Spielen mit vollständigen Torminuten (Saisonphase: ${last!.fit.stakeObs} Abschnitte)`)
console.log('Zeit (Anteil der Tore je Abschnitt bei Basis 1):')
console.log('  ' + Array.from({ length: SLICES }, (_, t) => `${sliceLabel(t)} ${(p.time[t] * 100).toFixed(1)}`).join(' · '))
console.log('Spielstand (Faktor nach Tordifferenz aus Sicht des Teams, −3 … +3):')
for (const [i, row] of p.score.entries()) console.log(`  ${['1. HZ', '46–75', '76–90+'][i]}: ${row.map((x) => x.toFixed(2)).join('  ')}`)
console.log(`Saisonphase (Platz in Gefahr/in Reichweite, Remis oder −1): ${p.stakes!.toFixed(3)}`)

if (process.argv.includes('--write')) {
  mkdirSync(new URL('../research/flow/', import.meta.url), { recursive: true })
  const round = (x: number) => +x.toFixed(5)
  writeFileSync(
    new URL('../research/flow/flow-params.json', import.meta.url),
    JSON.stringify({ trainedOn: TRAIN_YEARS, time: p.time.map(round), score: p.score.map((r) => r.map(round)), stakes: round(p.stakes!) }, null, 2) + '\n'
  )
  console.log('\nresearch/flow/flow-params.json geschrieben.')
}

// Factors for the app: the most recent seasons (longer stoppage times since
// 2023), score effect in 3 phases, without the season phase (the app does
// not know the zones inside calcStats).
if (process.argv.includes('--app')) {
  const APP_YEARS = [2022, 2023, 2024, 2025]
  const fit = fitFlow(matchCases(APP_YEARS, dynParams), { score: true, phases: 3, stakes: false })
  const r = (x: number) => +x.toFixed(4)
  const body = `// Generated by \`npm run flow -- --app\` (scripts/flow-calibrate.ts): match-flow
// factors fitted on BL1+BL2 ${APP_YEARS[0]}–${APP_YEARS.at(-1)} (${fit.matches} matches with complete goal times).
// time: share of a team's expected goals per slice (20 slices, see flow.ts);
// score: factor by goal difference −3…+3 for first half, 46–75, 76–90+.
import type { FlowParams } from './flow.ts'

export const FLOW_PARAMS: FlowParams = {
  time: [${fit.params.time.map(r).join(', ')}],
  score: [
${fit.params.score.map((row) => `    [${row.map(r).join(', ')}],`).join('\n')}
  ],
  stakes: 1,
}
`
  writeFileSync(new URL('../src/model/flowParams.ts', import.meta.url), body)
  console.log(`\nsrc/model/flowParams.ts geschrieben (${fit.matches} Spiele ${APP_YEARS[0]}–${APP_YEARS.at(-1)}).`)
}
