import React, { useMemo } from 'react'
import './Matchs.css'
import './Table.css'
import { sortByField } from '../utils/listUtils'
import { getKey, getShort } from '../stats/statsType'
import { formatNumber } from '../maths/probabilities'
import { presetFitsSeason } from '../stats/seasonInfo'
import { computeForm, computeExpectedPoints, zoneForRank } from '../stats/tableInsights'
import { getZones } from '../services/leagues'

const formLabel = { W: 'S', D: 'U', L: 'N' }

function FormDots({ form }) {
  return (
    <span className="form-dots" title={form.map((r) => formLabel[r]).join(' ') || 'keine Spiele'}>
      {form.map((r, i) => (
        <span key={i} className={`form-dot form-${r}`} />
      ))}
    </span>
  )
}

function Table(props) {
  const logoSize = 20
  const { seasonInfo, teams, matchs, showAvg, previousMatchs = [], league, year, dynParams, dynPreset } = props
  const modelKey = getKey(props.selectedModelId)

  const relevantTeams = matchs.flatMap((x) => [x.teamHomeId, x.teamAwayId])
  const data =
    seasonInfo && seasonInfo.length
      ? seasonInfo
      : relevantTeams.map((x) => ({ team: x, tp: 0, tgf: 0, tga: 0, tgd: 0, tm: 0 }))

  const rawData = data.map((x) => ({
    ...x,
    iconUrl: teams[x.team].iconUrl,
    shortName: teams[x.team].shortName,
  }))
  const table = sortByField(rawData, ['tp', 'tgd', 'tgf']).reverse()

  // xP re-runs the model for every played matchday: only recompute when the
  // underlying data or the model changes, not on every store update.
  const preset = presetFitsSeason(dynPreset, league, year) ? dynPreset : null
  const xpKey = `${league}-${year}-${previousMatchs.length}-${previousMatchs.reduce((s, m) => (m.lastUpdate > s ? m.lastUpdate : s), '')}`
  const xp = useMemo(
    () => computeExpectedPoints(previousMatchs, modelKey, { ...(dynParams || {}), preset }),
    [xpKey, modelKey, dynParams, preset]
  )

  const zones = getZones(league)
  const usedZones = zones.filter((z) => z.from <= table.length)

  const fmtDelta = (team) => {
    const r = xp[team.team]
    if (!r || !r.n) return '–'
    const d = showAvg ? (r.pts - r.xp) / r.n : r.pts - r.xp
    const txt = d.toFixed(showAvg ? 2 : 1)
    return d > 0 ? `+${txt}` : txt
  }
  const deltaClass = (team) => {
    const r = xp[team.team]
    if (!r || !r.n) return ''
    const d = (r.pts - r.xp) / r.n
    return d > 0.25 ? 'xp-over' : d < -0.25 ? 'xp-under' : ''
  }
  const deltaTitle = (team) => {
    const r = xp[team.team]
    if (!r || !r.n) return 'keine Modellwerte'
    return `${r.pts} Punkte, erwartet ${r.xp.toFixed(1)} (Modell ${getShort(modelKey)}, ${r.n} Spiele)`
  }

  return (
    <>
      <table className="table table-striped table-sm league-table">
        <thead>
          <tr key="table-header">
            <th scope="col" className="col-rank col-num">#</th>
            <th scope="col" className="col-team">Team</th>
            <th scope="col" className="col-s col-num">S</th>
            <th scope="col" className="col-p col-num">P</th>
            <th scope="col" className="col-gd col-num">±</th>
            <th scope="col" className="col-gf col-num">T</th>
            <th scope="col" className="col-ga col-num">GT</th>
            <th scope="col" className="col-form" title="Letzte 5 Spiele (S/U/N), neuestes rechts">Form</th>
            <th
              scope="col"
              className="col-xp col-num"
              title={`Punkte minus erwartete Punkte (xP) laut Modell ${getShort(modelKey)}: positiv = mehr Punkte geholt, als die Prognosen erwarten ließen`}
            >
              ±xP
              <span className="th-model">{getShort(modelKey)}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {table.map((team, index) => {
            const zone = zoneForRank(zones, index + 1)
            return (
              <tr key={'table-' + team.shortName} className={zone ? `zone-${zone.id}` : undefined}>
                <td className="col-rank col-num" title={zone?.label}>{index + 1}</td>
                <td className="col-team">
                  <img src={team.iconUrl} alt={team.shortName} height={logoSize} width={logoSize} />
                  <span className="team-name">{team.shortName}</span>
                </td>
                <td className="col-s col-num">{team.tm}</td>
                <td className="col-p col-num">{!showAvg ? team.tp : formatNumber(team.tp / team.tm, 1)}</td>
                <td className="col-gd col-num">{team.tgd}</td>
                <td className="col-gf col-num">{!showAvg ? team.tgf : formatNumber(team.tgf / team.tm, 1)}</td>
                <td className="col-ga col-num">{!showAvg ? team.tga : formatNumber(team.tga / team.tm, 1)}</td>
                <td className="col-form">
                  <FormDots form={computeForm(previousMatchs, team.team)} />
                </td>
                <td className={`col-xp col-num ${deltaClass(team)}`} title={deltaTitle(team)}>
                  {fmtDelta(team)}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
      <div className="table-legend">
        {usedZones.map((z) => (
          <span key={z.id} className="table-legend-item">
            <span className={`table-legend-key zone-${z.id}`} />
            {z.label}
          </span>
        ))}
        {/* tooltips don't work on touch devices: explain ±xP visibly */}
        <span className="table-legend-xp">
          ±xP = Punkte minus erwartete Punkte laut Modell <b>{getShort(modelKey)}</b>
          {showAvg ? ' (pro Spiel)' : ''}
        </span>
      </div>
    </>
  )
}

export default Table
