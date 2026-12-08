// Run time of the season simulator: 10 000 paths for the second half of a
// BL1 season (153 open matches), the way the table outlook and the simulator
// view call it. Target (zielbild-v2.md §6): < 5 s on a phone. Phones are
// roughly 3–4× slower than a desktop CPU, so the desktop budget is 1.5 s.
//
//   npm run bench
import { leagueOutlookInput, simulateLeague } from '../src/model/index.ts'
import { season, buildPreset } from './backtest-lib.ts'

const PATHS = 10_000
// CI runners vary a lot; CI passes a larger budget that only catches big regressions
const BUDGET_MS = Number(process.env.BENCH_BUDGET_MS) || 1500
const RUNS = 3

const matchs = season('bl1', 2025).map((m) =>
  m.matchDayId <= 17 ? m : { ...m, fullTimeHome: null, fullTimeAway: null, isFinished: false }
)
const input = leagueOutlookInput(matchs, { preset: buildPreset('bl1', 2025), nPaths: PATHS })
if (!input) throw new Error('no open matches')

simulateLeague({ ...input, nPaths: 200 }) // warm-up
const times: number[] = []
for (let i = 0; i < RUNS; i++) {
  const t = performance.now()
  simulateLeague(input)
  times.push(performance.now() - t)
}
const best = Math.min(...times)
console.log(
  `Simulator: ${PATHS} Pfade, ${input.remainingMatches.length} offene Spiele: ${(best / 1000).toFixed(2)} s ` +
    `(bestes von ${RUNS}, Budget ${(BUDGET_MS / 1000).toFixed(1)} s ≈ 5 s auf dem Handy)`
)
if (best > BUDGET_MS) {
  console.error('✗ Simulator zu langsam')
  process.exit(1)
}
