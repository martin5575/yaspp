import { vi } from 'vitest'
import { sortByKey, throttleTrailing, groupByFunc } from './listUtils'

test('sortByKey: stable, does not change the input', () => {
  const xs = [{ k: 'b', i: 1 }, { k: 'a', i: 2 }, { k: 'b', i: 3 }, { k: 'a', i: 4 }]
  expect(sortByKey(xs, (x) => x.k).map((x) => x.i)).toEqual([2, 4, 1, 3])
  expect(xs[0].i).toBe(1)
})

test('groupByFunc: missing list gives no groups', () => {
  expect(groupByFunc<number>(undefined, (x) => x)).toEqual({})
  expect(groupByFunc([1, 2, 3], (x) => x % 2)).toEqual({ 0: [2], 1: [1, 3] })
})

test('throttleTrailing: one call per interval, flush runs a pending call', () => {
  vi.useFakeTimers()
  const fn = vi.fn()
  const t = throttleTrailing(fn, 1000)
  t(); t(); t()
  expect(fn).not.toHaveBeenCalled()
  vi.advanceTimersByTime(1000)
  expect(fn).toHaveBeenCalledTimes(1)
  t()
  t.flush()
  expect(fn).toHaveBeenCalledTimes(2)
  t.flush()
  expect(fn).toHaveBeenCalledTimes(2)
  vi.useRealTimers()
})
