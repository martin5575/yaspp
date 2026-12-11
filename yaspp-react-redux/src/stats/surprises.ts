// Surprises of the season (zielbild-v3.md §3.4): the results the model
// thought least likely before the match, and the teams furthest above or
// below their expected points.
import { statsMatrix, statsOutcomes } from '../model'
import type { Match, PredictParams } from '../model'
import { forEachRatedMatch, type ExpectedPointsRow } from './tableInsights'

export interface SurpriseMatch {
  match: Match
  // probability of the outcome that happened (home win / draw / away win)
  pOutcome: number
  // probability of the exact score
  pScore: number
}

// The n results with the smallest probability of their outcome before the
// match; equal outcome probabilities: the less likely exact score first.
export function surpriseMatches(
  matchs: Match[] | null | undefined,
  modelKey: string,
  params?: PredictParams | null,
  n = 10
): SurpriseMatch[] {
  const out: SurpriseMatch[] = []
  forEachRatedMatch(matchs, modelKey, params, (m, s) => {
    const hg = Number(m.fullTimeHome)
    const ag = Number(m.fullTimeAway)
    const p = statsOutcomes(s)
    const pOutcome = hg > ag ? p.win : hg < ag ? p.loss : p.tie
    const pScore = statsMatrix(s)[hg]?.[ag] ?? 0
    out.push({ match: m, pOutcome, pScore })
  })
  return out.sort((a, b) => a.pOutcome - b.pOutcome || a.pScore - b.pScore).slice(0, n)
}

export interface TeamSurprise {
  team: string
  pts: number
  xp: number
  // pts − xp
  diff: number
  n: number
}

// Teams by points minus expected points, most above expectation first
export function teamSurprises(xp: Record<string, ExpectedPointsRow>): TeamSurprise[] {
  return Object.entries(xp)
    .map(([team, r]) => ({ team, pts: r.pts, xp: r.xp, diff: r.pts - r.xp, n: r.n }))
    .sort((a, b) => b.diff - a.diff || a.team.localeCompare(b.team))
}
