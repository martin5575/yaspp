import { useState } from 'react'
import { getShort, BASE_RATE, type QualityResult } from '../../model'
import { getAgentColorScale } from './colors'
import './QualityView.css'

const fmt = (x: number | null | undefined, d = 3) => (x == null ? '–' : x.toFixed(d))
const fmtPct = (x: number | null | undefined) => (x == null ? '–' : `${Math.round(x * 100)}%`)

// Predicted probability (x) vs. observed frequency (y). A perfectly calibrated
// model lies on the diagonal: of all "40%" forecasts, 40% came true.
function CalibrationChart({ points, color, name }: { points: QualityResult['calibration']; color: string; name: string }) {
  const W = 300, H = 240, m = { t: 12, r: 18, b: 36, l: 40 }
  const iw = W - m.l - m.r, ih = H - m.t - m.b
  const x = (v: number) => m.l + v * iw
  const y = (v: number) => m.t + (1 - v) * ih
  const ticks = [0, 0.2, 0.4, 0.6, 0.8, 1]
  const path = points.map((p, i) => `${i ? 'L' : 'M'}${x(p.predicted).toFixed(1)},${y(p.observed).toFixed(1)}`).join('')
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="qv-chart" role="img"
      aria-label={`Kalibrierung ${name}: vorhergesagte gegen eingetretene Häufigkeit`}>
      {ticks.map((t) => (
        <g key={t}>
          <line x1={x(0)} x2={x(1)} y1={y(t)} y2={y(t)} className="qv-grid" />
          <text x={m.l - 6} y={y(t)} className="qv-tick" textAnchor="end" dominantBaseline="middle">{t * 100}%</text>
          <text x={x(t)} y={H - m.b + 14} className="qv-tick" textAnchor="middle">{t * 100}%</text>
        </g>
      ))}
      <line x1={x(0)} y1={y(0)} x2={x(1)} y2={y(1)} className="qv-diag" />
      <text x={x(0.98)} y={y(0.98) + 14} className="qv-diag-label" textAnchor="end">perfekt kalibriert</text>
      <path d={path} fill="none" stroke={color} strokeWidth="2" />
      {points.map((p, i) => (
        <g key={i} className="qv-point">
          <circle cx={x(p.predicted)} cy={y(p.observed)} r="12" fill="transparent" />
          <circle cx={x(p.predicted)} cy={y(p.observed)} r="4.5" fill={color} stroke="#fff" strokeWidth="2" />
          <title>{`vorhergesagt Ø ${fmtPct(p.predicted)} · eingetreten ${fmtPct(p.observed)} · ${p.n} Prognosen`}</title>
        </g>
      ))}
      <text x={m.l + iw / 2} y={H - 4} className="qv-axis" textAnchor="middle">vorhergesagte Wahrscheinlichkeit</text>
      <text transform={`translate(11 ${m.t + ih / 2}) rotate(-90)`} className="qv-axis" textAnchor="middle">eingetreten</text>
    </svg>
  )
}

function QualityView({ quality, agents }: { quality: Record<string, QualityResult>; agents: string[] }) {
  const names = agents.map(getShort)
  const color = getAgentColorScale(names)
  const rated = agents
    .filter((a) => (quality[a]?.n ?? 0) > 0)
    .sort((a, b) => (quality[a].logLoss ?? Infinity) - (quality[b].logLoss ?? Infinity))
  const [selected, setSelected] = useState<string | null>(null)
  const current = selected && quality[selected]?.n ? selected : rated[0]
  const base = quality[BASE_RATE]

  if (!rated.length) return <p className="text-muted">Noch keine beendeten Spiele in dieser Saison.</p>

  return (
    <div className="quality-view">
      <p className="qv-intro">
        Wie gut treffen die Wahrscheinlichkeiten für Sieg/Remis/Niederlage? Jeder Spieltag wird nur mit den Daten davor
        prognostiziert. Kleinere Werte bei Log-Loss und Brier sind besser. Die Zeile <i>Basisrate</i> kennt keine Teams
        (nur die bisherige 1/X/2-Verteilung der Saison) – ein Modell sollte deutlich darunter liegen.
      </p>
      <table className="table table-sm align-middle qv-table">
        <thead className="table-light">
          <tr>
            <th>Agent</th>
            <th className="num" title="Mittelwert von −ln p(eingetretenes Ergebnis); kleiner ist besser">Log-Loss</th>
            <th className="num" title="Mittelwert von Σ (p − Ergebnis)² über 1/X/2; kleiner ist besser">Brier</th>
            <th className="num" title="Anteil der Spiele, in denen das wahrscheinlichste Ergebnis eintrat">Treffer</th>
            <th className="num" title="Kicktipp-Punkte des empfohlenen Tipps">Punkte</th>
            <th className="num" title="bewertete Spiele">Spiele</th>
          </tr>
        </thead>
        <tbody>
          {rated.map((a) => {
            const q = quality[a]
            const name = getShort(a)
            return (
              <tr key={a} className={`qv-row${a === current ? ' active' : ''}`} onClick={() => setSelected(a)}
                title="Kalibrierung anzeigen">
                <td>
                  <span className="qv-swatch" style={{ background: color(name) }} />
                  {name}
                </td>
                <td className="num">{fmt(q.logLoss)}</td>
                <td className="num">{fmt(q.brier)}</td>
                <td className="num">{fmtPct(q.hitRate)}</td>
                <td className="num">{q.points}</td>
                <td className="num">{q.n}</td>
              </tr>
            )
          })}
          {base && base.n > 0 && (
            <tr className="qv-base">
              <td>Basisrate</td>
              <td className="num">{fmt(base.logLoss)}</td>
              <td className="num">{fmt(base.brier)}</td>
              <td className="num">{fmtPct(base.hitRate)}</td>
              <td className="num">–</td>
              <td className="num">{base.n}</td>
            </tr>
          )}
        </tbody>
      </table>

      <div className="qv-cal">
        <div className="qv-cal-head">
          Kalibrierung <b>{getShort(current)}</b>
          <span className="qv-cal-hint"> – Zeile anklicken für ein anderes Modell</span>
        </div>
        <CalibrationChart points={quality[current].calibration} color={color(getShort(current))} name={getShort(current)} />
        <div className="qv-cal-note">
          Jeder Punkt fasst alle Prognosen eines 10-%-Bereichs zusammen (1, X und 2 einzeln gezählt). Liegt er unter
          der Diagonale, war das Modell zu optimistisch, darüber zu vorsichtig.
        </div>
      </div>
    </div>
  )
}

export default QualityView
