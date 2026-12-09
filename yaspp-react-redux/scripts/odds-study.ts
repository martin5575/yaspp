// Odds study (V2.9): would tipping from betting odds, or from a mix of the
// odds and dyn, bring more Kicktipp points than dyn alone?
//
//   node scripts/fetch-odds.mjs     (once: research/odds/, git-ignored)
//   node scripts/odds-study.ts
//
// Odds → probabilities: 1 / odds, normalised (removes the bookmaker margin).
// For the tip a score distribution is needed: the expected goals (λ home,
// λ away) are solved so that Poisson + Dixon-Coles gives the market's home
// and away win probabilities. Mix: λ = λ_market^w · λ_dyn^(1−w).
// Walk-forward per matchday as in the backtest; w is chosen on the training
// seasons and reported on the hold-out seasons.
import { readFileSync, existsSync } from 'node:fs'
import {
  aggregateSeasonInfo, calcStats, calcWinLossTieProbs, Dynamic, hasResult, getTippAdvice, getPointsForTipp,
  type Match,
} from '../src/model/index.ts'
import { season, buildPreset, LEAGUES, TRAIN_YEARS, TEST_YEARS } from './backtest-lib.ts'

type Odds = { h: number; d: number; a: number }
interface OddsRow { date: string; home: string; away: string; hg: number; ag: number; closing?: Odds; early?: Odds }

// ── CSV ────────────────────────────────────────────────────────────────────

function readOdds(league: string, year: number): OddsRow[] {
  const file = new URL(`../research/odds/${league === 'bl1' ? 'D1' : 'D2'}-${year}.csv`, import.meta.url)
  if (!existsSync(file)) throw new Error('no odds – run node scripts/fetch-odds.mjs')
  const [head, ...lines] = readFileSync(file, 'utf8').replace(/^﻿/, '').split(/\r?\n/).filter(Boolean)
  const cols = head.split(',')
  const at = (r: string[], c: string) => r[cols.indexOf(c)]
  const odds = (r: string[], h: string, d: string, a: string): Odds | undefined => {
    const v = [at(r, h), at(r, d), at(r, a)].map(Number)
    return v.every((x) => x > 1) ? { h: v[0], d: v[1], a: v[2] } : undefined
  }
  // closing: Pinnacle, else market average; early (before closing): market average
  const pick = (r: string[], sets: string[][]) => sets.map((s) => odds(r, s[0], s[1], s[2])).find(Boolean)
  return lines.map((l) => {
    const r = l.split(',')
    const [dd, mm, yy] = at(r, 'Date').split('/')
    return {
      date: `${yy.length === 2 ? '20' + yy : yy}-${mm}-${dd}`,
      home: at(r, 'HomeTeam'),
      away: at(r, 'AwayTeam'),
      hg: Number(at(r, 'FTHG')),
      ag: Number(at(r, 'FTAG')),
      closing: pick(r, [['PSCH', 'PSCD', 'PSCA'], ['AvgCH', 'AvgCD', 'AvgCA'], ['B365CH', 'B365CD', 'B365CA']]),
      early: pick(r, [['AvgH', 'AvgD', 'AvgA'], ['BbAvH', 'BbAvD', 'BbAvA'], ['B365H', 'B365D', 'B365A']]),
    }
  })
}

// team names of the odds file → team ids, by matching date and score
function joinOdds(matchs: Match[], rows: OddsRow[]): Map<unknown, OddsRow> {
  const votes = new Map<string, Map<string, number>>()
  const vote = (name: string, id: string) => {
    const v = votes.get(name) ?? new Map()
    v.set(id, (v.get(id) ?? 0) + 1)
    votes.set(name, v)
  }
  for (const r of rows) {
    const same = matchs.filter(
      (m) => m.matchDateTime!.slice(0, 10) === r.date && Number(m.fullTimeHome) === r.hg && Number(m.fullTimeAway) === r.ag
    )
    for (const m of same) {
      vote(r.home, String(m.teamHomeId))
      vote(r.away, String(m.teamAwayId))
    }
  }
  const idOf = new Map([...votes].map(([name, v]) => [name, [...v].sort((a, b) => b[1] - a[1])[0][0]]))
  const byPair = new Map(rows.map((r) => [`${idOf.get(r.home)}-${idOf.get(r.away)}`, r]))
  const out = new Map<unknown, OddsRow>()
  for (const m of matchs) {
    const r = byPair.get(`${m.teamHomeId}-${m.teamAwayId}`)
    if (r && r.hg === Number(m.fullTimeHome) && r.ag === Number(m.fullTimeAway)) out.set(m.id, r)
  }
  return out
}

// ── Odds → expected goals ──────────────────────────────────────────────────

const probsOf = (o: Odds) => {
  const s = 1 / o.h + 1 / o.d + 1 / o.a
  return { win: 1 / o.h / s, tie: 1 / o.d / s, loss: 1 / o.a / s }
}

// λ pair whose Poisson + Dixon-Coles home/away win probabilities match
function lambdasOf(win: number, loss: number, start: [number, number]): [number, number] {
  let [x, y] = start.map(Math.log) as [number, number]
  const f = (x: number, y: number) => {
    const p = calcWinLossTieProbs(Math.exp(x), Math.exp(y))
    return [p.win - win, p.loss - loss]
  }
  for (let it = 0; it < 30; it++) {
    const [a, b] = f(x, y)
    if (Math.abs(a) + Math.abs(b) < 1e-7) break
    const e = 1e-5
    const [ax, bx] = f(x + e, y)
    const [ay, by] = f(x, y + e)
    const j = [[(ax - a) / e, (ay - a) / e], [(bx - b) / e, (by - b) / e]]
    const det = j[0][0] * j[1][1] - j[0][1] * j[1][0]
    if (!det) break
    x -= (j[1][1] * a - j[0][1] * b) / det
    y -= (-j[1][0] * a + j[0][0] * b) / det
    x = Math.min(Math.max(x, -3), 2)
    y = Math.min(Math.max(y, -3), 2)
  }
  return [Math.exp(x), Math.exp(y)]
}

// ── Study ──────────────────────────────────────────────────────────────────

interface Case { league: string; year: number; hg: number; ag: number; dyn: [number, number]; closing?: [number, number]; early?: [number, number] }

const cases: Case[] = []
let missing = 0
for (const league of LEAGUES) {
  for (const year of [...TRAIN_YEARS, ...TEST_YEARS]) {
    const preset = buildPreset(league, year)
    const played = season(league, year).filter(hasResult)
    const odds = joinOdds(played, readOdds(league, year))
    for (const day of [...new Set(played.map((m) => m.matchDayId))]) {
      const prev = played.filter((m) => m.matchDayId < day)
      const info = aggregateSeasonInfo(prev)
      for (const m of played.filter((x) => x.matchDayId === day)) {
        const s = calcStats(info, m.teamHomeId, m.teamAwayId, Dynamic, prev, { preset })
        const o = odds.get(m.id)
        if (!o) missing++
        const lam = (x?: Odds) => {
          if (!x) return undefined
          const p = probsOf(x)
          return lambdasOf(p.win, p.loss, [s.home!, s.away!])
        }
        cases.push({
          league, year, hg: Number(m.fullTimeHome), ag: Number(m.fullTimeAway),
          dyn: [s.home!, s.away!], closing: lam(o?.closing), early: lam(o?.early),
        })
      }
    }
  }
}

type Source = 'closing' | 'early'
const mix = (c: Case, src: Source, w: number): [number, number] | undefined => {
  const m = c[src]
  if (!m) return undefined
  return [m[0] ** w * c.dyn[0] ** (1 - w), m[1] ** w * c.dyn[1] ** (1 - w)]
}

// points and 1X2 log-loss of one prediction
function score(c: Case, l: [number, number]) {
  const tipp = getTippAdvice({ home: l[0], away: l[1] })!.tipp!
  const p = calcWinLossTieProbs(l[0], l[1])
  const q = c.hg > c.ag ? p.win : c.hg === c.ag ? p.tie : p.loss
  return { pts: getPointsForTipp(c.hg, c.ag, tipp.fullTimeHome, tipp.fullTimeAway), ll: -Math.log(q) }
}

// mean over the cases, and the points difference to dyn with its standard
// error over the league seasons (paired on the same matches)
function evaluateMix(cs: Case[], src: Source, w: number) {
  const seasons = new Map<string, { n: number; d: number }>()
  let n = 0, pts = 0, ll = 0
  for (const c of cs) {
    const l = mix(c, src, w)
    if (!l) continue
    const s = score(c, l)
    const base = score(c, c.dyn)
    n++; pts += s.pts; ll += s.ll
    const k = `${c.league}-${c.year}`
    const e = seasons.get(k) ?? { n: 0, d: 0 }
    e.n++; e.d += s.pts - base.pts
    seasons.set(k, e)
  }
  const ds = [...seasons.values()].map((e) => ({ n: e.n, d: e.d / e.n }))
  const mean = ds.reduce((a, x) => a + x.n * x.d, 0) / n
  const se = Math.sqrt(ds.reduce((a, x) => a + x.n * (x.d - mean) ** 2, 0) / n / Math.max(1, ds.length - 1))
  return { n, pts: pts / n, ll: ll / n, diff: mean, se }
}

const W = [0, 0.25, 0.5, 0.75, 1]
const fmt = (r: ReturnType<typeof evaluateMix>) =>
  `${r.ll.toFixed(4)}  ${r.pts.toFixed(3)}  ${r.diff >= 0 ? '+' : ''}${r.diff.toFixed(3)} ± ${r.se.toFixed(3)}`
console.log(`${cases.length} Spiele, davon ohne Quoten ${missing}\n`)
for (const src of ['closing', 'early'] as Source[]) {
  console.log(src === 'closing' ? 'Schlussquoten (Pinnacle, sonst Marktschnitt)' : 'Quoten vor Schluss (Marktschnitt)')
  for (const [label, filter] of [
    ['Training 2016–2020', (c: Case) => TRAIN_YEARS.includes(c.year)],
    ['Prüfung 2021–2025', (c: Case) => TEST_YEARS.includes(c.year)],
    ['BL1 alle', (c: Case) => c.league === 'bl1'],
    ['BL2 alle', (c: Case) => c.league === 'bl2'],
  ] as const) {
    console.log(`  ${label}   Anteil Quoten w: Log-Loss  Pkt/Sp  Δ Pkt zu dyn`)
    for (const w of W) console.log(`    w ${w.toFixed(2)}  ${fmt(evaluateMix(cases.filter(filter), src, w))}`)
  }
  console.log()
}
