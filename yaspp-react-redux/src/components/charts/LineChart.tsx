// Line chart in the common chart style (zielbild-v3.md §3.6): calm axes with
// few ticks and thin grid lines, labels directly at the line ends, hover or
// tap shows the values at a point, a click on a line, its label or a chip
// highlights it and fades the others.
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { scaleLinear } from 'd3-scale'
import { curveMonotoneX, line } from 'd3-shape'
import './LineChart.css'

export interface LineSeries {
  id: string
  label: string
  color: string
  values: [number, number][]
  // drawn thicker (dyn, sv)
  strong?: boolean
  // grey background line: no label, not in the tooltip unless highlighted
  muted?: boolean
}

export interface LineChartProps {
  series: LineSeries[]
  ariaLabel: string
  height?: number
  xTicks?: number[]
  xFormat?: (x: number) => string
  yFormat?: (y: number) => string
  // value in labels and tooltip
  valueFormat?: (y: number) => string
  yDomain?: [number, number]
  tipTitle?: (x: number) => string
  // chips under the chart to highlight a line (also the legend on phones)
  chips?: boolean
  focus?: string | null
  onFocus?: (id: string | null) => void
}

const GAP = 13
const CHAR_W = 6.6

export default function LineChart({
  series, ariaLabel, height = 260, xTicks, xFormat = String, yFormat = String, valueFormat = yFormat, yDomain,
  tipTitle = String, chips = true, focus: focusProp, onFocus,
}: LineChartProps) {
  const boxRef = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(600)
  const [ownFocus, setOwnFocus] = useState<string | null>(null)
  const [hoverX, setHoverX] = useState<number | null>(null)
  const focus = focusProp !== undefined ? focusProp : ownFocus
  const setFocus = (id: string | null) => (onFocus ? onFocus(id) : setOwnFocus(id))
  const toggle = (id: string) => setFocus(focus === id ? null : id)

  useEffect(() => {
    const el = boxRef.current
    if (!el) return undefined
    setWidth(Math.max(280, Math.round(el.clientWidth)))
    if (typeof ResizeObserver === 'undefined') return undefined
    const ro = new ResizeObserver(([e]) => setWidth(Math.max(280, Math.round(e.contentRect.width))))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const drawn = series.filter((s) => s.values.length)
  if (!drawn.length) return <div className="lc" ref={boxRef} />
  const active = focus && drawn.some((s) => s.id === focus) ? focus : null
  const shown = (s: LineSeries) => (active ? s.id === active : !s.muted)
  const last = (s: LineSeries) => s.values[s.values.length - 1]

  const xs = [...new Set(drawn.flatMap((s) => s.values.map((v) => v[0])))].sort((a, b) => a - b)
  const labelText = (s: LineSeries) => `${s.label} ${valueFormat(last(s)[1])}`
  const labelW = Math.max(40, ...drawn.filter((s) => !s.muted || s.id === active).map((s) => labelText(s).length * CHAR_W)) + 10
  const M = { top: 10, right: Math.min(150, labelW), bottom: 24, left: 40 }
  // a single point (e.g. one season) sits in the middle
  const single = xs.length === 1
  const x = scaleLinear().domain(single ? [xs[0] - 1, xs[0] + 1] : [xs[0], xs[xs.length - 1]]).range([M.left, width - M.right])
  const yMax = Math.max(...drawn.flatMap((s) => s.values.map((v) => v[1])), 0)
  const yMin = Math.min(...drawn.flatMap((s) => s.values.map((v) => v[1])), 0)
  const y = scaleLinear().domain(yDomain ?? [yMin, yMax || 1]).range([height - M.bottom, M.top])
  if (!yDomain) y.nice(4)
  const yTicks = y.ticks(4)
  const maxXTicks = Math.max(2, Math.floor((width - M.left - M.right) / 56))
  const xt = (xTicks ?? xs).filter((t, i, all) => all.length <= maxXTicks || i % Math.ceil(all.length / maxXTicks) === 0)
  const path = line<[number, number]>().x((d) => x(d[0])).y((d) => y(d[1])).curve(curveMonotoneX)

  // direct labels at the line ends, pushed apart so they do not overlap
  const labelled = drawn.filter(shown).map((s) => ({ s, y: y(last(s)[1]) })).sort((a, b) => a.y - b.y)
  for (let i = 1; i < labelled.length; i++) labelled[i].y = Math.max(labelled[i].y, labelled[i - 1].y + GAP)
  const overflow = labelled.length ? labelled[labelled.length - 1].y - (height - M.bottom + 4) : 0
  if (overflow > 0) for (const l of labelled) l.y -= overflow
  for (let i = labelled.length - 2; i >= 0; i--) labelled[i].y = Math.min(labelled[i].y, labelled[i + 1].y - GAP)

  // hover on the whole chart, so lines and labels stay clickable on top
  const onMove = (e: ReactPointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    const sx = ((e.clientX - r.left) / r.width) * width
    if (sx < M.left - 8 || sx > width - M.right + 8) return setHoverX(null)
    const px = x.invert(sx)
    setHoverX(xs.reduce((best, v) => (Math.abs(v - px) < Math.abs(best - px) ? v : best), xs[0]))
  }
  const tip = hoverX != null
    ? drawn.filter(shown).flatMap((s) => {
        const v = s.values.find((p) => p[0] === hoverX)
        return v ? [{ s, v: v[1] }] : []
      }).sort((a, b) => b.v - a.v)
    : []
  // muted lines below, the highlighted one on top
  const order = [...drawn].sort((a, b) => Number(a.id === active) - Number(b.id === active) || Number(!a.muted) - Number(!b.muted))
  const tipLeft = hoverX != null ? (x(hoverX) > width / 2 ? x(hoverX) - 180 : x(hoverX) + 12) : 0

  return (
    <div className="lc" ref={boxRef}>
      <svg width={width} height={height} role="img" aria-label={ariaLabel}
        onPointerMove={onMove} onPointerDown={onMove} onPointerLeave={() => setHoverX(null)}>
        <rect className="lc-hover" x={M.left} y={M.top} width={Math.max(0, width - M.right - M.left)} height={height - M.top - M.bottom} />
        {yTicks.map((t) => (
          <g key={t}>
            <line className="lc-grid" x1={M.left} x2={width - M.right} y1={y(t)} y2={y(t)} />
            <text className="lc-axis" x={M.left - 6} y={y(t)} dy="0.32em" textAnchor="end">{yFormat(t)}</text>
          </g>
        ))}
        {xt.map((t) => (
          <text key={t} className="lc-axis" x={x(t)} y={height - 6} textAnchor="middle">{xFormat(t)}</text>
        ))}
        {order.map((s) => {
          const on = shown(s)
          return (
            <g key={s.id} className="lc-series" onClick={() => toggle(s.id)}>
              <path d={path(s.values) || ''} className="lc-line"
                stroke={on ? s.color : '#adb5bd'}
                strokeWidth={s.id === active ? 2.8 : on ? (s.strong ? 2.6 : 1.6) : 1}
                opacity={on ? 1 : active ? 0.2 : 0.45} />
              <path d={path(s.values) || ''} className="lc-hit" />
              {single && <circle cx={x(s.values[0][0])} cy={y(s.values[0][1])} r={on ? 4 : 2.5} fill={on ? s.color : '#adb5bd'} />}
            </g>
          )
        })}
        {hoverX != null && (
          <g pointerEvents="none">
            <line className="lc-rule" x1={x(hoverX)} x2={x(hoverX)} y1={M.top} y2={height - M.bottom} />
            {tip.map((t) => <circle key={t.s.id} cx={x(hoverX)} cy={y(t.v)} r={3.5} fill={t.s.color} stroke="#fff" strokeWidth={1.5} />)}
          </g>
        )}
        {labelled.map(({ s, y: ly }) => (
          <text key={s.id} className={`lc-label${s.strong ? ' strong' : ''}`} x={x(last(s)[0]) + 6} y={ly} dy="0.32em" fill={s.color}
            onClick={() => toggle(s.id)}>
            {labelText(s)}
          </text>
        ))}
      </svg>
      {hoverX != null && tip.length > 0 && (
        <div className="lc-tip" style={{ left: Math.max(0, Math.min(tipLeft, width - 180)) }} role="status">
          <div className="lc-tip-head">{tipTitle(hoverX)}</div>
          {tip.map((t) => (
            <div key={t.s.id} className={`lc-tip-row${t.s.strong ? ' strong' : ''}`}>
              <span className="lc-dot" style={{ background: t.s.color }} />
              <span className="lc-tip-name">{t.s.label}</span>
              <span>{valueFormat(t.v)}</span>
            </div>
          ))}
        </div>
      )}
      {chips && (
        <div className="lc-chips" role="group" aria-label="Linie hervorheben">
          {drawn.filter((s) => !s.muted || s.id === active).map((s) => (
            <button key={s.id} type="button" className={`lc-chip${active === s.id ? ' active' : ''}`} aria-pressed={active === s.id}
              onClick={() => toggle(s.id)}>
              <span className="lc-dot" style={{ background: s.color }} />
              {s.label}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
