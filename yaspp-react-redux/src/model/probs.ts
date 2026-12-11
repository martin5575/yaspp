// Score distribution: independent Poisson goals with the Dixon-Coles
// correction for low scores.
import type { OutcomeProbs } from './types.ts'

const faculty = (k: number): number => {
  let r = 1.0
  for (let i = 1; i <= k; ++i) r *= i
  return r
}

const poissonProbability = (lambda: number, k: number): number =>
  (Math.pow(lambda, k) * Math.exp(-lambda)) / faculty(k)

export type ResultMatrix = number[][]

export const calcLossProbs = (probs: ResultMatrix): number => {
  let probSum = 0.0
  const n = probs.length
  for (let i = 0; i < n; ++i) for (let j = i + 1; j < n; ++j) probSum += probs[i][j]
  return probSum
}

export const calcWinProbs = (probs: ResultMatrix): number => {
  let probSum = 0.0
  const n = probs.length
  for (let i = 1; i < n; ++i) for (let j = 0; j < i; ++j) probSum += probs[i][j]
  return probSum
}

export const calcTieProbs = (probs: ResultMatrix): number => {
  let probSum = 0.0
  for (let i = 0; i < probs.length; ++i) probSum += probs[i][i]
  return probSum
}

// Dixon-Coles low-score correction. Independent Poisson underestimates draws
// (0:0, 1:1) and overestimates 1:0 / 0:1. ρ < 0 shifts probability mass to
// the draws. Calibrated by MLE on 6 732 BL1+BL2 matches 2015–2025
// (research/calibrate-rho.py): draw rate 22.3% → 24.5% (observed 25.9%).
export const DEFAULT_RHO = -0.105

const dixonColesTau = (i: number, j: number, lambda: number, mu: number, rho: number): number => {
  if (i === 0 && j === 0) return 1 - lambda * mu * rho
  if (i === 0 && j === 1) return 1 + lambda * rho
  if (i === 1 && j === 0) return 1 + mu * rho
  if (i === 1 && j === 1) return 1 - rho
  return 1
}

// τ must stay non-negative; for large λ·μ the 0:0 factor would turn negative.
const clampRho = (lambda: number, mu: number, rho: number): number => {
  if (rho >= 0) return Math.min(rho, 1, lambda * mu > 0 ? 1 / (lambda * mu) : 1)
  return Math.max(rho, -1 / Math.max(lambda, mu, 1e-9))
}

// probs[i][j] = P(home scores i, away scores j), 0 ≤ i, j ≤ n
export const calcResultProbs = (
  hg: number | undefined,
  ag: number | undefined,
  n = 20,
  minProb = 0.01,
  rho = DEFAULT_RHO
): ResultMatrix => {
  const hgf = Math.max(minProb, hg || 0.0)
  const agf = Math.max(minProb, ag || 0.0)
  const r = clampRho(hgf, agf, rho)

  const result: ResultMatrix = []
  for (let i = 0; i <= n; ++i) {
    const row: number[] = []
    for (let j = 0; j <= n; ++j) {
      row.push(poissonProbability(hgf, i) * poissonProbability(agf, j) * dixonColesTau(i, j, hgf, agf, r))
    }
    result.push(row)
  }
  return result
}

export const calcWinLossTieProbs = (
  hg: number | undefined,
  ag: number | undefined,
  rho = DEFAULT_RHO
): OutcomeProbs => {
  const probs = calcResultProbs(hg, ag, 20, 0.01, rho)
  return { win: calcWinProbs(probs), tie: calcTieProbs(probs), loss: calcLossProbs(probs) }
}

// ── Predictions → distribution ─────────────────────────────────────────────

type WithMatrix = { home: number | undefined; away: number | undefined; matrix?: number[][] }

// Score distribution of a prediction, 0…n goals per team: the model's own
// matrix (match-flow model) or Poisson + Dixon-Coles from the expected goals.
export const statsMatrix = (stats: WithMatrix, n = 20): ResultMatrix => {
  if (!stats.matrix) return calcResultProbs(stats.home, stats.away, n, 0.01)
  const m = stats.matrix
  return Array.from({ length: n + 1 }, (_, i) => Array.from({ length: n + 1 }, (_, j) => m[i]?.[j] ?? 0))
}

// 1/X/2 of a prediction (see statsMatrix)
export const statsOutcomes = (stats: WithMatrix): OutcomeProbs => {
  if (!stats.matrix) return calcWinLossTieProbs(stats.home, stats.away)
  const m = stats.matrix
  return { win: calcWinProbs(m), tie: calcTieProbs(m), loss: calcLossProbs(m) }
}

// ── Sampling (simulator) ───────────────────────────────────────────────────

export type Rng = () => number

// Above this λ Knuth gets slow (O(λ) draws) and exp(−λ) underflows to 0 at
// λ ≈ 745, which made the loop never end; use a normal approximation instead.
export const POISSON_KNUTH_MAX = 30

// Poisson random number: Knuth for the λ of football matches, normal
// approximation N(λ, λ) (Box-Muller, rounded, ≥ 0) for large λ
export const samplePoisson = (lambda: number, rng: Rng = Math.random): number => {
  if (!(lambda > 0)) return 0  // also NaN
  if (!Number.isFinite(lambda)) return Number.MAX_SAFE_INTEGER
  if (lambda > POISSON_KNUTH_MAX) {
    const u1 = 1 - rng()  // (0, 1], avoids log(0)
    const u2 = rng()
    const z = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2)
    return Math.max(0, Math.round(lambda + Math.sqrt(lambda) * z))
  }
  const L = Math.exp(-lambda)
  let k = 0
  let p = 1
  do {
    k++
    p *= rng()
  } while (p > L)
  return k - 1
}

// A score from the same Dixon-Coles distribution as calcResultProbs, without
// building the matrix: draw independent Poisson goals and accept with
// probability τ / max τ (rejection sampling; τ = 1 outside the four low
// scores). With ρ ≈ −0.1 most draws are accepted.
const SAMPLE_LAMBDA_MAX = 1000

export const sampleScore = (
  lambda: number,
  mu: number,
  rho = DEFAULT_RHO,
  rng: Rng = Math.random
): [number, number] => {
  // finite and positive (NaN → 0.01): an infinite or NaN τ would never accept
  const l = lambda > 0.01 ? Math.min(lambda, SAMPLE_LAMBDA_MAX) : 0.01
  const m = mu > 0.01 ? Math.min(mu, SAMPLE_LAMBDA_MAX) : 0.01
  const r = clampRho(l, m, rho)
  const tauMax = Math.max(1, 1 - l * m * r, 1 + l * r, 1 + m * r, 1 - r)
  for (;;) {
    const hg = samplePoisson(l, rng)
    const ag = samplePoisson(m, rng)
    if (rng() * tauMax < dixonColesTau(hg, ag, l, m, r)) return [hg, ag]
  }
}
