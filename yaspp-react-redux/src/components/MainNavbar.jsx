import * as React from 'react'
import { lazy, useEffect, useRef, useState } from 'react'
import {
  dispatchSelectYear,
  updateMatchDaysIfNecessary,
} from '../actions/ActionBuilderWithStore'
import * as actionBuilder from '../actions/ActionBuilder'
import { isTournamentLeague } from '../model'
import ListNavigator from './ListNavigator'
import YearSelector from './YearSelector'
import { getSelectedYears, getSelectedMatchs } from '../utils/filter'
import {
  getSelectedLeague,
  getSelectedYear,
} from '../reducers/selectors/uiSelector'
import MainMenu from './MainMenu'
import { Navbar, NavbarBrand } from 'reactstrap'
import LazyTrigger from './LazyTrigger'

// code splitting: these views (with d3 and the simulator UI) load on their own
const SingleMatchView = lazy(() => import('../parts/SingleMatchView'))
const AgentsView = lazy(() => import('../parts/Agents/AgentsView'))
const SimulationView = lazy(() => import('../parts/SimulationView'))
import { getAllTeams } from '../reducers/selectors/modelSelector'
import { getSeasonInfo, getPreviousMatchs } from '../stats/seasonInfo'
import './TopbarButtons.css'
import './Navbar.css'

function MainNavbar({ store }) {
  const [, setTick] = useState(0)
  const [menuOpen, setMenuOpen] = useState(false)
  const loadedPresetRef = useRef(null)

  useEffect(() => {
    const unsubscribe = store.subscribe(() => setTick((t) => t + 1))
    return () => unsubscribe && unsubscribe()
  }, [store])

  async function yearChange(id) {
    const state = store.getState()
    const year = parseInt(id, 10)
    const selectedLeague = getSelectedLeague(state)
    dispatchSelectYear(store, selectedLeague, year)
    updateMatchDaysIfNecessary(store)
  }

  const state = store.getState()
  const relevantYears = getSelectedYears(state)
  const selectedLeague = getSelectedLeague(state)
  const selectedYear = getSelectedYear(state)

  useEffect(() => {
    if (!selectedLeague || !selectedYear) return
    const key = `${selectedLeague}-${selectedYear}`
    if (loadedPresetRef.current === key) return
    loadedPresetRef.current = key
    const presetUrl = isTournamentLeague(selectedLeague)
      ? `./data/wc26-params.json`
      : `./data/${selectedLeague}-${selectedYear}-params.json`
    fetch(presetUrl)
      .then(r => r.json())
      .then(data => store.dispatch(actionBuilder.setDynPreset(data)))
      .catch(() => store.dispatch(actionBuilder.setDynPreset(null)))
  }, [selectedLeague, selectedYear])
  const relevantMatchs = getSelectedMatchs(state)
  const teams = getAllTeams(state)
  const seasonInfo = getSeasonInfo(state)
  const previousMatchs = getPreviousMatchs(state)
  const selectedModelId = state.ui.selectedModelId

  return (
    <Navbar className='px-2 yaspp-top'>
      <div style={{ display: menuOpen ? 'none' : 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
        <NavbarBrand href="/">{selectedLeague}</NavbarBrand>
        <YearSelector years={relevantYears} selectedId={selectedYear} onSelect={yearChange} />
      </div>
      <div className='ms-auto d-flex align-items-center' style={{ gap: 4, whiteSpace: 'nowrap' }}>
        {/* Quick access buttons to open views */}
        <div className='d-flex align-items-center' style={{ gap: 4, visibility: menuOpen ? 'hidden' : 'visible' }}>
          <LazyTrigger icon="futbol" className="tb-btn btn btn-sm" title="Open Single Match view">
          <SingleMatchView
            store={store}
            teams={teams}
            seasonInfo={seasonInfo}
            relevantMatchs={relevantMatchs}
            previousMatchs={previousMatchs}
            selectedModelId={selectedModelId}
            triggerClass={'tb-btn btn btn-sm'}
          />
          </LazyTrigger>
          <LazyTrigger icon="robot" className="tb-btn btn btn-sm" title="Open Agents view">
            <AgentsView store={store} triggerClass={'tb-btn btn btn-sm'} />
          </LazyTrigger>
          <LazyTrigger icon="chart-bar" className="tb-btn btn btn-sm" title="Saison-Simulation">
            <SimulationView store={store} triggerClass={'tb-btn btn btn-sm'} />
          </LazyTrigger>
        </div>
        <MainMenu store={store} onOpenChange={setMenuOpen} />
      </div>
    </Navbar>
  )
}

export default MainNavbar
