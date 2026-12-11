// Selection, loading state and settings of the UI
import { createSlice, type PayloadAction } from '@reduxjs/toolkit'
import { getId } from '../model/models.ts'
import type { PointsScheme } from '../model/tipp.ts'
import type { Preset } from '../model/types.ts'
import type { FixedResult } from '../model/simulate.ts'
import { loadSettings, type DynParams, type Settings } from '../data/settings.ts'
import { modelActions } from './modelSlice.ts'
import type { LoadingFlag, UiState } from './types.ts'

export function initialUiState(settings: Settings = loadSettings()): UiState {
  return {
    menuId: '',
    selectedLeague: '',
    selectedYear: '',
    selectedMatchDay: 0,

    isInitializing: false,
    isLoadingLeagues: false,
    isLoadingYears: false,
    isLoadingTeams: false,
    isLoadingMatchDays: false,
    isLoadingMatchs: false,
    isRefreshingMatchs: false,
    error: null,

    showPercentage: settings.showPercentage,
    selectedModelId: getId(settings.modelKey),
    pointsScheme: settings.scheme,
    tableOutlook: settings.tableOutlook,
    dynParams: settings.dynParams,
    dynPreset: null,
    probabilityDetailsMatchId: null,
    whatIf: {},
  }
}

const uiSlice = createSlice({
  name: 'ui',
  initialState: initialUiState,
  reducers: {
    selectMatchDay(state, action: PayloadAction<number>) {
      state.selectedMatchDay = action.payload
    },
    selectLeague(state, action: PayloadAction<string>) {
      state.selectedLeague = action.payload
    },
    selectYear(state, action: PayloadAction<number>) {
      state.selectedYear = action.payload
    },
    setLoading(state, action: PayloadAction<{ flag: LoadingFlag; value: boolean }>) {
      state[action.payload.flag] = action.payload.value
    },
    setInitializing(state, action: PayloadAction<boolean>) {
      state.isInitializing = action.payload
    },
    setRefreshing(state, action: PayloadAction<boolean>) {
      state.isRefreshingMatchs = action.payload
    },
    // resets the loading flag, so a failed request never leaves the UI loading
    fetchFailed(state, action: PayloadAction<{ flag?: LoadingFlag; message: string }>) {
      if (action.payload.flag) state[action.payload.flag] = false
      state.error = action.payload.message
    },
    dismissError(state) {
      state.error = null
    },
    switchMenu(state, action: PayloadAction<string>) {
      state.menuId = action.payload
    },
    showPercentage(state, action: PayloadAction<boolean>) {
      state.showPercentage = action.payload
    },
    selectModelId(state, action: PayloadAction<number>) {
      state.selectedModelId = action.payload
    },
    setPointsScheme(state, action: PayloadAction<PointsScheme>) {
      state.pointsScheme = action.payload
    },
    setTableOutlook(state, action: PayloadAction<boolean>) {
      state.tableOutlook = action.payload
    },
    setDynParams(state, action: PayloadAction<DynParams>) {
      state.dynParams = action.payload
    },
    setDynPreset(state, action: PayloadAction<Preset | null>) {
      state.dynPreset = action.payload
    },
    toggleProbabilityDetails(state, action: PayloadAction<number | string | null>) {
      state.probabilityDetailsMatchId = action.payload
    },
    // result null: the match is open again
    setFixedResult(state, action: PayloadAction<{ season: string; matchId: string; result: FixedResult | null }>) {
      const { season, matchId, result } = action.payload
      const fixed = { ...(state.whatIf[season] || {}) }
      if (result) fixed[matchId] = result
      else delete fixed[matchId]
      state.whatIf[season] = fixed
    },
    clearFixedResults(state, action: PayloadAction<string>) {
      delete state.whatIf[action.payload]
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(modelActions.receiveLeagues, (state, action) => {
        state.isLoadingLeagues = false
        // keep the user's league if it still exists
        if (!action.payload.some((l) => l.id === state.selectedLeague)) state.selectedLeague = action.payload[0]?.id ?? ''
      })
      .addCase(modelActions.receiveYears, (state, action) => {
        state.isLoadingYears = false
        state.selectedYear = action.payload.years[0]?.id ?? ''
      })
      .addCase(modelActions.receiveTeams, (state) => {
        state.isLoadingTeams = false
      })
      .addCase(modelActions.receiveMatchDays, (state) => {
        state.isLoadingMatchDays = false
      })
      .addCase(modelActions.receiveMatchs, (state) => {
        state.isLoadingMatchs = false
      })
  },
})

export const uiActions = uiSlice.actions
export const uiReducer = uiSlice.reducer
