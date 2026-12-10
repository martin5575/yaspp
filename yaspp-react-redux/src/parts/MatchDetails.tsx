import { useState } from 'react';
import { MatchDetailsHeatmap } from './MatchDetailsHeatmap'
import { MatchDetailsTop3 } from './MatchDetailsTop3'
import { MatchDetailsKicktippTop3 } from './MatchDetailsKicktippTop3'
import { MatchDetailsPlusMinus } from './MatchDetailsPlusMinus'
import MatchDetailsStats from './MatchDetailsStats'
import { MatchDetailsFacts } from './MatchDetailsFacts'
import { MatchDetailsWhy } from './MatchDetailsWhy'
import { MatchDetailsLive } from './MatchDetailsLive'
import { getKey, getShort, getDescription, liveState } from '../model'
import type { ExpectedGoals, PointsScheme, PredictParams } from '../model'
import type { MatchContext } from './types.ts'
import './MatchDetails.css'

const logoSize = 20;

export function MatchDetails(
  props: MatchContext & {
    className?: string
    selectedModelId: number
    stats: ExpectedGoals
    scheme: PointsScheme
    params: PredictParams
  }
) {
    const teams = props.teams;
    const match = props.match;
    const seasonInfo = props.seasonInfo;
    const stats = props.stats;
    const selectedModelId = props.selectedModelId;
    const previousMatchs = props.previousMatchs;
  const [activeView, setActiveView] = useState(() => (match && ['running', 'halftime'].includes(liveState(match).status) ? 'live' : 'why'))
    if (!teams || !match || !seasonInfo) return <div>empty</div>

  const views: { id: string; label: string; running?: boolean }[] = [
    { id: 'why', label: 'Warum?' },
    { id: 'live', label: 'Live', running: ['running', 'halftime'].includes(liveState(match).status) },
    { id: 'overview', label: 'Overview' },
    { id: 'plusminus', label: '+/-' },
    { id: 'heatmap', label: 'Heatmap' },
    { id: 'fakten', label: 'Fakten' },
  ]

  const modelShortDescription = getShort(getKey(selectedModelId))

  const Overview = (
    <div className='md-overview'>
      <MatchDetailsStats 
        teams={teams} 
        match={match} 
        seasonInfo={seasonInfo} 
        selectedModelId={selectedModelId}
        matches={previousMatchs} 
      />
      <div className='md-two-col'>
        <MatchDetailsTop3 stats={stats} />
        <MatchDetailsKicktippTop3 stats={stats} scheme={props.scheme} />
      </div>
    </div>
  )

  const PlusMinus = (
    <div className='row'><div className='col-1'></div>
      <div className='col-10'>
        <MatchDetailsPlusMinus stats={stats} />
      </div>
    </div>
  )

  const Heatmap = (
    <MatchDetailsHeatmap stats={stats} />
  )

  return (
    <>
      <div className='md-tabs-wrapper'>
        <span className='md-agent-badge'>{modelShortDescription}</span>
        <div
          className='md-tabs'
          role='tablist'
          aria-label='Match details'
          onKeyDown={(e)=>{
            const idx = views.findIndex(v=>v.id===activeView)
            if (e.key==='ArrowLeft') {
              e.preventDefault();
              const next = (idx + views.length - 1) % views.length
              setActiveView(views[next].id)
            }
            if (e.key==='ArrowRight') {
              e.preventDefault();
              const next = (idx + 1) % views.length
              setActiveView(views[next].id)
            }
          }}
        >
          {views.map(v => (
            <button
              key={v.id}
              type='button'
              role='tab'
              aria-selected={activeView===v.id}
              className={`md-tab ${activeView===v.id ? 'active' : ''}`}
              onClick={()=>setActiveView(v.id)}
            >
              <span className='md-tab-label'>{v.running && <span className='live-dot' aria-label='läuft' />}{v.label}</span>
            </button>
          ))}
        </div>
      </div>

      <div className='md-panel'>
        {activeView==='why' && (
          <MatchDetailsWhy
            teams={teams}
            match={match}
            seasonInfo={seasonInfo}
            previousMatchs={previousMatchs}
            params={props.params}
            modelKey={getKey(selectedModelId)}
            scheme={props.scheme}
            stats={stats}
          />
        )}
        {activeView==='live' && (
          <MatchDetailsLive
            teams={teams}
            match={match}
            seasonInfo={seasonInfo}
            previousMatchs={previousMatchs}
            params={props.params}
          />
        )}
        {activeView==='overview' && Overview}
        {activeView==='plusminus' && PlusMinus}
        {activeView==='heatmap' && Heatmap}
        {activeView==='fakten' && (
          <MatchDetailsFacts
            teams={teams}
            match={match}
            seasonInfo={seasonInfo}
            previousMatchs={previousMatchs}
          />
        )}
      </div>
      </>
  );
}

export default MatchDetails;