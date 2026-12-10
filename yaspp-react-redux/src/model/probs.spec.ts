import {
  calcResultProbs,
  calcWinLossTieProbs,
  calcTieProbs,
  DEFAULT_RHO,
  samplePoisson,
  POISSON_KNUTH_MAX,
} from '.'

// @ts-ignore
test('zero prob, zero length, ie prob for 0:0 only', () => {
  const simple = calcResultProbs(0, 0, 0)
  // @ts-ignore
  expect(simple.length).toEqual(1)
})

// @ts-ignore
test('zero prob, length one, ie probs for 0:0, 0:1, 1:0, 1:1', () => {
  const probs = calcResultProbs(0, 0, 1)
  // @ts-ignore
  expect(probs.length).toEqual(2)
})

// @ts-ignore
test('zero prob, length (default) 20, ie probs from 0:0 to 20:20', () => {
  const probs = calcResultProbs(0, 0)
  // @ts-ignore
  expect(probs.length).toEqual(21)
})

// @ts-ignore
test('pure Poisson (rho=0) home=2 and away=1, length=4, ie probs from 0:0 to 4:4', () => {
  const probs = calcResultProbs(2, 1, 4, 0.01, 0)
  // @ts-ignore
  expect(probs.length).toEqual(5)
  // @ts-ignore
  expect(probs[0][0]).toBeCloseTo(0.05, 2)
  // @ts-ignore
  expect(probs[0][1]).toBeCloseTo(0.05, 2)
  // @ts-ignore
  expect(probs[0][2]).toBeCloseTo(0.025, 2)
  // @ts-ignore
  expect(probs[1][0]).toBeCloseTo(0.1, 2)
  // @ts-ignore
  expect(probs[1][1]).toBeCloseTo(0.1, 2)
  // @ts-ignore
  expect(probs[1][2]).toBeCloseTo(0.05, 2)
  // @ts-ignore
  expect(probs[2][0]).toBeCloseTo(0.1, 2)
  // @ts-ignore
  expect(probs[2][1]).toBeCloseTo(0.1, 2)
  // @ts-ignore
  expect(probs[2][2]).toBeCloseTo(0.05, 2)
  // @ts-ignore
  expect(probs[3][0]).toBeCloseTo(0.066, 2)
  // @ts-ignore
  expect(probs[3][1]).toBeCloseTo(0.066, 2)
  // @ts-ignore
  expect(probs[3][2]).toBeCloseTo(0.033, 2)
})

// @ts-ignore
test('1-0-2 pure Poisson probs home=2 and away=1, ie probs for win, tie, loss', () => {
  const resultProbs = calcWinLossTieProbs(2, 1, 0)
  // @ts-ignore
  expect(resultProbs.win).toBeCloseTo(0.605, 2)
  // @ts-ignore
  expect(resultProbs.tie).toBeCloseTo(0.211, 2)
  // @ts-ignore
  expect(resultProbs.loss).toBeCloseTo(0.182, 2)
})

const sumAll = (probs) => probs.flat().reduce((a, b) => a + b, 0)

test('Dixon-Coles keeps the distribution normalised', () => {
  expect(sumAll(calcResultProbs(2, 1))).toBeCloseTo(1, 6)
  expect(sumAll(calcResultProbs(1.4, 1.1))).toBeCloseTo(1, 6)
  expect(sumAll(calcResultProbs(0.3, 0.2))).toBeCloseTo(1, 6)
})

test('Dixon-Coles (default rho) raises draws, lowers 1:0 and 0:1', () => {
  expect(DEFAULT_RHO).toBeLessThan(0)
  const poisson = calcResultProbs(1.5, 1.2, 20, 0.01, 0)
  const dc = calcResultProbs(1.5, 1.2)
  expect(dc[0][0]).toBeGreaterThan(poisson[0][0])
  expect(dc[1][1]).toBeGreaterThan(poisson[1][1])
  expect(dc[1][0]).toBeLessThan(poisson[1][0])
  expect(dc[0][1]).toBeLessThan(poisson[0][1])
  expect(dc[2][1]).toBeCloseTo(poisson[2][1], 12)
  expect(calcTieProbs(dc)).toBeGreaterThan(calcTieProbs(poisson))
})

test('Dixon-Coles never produces negative probabilities for extreme lambdas', () => {
  const probs = calcResultProbs(9, 8, 20, 0.01, -0.5)
  expect(Math.min(...probs.flat())).toBeGreaterThanOrEqual(0)
  const probs2 = calcResultProbs(6, 6, 20, 0.01, 0.5)
  expect(Math.min(...probs2.flat())).toBeGreaterThanOrEqual(0)
})

test('1-0-2 probs with Dixon-Coles home=2 and away=1', () => {
  const resultProbs = calcWinLossTieProbs(2, 1)
  expect(resultProbs.win + resultProbs.tie + resultProbs.loss).toBeCloseTo(1, 6)
  expect(resultProbs.tie).toBeGreaterThan(0.211)
})

// deterministic RNG (mulberry32)
const seeded = (seed) => () => {
  seed |= 0
  seed = (seed + 0x6d2b79f5) | 0
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}

const sampleStats = (lambda, n, rng) => {
  let sum = 0
  let sq = 0
  for (let i = 0; i < n; i++) {
    const k = samplePoisson(lambda, rng)
    expect(Number.isInteger(k)).toBe(true)
    expect(k).toBeGreaterThanOrEqual(0)
    sum += k
    sq += k * k
  }
  const mean = sum / n
  return { mean, variance: sq / n - mean * mean }
}

test('samplePoisson returns 0 for non-positive or NaN lambda', () => {
  expect(samplePoisson(0)).toBe(0)
  expect(samplePoisson(-3)).toBe(0)
  expect(samplePoisson(NaN)).toBe(0)
})

test('samplePoisson has mean and variance λ for small λ (Knuth)', () => {
  const { mean, variance } = sampleStats(1.5, 50000, seeded(7))
  expect(mean).toBeCloseTo(1.5, 1)
  expect(variance).toBeCloseTo(1.5, 1)
})

test('samplePoisson stays fast and correct for huge λ (e.g. Heimvorteil 500)', () => {
  // with Knuth, exp(-λ) underflows to 0 for λ > ~745 and the loop never ends
  for (const lambda of [POISSON_KNUTH_MAX + 1, 500, 1000, 1e6]) {
    const { mean, variance } = sampleStats(lambda, 20000, seeded(3))
    expect(Math.abs(mean - lambda)).toBeLessThan(0.05 * Math.sqrt(lambda) + 0.5)
    expect(variance / lambda).toBeGreaterThan(0.9)
    expect(variance / lambda).toBeLessThan(1.1)
  }
})
