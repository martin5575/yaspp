import { formatKickoff } from '../utils/dates.ts'
import Match from './Match'
import './MatchsPerDay.css'
import { Icon } from '../components/Icon'
import type { StoredMatch } from '../data/schema.ts'
import type { MatchListProps } from './types.ts'

function MatchsPerDay(
  props: MatchListProps & {
    date: string
    matchs: StoredMatch[]
    statsTitle: string
    statsDescription: string
    onAgentInfo?: () => void
  }
) {
  const statsTitle = props.statsTitle
  const statsDescription = props.statsDescription
  const showPercentage = props.showPercentage
  const onAgentInfo = props.onAgentInfo
  return (
    <>
      <div className="match-grid match-header">
        <div className="mg-date">
          {formatKickoff(props.date)}
        </div>
        {statsTitle && (
          <>
            <div className="mg-stats">
              {statsTitle}
              &nbsp;
              {onAgentInfo ? (
                <button
                  type="button"
                  className="info-btn"
                  onClick={onAgentInfo}
                  title="Agenten-Info & Einstellungen"
                  aria-label="Agenten-Info & Einstellungen"
                >
                  <Icon icon="info-circle" size="sm" />
                </button>
              ) : (
                <Icon icon="info-circle" size="sm" />
              )}
            </div>
            <div className="mg-prob">1</div>
            <div className="mg-prob">0</div>
            <div className="mg-prob">2</div>
            <div className="mg-tip" title="Empfohlener Kicktipp-Tipp (höchste erwartete Punkte); nach Spielende eingefärbt nach erreichten Punkten">Tipp</div>
          </>
        )}
      </div>
      {props.matchs.map((m) => (
        <Match
          match={m}
          teams={props.teams}
          seasonInfo={props.seasonInfo}
          previousMatchs={props.previousMatchs}
          key={m.id}
          showPercentage={showPercentage}
          selectedModelId={props.selectedModelId}
          probabilityDetailsMatchId={props.probabilityDetailsMatchId}
          toggleProbabilityDetails={props.toggleProbabilityDetails}
          dynParams={props.dynParams}
          dynPreset={props.dynPreset}
          scheme={props.scheme}
          fixedResults={props.fixedResults}
          onReleaseFixed={props.onReleaseFixed}
        />
      ))}
    </>
  )
}

export default MatchsPerDay
