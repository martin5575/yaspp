import type { OutcomeProbs } from '../model'

export const formatNumber = (n: number | null | undefined, digits?: number) => (n ? n.toFixed(digits) : '-')

export const formatPercentage = (n: number | null | undefined, digits = 0) =>
  n ? (n * 100.0).toFixed(digits) + '%' : '-'

export const formatProbs = (probs: OutcomeProbs, n = 2) =>
  `${formatPercentage(probs.win, n)}/${formatPercentage(probs.tie, n)}/${formatPercentage(probs.loss, n)}`

export const formatRate = (n: number | null | undefined, digits = 1) =>
  n ? Math.min(99.9, 1.0 / n).toFixed(digits) : '-'

// Expected goals as "1.85:0.92"
export const formatStats = (stats: { home?: number | null; away?: number | null }, digits = 2) => {
  const f = (n: number | null | undefined) => (n ? n.toFixed(digits) : '0.0')
  return `${f(stats.home)}:${f(stats.away)}`
}
