import { useState } from 'react'
import { getDefinitions, aggregateSeasonInfo, type TeamId } from '../../model'
import { defaultSettings, type DynParams } from '../../data/settings.ts'
import type { AppStore } from '../../store/index.ts'
import * as actionBuilder from '../../store/actions.ts'
import { getAllLeagues, getAllTeams, getAllYearsByLeague, getAllMatchs } from '../../store/selectors.ts'
import { getSelectedLeague, getSelectedYear } from '../../store/selectors.ts'

function AgentInfoView({ store }: { store: AppStore }) {
  const state = store.getState()
  const [tab, setTab] = useState<'about' | 'stats' | 'settings'>('about')
  const dynPreset = state.ui.dynPreset

  const currentLeague = getSelectedLeague(state)
  const currentYear = getSelectedYear(state)
  const [statsLeague, setStatsLeague] = useState(currentLeague)
  const [statsYear, setStatsYear] = useState(currentYear)

  const defaultParams = defaultSettings().dynParams
  const dynParams = state.ui.dynParams || defaultParams
  const dispatch = store.dispatch
  const update = (patch: Partial<DynParams>) => dispatch(actionBuilder.setDynParams({ ...dynParams, ...patch }))
  const reset = () => dispatch(actionBuilder.setDynParams(defaultParams))

  const leagues = getAllLeagues(state) || []
  const yearsByLeague = getAllYearsByLeague(state) || {}
  const allMatchs = getAllMatchs(state) || []
  const teams = getAllTeams(state) || {}

  const availableYears = yearsByLeague[statsLeague] || []

  const handleLeagueChange = (league: string) => {
    setStatsLeague(league)
    const years = yearsByLeague[league] || []
    if (years.length > 0) setStatsYear(years[0].id)
  }

  const seasonMatchs = allMatchs.filter(
    m => m.league === statsLeague && m.year === statsYear && m.isFinished
  )

  const seasonInfo = aggregateSeasonInfo(seasonMatchs)
    .filter(x => x.tm > 0)
    .sort((a, b) => (b.tgf / b.tm) - (a.tgf / a.tm))

  const fmt = (n: number | null | undefined, d = 2) => (n != null && isFinite(n) ? n.toFixed(d) : '—')

  function teamName(id: TeamId) {
    const t = teams[id]
    return t?.shortName || t?.name || id
  }
  function teamLogo(id: TeamId) {
    return teams[id]?.iconUrl
  }

  return (
    <div style={{ maxWidth: 620, margin: '0 auto', padding: '16px 12px' }}>
      <div className='btn-group mb-3' role='group'>
        <button type='button'
          className={`btn btn-sm ${tab === 'about' ? 'btn-secondary' : 'btn-outline-secondary'}`}
          onClick={() => setTab('about')}>
          Agenten
        </button>
        <button type='button'
          className={`btn btn-sm ${tab === 'stats' ? 'btn-secondary' : 'btn-outline-secondary'}`}
          onClick={() => setTab('stats')}>
          Torwahrscheinlichkeiten
        </button>
        <button type='button'
          className={`btn btn-sm ${tab === 'settings' ? 'btn-secondary' : 'btn-outline-secondary'}`}
          onClick={() => setTab('settings')}>
          Einstellungen
        </button>
      </div>

      {/* ── About ── */}
      {tab === 'about' && (
        <>
          <h6 className='mb-2'>Alle Agenten</h6>
          <table className='table table-sm table-bordered'>
            <thead className='table-light'>
              <tr><th style={{ width: 60 }}>Agent</th><th>Beschreibung</th></tr>
            </thead>
            <tbody>
              {getDefinitions().map(def => (
                <tr key={def.key} style={def.key === 'dyn' ? { background: '#f0f7ff' } : {}}>
                  <td><strong>{def.short}</strong></td>
                  <td>{def.description}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <h6 className='mt-4 mb-2'>Dynamic Agent — Formel</h6>
          <pre style={{ background: '#f8f9fa', padding: 10, borderRadius: 4, fontSize: 12 }}>
            {`λ_eff   = (1 − α) × λ_longterm + α × λ_recent\n` +
              `λ_final = λ_eff × defense_factor (opponent)`}
          </pre>

          <h6 className='mt-4 mb-2'>Vorschau-Parameter (Preset-Daten)</h6>
          <p style={{ fontSize: 13 }}>
            Für die ersten Spieltage einer Saison fehlen noch aktuelle Statistiken.
            Der Dynamic Agent greift dann automatisch auf vorberechnete Preset-Parameter aus der Vorsaison zurück.
          </p>
          <table className='table table-sm table-bordered' style={{ fontSize: 12 }}>
            <tbody>
              <tr><td><strong>Datenquelle</strong></td>
                <td>Alle Spieltage der Vorsaison (Spieltag 1–34, n = 34)</td></tr>
              <tr><td><strong>Angriffsstärke (attack)</strong></td>
                <td>Ø Tore / Spiel des Teams ÷ Liga-Durchschnitt, normalisiert auf geometrisches Mittel = 1,0</td></tr>
              <tr><td><strong>Abwehrstärke (defense)</strong></td>
                <td>Kassierte Tore / Spiel ÷ Liga-Durchschnitt, normalisiert auf geometrisches Mittel = 1,0</td></tr>
              <tr><td><strong>λ_preset</strong></td>
                <td>attack × leagueAvg — ergibt erwartete Tore pro Spiel</td></tr>
              <tr><td><strong>Aufstiegsteams</strong></td>
                <td>Template-Werte basierend auf historischer Performance von Aufsteigern (schwächerer Angriff, schwächere Abwehr)</td></tr>
            </tbody>
          </table>
          {dynPreset ? (
            <div className='alert alert-info py-2' style={{ fontSize: 12 }}>
              <strong>Aktives Preset:</strong> {dynPreset.league?.toUpperCase()} Saison {dynPreset.targetYear}
              {' '}(Quelle: Saison {dynPreset.sourceYear}) ·{' '}
              Liga-Ø {dynPreset.leagueAvg?.toFixed(3)} Tore/Spiel ·{' '}
              Heimvorteil {dynPreset.homeAdvantage?.toFixed(4)}
              {dynPreset.promotedTeamTemplate && (
                <span> · Aufsteiger-Template: attack {dynPreset.promotedTeamTemplate.attack?.toFixed(3)}, defense {dynPreset.promotedTeamTemplate.defense?.toFixed(3)}</span>
              )}
            </div>
          ) : (
            <div className='text-muted' style={{ fontSize: 12 }}>
              Kein Preset geladen (keine Datei für diese Liga / Saison verfügbar).
            </div>
          )}
        </>
      )}

      {/* ── Long-term goal probabilities per team ── */}
      {tab === 'stats' && (
        <>
          <div className='d-flex align-items-center gap-2 mb-3' style={{ flexWrap: 'wrap' }}>
            <select
              className='form-select form-select-sm'
              style={{ width: 'auto' }}
              value={statsLeague}
              onChange={e => handleLeagueChange(e.target.value)}
            >
              {leagues.map(l => (
                <option key={l.id} value={l.id}>{l.name}</option>
              ))}
            </select>
            <select
              className='form-select form-select-sm'
              style={{ width: 'auto' }}
              value={statsYear}
              onChange={e => setStatsYear(Number(e.target.value))}
            >
              {availableYears.map(y => (
                <option key={y.id} value={y.id}>{y.name}</option>
              ))}
            </select>
          </div>

          {seasonInfo.length === 0 && dynPreset && statsLeague === getSelectedLeague(state) && statsYear === getSelectedYear(state) ? (
            <>
              <p className='text-muted' style={{ fontSize: 13 }}>
                Noch keine Saison-Daten verfügbar — Preset-Werte aus Saison {dynPreset.sourceYear}:
              </p>
              <table className='table table-sm table-bordered'>
                <thead className='table-light'>
                  <tr>
                    <th>Team</th>
                    <th className='text-center' title='λ aus Preset (attack × leagueAvg)'>λ Preset</th>
                    <th className='text-center' title='Defensivfaktor aus Preset'>Def Preset</th>
                  </tr>
                </thead>
                <tbody>
                  {Object.entries(dynPreset.teams ?? {})
                    .filter(([, t]) => t.source === 'season_data')
                    .sort(([, a], [, b]) => b.attack - a.attack)
                    .map(([id, t]) => {
                      const lambdaPreset = t.attack * (dynPreset.leagueAvg ?? 0)
                      const teamObj = teams[id]
                      return (
                        <tr key={id}>
                          <td>
                            <span className='d-flex align-items-center gap-1'>
                              {teamObj?.iconUrl && (
                                <img src={teamObj.iconUrl} alt='' style={{ width: 16, height: 16, objectFit: 'contain' }} />
                              )}
                              {teamObj?.shortName || teamObj?.name || t.name}
                            </span>
                          </td>
                          <td className='text-center fw-semibold'>{fmt(lambdaPreset)}</td>
                          <td className='text-center'
                            style={{ color: t.defense < 0.95 ? '#198754' : t.defense > 1.05 ? '#dc3545' : undefined }}>
                            {fmt(t.defense)}
                          </td>
                        </tr>
                      )
                    })}
                  {dynPreset.promotedTeamTemplate && (
                    <tr style={{ fontStyle: 'italic', color: '#888' }}>
                      <td>Aufstiegsteams (Template)</td>
                      <td className='text-center'>{fmt(dynPreset.promotedTeamTemplate.attack * (dynPreset.leagueAvg ?? 0))}</td>
                      <td className='text-center'>{fmt(dynPreset.promotedTeamTemplate.defense)}</td>
                    </tr>
                  )}
                </tbody>
              </table>
              <p className='text-muted mt-1' style={{ fontSize: 11 }}>
                λ = erwartete Tore pro Spiel (Preset) · Def &lt; 1: starke Abwehr · Def &gt; 1: schwache Abwehr
              </p>
            </>
          ) : seasonInfo.length === 0 ? (
            <p className='text-muted' style={{ fontSize: 13 }}>
              Keine Daten für diese Liga / Saison geladen.
            </p>
          ) : (
            <table className='table table-sm table-bordered'>
              <thead className='table-light'>
                <tr>
                  <th>Team</th>
                  <th className='text-center' title='Gespielte Spiele'>Sp</th>
                  <th className='text-center' title='Ø Tore pro Spiel (Langzeitwert λ)'>λ gesamt</th>
                  <th className='text-center' title='Ø Tore pro Heimspiel'>λ Heim</th>
                  <th className='text-center' title='Ø Tore pro Auswärtsspiel'>λ Ausw.</th>
                  <th className='text-center' title='Defensivfaktor (kassierte Tore / Liga-Ø — <1 = starke Abwehr)'>Def</th>
                </tr>
              </thead>
              <tbody>
                {seasonInfo.map(info => {
                  const lambdaTotal = info.tm > 0 ? info.tgf / info.tm : null
                  const lambdaHome  = info.hm > 0 ? info.hgf / info.hm : null
                  const lambdaAway  = info.am > 0 ? info.agf / info.am : null
                  return (
                    <tr key={info.team}>
                      <td>
                        <span className='d-flex align-items-center gap-1'>
                          {teamLogo(info.team) && (
                            <img src={teamLogo(info.team)} alt='' style={{ width: 16, height: 16, objectFit: 'contain' }} />
                          )}
                          {teamName(info.team)}
                        </span>
                      </td>
                      <td className='text-center'>{info.tm}</td>
                      <td className='text-center fw-semibold'>{fmt(lambdaTotal)}</td>
                      <td className='text-center'>{fmt(lambdaHome)}</td>
                      <td className='text-center'>{fmt(lambdaAway)}</td>
                      <td className='text-center'
                        style={{ color: info.tdf == null ? undefined : info.tdf < 0.95 ? '#198754' : info.tdf > 1.05 ? '#dc3545' : undefined }}>
                        {fmt(info.tdf)}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          )}
          <p className='text-muted mt-1' style={{ fontSize: 11 }}>
            λ = erwartete Tore pro Spiel · Def &lt; 1: starke Abwehr · Def &gt; 1: schwache Abwehr
          </p>
        </>
      )}

      {/* ── dyn settings ── */}
      {tab === 'settings' && (
        <>
          <h6 className='mb-3'>Dynamic Agent — Einstellungen</h6>

          <div className='mb-3'>
            <label className='form-label d-flex justify-content-between'>
              <span><strong>α (alpha)</strong> — Formgewichtung</span>
              <span className='badge bg-secondary'>{dynParams.alpha.toFixed(2)}</span>
            </label>
            <input type='range' className='form-range'
              min={0.05} max={0.95} step={0.05}
              value={dynParams.alpha}
              onChange={e => update({ alpha: parseFloat(e.target.value) })}
            />
            <div className='d-flex justify-content-between' style={{ fontSize: 11, color: '#888' }}>
              <span>0.05 (nur Saison)</span><span>0.95 (nur Form)</span>
            </div>
          </div>

          <div className='mb-3'>
            <label className='form-label d-flex justify-content-between'>
              <span><strong>N (recentN)</strong> — Letzte Spiele</span>
              <span className='badge bg-secondary'>{dynParams.recentN}</span>
            </label>
            <input type='range' className='form-range'
              min={1} max={20} step={1}
              value={dynParams.recentN}
              onChange={e => update({ recentN: parseInt(e.target.value, 10) })}
            />
            <div className='d-flex justify-content-between' style={{ fontSize: 11, color: '#888' }}>
              <span>1</span><span>20</span>
            </div>
          </div>

          <div className='mb-4 form-check'>
            <input className='form-check-input' type='checkbox' id='dynDefenseMain'
              checked={dynParams.useDefenseFactor}
              onChange={e => update({ useDefenseFactor: e.target.checked })}
            />
            <label className='form-check-label' htmlFor='dynDefenseMain'>
              <strong>Defensefaktor</strong> berücksichtigen
            </label>
          </div>

          <button className='btn btn-sm btn-outline-secondary' onClick={reset}>
            Standardwerte wiederherstellen
          </button>
        </>
      )}
    </div>
  )
}

export default AgentInfoView
