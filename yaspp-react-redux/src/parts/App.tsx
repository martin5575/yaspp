import { Suspense, lazy, useEffect, useState } from 'react'
import './App.css'

import Matchs from './Matchs'
import Table from './Table'
const TournamentTable = lazy(() => import('./TournamentTable'))
import MatchdayNavigator from '../components/MatchdayNavigator'

import { dispatchFetchInitial } from '../store/withStore.ts'
import { getSelectedMatchs, getSelectedMatchDays } from '../store/selectors.ts'
import {
  getIsLoading,
  getIsLoadingMatchs,
  getError,
  getSelectedLeague,
  getSelectedYear,
  getSelectedMatchDay,
} from '../store/selectors.ts'
import { getAllTeams, getAllMatchs, getFixedResults, seasonKey } from '../store/selectors.ts'
import { isTournamentLeague, getTournamentConfig, getKey } from '../model'
import { RefreshCurrentMatchDayButton } from './RefreshCurrentMatchDayButton'
import MatchdayCockpit from './MatchdayCockpit'

import LoadingPage from './LoadingPage'
const Storage = lazy(() => import('./Storage'))
const AgentInfoView = lazy(() => import('./Agents/AgentInfoView'))
import { getSeasonInfo, getPreviousMatchs } from '../stats/seasonInfo'
import { PercentageButton } from '../components/PercentageButton'

import * as actionBuilder from '../store/actions.ts'
import { Alert, ButtonToolbar } from 'reactstrap'
import type { AppStore } from '../store/index.ts'
import type { PointsScheme } from '../model'

function App({ store }: { store: AppStore }) {
  const [, setTick] = useState(0)
  // phones only: show either the match list or the league table
  const [mobileView, setMobileView] = useState<'matchs' | 'table'>('matchs')

  useEffect(() => {
    const unsubscribe = store.subscribe(() => setTick((t) => t + 1))
    dispatchFetchInitial(store)
    return () => unsubscribe && unsubscribe()
  }, [store])

  const state = store.getState()
  if (getIsLoading(state)) return <LoadingPage store={store} />
  if (state.ui.menuId === 'storage') return <Suspense fallback={<LoadingPage store={store} />}><Storage /></Suspense>
  if (state.ui.menuId === 'agents') return <Suspense fallback={<LoadingPage store={store} />}><AgentInfoView store={store} /></Suspense>

  const relevantMatchs = getSelectedMatchs(state)
  const teams = getAllTeams(state)
  const previousMatchs = getPreviousMatchs(state)
  const seasonInfo = getSeasonInfo(state)
  const showPercentage = state.ui.showPercentage
  const selectedModelId = state.ui.selectedModelId
  const probabilityDetailsMatchId = state.ui.probabilityDetailsMatchId
  const dynParams = state.ui.dynParams
  const dynPreset = state.ui.dynPreset
  const pointsScheme = state.ui.pointsScheme
  const allMatchs = getAllMatchs(state)

  const selectedLeague = getSelectedLeague(state)
  const selectedYear = getSelectedYear(state)
  const tournamentCfg = isTournamentLeague(selectedLeague) ? getTournamentConfig(selectedLeague) : null
  const seasonMatchs = (allMatchs || []).filter((m) => m.league === selectedLeague && m.year === selectedYear)

  const onAgentInfo = () => store.dispatch(actionBuilder.switchMenu('agents'))
  const fixedResults = getFixedResults(state)
  const season = seasonKey(selectedLeague, selectedYear)
  const onReleaseFixed = (matchId: string) => store.dispatch(actionBuilder.setFixedResult({ season, matchId, result: null }))
  const onClearFixed = () => store.dispatch(actionBuilder.clearFixedResults(season))
  const error = getError(state)
  const isLoadingMatchs = getIsLoadingMatchs(state)

  return (
    <div className="container-fluid px-0">
      <div className="matchday-bar">
        <ButtonToolbar className='m-0 p-0 w-100 d-flex justify-content-center'>
          <MatchdayNavigator store={store} hideActions={false} />
        </ButtonToolbar>
        <div className="view-switch d-md-none" role="tablist" aria-label="Ansicht">
          {([
            ['matchs', 'Spiele'],
            ['table', 'Tabelle'],
          ] as const).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={mobileView === id}
              className={`view-switch-btn${mobileView === id ? ' active' : ''}`}
              onClick={() => setMobileView(id)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      {error && (
        <Alert
          color="warning"
          className="m-2"
          isOpen
          toggle={() => store.dispatch(actionBuilder.dismissError())}
        >
          {error}
        </Alert>
      )}
      {isLoadingMatchs && relevantMatchs.length === 0 && (
        <div className="text-center text-muted p-3">Lade Spiele…</div>
      )}
      <div className="container-fluid">
        <div className="row">
          <div className={`col-md-8 no-pad-right${mobileView === 'table' ? ' d-none d-md-block' : ''}`}>
            {relevantMatchs.length > 0 && (
              <MatchdayCockpit
                matchs={relevantMatchs}
                allMatchs={allMatchs}
                teams={teams}
                seasonInfo={seasonInfo}
                previousMatchs={previousMatchs}
                league={selectedLeague}
                year={selectedYear}
                matchDay={getSelectedMatchDay(state)}
                modelKey={getKey(selectedModelId)}
                scheme={pointsScheme}
                dynParams={dynParams}
                dynPreset={dynPreset}
                onSelectModel={(key: string) => store.dispatch(actionBuilder.selectModel(key))}
                onSetScheme={(scheme: PointsScheme) => store.dispatch(actionBuilder.setPointsScheme(scheme))}
              />
            )}
            <Matchs
              matchs={relevantMatchs}
              teams={teams}
              seasonInfo={seasonInfo}
              previousMatchs={previousMatchs}
              showPercentage={showPercentage}
              selectedModelId={selectedModelId}
              probabilityDetailsMatchId={probabilityDetailsMatchId}
              dynParams={dynParams}
              dynPreset={dynPreset}
              scheme={pointsScheme}
              onAgentInfo={onAgentInfo}
              fixedResults={fixedResults}
              onReleaseFixed={onReleaseFixed}
              toggleProbabilityDetails={(matchId) => {
                store.dispatch(
                  actionBuilder.toggleProbabilityDetails(matchId)
                )
              }}
            />
          </div>
          <div className={`col-md-3${mobileView === 'matchs' ? ' d-none d-md-block' : ''}`}>
            {tournamentCfg ? (
              <Suspense fallback={null}>
              <TournamentTable
                teams={teams}
                seasonMatches={seasonMatchs}
                previousMatchs={previousMatchs}
                matchDays={getSelectedMatchDays(state)}
                selectedMatchDay={getSelectedMatchDay(state)}
                cfg={tournamentCfg}
              />
              </Suspense>
            ) : (
              <Table
                teams={teams}
                seasonInfo={seasonInfo}
                matchs={relevantMatchs}
                previousMatchs={previousMatchs}
                league={selectedLeague}
                year={selectedYear}
                dynParams={dynParams}
                dynPreset={dynPreset}
                selectedModelId={selectedModelId}
                showAvg={showPercentage}
                seasonMatches={seasonMatchs}
                showOutlook={state.ui.tableOutlook}
                onToggleOutlook={() => store.dispatch(actionBuilder.setTableOutlook(!state.ui.tableOutlook))}
                fixedResults={fixedResults}
                onClearFixed={onClearFixed}
              />
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

export default App
