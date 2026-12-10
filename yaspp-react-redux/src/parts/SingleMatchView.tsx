import { useState } from 'react';
import { Icon } from '../components/Icon'
import { Button, Offcanvas, OffcanvasBody, OffcanvasHeader } from 'reactstrap'
import { calcStats, presetFitsSeason, getKey, type PredictParams, type TeamSeasonInfo } from '../model'
import { MatchDetails } from './MatchDetails';
import { ButtonGroup, ButtonToolbar } from 'reactstrap';
import  MatchdayNavigator  from '../components/MatchdayNavigator';
import GameSelector from '../components/GameSelector';
import { formatLong } from '../utils/dates.ts';
import type { AppStore } from '../store/index.ts'
import type { StoredMatch } from '../data/schema.ts'
import type { Teams } from './types.ts'

function SingleMatchView(props: {
  store: AppStore
  teams: Teams
  seasonInfo: TeamSeasonInfo[]
  relevantMatchs: StoredMatch[]
  previousMatchs: StoredMatch[]
  selectedModelId: number
  triggerClass?: string
}) {
  const { triggerClass } = props
  const [visible, setVisible] = useState(false)
  const [matchNo, setMatchNo] = useState(0)

  if (!props.relevantMatchs || props.relevantMatchs.length===0) return null
  const matchs = [...props.relevantMatchs].sort((a, b) => String(a.matchDateTime).localeCompare(String(b.matchDateTime)) || String(a.id).localeCompare(String(b.id), undefined, { numeric: true }));

  const seasonInfo = props.seasonInfo;
  const teams = props.teams;
  const selectedModelId = props.selectedModelId;
  const store = props.store;
  const state = store.getState()
  const selectedLeague = state.ui.selectedLeague;
  const selectedYear = state.ui.selectedYear;

  const league = state.model.leagues.find(x=>x.id===selectedLeague);

  // a previous matchday may have had more matches than the current one
  const matchIdx = Math.min(matchNo, matchs.length - 1)
  const match = matchs[matchIdx];
  const teamHomeId = match.teamHomeId;
  const teamAwayId = match.teamAwayId;
  const modelKey = getKey(selectedModelId)
  const previousMatchs = props.previousMatchs
  const dynParams = state.ui.dynParams
  const dynPreset = state.ui.dynPreset
  const effectiveDynParams: PredictParams = {
    ...dynParams,
    preset: presetFitsSeason(dynPreset, selectedLeague, Number(selectedYear)) ? dynPreset : null,
  }
  const stats = calcStats(seasonInfo, teamHomeId, teamAwayId, modelKey, previousMatchs, effectiveDynParams)

  return (<div>
      <Button
      className={triggerClass || "btn btn-secondary"}
      onClick={() => setVisible(!visible)}
      title='Open Single Match view'
      aria-label='Open Single Match view'
    >
      <Icon icon="futbol" />
    </Button>
    <Offcanvas fade isOpen={visible} toggle={() => setVisible(!visible)} direction='top' backdrop={false} style={{'height': "100%"}}>
      <OffcanvasHeader toggle={() => setVisible(!visible)}>
        {league?.name} {selectedYear}
      </OffcanvasHeader>
      <OffcanvasBody>
        <ButtonToolbar>
          <ButtonGroup>
          </ButtonGroup>
          <MatchdayNavigator store={store} />
        </ButtonToolbar>
        <div className="d-flex justify-content-center align-middle mt-3 mb-2">
          <GameSelector matches={matchs} teams={teams} index={matchIdx} onChange={setMatchNo} />
        </div>
        <div className="text-center"><small>{formatLong(match?.matchDateTime)}</small></div>        
        <MatchDetails className="p-1 mt-2" match={match} teams={teams} seasonInfo={seasonInfo} 
          selectedModelId={selectedModelId} stats={stats} previousMatchs={previousMatchs} scheme={state.ui.pointsScheme} params={effectiveDynParams}/>
      </OffcanvasBody>
    </Offcanvas>
  </div>
  );
}

export default SingleMatchView
