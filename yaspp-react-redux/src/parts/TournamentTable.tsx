import { useEffect, useState } from 'react'
import './TournamentTable.css'
import { computeGroupTables, computeKnockoutRounds } from '../stats/tournamentTable'
import type { GroupTable, KnockoutMatch, KnockoutRound } from '../stats/tournamentTable'
import type { MatchDay, StoredMatch } from '../data/schema.ts'
import type { TeamId, TournamentConfig } from '../model'
import type { Teams } from './types.ts'

const Team = ({ teams, id, bold }: { teams: Teams; id: TeamId; bold?: boolean }) => {
  const t = teams[id]
  return (
    <span className={`tt-team${bold ? ' won' : ''}`} title={t?.name}>
      {t?.iconUrl && <img src={t.iconUrl} alt="" />}
      <span className="tt-team-name">{t?.shortName || t?.name || id}</span>
    </span>
  )
}

function GroupCard({ group, teams }: { group: GroupTable; teams: Teams }) {
  return (
    <div className="tt-group">
      <div className="tt-group-head">
        {group.name}
        {!group.complete && <span className="tt-open">läuft</span>}
      </div>
      <table className="tt-group-table">
        <thead>
          <tr>
            <th className="num">#</th>
            <th>Team</th>
            <th className="num" title="Spiele">S</th>
            <th className="num" title="Tordifferenz">±</th>
            <th className="num" title="Punkte">P</th>
          </tr>
        </thead>
        <tbody>
          {group.rows.map((r) => (
            <tr key={r.team} className={`st-${r.status}`}>
              <td className="num">{r.pos}</td>
              <td><Team teams={teams} id={r.team} /></td>
              <td className="num">{r.m}</td>
              <td className="num">{r.gd > 0 ? `+${r.gd}` : r.gd}</td>
              <td className="num pts">{r.pts}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

const scoreText = (m: StoredMatch) => {
  if (m.fullTimeHome === '-' || m.fullTimeHome == null) return '–:–'
  const base = `${m.fullTimeHome}:${m.fullTimeAway}`
  if (m.penaltyHome != null) return `${base} (${m.penaltyHome}:${m.penaltyAway} i.E.)`
  if (m.afterExtraTime) return `${base} n.V.`
  return base
}

function KoMatch({ item, teams }: { item: KnockoutMatch; teams: Teams }) {
  const { match, winner } = item
  return (
    <div className="tt-ko-match">
      <Team teams={teams} id={match.teamHomeId} bold={winner === match.teamHomeId} />
      <span className="tt-ko-score">{scoreText(match)}</span>
      <Team teams={teams} id={match.teamAwayId} bold={winner === match.teamAwayId} />
    </div>
  )
}

function KnockoutView({ rounds, teams, selectedMatchDay }: { rounds: KnockoutRound[]; teams: Teams; selectedMatchDay: number }) {
  if (!rounds.length) return <p className="tt-empty">Noch keine K.-o.-Spiele angesetzt.</p>
  return (
    <div className="tt-ko">
      {rounds.map((r) => (
        <div key={r.id} className={`tt-ko-round${r.id === selectedMatchDay ? ' current' : ''}`}>
          <div className="tt-ko-head">{r.name}</div>
          {r.matches.map((item, i) => (
            <div key={item.match.id} className={i % 2 === 1 ? 'tt-ko-pair-end' : undefined}>
              <KoMatch item={item} teams={teams} />
            </div>
          ))}
          {r.thirdPlace && (
            <>
              <div className="tt-ko-head sub">Spiel um Platz 3</div>
              <KoMatch item={r.thirdPlace} teams={teams} />
            </>
          )}
        </div>
      ))}
    </div>
  )
}

// League table replacement for tournaments (WM/EM): group tables during the
// group stage, the knockout bracket afterwards; both reachable via the switch.
function TournamentTable({
  teams,
  seasonMatches,
  previousMatchs,
  matchDays,
  selectedMatchDay,
  cfg,
}: {
  teams: Teams
  seasonMatches: StoredMatch[]
  previousMatchs: StoredMatch[]
  matchDays: MatchDay[]
  selectedMatchDay: number
  cfg: TournamentConfig
}) {
  const defaultView = selectedMatchDay > cfg.nGroupRounds ? 'ko' : 'groups'
  const [view, setView] = useState<'ko' | 'groups'>(defaultView)
  useEffect(() => setView(defaultView), [defaultView])

  const { groups } = computeGroupTables(seasonMatches, previousMatchs, cfg)
  const rounds = computeKnockoutRounds(seasonMatches, cfg, matchDays)

  return (
    <div className="tournament-table">
      <div className="tt-switch" role="tablist" aria-label="Turnieransicht">
        {([
          ['groups', 'Gruppen'],
          ['ko', 'K.-o.-Runde'],
        ] as const).map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={view === id}
            className={`tt-switch-btn${view === id ? ' active' : ''}`}
            onClick={() => setView(id)}
          >
            {label}
          </button>
        ))}
      </div>
      {view === 'groups' ? (
        <>
          <div className="tt-groups">
            {groups.map((g) => <GroupCard key={g.index} group={g} teams={teams} />)}
          </div>
          <div className="tt-legend">
            <span className="tt-key st-q" /> weiter
            <span className="tt-key st-q3" /> weiter als einer der {cfg.nBestThirds} besten Dritten
            <div className="tt-note">Stand vor dem gewählten Spieltag · Reihenfolge nach Punkten, Tordifferenz, Toren</div>
          </div>
        </>
      ) : (
        <KnockoutView rounds={rounds} teams={teams} selectedMatchDay={selectedMatchDay} />
      )}
    </div>
  )
}

export default TournamentTable
