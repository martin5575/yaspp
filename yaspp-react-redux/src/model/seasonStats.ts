// Per-team season aggregates (goals, points, matches; home / away / total)
// and defense factors relative to the league.
import type { Match, TeamId } from './types.ts'

export interface TeamSeasonInfo {
  team: TeamId
  hgf: number
  hga: number
  hgd?: number
  hp: number
  hm: number
  agf: number
  aga: number
  agd?: number
  ap: number
  am: number
  tgf: number
  tga: number
  tgd: number
  tp: number
  tm: number
  // goals conceded per game relative to the league (1 = average, < 1 = good)
  hdf?: number
  adf?: number
  tdf?: number
  hasPrior?: boolean
}

const getPoints = (gf: number, ga: number): number => (gf > ga ? 3 : gf === ga ? 1 : 0)

const sum = (xs: number[]): number => xs.reduce((res, x) => res + x, 0)

// Groups in order of first appearance (keeps the row order of the old
// listUtils.groupByArray, which tests and views rely on)
const groupBy = <T>(xs: T[], key: (x: T) => TeamId): { key: TeamId; values: T[] }[] => {
  const groups: { key: TeamId; values: T[] }[] = []
  for (const x of xs) {
    const k = key(x)
    const g = groups.find((r) => r.key === k)
    if (g) g.values.push(x)
    else groups.push({ key: k, values: [x] })
  }
  return groups
}

const sumFields = (a: number | undefined, b: number | undefined): number =>
  a && b ? a + b : a ? a : (b as number)

export const aggregateSeasonInfo = (matchs: Match[]): TeamSeasonInfo[] => {
  const fh = (m: Match) => m.fullTimeHome as number
  const fa = (m: Match) => m.fullTimeAway as number
  const home = groupBy(matchs, (m) => m.teamHomeId).map((x) => {
    const hgf = sum(x.values.map(fh))
    const hga = sum(x.values.map(fa))
    return { team: x.key, hgf, hga, hgd: hgf - hga, hp: sum(x.values.map((y) => getPoints(fh(y), fa(y)))), hm: x.values.length }
  })
  const away = groupBy(matchs, (m) => m.teamAwayId).map((x) => {
    const agf = sum(x.values.map(fa))
    const aga = sum(x.values.map(fh))
    return { team: x.key, agf, aga, agd: agf - aga, ap: sum(x.values.map((y) => getPoints(fa(y), fh(y)))), am: x.values.length }
  })

  const full = groupBy<Partial<TeamSeasonInfo>>([...home, ...away], (x) => x.team as TeamId).map((x) =>
    x.values.reduce((res, v) => ({ ...res, ...v }), { hgf: 0, hga: 0, hp: 0, hm: 0, agf: 0, aga: 0, ap: 0, am: 0 })
  )

  const withTotal = full.map((x) => {
    const tgf = sumFields(x.hgf, x.agf)
    const tga = sumFields(x.hga, x.aga)
    return { ...x, tgf, tga, tp: sumFields(x.hp, x.ap), tm: sumFields(x.hm, x.am), tgd: tgf - tga } as TeamSeasonInfo
  })

  const total = withTotal.reduce(
    (a, x) => ({ hga: a.hga + x.hga, hm: a.hm + x.hm, aga: a.aga + x.aga, am: a.am + x.am, tga: a.tga + x.tga, tm: a.tm + x.tm }),
    { hga: 0, hm: 0, aga: 0, am: 0, tga: 0, tm: 0 }
  )
  const avgGA = {
    hga: total.hm > 0 ? total.hga / total.hm : undefined,
    aga: total.am > 0 ? total.aga / total.am : undefined,
    tga: total.tm > 0 ? total.tga / total.tm : undefined,
  }

  return withTotal.map((x) => ({
    ...x,
    hdf: avgGA.hga ? x.hga / x.hm / avgGA.hga : 1.0,
    adf: avgGA.aga ? x.aga / x.am / avgGA.aga : 1.0,
    tdf: avgGA.tga ? x.tga / x.tm / avgGA.tga : 1.0,
  }))
}
