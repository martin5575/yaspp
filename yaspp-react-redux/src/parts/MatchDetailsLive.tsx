import { useMemo, useState } from 'react'
import {
  calcStats, flowResultProbs, outcomeProbs, expectedGoals, liveState, sliceStartLabel,
  Dynamic, FLOW_PARAMS, SLICES, type PredictParams,
} from '../model'
import type { MatchContext } from './types.ts'
import { OutcomeBar } from './MatchDetailsWhy'
import './MatchDetailsWhy.css'
import './MatchDetailsLive.css'

const num = (x: number | null | undefined, d = 1) => (x == null || !Number.isFinite(x) ? '–' : x.toFixed(d).replace('.', ','))
const pct = (x: number) => `${(100 * x).toFixed(0)} %`

function Stepper({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) {
  return (
    <div className="live-stepper">
      <span className="live-team">{label}</span>
      <button type="button" aria-label={`${label}: ein Tor weniger`} disabled={value <= 0} onClick={() => onChange(value - 1)}>−</button>
      <span className="live-goals">{value}</span>
      <button type="button" aria-label={`${label}: ein Tor mehr`} disabled={value >= 9} onClick={() => onChange(value + 1)}>+</button>
    </div>
  )
}

// "Wie geht es aus?": the match-flow model from any score and minute. For a
// running match it starts from the current score and the estimated minute.
export function MatchDetailsLive({ teams, match, seasonInfo, previousMatchs, params }: MatchContext & { params: PredictParams }) {
  const homeName = teams[match.teamHomeId]?.shortName ?? 'Heim'
  const awayName = teams[match.teamAwayId]?.shortName ?? 'Gast'
  const live = useMemo(() => liveState(match), [match])
  const isRunning = live.status === 'running' || live.status === 'halftime'
  const [score, setScore] = useState<[number, number]>(isRunning ? live.score : [0, 0])
  const [slice, setSlice] = useState(isRunning ? live.slice : 0)

  // strengths as in dyn, before the match
  const base = calcStats(seasonInfo, match.teamHomeId, match.teamAwayId, Dynamic, previousMatchs, params)
  if (base.home == null || base.away == null) {
    return <div className="why why-note">Für diese Teams gibt es noch keine Daten und kein Preset.</div>
  }
  const matrix = flowResultProbs(base.home, base.away, FLOW_PARAMS, {}, { fromSlice: slice, from: score })
  const probs = outcomeProbs(matrix)
  const eg = expectedGoals(matrix)
  const finals: { i: number; j: number; p: number }[] = []
  for (let i = 0; i < matrix.length; i++) for (let j = 0; j < matrix[i].length; j++) finals.push({ i, j, p: matrix[i][j] })
  finals.sort((a, b) => b.p - a.p)
  const reset = () => {
    setScore(isRunning ? live.score : [0, 0])
    setSlice(isRunning ? live.slice : 0)
  }
  const changed = isRunning
    ? score[0] !== live.score[0] || score[1] !== live.score[1] || slice !== live.slice
    : score[0] || score[1] || slice

  return (
    <div className="why live">
      <p className="live-status">
        {isRunning && (
          <>
            <span className="live-dot" aria-hidden /> Läuft:{' '}
            {live.status === 'halftime' ? 'Halbzeit' : `etwa ${live.minute}. Minute`}, {live.score[0]}:{live.score[1]}
            <span className="live-hint"> (Minute geschätzt aus der Anstoßzeit)</span>
          </>
        )}
        {live.status === 'before' && 'Noch nicht angepfiffen. Spiel durch, wie es von einem Spielstand aus weitergeht.'}
        {live.status === 'pending' && 'Kein Ergebnis eingetragen (verlegt oder noch nicht nachgetragen). Spiel durch, wie es von einem Spielstand aus weitergeht.'}
        {live.status === 'over' && `Beendet ${live.score[0]}:${live.score[1]}. Spiel durch, wie es von einem Spielstand aus weitergegangen wäre.`}
      </p>

      <div className="live-controls">
        <div className="live-score">
          <Stepper label={homeName} value={score[0]} onChange={(v) => setScore([v, score[1]])} />
          <Stepper label={awayName} value={score[1]} onChange={(v) => setScore([score[0], v])} />
        </div>
        <label className="live-slider">
          <span>{sliceStartLabel(slice)}</span>
          <input
            type="range" min={0} max={SLICES - 1} step={1} value={slice}
            onChange={(e) => setSlice(Number(e.target.value))}
            aria-label="Spielminute"
          />
        </label>
        {changed ? <button type="button" className="live-reset" onClick={reset}>{isRunning ? 'Aktueller Stand' : 'Zurücksetzen'}</button> : null}
      </div>

      <h6 className="why-h">So geht es aus</h6>
      <OutcomeBar probs={probs} homeName={homeName} awayName={awayName} />

      <div className="live-finals">
        {finals.slice(0, 4).map((f) => (
          <span key={`${f.i}:${f.j}`} className="live-final">
            <strong>{f.i}:{f.j}</strong> {pct(f.p)}
          </span>
        ))}
      </div>
      <p className="why-note live-note">
        Bis zum Abpfiff erwartet: noch {num(eg.home - score[0])} Tore für {homeName} und {num(eg.away - score[1])} für {awayName}.
        Wer knapp zurückliegt, trifft in der Schlussphase rund ein Drittel öfter, der Gegner kontert; in der Nachspielzeit
        fallen besonders viele Tore (Modell „sv“, Bundesliga 2022–2025).
      </p>
    </div>
  )
}

export default MatchDetailsLive
