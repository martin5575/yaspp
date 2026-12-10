type Key = string | number

export const groupByFunc = <T>(xs: T[] | null | undefined, func: (x: T) => Key): Record<string, T[]> =>
  (xs || []).reduce<Record<string, T[]>>((rv, x) => {
    const key = func(x)
    ;(rv[key] = rv[key] || []).push(x)
    return rv
  }, {})

export const groupByArray = <T, K>(xs: T[], key: (x: T) => K): { key: K; values: T[] }[] =>
  xs.reduce<{ key: K; values: T[] }[]>((rv, x) => {
    const v = key(x)
    const el = rv.find((r) => r && r.key === v)
    if (el) el.values.push(x)
    else rv.push({ key: v, values: [x] })
    return rv
  }, [])

const compareByKey =
  <T>(key: keyof T) =>
  (a: T, b: T): number => {
    if (a[key] < b[key]) return -1
    if (a[key] > b[key]) return 1
    return 0
  }

const compare =
  <T>(keys: keyof T | (keyof T)[]) =>
  (a: T, b: T): number => {
    for (const key of Array.isArray(keys) ? keys : [keys]) {
      const res = compareByKey<T>(key)(a, b)
      if (res !== 0) return res
    }
    return 0
  }

// sorts in place by one or more fields (ascending)
export const sortByField = <T>(xs: T[], keyOrKeys: keyof T | (keyof T)[]): T[] => xs.sort(compare(keyOrKeys))

// stable sort by a key function (replaces lodash sortBy)
export const sortByKey = <T>(xs: T[], key: (x: T) => Key | undefined): T[] =>
  xs
    .map((x, i) => [key(x), i, x] as const)
    .sort((a, b) => {
      const ka = a[0] ?? ''
      const kb = b[0] ?? ''
      return ka < kb ? -1 : ka > kb ? 1 : a[1] - b[1]
    })
    .map((t) => t[2])

export interface Throttled {
  (): void
  flush: () => void
}

// Calls fn at most once per `wait` ms, with the latest state at the end of the
// interval; flush() runs a pending call now (replaces lodash throttle).
export function throttleTrailing(fn: () => void, wait: number): Throttled {
  let timer: ReturnType<typeof setTimeout> | null = null
  const run = () => {
    timer = null
    fn()
  }
  const t = (() => {
    if (!timer) timer = setTimeout(run, wait)
  }) as Throttled
  t.flush = () => {
    if (timer) {
      clearTimeout(timer)
      run()
    }
  }
  return t
}
