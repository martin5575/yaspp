import {
  getIsInitializing,
  getIsLoadingLeagues,
  getIsLoadingYears,
  getIsLoadingMatchDays,
  getIsLoadingTeams,
  getIsLoadingMatchs,
} from '../store/selectors.ts'
import type { AppStore } from '../store/index.ts'

export default function LoadingPage({ store }: { store: AppStore }) {
  const state = store.getState()
  if (getIsInitializing(state)) return <h2>Initialisiere…</h2>
  if (getIsLoadingLeagues(state)) return <h2>Lade Ligen…</h2>
  if (getIsLoadingYears(state)) return <h2>Lade Saisons…</h2>
  if (getIsLoadingMatchDays(state)) return <h2>Lade Spieltage…</h2>
  if (getIsLoadingTeams(state)) return <h2>Lade Teams…</h2>
  if (getIsLoadingMatchs(state)) return <h2>Lade Spiele…</h2>
  return null
}
