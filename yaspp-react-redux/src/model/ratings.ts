// Opponent-adjusted team ratings: a goal against a strong defence counts
// more than one against a weak defence. All teams are fitted together
// (iterative scaling of a Poisson model):
//
//   goals(home) ~ L · attack_home · defense_away · HA
//   goals(away) ~ L · attack_away · defense_home / HA
//
// attack/defense are relative to the league (1 = average). The preset adds
// `k` pseudo-matches against an average opponent, like applyPrior does for
// the plain season averages. Recent form is the same ratio over the last N
// matches, blended in with α.
import type { Match, Preset } from './types.ts'
import { goals, hasResult, kickoff } from './types.ts'
import { getPresetEntry, getVenue, presetKey, venueFactor, type Venue } from './strength.ts'

export interface AdjustedRating {
  attack: number
  defense: number
}

export interface RatingOptions {
  preset?: Preset | null
  priorWeight: number
  presetShrink?: number
  alpha: number
  recentN: number
  leagueAvg: number
  iterations?: number
  // half-life of a game's weight in days (older games count less);
  // undefined/0 = all games of the season count the same
  halfLife?: number
  // team names for tournament presets keyed by FIFA code
  teams?: Record<string, { shortName?: string }>
}

interface Game { h: string; a: string; hg: number; ag: number; f: number; t: number; w: number }

export function fitAdjustedRatings(previousMatchs: Match[], teamIds: string[], o: RatingOptions): Map<string, AdjustedRating> {
  const venue: Venue = getVenue(o.preset, previousMatchs)
  const games: Game[] = previousMatchs.filter(hasResult).map((m) => {
    const h = String(m.teamHomeId)
    const a = String(m.teamAwayId)
    return {
      h, a, hg: goals(m.fullTimeHome), ag: goals(m.fullTimeAway),
      f: venueFactor(venue, presetKey(o.preset, m.teamHomeId, o.teams?.[h]), presetKey(o.preset, m.teamAwayId, o.teams?.[a])),
      t: kickoff(m),
      w: 1,
    }
  })
  // time decay relative to the newest game
  if (o.halfLife && games.length) {
    const newest = Math.max(...games.map((g) => g.t))
    for (const g of games) g.w = Number.isFinite(g.t) ? 0.5 ** ((newest - g.t) / (o.halfLife * 86400000)) : 1
  }
  const ids = new Set(teamIds)
  for (const g of games) { ids.add(g.h); ids.add(g.a) }
  const L = o.leagueAvg
  const k = o.priorWeight
  const ps = o.presetShrink ?? 1
  const prior = new Map<string, AdjustedRating>()
  for (const id of ids) {
    const e = getPresetEntry(o.preset, id, o.teams?.[id])
    prior.set(id, e && o.preset?.leagueAvg ? { attack: e.attack ** ps, defense: e.defense ** ps } : { attack: 1, defense: 1 })
  }
  const r = new Map<string, AdjustedRating>()
  for (const id of ids) r.set(id, { ...prior.get(id)! })
  const hasPrior = !!o.preset?.leagueAvg && k > 0

  const iterations = o.iterations ?? 15
  for (let it = 0; it < iterations; it++) {
    const num = new Map<string, { a: number; ea: number; d: number; ed: number }>()
    for (const id of ids) {
      const p = prior.get(id)!
      num.set(id, hasPrior ? { a: k * L * p.attack, ea: k * L, d: k * L * p.defense, ed: k * L } : { a: 0, ea: 0, d: 0, ed: 0 })
    }
    for (const g of games) {
      const H = r.get(g.h)!
      const A = r.get(g.a)!
      const nh = num.get(g.h)!
      const na = num.get(g.a)!
      // attack: goals scored / expected for an average attack against this defence
      const w = g.w
      nh.a += w * g.hg; nh.ea += (w * L * A.defense) * g.f
      na.a += w * g.ag; na.ea += (w * L * H.defense) / g.f
      // defence: goals conceded / expected from this attack against an average defence
      nh.d += w * g.ag; nh.ed += (w * L * A.attack) / g.f
      na.d += w * g.hg; na.ed += w * L * H.attack * g.f
    }
    for (const id of ids) {
      const n = num.get(id)!
      r.set(id, { attack: n.ea > 0 ? n.a / n.ea : 1, defense: n.ed > 0 ? n.d / n.ed : 1 })
    }
  }

  // Only attack · defence is determined: scale so the teams with games have
  // an average defence of 1 (the expected goals stay exactly the same)
  const active = [...ids].filter((id) => games.some((g) => g.h === id || g.a === id))
  if (active.length) {
    const c = active.reduce((s, id) => s + r.get(id)!.defense, 0) / active.length
    for (const id of ids) {
      const t = r.get(id)!
      r.set(id, { attack: t.attack * c, defense: t.defense / c })
    }
  }

  // recent form: same ratio over the last N games of each team
  if (o.alpha > 0) {
    const sorted = games.slice().sort((x, y) => x.t - y.t)
    for (const id of ids) {
      const recent = sorted.filter((g) => g.h === id || g.a === id).slice(-o.recentN)
      if (!recent.length) continue
      let sc = 0
      let ex = 0
      for (const g of recent) {
        if (g.h === id) { sc += g.hg; ex += L * r.get(g.a)!.defense * g.f }
        else { sc += g.ag; ex += (L * r.get(g.h)!.defense) / g.f }
      }
      const cur = r.get(id)!
      if (ex > 0) r.set(id, { ...cur, attack: (1 - o.alpha) * cur.attack + o.alpha * (sc / ex) })
    }
  }
  return r
}

// Ratings are computed once per data state and options (every match of a
// matchday shares the same previous matches).
const cache = new WeakMap<Match[], Map<string, Map<string, AdjustedRating>>>()

export function adjustedRatings(previousMatchs: Match[], teamIds: string[], o: RatingOptions): Map<string, AdjustedRating> {
  const key = [o.preset?.league, o.preset?.targetYear, o.priorWeight, o.presetShrink, o.alpha, o.recentN, o.leagueAvg, o.halfLife].join('|')
  let byKey = cache.get(previousMatchs)
  if (!byKey) {
    byKey = new Map()
    cache.set(previousMatchs, byKey)
  }
  let r = byKey.get(key)
  if (!r || teamIds.some((id) => !r!.has(id))) {
    r = fitAdjustedRatings(previousMatchs, teamIds, o)
    byKey.set(key, r)
  }
  return r
}
