// The Redux store (Redux Toolkit). Match data is preloaded from IndexedDB by
// src/index.jsx; settings are saved whenever they change.
import { combineReducers, configureStore, type ThunkAction, type UnknownAction } from '@reduxjs/toolkit'
import { modelReducer, initialModelState } from './modelSlice.ts'
import { uiReducer, initialUiState } from './uiSlice.ts'
import { getKey } from '../model/models.ts'
import { saveSettings, type Settings } from '../data/settings.ts'
import type { ModelData } from '../data/schema.ts'
import type { RootState, UiState } from './types.ts'

export const reducer = combineReducers({ ui: uiReducer, model: modelReducer })

export function makeStore(preloaded?: { model?: Partial<ModelData>; ui?: Partial<UiState> }) {
  const state: RootState | undefined = preloaded
    ? {
        ui: { ...initialUiState(), ...(preloaded.ui || {}) },
        model: { ...initialModelState, ...(preloaded.model || {}) } as RootState['model'],
      }
    : undefined
  return configureStore({
    reducer,
    preloadedState: state,
    // the model holds thousands of matches: skip the dev-only deep checks
    middleware: (getDefault) => getDefault({ serializableCheck: false, immutableCheck: false }),
  })
}

export type AppStore = ReturnType<typeof makeStore>
export type AppDispatch = AppStore['dispatch']
export type AppThunk<R = void> = ThunkAction<R, RootState, unknown, UnknownAction>

export const settingsOf = (ui: UiState): Settings => ({
  version: 1,
  modelKey: getKey(ui.selectedModelId),
  scheme: ui.pointsScheme,
  dynParams: ui.dynParams,
  showPercentage: ui.showPercentage,
  tableOutlook: ui.tableOutlook,
})

// Saves the settings part of the UI state when it changes
export function persistSettings(store: AppStore, save: (s: Settings) => void = (s) => saveSettings(s)) {
  let last = JSON.stringify(settingsOf(store.getState().ui))
  return store.subscribe(() => {
    const next = settingsOf(store.getState().ui)
    const json = JSON.stringify(next)
    if (json === last) return
    last = json
    save(next)
  })
}

export type { RootState } from './types.ts'
