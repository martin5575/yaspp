const faculty = (k) => {
  let r = 1.0
  for (let i = 1; i <= k; ++i) {
    r *= i
  }
  return r
}

const poissonProbability = (lambda, k) => {
  return (Math.pow(lambda, k) * Math.exp(-lambda)) / faculty(k)
}

export const calcLossProbs = (probs) => {
  let probSum = 0.0
  const n = probs.length
  for (let i = 0; i < n; ++i) {
    for (let j = i + 1; j < n; ++j) {
      probSum += probs[i][j]
    }
  }
  return probSum
}

export const calcWinProbs = (probs) => {
  let probSum = 0.0
  const n = probs.length
  for (let i = 1; i < n; ++i) {
    for (let j = 0; j < i; ++j) {
      probSum += probs[i][j]
    }
  }
  return probSum
}

export const calcTieProbs = (probs) => {
  let probSum = 0.0
  const n = probs.length
  for (let i = 0; i < n; ++i) {
    probSum += probs[i][i]
  }
  return probSum
}

export const calcWinLossTieProbs = (hg, ag, rho = DEFAULT_RHO) => {
  const probs = calcResultProbs(hg, ag, 20, 0.01, rho)
  return {
    win: calcWinProbs(probs),
    tie: calcTieProbs(probs),
    loss: calcLossProbs(probs),
  }
}

// Dixon-Coles low-score correction. Independent Poisson underestimates draws
// (0:0, 1:1) and overestimates 1:0 / 0:1. ρ < 0 shifts probability mass to
// the draws. Calibrated by MLE on 6 732 BL1+BL2 matches 2015–2025
// (research/calibrate-rho.py): draw rate 22.3% → 24.5% (observed 25.9%).
export const DEFAULT_RHO = -0.105

const dixonColesTau = (i, j, lambda, mu, rho) => {
  if (i === 0 && j === 0) return 1 - lambda * mu * rho
  if (i === 0 && j === 1) return 1 + lambda * rho
  if (i === 1 && j === 0) return 1 + mu * rho
  if (i === 1 && j === 1) return 1 - rho
  return 1
}

// τ must stay non-negative; for large λ·μ the 0:0 factor would turn negative.
const clampRho = (lambda, mu, rho) => {
  if (rho >= 0) return Math.min(rho, 1, lambda * mu > 0 ? 1 / (lambda * mu) : 1)
  return Math.max(rho, -1 / Math.max(lambda, mu, 1e-9))
}

export const calcResultProbs = (
  hg,
  ag,
  n = 20,
  minProb = 0.01,
  rho = DEFAULT_RHO
) => {
  const hgf = Math.max(minProb, hg || 0.0)
  const agf = Math.max(minProb, ag || 0.0)
  const r = clampRho(hgf, agf, rho)

  let result = []
  for (let i = 0; i <= n; ++i) {
    let row = []
    for (let j = 0; j <= n; ++j) {
      row.push(
        poissonProbability(hgf, i) *
          poissonProbability(agf, j) *
          dixonColesTau(i, j, hgf, agf, r)
      )
    }
    result.push(row)
  }
  return result
}

export const formatNumber = (n, digits) => (n ? n.toFixed(digits) : '-')

export const formatPercentage = (n, digits = 0) =>
  n ? (n * 100.0).toFixed(digits) + '%' : '-'

export const formatProbs = (probs, n = 2) => {
  return `${formatPercentage(probs.win, n)}/${formatPercentage(
    probs.tie,
    n
  )}/${formatPercentage(probs.loss, n)}`
}

export const formatRate = (n, digits = 1) =>
  n ? Math.min(99.9, 1.0 / n).toFixed(digits) : '-'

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
