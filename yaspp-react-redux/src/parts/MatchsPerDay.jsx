import React from 'react'
import moment from 'moment'
import Match from './Match'
import './MatchsPerDay.css'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'

function MatchsPerDay(props) {
  const statsTitle = props.statsTitle
  const statsDescription = props.statsDescription
  const showPercentage = props.showPercentage
  const onAgentInfo = props.onAgentInfo
  return (
    <>
      <div className="match-grid match-header">
        <div className="mg-date">
          {moment(props.date).format('ddd DD.MM HH:mm')}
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
                  <FontAwesomeIcon icon="info-circle" size="sm" />
                </button>
              ) : (
                <FontAwesomeIcon icon="info-circle" size="sm" />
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
        />
      ))}
    </>
  )
}

export default MatchsPerDay
