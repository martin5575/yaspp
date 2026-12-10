import { useEffect, useState, useMemo } from 'react'
import MatchdaySelector from './MatchdaySelector'

import {
  dispatchFetchMatchs,
  dispatchSelectMatchDay,
} from '../store/withStore.ts'

import { areSelectedMatchsPresent } from '../store/selectors.ts'
import { getSelectedMatchDays } from '../store/selectors.ts'
import {
  getSelectedLeague,
  getSelectedYear,
  getSelectedMatchDay,
} from '../store/selectors.ts'
import { getCurrentMatchDay } from '../store/selectors.ts'
import { RefreshCurrentMatchDayButton } from '../parts/RefreshCurrentMatchDayButton'
import { PercentageButton } from './PercentageButton'
import * as actionBuilder from '../store/actions.ts'
import type { AppStore } from '../store/index.ts'
import type { RootState } from '../store/types.ts'
import './TopbarButtons.css'

function MatchdayNavigator({ store, hideActions }: { store: AppStore; hideActions?: boolean }) {
  const [, setTick] = useState(0)

  useEffect(() => {
    const unsubscribe = store.subscribe(() => setTick((t) => t + 1))
    return () => unsubscribe && unsubscribe()
  }, [store])

  const state = store.getState()
  const relevantMatchDays = getSelectedMatchDays(state) || []
  const selectedMatchDay = getSelectedMatchDay(state)
  const currentMatchDay = getCurrentMatchDay(state)

  const index = useMemo(() => {
    return Math.max(0, relevantMatchDays.findIndex(x => x.id === selectedMatchDay))
  }, [relevantMatchDays, selectedMatchDay])

  function onSelect(id: number) {
    dispatchSelectMatchDay(store, id)
    if (!areSelectedMatchsPresent(store.getState())) {
      const st = store.getState()
      dispatchFetchMatchs(
        store,
        getSelectedLeague(st),
        Number(getSelectedYear(st)),
        getSelectedMatchDay(st)
      )
    }
  }

  const onChangeIndex = (nextIdx: number) => {
    const next = relevantMatchDays[nextIdx]
    if (next) onSelect(next.id)
  }

  const onTogglePercentage = (s: RootState) => {
    store.dispatch(actionBuilder.showPercentage(!s.ui.showPercentage))
  }

  return (
    <div className='matchday-nav d-flex align-items-center'>
      <MatchdaySelector
        days={relevantMatchDays}
        index={index}
        onChange={onChangeIndex}
        currentId={
          currentMatchDay &&
          currentMatchDay.league === getSelectedLeague(state) &&
          currentMatchDay.year === getSelectedYear(state)
            ? currentMatchDay.id
            : undefined
        }
      />
  <div className='btn-group' role='group' aria-label='Matchday actions' style={{ visibility: hideActions ? 'hidden' : 'visible' }}>
  <RefreshCurrentMatchDayButton className='tb-btn btn btn-sm' title='Refresh matches' />
  <PercentageButton className='tb-btn btn btn-sm' title='Toggle percentage' state={state} onClick={onTogglePercentage} />
      </div>
    </div>
  )
}

export default MatchdayNavigator
