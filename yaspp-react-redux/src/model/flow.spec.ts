import {
  goalSlices,
  flowResultProbs,
  neutralFlowParams,
  outcomeProbs,
  expectedGoals,
  sliceRate,
  sliceLabel,
  phaseOf,
  stakesOf,
  zoneBoundaries,
  calcResultProbs,
  getTopTippsFromMatrix,
  getTopTippResult,
  TIPP_GOALS,
  SLICES,
  calcStats,
  aggregateSeasonInfo,
  statsMatrix,
  statsOutcomes,
  getTippAdvice,
  getTopTippsForStats,
  calcWinLossTieProbs,
  Flow,
  Dynamic,
  FLOW_PARAMS,
  liveState,
  sliceOfMinute,
  sliceStartLabel,
} from '.'

describe('goalSlices', () => {
  test('regular minutes go into 5-minute slices, per half', () => {
    const s = goalSlices([1, 0], [[3, 1, 0, 0], [50, 1, 1, 0], [88, 2, 1, 0]], [2, 1])
    expect(s).toEqual([
      { slice: 0, home: true },
      { slice: 10, home: false },
      { slice: 18, home: true },
    ])
  })
  test('stoppage time: half from the half-time score, minute ≥ 45/90 or isOvertime', () => {
    // 47th minute but the half-time score says it was 45+2
    expect(goalSlices([1, 0], [[47, 1, 0, 0]], [1, 0])).toEqual([{ slice: 9, home: true }])
    // 47th minute after the break
    expect(goalSlices([0, 0], [[47, 0, 1, 0]], [0, 1])).toEqual([{ slice: 10, home: false }])
    expect(goalSlices([0, 0], [[90, 1, 0, 0], [94, 2, 0, 0], [52, 3, 0, 1]], [3, 0]).map((g) => g.slice)).toEqual([19, 19, 19])
    expect(goalSlices([1, 0], [[45, 1, 0, 0]], [1, 0])[0].slice).toBe(9)
  })
  test('unusable data → null', () => {
    expect(goalSlices(null, [], [0, 0])).toBeNull()
    expect(goalSlices([0, 0], [[null, 1, 0, 0]], [1, 0])).toBeNull()
    expect(goalSlices([0, 0], [[10, 1, 0, 0]], [2, 0])).toBeNull()
    expect(goalSlices([2, 0], [[10, 1, 0, 0]], [1, 0])).toBeNull()
    expect(goalSlices([0, 0], [[10, 2, 0, 0]], [2, 0])).toBeNull()
  })
})

test('slice labels and phases', () => {
  expect(sliceLabel(0)).toBe('1–5')
  expect(sliceLabel(9)).toBe('45+')
  expect(sliceLabel(10)).toBe('46–50')
  expect(sliceLabel(19)).toBe('90+')
  expect([0, 9, 10, 15, 16, 19].map((t) => phaseOf(t, 3))).toEqual([0, 0, 1, 1, 2, 2])
  expect([0, 9, 10, 19].map((t) => phaseOf(t, 2))).toEqual([0, 0, 1, 1])
})

describe('flowResultProbs', () => {
  test('neutral parameters reproduce independent Poisson', () => {
    const m = flowResultProbs(1.6, 1.1, neutralFlowParams())
    const p = calcResultProbs(1.6, 1.1, 12, 0.01, 0)
    for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) expect(m[i][j]).toBeCloseTo(p[i][j], 6)
    const total = m.flat().reduce((s, x) => s + x, 0)
    expect(total).toBeCloseTo(1, 9)
    const g = expectedGoals(m)
    expect(g.home).toBeCloseTo(1.6, 4)
    expect(g.away).toBeCloseTo(1.1, 4)
  })
  test('more goals when behind → fewer draws stay at 0:0, but 1:1 gets likelier', () => {
    const neutral = neutralFlowParams()
    const chasing = neutralFlowParams()
    chasing.score[0][2] = chasing.score[1][2] = 1.5 // one goal behind
    const a = flowResultProbs(1.5, 1.2, neutral)
    const b = flowResultProbs(1.5, 1.2, chasing)
    expect(b[1][1]).toBeGreaterThan(a[1][1])
    expect(outcomeProbs(b).tie).toBeGreaterThan(outcomeProbs(a).tie)
  })
  test('can start from a live score', () => {
    const m = flowResultProbs(1.5, 1.2, neutralFlowParams(), {}, { fromSlice: SLICES, from: [2, 1] })
    expect(m[2][1]).toBe(1)
  })
  test('stakes factor applies only when level or one behind', () => {
    const p = { ...neutralFlowParams(), stakes: 1.2 }
    expect(sliceRate(1, 0, 0, p, true)).toBeCloseTo(1.2 / SLICES, 12)
    expect(sliceRate(1, 0, -1, p, true)).toBeCloseTo(1.2 / SLICES, 12)
    expect(sliceRate(1, 0, 1, p, true)).toBeCloseTo(1 / SLICES, 12)
    expect(sliceRate(1, 0, 0, p, false)).toBeCloseTo(1 / SLICES, 12)
  })
})

test('tips from a matrix match the λ-based tips', () => {
  const m = calcResultProbs(1.7, 0.9, TIPP_GOALS.length, 0.01)
  expect(getTopTippsFromMatrix(m)[0]).toEqual(getTopTippResult(1.7, 0.9, TIPP_GOALS))
})

describe('season phase', () => {
  let id = 0
  const m = (md, h, a, hg, ag) => ({ id: ++id, matchDayId: md, teamHomeId: h, teamAwayId: a, fullTimeHome: hg, fullTimeAway: ag, isFinished: true })
  // 4 teams, team 1 clear first, 2 and 3 level, 4 last
  const prev = [m(1, 1, 2, 2, 0), m(1, 3, 4, 1, 0), m(2, 1, 3, 3, 0), m(2, 2, 4, 2, 0), m(3, 1, 4, 1, 0), m(3, 2, 3, 1, 1)]
  test('nothing at stake early in the season', () => {
    expect(stakesOf(prev, 3, 10, [1, 2]).size).toBe(0)
  })
  test('late: teams within 2 points of a zone boundary', () => {
    // points: 1 → 9, 2 → 4, 3 → 4, 4 → 0; boundary after rank 2
    const s = stakesOf(prev, 9, 10, [2])
    expect([...s].sort()).toEqual(['2', '3'])
  })
  test('zone boundaries from the league zones', () => {
    const zones = [
      { from: 1, to: 4 }, { from: 5, to: 5 }, { from: 6, to: 6 }, { from: 16, to: 16 }, { from: 17, to: 18 },
    ]
    expect(zoneBoundaries(zones, 18)).toEqual([1, 4, 5, 6, 15, 16])
  })
})

describe('model "sv" (match flow) in calcStats', () => {
  let id = 0
  const m = (md, h, a, hg, ag) => ({ id: ++id, matchDayId: md, teamHomeId: h, teamAwayId: a, fullTimeHome: hg, fullTimeAway: ag, isFinished: true })
  const prev = [m(1, 1, 2, 3, 0), m(1, 3, 4, 1, 1), m(2, 2, 3, 0, 1), m(2, 4, 1, 1, 2)]
  const info = aggregateSeasonInfo(prev)
  const preset = { league: 'bl1', leagueAvg: 1.5, homeAdvantage: 1.1, teams: { 1: { attack: 1.3, defense: 0.8 }, 2: { attack: 0.9, defense: 1.1 } } }
  const dyn = calcStats(info, 1, 2, Dynamic, prev, { preset })
  const flow = calcStats(info, 1, 2, Flow, prev, { preset })
  test('dyn ratings as base, own score matrix', () => {
    expect(flow.matrix).toBeDefined()
    expect(flow.matrix.flat().reduce((s, x) => s + x, 0)).toBeCloseTo(1, 9)
    // same strengths: expected goals stay close to dyn
    expect(Math.abs(flow.home - dyn.home)).toBeLessThan(0.15)
    expect(Math.abs(flow.away - dyn.away)).toBeLessThan(0.15)
  })
  test('probabilities, tips and matrices come from the model matrix', () => {
    const o = statsOutcomes(flow)
    expect(o.win + o.tie + o.loss).toBeCloseTo(1, 9)
    expect(o).not.toEqual(calcWinLossTieProbs(flow.home, flow.away))
    expect(getTippAdvice(flow).tipp).toEqual(getTopTippsFromMatrix(flow.matrix)[0])
    expect(getTopTippsForStats(flow, TIPP_GOALS, 3)).toHaveLength(3)
    const m7 = statsMatrix(flow, 7)
    expect(m7).toHaveLength(8)
    expect(m7[0][0]).toBe(flow.matrix[0][0])
    // without a matrix: Poisson + Dixon-Coles as before
    expect(statsMatrix(dyn, 7)).toEqual(calcResultProbs(dyn.home, dyn.away, 7, 0.01))
  })
  test('app factors: 20 slices, 3 phases, stoppage at the end is the busiest slice', () => {
    expect(FLOW_PARAMS.time).toHaveLength(SLICES)
    expect(FLOW_PARAMS.score).toHaveLength(3)
    expect(Math.max(...FLOW_PARAMS.time)).toBe(FLOW_PARAMS.time[19])
  })
})

describe('live state', () => {
  const kickoff = '2026-12-12T15:30:00'
  const at = (min) => Date.parse(kickoff) + min * 60000
  const match = { matchDateTime: kickoff, isFinished: false }
  test('before, first half, half time, second half', () => {
    expect(liveState(match, at(-10)).status).toBe('before')
    expect(liveState(match, at(12))).toMatchObject({ status: 'running', minute: 12, slice: 2, score: [0, 0] })
    expect(liveState(match, at(46)).slice).toBe(9)
    expect(liveState(match, at(55))).toMatchObject({ status: 'halftime', slice: 10 })
    expect(liveState(match, at(63 + 25))).toMatchObject({ status: 'running', minute: 70, slice: 15 })
    expect(liveState(match, at(63 + 47)).slice).toBe(19)
    // hours later and still not finished: postponed or not entered, not live
    expect(liveState(match, at(200))).toMatchObject({ status: 'pending', slice: 0 })
  })
  test('score and minute of the last goal', () => {
    const m = { ...match, liveHome: 2, liveAway: 1, liveMinute: 58 }
    // the clock estimate says half time, but a goal in the 58th minute was scored
    expect(liveState(m, at(55))).toMatchObject({ status: 'running', minute: 58, slice: 12, score: [2, 1] })
  })
  test('finished match', () => {
    expect(liveState({ ...match, isFinished: true, fullTimeHome: 3, fullTimeAway: 1 })).toMatchObject({ status: 'over', score: [3, 1], slice: SLICES })
  })
  test('slices of minutes and labels', () => {
    expect([0, 4, 5, 44, 45, 47].map((m) => sliceOfMinute(m, 1))).toEqual([0, 0, 1, 8, 9, 9])
    expect([46, 50, 89, 90, 94].map((m) => sliceOfMinute(m, 2))).toEqual([10, 11, 18, 19, 19])
    expect(sliceStartLabel(0)).toBe('Anpfiff')
    expect(sliceStartLabel(10)).toBe('Halbzeit')
    expect(sliceStartLabel(15)).toBe('70. Minute')
  })
  test('from a live score the remaining match is played', () => {
    const m = flowResultProbs(1.5, 1.2, FLOW_PARAMS, {}, { fromSlice: 15, from: [2, 1] })
    expect(m[0][0]).toBe(0)
    expect(m[2][1]).toBeGreaterThan(0.3)
    expect(outcomeProbs(m).win).toBeGreaterThan(0.6)
  })
})
