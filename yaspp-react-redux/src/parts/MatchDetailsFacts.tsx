import { Icon, type IconName } from '../components/Icon'
import { useState } from 'react'
import { useSelector, useStore } from 'react-redux'
import { formatDateShort } from '../utils/dates.ts'
import { computeTeamFacts, computeLeagueRankings } from '../stats/matchFacts'
import { computeHeadToHead, missingSeasons } from '../stats/headToHead'
import { dispatchFetchAllMatchs } from '../store/withStore.ts'
import { isTournamentLeague } from '../model'
import allLeagues from '../services/leagues'
import type { AppStore } from '../store/index.ts'
import type { RootState } from '../store/types.ts'
import type { TeamId } from '../model'
import type { RankedTeam } from '../stats/matchFacts'
import type { MatchContext, Teams } from './types.ts'
import './MatchDetailsFacts.css'

function TeamFactsColumn({ teamId, teams, previousMatchs }: { teamId: TeamId; teams: Teams; previousMatchs: MatchContext['previousMatchs'] }) {
  const facts = computeTeamFacts(teamId, previousMatchs)
  const team = teams[teamId]

  return (
    <div className='mdf-team-col'>
      <div className='mdf-team-header'>
        {team?.iconUrl && (
          <img src={team.iconUrl} alt='' className='mdf-team-logo' />
        )}
        <span className='mdf-team-name'>{team?.shortName || team?.name || teamId}</span>
      </div>
      {facts.length === 0 ? (
        <div className='mdf-no-facts'>Keine besonderen Serien</div>
      ) : (
        facts.map((f, i) => (
          <div key={i} className={`mdf-fact ${f.positive ? 'pos' : 'neg'}`}>
            <span className='mdf-dot' />
            <span>{f.text}</span>
          </div>
        ))
      )}
    </div>
  )
}

function MiniRankList({ title, icon, items, teams, highlightIds }: { title: string; icon: IconName; items: RankedTeam[] | undefined; teams: Teams; highlightIds: TeamId[] }) {
  if (!items?.length) return null
  return (
    <div className='mdf-mini-list'>
      <div className='mdf-mini-title'><Icon icon={icon} /> {title}</div>
      {items.map(item => {
        const t = teams[item.team]
        const hi = highlightIds.includes(item.team)
        return (
          <div key={item.team} className={`mdf-mini-row${hi ? ' hi' : ''}`}>
            <span className='mdf-mini-rank'>#{item.rank}</span>
            {t?.iconUrl && <img src={t.iconUrl} alt='' className='mdf-mini-logo' />}
            <span className='mdf-mini-name'>{t?.shortName || t?.name || item.team}</span>
            <span className='mdf-mini-val'>{item.val.toFixed(2)}</span>
          </div>
        )
      })}
    </div>
  )
}

const H2H_DEPTH = 5 // seasons to load on demand
const H2H_SHOWN = 6

function HeadToHead({ teams, match }: Pick<MatchContext, 'teams' | 'match'>) {
  const store = useStore() as AppStore
  const allMatchs = useSelector((state: RootState) => state.model.matchs)
  const [loading, setLoading] = useState(false)
  const a = match.teamHomeId
  const b = match.teamAwayId
  const h2h = computeHeadToHead(allMatchs, a, b, match)
  const n = h2h.matches.length

  const isTournament = isTournamentLeague(match.league)
  const leagues = allLeagues.filter((l) => !isTournamentLeague(l.id))
  const missing = isTournament ? [] : missingSeasons(allMatchs, leagues, match.year, H2H_DEPTH)
  const loadMore = () => {
    setLoading(true)
    Promise.all(missing.map((s) => dispatchFetchAllMatchs(store, s.league, s.year)))
      .finally(() => setLoading(false))
  }

  const name = (id: TeamId) => teams[id]?.shortName || teams[id]?.name || id
  const logo = (id: TeamId) => teams[id]?.iconUrl
  const pct = (x: number) => `${(100 * x) / n}%`

  return (
    <div className='mdf-h2h'>
      <div className='mdf-section-head'>Direkter Vergleich</div>
      {n === 0 ? (
        <div className='mdf-no-facts'>Keine Duelle in den geladenen Saisons.</div>
      ) : (
        <>
          <div className='mdf-h2h-summary'>
            <span className='mdf-h2h-team'>
              {logo(a) && <img src={logo(a)} alt='' />}
              {h2h.aWins} S
            </span>
            <span className='mdf-h2h-mid'>{h2h.draws} U · Tore {h2h.aGoals}:{h2h.bGoals}</span>
            <span className='mdf-h2h-team right'>
              {h2h.bWins} S
              {logo(b) && <img src={logo(b)} alt='' />}
            </span>
          </div>
          <div className='mdf-h2h-bar' title={`${n} Duelle`}>
            <div className='a' style={{ width: pct(h2h.aWins) }} />
            <div className='d' style={{ width: pct(h2h.draws) }} />
            <div className='b' style={{ width: pct(h2h.bWins) }} />
          </div>
          <div className='mdf-h2h-list'>
            {h2h.matches.slice(0, H2H_SHOWN).map((m) => (
              <div key={m.id} className='mdf-h2h-row'>
                <span className='mdf-h2h-date'>{formatDateShort(m.matchDateTime)}</span>
                <span className='mdf-h2h-league'>{m.league.toUpperCase()}</span>
                <span className='mdf-h2h-teams'>
                  <span className={m.teamHomeId === a ? 'hl' : ''}>{name(m.teamHomeId)}</span>
                  {' '}<b>{m.fullTimeHome}:{m.fullTimeAway}</b>{' '}
                  <span className={m.teamAwayId === a ? 'hl' : ''}>{name(m.teamAwayId)}</span>
                </span>
              </div>
            ))}
          </div>
          <div className='mdf-h2h-note'>{n} {n === 1 ? 'Duell' : 'Duelle'} in den geladenen Saisons</div>
        </>
      )}
      {missing.length > 0 && (
        <button type='button' className='btn btn-sm btn-outline-secondary mdf-h2h-load' onClick={loadMore} disabled={loading}>
          {loading ? 'Lade…' : `Ältere Saisons laden (letzte ${H2H_DEPTH} Jahre)`}
        </button>
      )}
    </div>
  )
}

export function MatchDetailsFacts({ teams, match, seasonInfo, previousMatchs }: MatchContext) {
  if (!teams || !match) return null

  const rankings = computeLeagueRankings(seasonInfo)
  const hiIds = [match.teamHomeId, match.teamAwayId]

  return (
    <div className='mdf-root'>
      <div className='mdf-team-grid'>
        <TeamFactsColumn
          teamId={match.teamHomeId}
          teams={teams}
          previousMatchs={previousMatchs}
        />
        <TeamFactsColumn
          teamId={match.teamAwayId}
          teams={teams}
          previousMatchs={previousMatchs}
        />
      </div>

      <HeadToHead teams={teams} match={match} />

      {rankings ? (
        <div className='mdf-rankings-section'>
          <div className='mdf-section-head'>Liga-Rankings (Saison)</div>
          <div className='mdf-rankings-grid'>
            <div>
              <MiniRankList
                title='Top Angriff' icon='zap'
                items={rankings.topAttack}
                teams={teams}
                highlightIds={hiIds}
              />
              <MiniRankList
                title='Schw. Angriff' icon='trending-down'
                items={rankings.botAttack}
                teams={teams}
                highlightIds={hiIds}
              />
            </div>
            <div>
              <MiniRankList
                title='Top Abwehr' icon='shield'
                items={rankings.topDefense}
                teams={teams}
                highlightIds={hiIds}
              />
              <MiniRankList
                title='Schw. Abwehr' icon='flame'
                items={rankings.botDefense}
                teams={teams}
                highlightIds={hiIds}
              />
            </div>
          </div>
        </div>
      ) : (
        <p className='mdf-no-data'>Noch keine Saison-Daten für Rankings verfügbar.</p>
      )}
    </div>
  )
}

export default MatchDetailsFacts
