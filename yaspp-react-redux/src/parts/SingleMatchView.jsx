import { useState } from 'react';
import * as React from 'react'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { Badge, Button, Offcanvas, OffcanvasBody, OffcanvasHeader } from 'reactstrap'
import { calcStats, presetFitsSeason } from '../stats/seasonInfo';
import { MatchDetails } from './MatchDetails';
import { IconButton } from '../components/IconButton';
import { ButtonGroup, ButtonToolbar } from 'reactstrap';
import  MatchdayNavigator  from '../components/MatchdayNavigator';
import GameSelector from '../components/GameSelector';
import { getKey } from '../stats/statsType'
import * as actionBuilder from '../actions/ActionBuilder'
import { sortBy } from 'lodash';
import moment from 'moment';

const logoSize = 40

function SingleMatchView(props) {
  const { triggerClass } = props
  const [visible, setVisible] = useState(false)
  const [matchNo, setMatchNo] = useState(0)

  if (!props.relevantMatchs || props.relevantMatchs.length===0) return null
  const matchs = sortBy(sortBy(props.relevantMatchs, x=>x.id), x=>x.matchDateTime);

  const seasonInfo = props.seasonInfo;
  const teams = props.teams;
  const selectedModelId = props.selectedModelId;
  const store = props.store;
  const state = store.getState()
  const selectedLeague = state.ui.selectedLeague;
  const selectedYear = state.ui.selectedYear;
  const selectedMatchDay = state.ui.selectedMatchDay;
  

  const league = state.model.leagues.find(x=>x.id===selectedLeague);
  const matchDay = state.model.matchDays.find(x=>x.id===selectedMatchDay && x.year===selectedYear && x.league===selectedLeague );

  // a previous matchday may have had more matches than the current one
  const matchIdx = Math.min(matchNo, matchs.length - 1)
  const match = matchs[matchIdx];
  const teamHomeId = match.teamHomeId;
  const teamHome = teams[teamHomeId]
  const teamAwayId = match.teamAwayId;
  const teamAway = teams[teamAwayId]
  const modelKey = getKey(selectedModelId)
  const previousMatchs = props.previousMatchs
  const dynParams = state.ui.dynParams
  const dynPreset = state.ui.dynPreset
  const effectiveDynParams = {
    ...dynParams,
    preset: presetFitsSeason(dynPreset, selectedLeague, selectedYear) ? dynPreset : null,
  }
  const stats = calcStats(seasonInfo, teamHomeId, teamAwayId, modelKey, previousMatchs, effectiveDynParams)

  const dispatchPercentage = () => store.dispatch(actionBuilder.showPercentage(!state.ui.showPercentage))

  return (<div>
      <Button
      className={triggerClass || "btn btn-secondary"}
      onClick={() => setVisible(!visible)}
      title='Open Single Match view'
      aria-label='Open Single Match view'
    >
      <FontAwesomeIcon icon="futbol" />
    </Button>
    <Offcanvas fade isOpen={visible} toggle={() => setVisible(!visible)} direction='top' backdrop={false} style={{'height': "100%"}}>
      <OffcanvasHeader toggle={() => setVisible(!visible)}>
        {league.name} {selectedYear}
      </OffcanvasHeader>
      <OffcanvasBody>
        <ButtonToolbar>
          <ButtonGroup>
          </ButtonGroup>
          <MatchdayNavigator store={store} />
        </ButtonToolbar>
        <div className="d-flex justify-content-center align-middle mt-3 mb-2">
          <GameSelector matches={matchs} teams={teams} index={matchIdx} onChange={setMatchNo} logoSize={logoSize} />
        </div>
        <div className="text-center"><small>{moment(match?.matchDateTime).format('LLLL')}</small></div>        
        <MatchDetails className="p-1 mt-2" match={match} teams={teams} seasonInfo={seasonInfo} 
          selectedModelId={selectedModelId} stats={stats} previousMatchs={previousMatchs}/>
      </OffcanvasBody>
    </Offcanvas>
  </div>
  );
}

export default SingleMatchView
