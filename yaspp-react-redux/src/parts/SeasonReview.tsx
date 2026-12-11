// Look back on the season (zielbild-v3.md §3.3, §3.4), in the season panel
// next to the simulator: chances in the course of the season, and the
// surprises. Loaded on its own (code splitting).
import { useEffect, useMemo, useRef, useState } from 'react'
import { scaleLinear } from 'd3-scale'
import { curveMonotoneX, line } from 'd3-shape'
import { getAllMatchs, getAllTeams, getSelectedLeague, getSelectedYear } from '../store/selectors.ts'
import { chanceOf, Dynamic, isTournamentLeague, presetFitsSeason, type Match } from '../model'
import { getZones } from '../services/leagues'
import { computeExpectedPoints, outlookColumns, type OutlookColumn } from '../stats/tableInsights'
import { surpriseMatches, teamSurprises } from '../stats/surprises'
import { useSeasonCourse, type CoursePoint } from '../simulation/useSeasonCourse'
import type { AppStore } from '../store/index.ts'
import './SeasonReview.css'

type TeamsById = Record<string, { shortName?: string; teamName?: string; iconUrl?: string } | undefined>

const latestUpdate = (ms: { lastUpdate?: string }[]) => ms.reduce((s, m) => (m.lastUpdate && m.lastUpdate > s ? m.lastUpdate : s), '')
const pctText = (p: number) => (p > 0 && p < 0.01 ? '< 1 %' : `${Math.round(100 * p)} %`)
const pctFine = (p: number) => `${(100 * p).toLocaleString('de-DE', { maximumFractionDigits: p < 0.1 ? 1 : 0 })} %`
const num = (x: number, d = 1) => x.toLocaleString('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d })

// Colours for the highlighted teams (the others are grey)
const PALETTE = ['#2563eb', '#dc2626', '#16a34a', '#d97706', '#7c3aed', '#0891b2']
const MAX_FEATURED = PALETTE.length
// a team is highlighted when its chance reached this at some point
const MIN_FEATURED = 0.05

export default function SeasonReview({ store, mode }: { store: AppStore; mode: 'course' | 'surprises' }) {
  const [, setTick] = useState(0)
  useEffect(() => store.subscribe(() => setTick((t) => t + 1)), [store])
  const state = store.getState()
  const league = getSelectedLeague(state)
  const year = getSelectedYear(state)
  const teams = (getAllTeams(state) || {}) as TeamsById
  const seasonMatches = (getAllMatchs(state) || []).filter((m) => m.league === league && m.year === year)
  const { dynParams, dynPreset } = state.ui
  const preset = presetFitsSeason(dynPreset, league, Number(year)) ? dynPreset : null
  const name = (id: string) => teams[id]?.shortName || teams[id]?.teamName || id
  const finished = seasonMatches.filter((m) => m.isFinished)
  const dataKey = [league, year, seasonMatches.length, finished.length, latestUpdate(finished), preset ? 'p' : '-', dynParams?.alpha, dynParams?.recentN].join('|')

  if (mode === 'course') {
    if (isTournamentLeague(league)) return <p className="sr-hint">Der Saisonverlauf gibt es nur für Ligen.</p>
    return (
      <Course
        dataKey={dataKey} seasonMatches={seasonMatches} name={name}
        opts={{ preset, alpha: dynParams?.alpha, recentN: dynParams?.recentN, teams: teams as never }}
        goals={outlookColumns(getZones(league), new Set(seasonMatches.flatMap((m) => [m.teamHomeId, m.teamAwayId])).size)}
      />
    )
  }
  return <Surprises dataKey={dataKey} seasonMatches={seasonMatches} params={{ ...(dynParams || {}), preset }} name={name} />
}

// ── Chances in the course of the season ────────────────────────────────────

function Course({ dataKey, seasonMatches, opts, goals, name }: {
  dataKey: string
  seasonMatches: Match[]
  opts: Parameters<typeof useSeasonCourse>[3]
  goals: OutlookColumn[]
  name: (id: string) => string
}) {
  const course = useSeasonCourse(true, dataKey, seasonMatches, opts)
  const [goalId, setGoalId] = useState(goals[0]?.id)
  const goal = goals.find((g) => g.id === goalId) || goals[0]

  return (
    <div className="sr-course" data-status={course.status}>
      <p className="sr-hint">
        Chancen laut Simulator nach jedem Spieltag, jeweils nur mit den Ergebnissen, die bis dahin bekannt waren
        (Modell dyn{opts.preset ? ', Start mit der Vorsaison' : ''}).
      </p>
      <div className="sr-goals" role="group" aria-label="Saisonziel">
        {goals.map((g) => (
          <button key={g.id} type="button" className={`sr-goal${g.id === goal?.id ? ' active' : ''}`}
            aria-pressed={g.id === goal?.id} onClick={() => setGoalId(g.id)}>
            {g.title}
          </button>
        ))}
      </div>
      {course.status === 'running' && (
        <div className="sr-progress" role="status">
          Simuliere Spieltag {course.points.length} von {course.total}…
          <span className="sr-progress-bar"><span style={{ width: `${(100 * course.points.length) / Math.max(1, course.total)}%` }} /></span>
        </div>
      )}
      {course.status === 'error' && <p className="sr-hint">Simulationsfehler – bitte Konsole prüfen.</p>}
      {course.status === 'done' && !course.points.length && <p className="sr-hint">Noch kein Spieltag komplett gespielt.</p>}
      {goal && course.points.length > 0 && <CourseChart points={course.points} goal={goal} name={name} />}
    </div>
  )
}

interface Series { team: string; values: [number, number][]; max: number; last: number }

function CourseChart({ points, goal, name }: { points: CoursePoint[]; goal: OutlookColumn; name: (id: string) => string }) {
  const boxRef = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(600)
  const [focus, setFocus] = useState<string | null>(null)
  const [hoverDay, setHoverDay] = useState<number | null>(null)

  useEffect(() => {
    const el = boxRef.current
    if (!el || typeof ResizeObserver === 'undefined') return undefined
    const ro = new ResizeObserver(([e]) => setWidth(Math.max(280, Math.round(e.contentRect.width))))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const series: Series[] = useMemo(() => {
    const teamIds = Object.keys(points[points.length - 1].chances.teams)
    return teamIds.map((team) => {
      const values = points.map((p) => [p.day, chanceOf(p.chances, team, goal.from, goal.to)] as [number, number])
      return { team, values, max: Math.max(...values.map((v) => v[1])), last: values[values.length - 1][1] }
    })
  }, [points, goal])
  const featured = series
    .filter((s) => s.max >= MIN_FEATURED)
    .sort((a, b) => b.last - a.last || b.max - a.max)
    .slice(0, MAX_FEATURED)
  const color = (team: string) => {
    const i = featured.findIndex((s) => s.team === team)
    return i >= 0 ? PALETTE[i] : '#adb5bd'
  }
  const active = focus && series.some((s) => s.team === focus) ? focus : null

  const H = 260
  const M = { top: 10, right: 112, bottom: 24, left: 36 }
  const firstDay = points[0].day
  const x = scaleLinear().domain([firstDay, Math.max(points[points.length - 1].day, firstDay + 1)]).range([M.left, width - M.right])
  // y up to the next 10 % above the highest highlighted value: small chances stay readable
  const top = Math.min(1, Math.ceil((Math.max(0.05, ...(featured.length ? featured : series).map((s) => s.max)) + 0.02) * 10) / 10)
  const y = scaleLinear().domain([0, top]).range([H - M.bottom, M.top])
  const yTicks = y.ticks(top > 0.5 ? 4 : 5)
  const path = line<[number, number]>().x((d) => x(d[0])).y((d) => y(d[1])).curve(curveMonotoneX)
  const xTicks = x.ticks(Math.min(7, Math.max(2, Math.floor((width - M.left - M.right) / 70)))).filter(Number.isInteger)

  // direct labels at the line ends, pushed apart so they do not overlap
  const labelled = (active ? featured.filter((s) => s.team === active).concat(active && !featured.some((s) => s.team === active) ? series.filter((s) => s.team === active) : []) : featured)
    .map((s) => ({ s, y: y(s.last) }))
    .sort((a, b) => a.y - b.y)
  const GAP = 13
  for (let i = 1; i < labelled.length; i++) labelled[i].y = Math.max(labelled[i].y, labelled[i - 1].y + GAP)
  const overflow = labelled.length ? labelled[labelled.length - 1].y - (H - M.bottom) : 0
  if (overflow > 0) for (const l of labelled) l.y -= overflow
  for (let i = labelled.length - 2; i >= 0; i--) labelled[i].y = Math.min(labelled[i].y, labelled[i + 1].y - GAP)

  const lastX = x(points[points.length - 1].day)
  const onMove = (e: React.PointerEvent<SVGRectElement>) => {
    const r = (e.currentTarget.ownerSVGElement as SVGSVGElement).getBoundingClientRect()
    const d = Math.round(x.invert(((e.clientX - r.left) / r.width) * width))
    const days = points.map((p) => p.day)
    setHoverDay(days.reduce((best, v) => (Math.abs(v - d) < Math.abs(best - d) ? v : best), days[0]))
  }
  const hoverPoint = hoverDay != null ? points.find((p) => p.day === hoverDay) : null
  const tipTeams = hoverPoint
    ? (active ? series.filter((s) => s.team === active) : featured)
        .map((s) => ({ team: s.team, p: chanceOf(hoverPoint.chances, s.team, goal.from, goal.to) }))
        .sort((a, b) => b.p - a.p)
    : []
  const order = [...series].sort((a, b) => (a.team === active ? 1 : 0) - (b.team === active ? 1 : 0) || (featured.includes(a) ? 1 : 0) - (featured.includes(b) ? 1 : 0))

  return (
    <div className="sr-chart" ref={boxRef}>
      <svg width={width} height={H} role="img"
        aria-label={`${goal.title}: Chancen im Saisonverlauf. ${featured.map((s) => `${name(s.team)} zuletzt ${pctText(s.last)}`).join(', ')}`}>
        {yTicks.map((t) => (
          <g key={t}>
            <line className="sr-grid" x1={M.left} x2={width - M.right} y1={y(t)} y2={y(t)} />
            <text className="sr-axis" x={M.left - 6} y={y(t)} dy="0.32em" textAnchor="end">{Math.round(t * 100)} %</text>
          </g>
        ))}
        {xTicks.map((t) => (
          <text key={t} className="sr-axis" x={x(t)} y={H - 6} textAnchor="middle">{t === 0 ? 'Start' : `${t}.`}</text>
        ))}
        {order.map((s) => {
          const isFeatured = featured.includes(s)
          const dim = active ? s.team !== active : !isFeatured
          return (
            <g key={s.team} className="sr-series" onClick={() => setFocus(active === s.team ? null : s.team)}>
              <path d={path(s.values) || ''} className="sr-line"
                stroke={s.team === active || (!active && isFeatured) ? color(s.team) : '#adb5bd'}
                strokeWidth={s.team === active ? 2.6 : isFeatured && !active ? 2 : 1}
                opacity={dim ? (active ? 0.18 : 0.45) : 1} />
              <path d={path(s.values) || ''} className="sr-hit" />
            </g>
          )
        })}
        {hoverPoint && (
          <g pointerEvents="none">
            <line className="sr-rule" x1={x(hoverPoint.day)} x2={x(hoverPoint.day)} y1={M.top} y2={H - M.bottom} />
            {tipTeams.map((t) => (
              <circle key={t.team} cx={x(hoverPoint.day)} cy={y(t.p)} r={3.5} fill={color(t.team)} stroke="#fff" strokeWidth={1.5} />
            ))}
          </g>
        )}
        {labelled.map(({ s, y: ly }) => (
          <text key={s.team} className="sr-label" x={lastX + 6} y={ly} dy="0.32em" fill={color(s.team)}
            onClick={() => setFocus(active === s.team ? null : s.team)}>
            {name(s.team)} {pctText(s.last)}
          </text>
        ))}
        <rect x={M.left} y={M.top} width={Math.max(0, lastX - M.left)} height={H - M.top - M.bottom} fill="transparent"
          onPointerMove={onMove} onPointerDown={onMove} onPointerLeave={() => setHoverDay(null)}
          style={{ pointerEvents: 'all' }} />
      </svg>
      {hoverPoint && (
        <div className="sr-tip" style={{ left: Math.min(x(hoverPoint.day) + 10, width - 170) }} role="status">
          <div className="sr-tip-head">{hoverPoint.day === 0 ? 'Vor dem 1. Spieltag' : `Nach dem ${hoverPoint.day}. Spieltag`}</div>
          {tipTeams.map((t) => (
            <div key={t.team} className="sr-tip-row">
              <span className="sr-dot" style={{ background: color(t.team) }} />
              <span className="sr-tip-name">{name(t.team)}</span>
              <span>{pctText(t.p)}</span>
            </div>
          ))}
        </div>
      )}
      <div className="sr-legend" role="group" aria-label="Team hervorheben">
        {featured.map((s) => (
          <button key={s.team} type="button" className={`sr-chip${active === s.team ? ' active' : ''}`} aria-pressed={active === s.team}
            onClick={() => setFocus(active === s.team ? null : s.team)}>
            <span className="sr-dot" style={{ background: color(s.team) }} />
            {name(s.team)}
          </button>
        ))}
        {active && !featured.some((s) => s.team === active) && (
          <button type="button" className="sr-chip active" aria-pressed onClick={() => setFocus(null)}>{name(active)}</button>
        )}
      </div>
    </div>
  )
}

// ── Surprises ──────────────────────────────────────────────────────────────

function Surprises({ dataKey, seasonMatches, params, name }: {
  dataKey: string
  seasonMatches: Match[]
  params: Parameters<typeof surpriseMatches>[2]
  name: (id: string) => string
}) {
  // the model re-runs for every played matchday: only when the data changes
  const { matches, teamRows } = useMemo(() => ({
    matches: surpriseMatches(seasonMatches, Dynamic, params, 10),
    teamRows: teamSurprises(computeExpectedPoints(seasonMatches, Dynamic, params)),
  }), [dataKey]) // eslint-disable-line react-hooks/exhaustive-deps
  const maxDiff = Math.max(1, ...teamRows.map((t) => Math.abs(t.diff)))

  if (!matches.length) return <p className="sr-hint">Noch keine Ergebnisse, die das Modell bewerten konnte.</p>
  return (
    <div className="sr-surprises">
      <div className="sr-title">Die unwahrscheinlichsten Ergebnisse</div>
      <p className="sr-hint">Wahrscheinlichkeit vor dem Spiel laut Modell dyn, nur aus den Spielen davor.</p>
      <ol className="sr-matches">
        {matches.map(({ match: m, pOutcome, pScore }) => {
          const hg = Number(m.fullTimeHome), ag = Number(m.fullTimeAway)
          const what = hg > ag ? `Heimsieg` : hg < ag ? `Auswärtssieg` : 'Remis'
          return (
            <li key={String(m.id)} className="sr-match">
              <span className="sr-md">{m.matchDayId}.</span>
              <span className="sr-teams">
                {name(String(m.teamHomeId))} <b>{hg}:{ag}</b> {name(String(m.teamAwayId))}
              </span>
              <span className="sr-probs" title={`${what}: ${pctFine(pOutcome)}, genau ${hg}:${ag}: ${pctFine(pScore)}`}>
                {what} <b>{pctFine(pOutcome)}</b> · genau {pctFine(pScore)}
              </span>
            </li>
          )
        })}
      </ol>

      <div className="sr-title">Über und unter der Prognose</div>
      <p className="sr-hint">Punkte minus erwartete Punkte (xP) laut Modell dyn.</p>
      <div className="sr-teamrows">
        {teamRows.map((t) => (
          <div key={t.team} className="sr-teamrow" title={`${t.pts} Punkte, erwartet ${num(t.xp)} aus ${t.n} Spielen`}>
            <span className="sr-teamname">{name(t.team)}</span>
            <span className="sr-diverge" aria-hidden="true">
              <span className={`sr-bar ${t.diff >= 0 ? 'up' : 'down'}`}
                style={{ width: `${(50 * Math.abs(t.diff)) / maxDiff}%`, [t.diff >= 0 ? 'left' : 'right']: '50%' }} />
            </span>
            <span className={`sr-diff ${t.diff >= 0.05 ? 'up' : t.diff <= -0.05 ? 'down' : ''}`}>{t.diff >= 0.05 ? '+' : t.diff <= -0.05 ? '−' : '±'}{num(Math.abs(t.diff))}</span>
            <span className="sr-ptsxp">{t.pts} statt {num(t.xp)}</span>
          </div>
        ))}
      </div>
    </div>
  )
}
