// Run time of the season simulator for the second half of a BL1 season
// (153 open matches), the way the table outlook and the simulator view call it.
//   - 10 000 paths: < 5 s on a phone (zielbild-v2.md §6). Phones are roughly
//     3–4× slower than a desktop CPU, so the desktop budget is 1.5 s.
//   - what-if (zielbild-v3.md §5): 5 000 paths with a set result < 1 s.
//   - key matches: recording the 9 matches of the next matchday costs ≤ 20 %.
//   - season course (zielbild-v3.md §5): the curve of a whole season < 5 s.
//
//   npm run bench
import {
  leagueOutlookInput, simulateLeague, simulateLeagueDetailed, chancesBefore, courseMatchDays, COURSE_PATHS, type LeagueInput,
} from '../src/model/index.ts'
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
const bestOf = (run: () => void) => {
  const times: number[] = []
  for (let i = 0; i < RUNS; i++) {
    const t = performance.now()
    run()
    times.push(performance.now() - t)
  }
  return Math.min(...times)
}
const s = (ms: number) => `${(ms / 1000).toFixed(2)} s`
let failed = false

const best = bestOf(() => simulateLeague(input))
console.log(
  `Simulator: ${PATHS} Pfade, ${input.remainingMatches.length} offene Spiele: ${s(best)} ` +
    `(bestes von ${RUNS}, Budget ${s(BUDGET_MS)} ≈ 5 s auf dem Handy)`
)
if (best > BUDGET_MS) {
  console.error('✗ Simulator zu langsam')
  failed = true
}

// what-if: the first open match set to a home win
const WHAT_IF_PATHS = 5000
const WHAT_IF_BUDGET_MS = (BUDGET_MS / 1500) * 1000
const first = input.remainingMatches[0]
const whatIf: LeagueInput = { ...input, nPaths: WHAT_IF_PATHS, fixedResults: { [String(first.id)]: { outcome: 'H' } } }
const tWhatIf = bestOf(() => simulateLeague(whatIf))
console.log(`Was-wäre-wenn: ${WHAT_IF_PATHS} Pfade mit festgesetztem Spiel: ${s(tWhatIf)} (Budget ${s(WHAT_IF_BUDGET_MS)})`)
if (tWhatIf > WHAT_IF_BUDGET_MS) {
  console.error('✗ Was-wäre-wenn zu langsam')
  failed = true
}

// key matches: track the next matchday
const nextDay = Math.min(...input.remainingMatches.map((m) => m.matchDayId))
const track = input.remainingMatches.filter((m) => m.matchDayId === nextDay).map((m) => m.id!)
const plain = bestOf(() => simulateLeagueDetailed(input))
const tracked = bestOf(() => simulateLeagueDetailed({ ...input, trackMatches: track }))
const extra = tracked / plain - 1
// timings on shared CI runners vary too much for a 20 % comparison
const EXTRA_LIMIT = process.env.BENCH_BUDGET_MS ? 0.5 : 0.2
console.log(`Schlüsselspiele: ${track.length} Spiele aufgezeichnet: ${s(tracked)} statt ${s(plain)} (+${Math.round(extra * 100)} %, Ziel ≤ 20 %)`)
if (extra > EXTRA_LIMIT) {
  console.error('✗ Aufzeichnung der Schlüsselspiele zu teuer')
  failed = true
}

// season course: one simulation per played matchday of a whole season
const full = season('bl1', 2025)
const preset = buildPreset('bl1', 2025)
const days = courseMatchDays(full, true)
const COURSE_BUDGET_MS = (BUDGET_MS / 1500) * 5000
const t0 = performance.now()
for (const d of days) chancesBefore(full, d + 1, { preset, nPaths: COURSE_PATHS })
const tCourse = performance.now() - t0
console.log(`Saisonverlauf: ${days.length} Punkte à ${COURSE_PATHS} Pfade: ${s(tCourse)} (Budget ${s(COURSE_BUDGET_MS)})`)
if (tCourse > COURSE_BUDGET_MS) {
  console.error('✗ Saisonverlauf zu langsam')
  failed = true
}
if (failed) process.exit(1)
