import { useEffect, useMemo, useRef, useState } from 'react'
import { Icon } from '../components/Icon'
import { Button } from 'reactstrap'
import {
  calcStats,
  presetFitsSeason,
  getKeys,
  getShort,
  isFixedModel,
  getTippAdvice,
  computeAgentPoints,
  summarizeMatchday,
  formatTippsForCopy,
  schemeLabel,
  isValidScheme,
  POINTS_SCHEMES,
  CLOSE_TIPP_MARGIN,
  type PointsScheme,
  type PredictParams,
  type TeamSeasonInfo,
} from '../model'
import type { StoredMatch } from '../data/schema.ts'
import type { DynSettings, Teams } from './types.ts'
import './MatchdayCockpit.css'

const fmtPoints = (x: number) => (Number.isInteger(x) ? String(x) : x.toFixed(1).replace('.', ','))

async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    // fallback for browsers without the async clipboard (or without permission)
    const ta = document.createElement('textarea')
    ta.value = text
    ta.setAttribute('readonly', '')
    ta.style.position = 'fixed'
    ta.style.opacity = '0'
    document.body.appendChild(ta)
    ta.select()
    const ok = document.execCommand('copy')
    document.body.removeChild(ta)
    return ok
  }
}

interface ModelChoice {
  modelKey: string
  scheme: PointsScheme
  onSelectModel: (key: string) => void
  onSetScheme: (scheme: PointsScheme) => void
}

function CockpitSettings({ modelKey, scheme, onSelectModel, onSetScheme }: ModelChoice) {
  const [custom, setCustom] = useState(scheme)
  const presetId = POINTS_SCHEMES.find(
    (p) => p.scheme.exact === scheme.exact && p.scheme.diff === scheme.diff && p.scheme.tendency === scheme.tendency
  )?.id
  const models = getKeys().filter((k) => !isFixedModel(k))
  const setCustomField = (field: keyof PointsScheme, value: string) => {
    const next = { ...custom, [field]: Number(value) }
    setCustom(next)
    if (isValidScheme(next)) onSetScheme(next)
  }
  return (
    <div className="cockpit-settings">
      <div className="cs-group">
        <div className="cs-label">Modell</div>
        <div className="btn-group btn-group-sm flex-wrap" role="group" aria-label="Modell">
          {models.map((k) => (
            <button
              key={k}
              type="button"
              className={`btn ${k === modelKey ? 'btn-primary' : 'btn-outline-secondary'}`}
              onClick={() => onSelectModel(k)}
            >
              {getShort(k)}
            </button>
          ))}
        </div>
        <div className="cs-hint">Standard ist dyn. Feste Modelle (2:1, 1:1, …) stehen unter Agenten als Vergleich.</div>
      </div>
      <div className="cs-group">
        <div className="cs-label">Punkteschema (Ergebnis / Tordifferenz / Tendenz)</div>
        {POINTS_SCHEMES.map((p) => (
          <label key={p.id} className="cs-radio">
            <input
              type="radio"
              name="points-scheme"
              checked={presetId === p.id}
              onChange={() => {
                setCustom(p.scheme)
                onSetScheme(p.scheme)
              }}
            />{' '}
            {p.label}
          </label>
        ))}
        <div className="cs-custom">
          {([
            ['exact', 'Ergebnis'],
            ['diff', 'Differenz'],
            ['tendency', 'Tendenz'],
          ] as const).map(([field, label]) => (
            <label key={field}>
              <span>{label}</span>
              <input
                type="number"
                min="0"
                max="20"
                className="form-control form-control-sm"
                value={custom[field]}
                onChange={(e) => setCustomField(field, e.target.value)}
              />
            </label>
          ))}
        </div>
        {!isValidScheme(custom) && <div className="cs-error">Ergebnis ≥ Differenz ≥ Tendenz ≥ 0</div>}
      </div>
    </div>
  )
}

// Matchday cockpit: copy all tips, model and points scheme, and how the model
// scored on this matchday and in the season so far.
function MatchdayCockpit({
  matchs,
  allMatchs,
  teams,
  seasonInfo,
  previousMatchs,
  league,
  year,
  matchDay,
  modelKey,
  scheme,
  dynParams,
  dynPreset,
  onSelectModel,
  onSetScheme,
}: ModelChoice &
  DynSettings & {
    matchs: StoredMatch[]
    allMatchs: StoredMatch[]
    teams: Teams
    seasonInfo: TeamSeasonInfo[]
    previousMatchs: StoredMatch[]
    league: string
    year: number | ''
    matchDay: number
  }) {
  const [copied, setCopied] = useState<'ok' | 'error' | null>(null)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const settingsRef = useRef<HTMLDivElement>(null)

  // close the settings panel on a click outside or Escape
  useEffect(() => {
    if (!settingsOpen) return undefined
    const onDown = (e: Event) => {
      if (settingsRef.current && !settingsRef.current.contains(e.target as Node)) setSettingsOpen(false)
    }
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setSettingsOpen(false)
    document.addEventListener('mousedown', onDown)
    document.addEventListener('touchstart', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('touchstart', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [settingsOpen])

  const params = useMemo(
    (): PredictParams => ({ ...(dynParams || {}), preset: presetFitsSeason(dynPreset, league, Number(year)) ? dynPreset : null }),
    [dynParams, dynPreset, league, year]
  )

  // tips of this matchday in list order (kick-off, then as delivered)
  const lines = useMemo(() => {
    const ordered = [...(matchs || [])].sort((a, b) =>
      String(a.matchDateTime).localeCompare(String(b.matchDateTime))
    )
    return ordered.map((m) => {
      const stats = calcStats(seasonInfo, m.teamHomeId, m.teamAwayId, modelKey, previousMatchs, params)
      const advice = getTippAdvice(stats, scheme)
      return {
        home: teams[m.teamHomeId]?.shortName ?? String(m.teamHomeId),
        away: teams[m.teamAwayId]?.shortName ?? String(m.teamAwayId),
        tipp: advice?.tipp ?? null,
        close: !!advice?.alternative,
      }
    })
  }, [matchs, teams, seasonInfo, previousMatchs, modelKey, params, scheme])

  // walk-forward points of all models up to this matchday
  const summary = useMemo(() => {
    const season = (allMatchs || []).filter((m) => m.league === league && m.year === year && m.matchDayId <= matchDay)
    if (!season.some((m) => m.isFinished)) return null
    const ap = computeAgentPoints(season, getKeys(), () => params, scheme)
    return summarizeMatchday(ap, modelKey, matchDay)
  }, [allMatchs, league, year, matchDay, modelKey, params, scheme])

  const nClose = lines.filter((l) => l.close).length
  const onCopy = async () => {
    const ok = await copyText(formatTippsForCopy(lines))
    setCopied(ok ? 'ok' : 'error')
    setTimeout(() => setCopied(null), 2000)
  }

  return (
    <div className="cockpit">
      <Button
        size="sm"
        color={copied === 'ok' ? 'success' : 'primary'}
        className="cockpit-copy"
        onClick={onCopy}
        disabled={lines.length === 0}
        title={`Tipps des Spieltags kopieren:\n${formatTippsForCopy(lines)}`}
      >
        <Icon icon={copied === 'ok' ? 'check' : 'copy'} />{' '}
        {copied === 'ok' ? 'Kopiert' : copied === 'error' ? 'Fehler' : 'Tipps kopieren'}
      </Button>
      <div className="cockpit-settings-anchor" ref={settingsRef}>
        <button
          type="button"
          className="cockpit-chip"
          title="Modell und Punkteschema"
          aria-expanded={settingsOpen}
          aria-haspopup="dialog"
          onClick={() => setSettingsOpen((o) => !o)}
        >
          {getShort(modelKey)} · {schemeLabel(scheme)} <Icon icon="sliders-h" size="sm" />
        </button>
        {settingsOpen && (
          <div className="cockpit-panel" role="dialog" aria-label="Modell und Punkteschema">
            <CockpitSettings modelKey={modelKey} scheme={scheme} onSelectModel={onSelectModel} onSetScheme={onSetScheme} />
          </div>
        )}
      </div>
      {nClose > 0 && (
        <span className="cockpit-close" title={`Der zweitbeste Tipp liegt höchstens ${String(CLOSE_TIPP_MARGIN).replace('.', ',')} erwartete Punkte zurück (≈ in der Tipp-Spalte)`}>
          {nClose} knapp
        </span>
      )}
      {summary && (
        <div className="cockpit-summary">
          {summary.played > 0 && (
            <span
              title={`${summary.played} Spiele gewertet · Platz ${summary.rank} von ${summary.agents} Modellen`}
            >
              Spieltag <strong>{fmtPoints(summary.points)} P</strong>
              <span className="text-muted"> (Ø {fmtPoints(summary.average)})</span>
            </span>
          )}
          <span title="Summe der Saison bis zu diesem Spieltag, Ø aller Modelle in Klammern">
            Saison <strong>{fmtPoints(summary.seasonPoints)} P</strong>
            <span className="text-muted"> (Ø {fmtPoints(summary.seasonAverage)})</span>
          </span>
        </div>
      )}
    </div>
  )
}

export default MatchdayCockpit
