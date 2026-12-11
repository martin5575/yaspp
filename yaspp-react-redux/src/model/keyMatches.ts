// Key matches of a matchday (zielbild-v3.md §3.2): how much the outcome of a
// match moves the chances of the season goals. Works on the per-outcome final
// positions that simulateLeagueDetailed records for tracked matches, so one
// simulation run answers it for all matches of the matchday.
import type { LeagueSimulation, TrackedOutcome } from './simulate.ts'

// A season goal as a range of final positions (champion 1–1, CL 1–4, …)
export interface SeasonGoal {
  id: string
  from: number
  to: number
}

export interface KeyEffect {
  team: string
  goal: SeasonGoal
  // chance of the goal when the match ends in this outcome
  ifHome: number
  ifDraw: number | null
  ifAway: number
}

export interface KeyMatch {
  matchId: string
  // Σ over teams and goals of |chance if home win − chance if away win|
  importance: number
  // the team and goal with the largest swing
  top: KeyEffect | null
}

// fewer paths than this for an outcome give no reliable conditional chance
export const MIN_OUTCOME_PATHS = 50

export const goalShare = (t: TrackedOutcome, team: string, goal: SeasonGoal): number => {
  if (!t.n) return 0
  const pc = t.positionCounts[team]
  if (!pc) return 0
  let k = 0
  for (let p = goal.from; p <= goal.to; p++) k += pc[p] || 0
  return k / t.n
}

// Key matches, most important first. Matches whose home win or away win is
// (almost) never simulated – e.g. set to a result – get importance 0.
export function rankKeyMatches(tracked: LeagueSimulation['tracked'], goals: SeasonGoal[]): KeyMatch[] {
  const out: KeyMatch[] = []
  for (const [matchId, t] of Object.entries(tracked)) {
    if (t.H.n < MIN_OUTCOME_PATHS || t.A.n < MIN_OUTCOME_PATHS) {
      out.push({ matchId, importance: 0, top: null })
      continue
    }
    let importance = 0
    let top: KeyEffect | null = null
    let topSwing = 0
    for (const team of Object.keys(t.H.positionCounts)) {
      for (const goal of goals) {
        const ifHome = goalShare(t.H, team, goal)
        const ifAway = goalShare(t.A, team, goal)
        const swing = Math.abs(ifHome - ifAway)
        importance += swing
        if (swing > topSwing) {
          topSwing = swing
          top = { team, goal, ifHome, ifAway, ifDraw: t.D.n >= MIN_OUTCOME_PATHS ? goalShare(t.D, team, goal) : null }
        }
      }
    }
    out.push({ matchId, importance, top })
  }
  return out.sort((a, b) => b.importance - a.importance)
}

// Changes below this are noise of the simulation and not shown as a key effect
export const MIN_SWING = 0.03

const pct = (x: number) => `${Math.round(100 * x)} %`

// "Entscheidet vor allem den Abstieg: Bochum 41 % bei Sieg, 19 % bei Niederlage"
// goalPhrase: "den Abstieg", "die Meisterschaft", …
export function keyMatchSentence(
  km: KeyMatch,
  homeId: string,
  awayId: string,
  teamName: (id: string) => string,
  goalPhrase: (goal: SeasonGoal) => string
): string {
  const e = km.top
  if (!e || Math.abs(e.ifHome - e.ifAway) < MIN_SWING) return 'Ändert an den Saisonzielen kaum etwas.'
  const name = teamName(e.team)
  const head = `Entscheidet vor allem ${goalPhrase(e.goal)}: ${name}`
  if (e.team === homeId) return `${head} ${pct(e.ifHome)} bei Sieg, ${pct(e.ifAway)} bei Niederlage`
  if (e.team === awayId) return `${head} ${pct(e.ifAway)} bei Sieg, ${pct(e.ifHome)} bei Niederlage`
  return `${head} ${pct(e.ifHome)} bei Heimsieg ${teamName(homeId)}, ${pct(e.ifAway)} bei Sieg ${teamName(awayId)}`
}

