// Parameter search for dyn on the training seasons (backtest-lib TRAIN_YEARS),
// with the hold-out seasons shown for the best candidates.
//
//   node scripts/tune.ts                       → default grid
//   node scripts/tune.ts shrink=0.7,0.8,0.9 alpha=0.1,0.35 adjusted=0,1
//
// Every argument name=v1,v2,… replaces the grid for that parameter. Ranking by
// log-loss on the training seasons; Kicktipp points and calibration are shown.
import { Dynamic, DEFAULT_ALPHA, DEFAULT_RECENT_N, DEFAULT_PRIOR_WEIGHT } from '../src/model/index.ts'
import type { PredictParams } from '../src/model/index.ts'
import { evaluate, TRAIN_YEARS, TEST_YEARS, type Summary } from './backtest-lib.ts'

const grid: Record<string, number[]> = {
  shrink: [0.7, 0.8, 0.9, 1],
  presetShrink: [0.6, 0.8, 1],
  priorWeight: [DEFAULT_PRIOR_WEIGHT],
  alpha: [DEFAULT_ALPHA],
  recentN: [DEFAULT_RECENT_N],
  // 1 = opponent-adjusted ratings (default since V2.7), 0 = plain season averages
  adjusted: [1],
  // half-life of a game's weight in days, 0 = none
  halfLife: [0],
}
for (const arg of process.argv.slice(2)) {
  const [k, v] = arg.split('=')
  if (!(k in grid) || !v) throw new Error(`unknown argument ${arg} (known: ${Object.keys(grid).join(', ')})`)
  grid[k] = v.split(',').map(Number)
}

const combos: PredictParams[] = Object.entries(grid).reduce<PredictParams[]>(
  (acc, [k, vs]) => acc.flatMap((c) => vs.map((v) => ({ ...c, [k]: k === 'adjusted' ? v === 1 : v }))),
  [{}]
)

const run = (params: PredictParams, years: number[]): Summary => evaluate([Dynamic], { years, paramsFor: () => params })[Dynamic]

const started = Date.now()
const results = combos.map((params) => ({ params, train: run(params, TRAIN_YEARS) }))
results.sort((a, b) => a.train.logLoss - b.train.logLoss)

const fmt = (s: Summary) =>
  `${s.logLoss.toFixed(4)}  ${s.pointsPerMatch!.toFixed(3)}  ${(s.calibrationError * 100).toFixed(1).padStart(4)} pp`
const keys = Object.keys(grid)
console.log(`${combos.length} Kombinationen, Training ${TRAIN_YEARS[0]}–${TRAIN_YEARS.at(-1)} (${((Date.now() - started) / 1000).toFixed(0)} s)\n`)
console.log(`${keys.map((k) => k.padStart(12)).join('')}   Training: LL     Pkt   Kalib.  | Prüfung: LL     Pkt   Kalib.`)
for (const [i, r] of results.entries()) {
  const test = i < 10 ? ` | ${fmt(run(r.params, TEST_YEARS))}` : ''
  console.log(`${keys.map((k) => String((r.params as Record<string, number>)[k]).padStart(12)).join('')}   ${fmt(r.train)}${test}`)
}
