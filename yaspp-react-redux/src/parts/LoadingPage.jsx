import * as React from 'react'
import {
  getIsInitializing,
  getIsLoadingLeagues,
  getIsLoadingYears,
  getIsLoadingAllMatchDays,
  getIsLoadingTeams,
  getIsLoadingMatchDay,
} from '../reducers/selectors/uiSelector'

export default function LoadingPage({ store }) {
  const state = store.getState()
  if (getIsInitializing(state)) return <h2>Initialisiere…</h2>
  if (getIsLoadingLeagues(state)) return <h2>Lade Ligen…</h2>
  if (getIsLoadingYears(state)) return <h2>Lade Saisons…</h2>
  if (getIsLoadingAllMatchDays(state)) return <h2>Lade Spieltage…</h2>
  if (getIsLoadingTeams(state)) return <h2>Lade Teams…</h2>
  if (getIsLoadingMatchDay(state)) return <h2>Lade Spiele…</h2>
  return null
}
