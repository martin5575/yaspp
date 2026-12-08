import { calcResultProbs } from '../model'

export const formatNumber = (n, digits) => (n ? n.toFixed(digits) : '-')

export const formatPercentage = (n, digits = 0) =>
  n ? (n * 100.0).toFixed(digits) + '%' : '-'

export const formatProbs = (probs, n = 2) =>
  `${formatPercentage(probs.win, n)}/${formatPercentage(probs.tie, n)}/${formatPercentage(probs.loss, n)}`

export const formatRate = (n, digits = 1) =>
  n ? Math.min(99.9, 1.0 / n).toFixed(digits) : '-'

// Expected goals as "1.85:0.92"
export const formatStats = (stats, digits = 2) => {
  const f = (n) => (n ? n.toFixed(digits) : '0.0')
  return `${f(stats.home)}:${f(stats.away)}`
}

export const getProbDescription = (hg, ag) => {
  const results = calcResultProbs(hg, ag)
  let content = ''
  for (let i = 0; i <= 5; ++i) {
    for (let j = 0; j <= 5; ++j) {
      if (i + j > 6) continue
      content += `<b>${i}:${j}</b> ${formatPercentage(results[i][j])}<br/>`
    }
  }
  return `<div>${content}</div>`
}
