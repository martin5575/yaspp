// Backtest of all prediction models over BL1 + BL2, walk-forward per matchday,
// with the previous season as preset (see backtest-lib.ts).
//
//   npm run backtest            → table + check against scripts/backtest-baseline.json
//   npm run backtest -- --update → write the current values as the new baseline
//
// Fails (exit 1) when dyn gets worse than the baseline in log-loss, Kicktipp
// points or calibration. Data: research/data/matches-bl.json
// (scripts/fetch-backtest-data.mjs).
import { readFileSync, writeFileSync } from 'node:fs'
import { getKeys, getShort, BASE_RATE, Dynamic, Flow } from '../src/model/index.ts'
import { evaluate, range, FIRST_YEAR, LAST_YEAR, LEAGUES, TRAIN_YEARS, TEST_YEARS, CALIBRATION_MIN_N, type Summary } from './backtest-lib.ts'

// Allowed slack before the check fails (the data is fixed, so this only
// absorbs rounding and floating-point differences between platforms)
const TOLERANCE = { logLoss: 0.0005, pointsPerMatch: 0.002, calibrationError: 0.002 }
// Targets from zielbild-v2.md §6 (reported, not enforced). Points per league
// since V2.9: BL2 is clearly harder to predict, so one target over both
// leagues mostly measured the league mix.
const TARGET = { logLoss: 1.04, calibrationError: 0.03 }
const POINTS_TARGET: Record<string, number> = { bl1: 1.33, bl2: 1.22 }

const baselineUrl = new URL('./backtest-baseline.json', import.meta.url)

const started = Date.now()
const summary = evaluate(getKeys())
const seconds = ((Date.now() - started) / 1000).toFixed(1)

const pad = (s: string | number, n: number) => String(s).padStart(n)
const pctPt = (x: number) => `${(x * 100).toFixed(1)} pp`
console.log(`Backtest ${LEAGUES.join('+').toUpperCase()} ${FIRST_YEAR}–${LAST_YEAR}, ${summary[Dynamic].n} matches (${seconds} s)\n`)
console.log(`${'Modell'.padEnd(8)}${pad('Log-Loss', 10)}${pad('Brier', 8)}${pad('Treffer', 9)}${pad('Pkt/Sp', 8)}${pad('Kalib.', 9)}`)
for (const [a, s] of Object.entries(summary)) {
  const name = a === BASE_RATE ? 'Basis' : getShort(a)
  console.log(
    `${name.padEnd(8)}${pad(s.logLoss.toFixed(4), 10)}${pad(s.brier.toFixed(4), 8)}${pad((s.hitRate * 100).toFixed(1) + ' %', 9)}${pad(s.pointsPerMatch?.toFixed(3) ?? '–', 8)}${pad(pctPt(s.calibrationError), 9)}`
  )
}

const d = summary[Dynamic]
console.log(`\nKalibrierung dyn (Bereiche mit ≥ ${CALIBRATION_MIN_N} Prognosen):`)
for (const b of d.calibration) {
  const mark = b.n < CALIBRATION_MIN_N ? '  (zu wenige)' : ''
  console.log(`  ${pad(b.bin * 10, 3)}–${pad((b.bin + 1) * 10, 3)} %  vorhergesagt ${pad((b.predicted * 100).toFixed(1), 5)} %  eingetreten ${pad((b.observed * 100).toFixed(1), 5)} %  n = ${b.n}${mark}`)
}

const split = (years: number[]) => evaluate([Dynamic], { years })[Dynamic]
const train = split(TRAIN_YEARS)
const test = split(TEST_YEARS)
const line = (label: string, s: Summary) =>
  `  ${label.padEnd(22)}${pad(s.logLoss.toFixed(4), 8)}${pad(s.pointsPerMatch!.toFixed(3), 8)}${pad(pctPt(s.calibrationError), 9)}`
console.log(`\ndyn nach Saisons${pad('Log-Loss', 16)}${pad('Pkt/Sp', 8)}${pad('Kalib.', 9)}`)
console.log(line(`Training ${TRAIN_YEARS[0]}–${TRAIN_YEARS.at(-1)}`, train))
console.log(line(`Prüfung ${TEST_YEARS[0]}–${TEST_YEARS.at(-1)}`, test))

const byLeague = Object.fromEntries(LEAGUES.map((l) => [l, evaluate([Dynamic], { leagues: [l] })[Dynamic]]))
console.log(`\ndyn nach Ligen${pad('Log-Loss', 18)}${pad('Pkt/Sp', 8)}${pad('Kalib.', 9)}`)
for (const [l, s] of Object.entries(byLeague)) console.log(line(l.toUpperCase(), s))

// Paired comparison on the same matches: per league season the points of
// sv minus dyn; the spread over the seasons gives the standard error.
const diffs = LEAGUES.flatMap((l) =>
  range(FIRST_YEAR, LAST_YEAR).map((y) => {
    const q = evaluate([Dynamic, Flow], { leagues: [l], years: [y] })
    return { n: q[Dynamic].n, d: q[Flow].pointsPerMatch! - q[Dynamic].pointsPerMatch! }
  })
)
const nAll = diffs.reduce((a, x) => a + x.n, 0)
const mean = diffs.reduce((a, x) => a + x.n * x.d, 0) / nAll
const se = Math.sqrt(diffs.reduce((a, x) => a + x.n * (x.d - mean) ** 2, 0) / nAll / (diffs.length - 1))
console.log(`\nsv − dyn, Punkte auf denselben Spielen: ${mean >= 0 ? '+' : ''}${mean.toFixed(3)} ± ${se.toFixed(3)} (Standardfehler über ${diffs.length} Saisons)`)

const target = (ok: boolean) => (ok ? '✓' : '✗')
console.log(
  `\nZiele: Log-Loss ≤ ${TARGET.logLoss} ${target(d.logLoss <= TARGET.logLoss)}, ` +
    Object.entries(POINTS_TARGET)
      .map(([l, t]) => `Punkte ${l.toUpperCase()} ≥ ${t} ${target((byLeague[l]?.pointsPerMatch ?? 0) >= t)}, `)
      .join('') +
    `Kalibrierung ≤ ${pctPt(TARGET.calibrationError)} ${target(d.calibrationError <= TARGET.calibrationError)}`
)

const forBaseline = Object.fromEntries(Object.entries(summary).map(([a, { calibration, ...s }]) => [a, s]))

if (process.argv.includes('--update')) {
  writeFileSync(
    baselineUrl,
    JSON.stringify({ firstYear: FIRST_YEAR, lastYear: LAST_YEAR, leagues: LEAGUES, models: forBaseline }, null, 2) + '\n'
  )
  console.log('\nBaseline updated.')
  process.exit(0)
}

let baseline: { models: Record<string, { logLoss: number; pointsPerMatch: number | null; calibrationError?: number }> }
try {
  baseline = JSON.parse(readFileSync(baselineUrl, 'utf8'))
} catch {
  console.error('\nNo baseline yet – run with --update.')
  process.exit(1)
}
const b = baseline.models[Dynamic]
const failures: string[] = []
if (d.logLoss > b.logLoss + TOLERANCE.logLoss) failures.push(`log-loss ${d.logLoss} > baseline ${b.logLoss}`)
if ((d.pointsPerMatch ?? 0) < (b.pointsPerMatch ?? 0) - TOLERANCE.pointsPerMatch)
  failures.push(`points/match ${d.pointsPerMatch} < baseline ${b.pointsPerMatch}`)
if (b.calibrationError != null && d.calibrationError > b.calibrationError + TOLERANCE.calibrationError)
  failures.push(`calibration error ${d.calibrationError} > baseline ${b.calibrationError}`)
if (failures.length) {
  console.error(`\n✗ dyn got worse: ${failures.join(', ')}`)
  process.exit(1)
}
console.log(
  `\n✓ dyn: log-loss ${d.logLoss} (baseline ${b.logLoss}), points/match ${d.pointsPerMatch} (baseline ${b.pointsPerMatch}), ` +
    `calibration ${d.calibrationError} (baseline ${b.calibrationError ?? '–'})`
)
