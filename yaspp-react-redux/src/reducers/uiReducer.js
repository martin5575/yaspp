import * as actions from '../actions/actions'
import { getParams, getId, DEFAULT_MODEL, DEFAULT_SCHEME, isValidScheme, isFixedModel } from '../model'

const loadDynParams = () => {
  try {
    const saved = localStorage.getItem('yaspp_dyn_params')
    return saved ? JSON.parse(saved) : null
  } catch { return null }
}

// model and points scheme for tips, saved by selectModel / setPointsScheme
const loadTippSettings = () => {
  let saved = {}
  try { saved = JSON.parse(localStorage.getItem('yaspp_tipp_settings') || '{}') || {} } catch {}
  const modelKey = saved.modelKey && !isFixedModel(saved.modelKey) ? saved.modelKey : DEFAULT_MODEL
  return {
    selectedModelId: getId(modelKey),
    pointsScheme: isValidScheme(saved.scheme) ? saved.scheme : DEFAULT_SCHEME,
  }
}

/******************* State ******************/

const initialState = {
  menuId: '',
  selectedLeague: '',
  selectedYear: '',
  selectedMatchDay: 0,

  isInitializing: false,
  isLoadingLeagues: false,
  isLoadingYears: false,
  isLoadingTeams: false,
  isLoadingAllMatchDays: false,
  isLoadingMatchDay: false,
  isRefreshingMatchs: false,
  isLoadingMatchDays: false,
  isLoadingMatchs: false,
  error: null,

  showPercentage: false,
  ...loadTippSettings(),
  dynParams: loadDynParams() || getParams('dyn'),
  dynPreset: null,
}

/******************* Reducer ******************/

export const uiReducer = (state = initialState, action) => {
  switch (action.type) {
    case actions.SelectMatchDay:
      {
        return {
          ...state,
          selectedMatchDay: action.selectedMatchDay,
        }
      }
    case actions.SelectLeague:
      {
        const selectedLeague = action.selectedLeague
        return {
          ...state,
          selectedLeague,
        }
      }
    case actions.SelectYear:
      {
        const selectedYear = action.selectedYear
        return {
          ...state,
          selectedYear,
        }
      }
    case actions.RequestLeagues:
      {
        const isLoadingLeagues = action.isLoadingLeagues
        return { ...state,
          isLoadingLeagues
        }
      }
    case actions.RequestYears:
      {
        const isLoadingYears = action.isLoadingYears
        return { ...state,
          isLoadingYears
        }
      }
    case actions.RequestTeams:
      {
        const isLoadingTeams = action.isLoadingTeams
        return { ...state,
          isLoadingTeams
        }
      }
    case actions.RequestMatchDays:
      {
        const isLoadingMatchDays = action.isLoadingMatchDays
        return { ...state,
          isLoadingMatchDays
        }
      }
    case actions.RequestMatchs:
      {
        const isLoadingMatchs = action.isLoadingMatchs
        return { ...state,
          isLoadingMatchs
        }
      }
    case actions.ReceiveLeagues:
      {
        const isLoadingLeagues = action.isLoadingLeagues
        // keep the user's league if it still exists
        const selectedLeague = action.leagues.some(
          (l) => l.id === state.selectedLeague
        )
          ? state.selectedLeague
          : action.leagues[0]?.id
        return {
          ...state,
          isLoadingLeagues,
          selectedLeague,
        }
      }
    case actions.ReceiveYears:
      {
        const isLoadingYears = action.isLoadingYears
        const years = action.yearsByLeague ?
          action.yearsByLeague[action.selectedLeague] :
          undefined
        const selectedYear = years && years.length > 0 ? years[0].id : undefined
        return {
          ...state,
          isLoadingYears,
          selectedYear,
        }
      }
    case actions.ReceiveTeams:
      {
        const isLoadingTeams = action.isLoadingTeams
        return { ...state,
          isLoadingTeams
        }
      }
    case actions.ReceiveMatchDays:
      {
        // matchday selection is handled by loadSeason once all data is in
        return {
          ...state,
          isLoadingMatchDays: action.isLoadingMatchDays,
        }
      }
    case actions.ReceiveMatchs:
      {
        const isLoadingMatchs = action.isLoadingMatchs
        return {
          ...state,
          isLoadingMatchs,
        }
      }
      case actions.ReceiveAllMatchs:
        {
          const isLoadingMatchs = action.isLoadingMatchs
          return {
            ...state,
            isLoadingMatchs,
          }
        }
    case actions.StartInitializing:
      {
        return { ...state,
          isInitializing: action.isInitializing
        }
      }
    case actions.EndInitializing:
      {
        return { ...state,
          isInitializing: action.isInitializing
        }
      }
    case actions.StartRefreshMatchs:
      {
        return { ...state,
          isRefreshingMatchs: action.isRefreshingMatchs
        }
      }
    case actions.EndRefreshMatchs:
      {
        return { ...state,
          isRefreshingMatchs: action.isRefreshingMatchs
        }
      }
    case actions.SwitchMenu:
      {
        return { ...state,
          menuId: action.menuId
        }
      }
    case actions.ShowPercentage:
      {
        return { ...state,
          showPercentage: action.payload
        }
      }
    case actions.SetPointsScheme:
      {
        return { ...state,
          pointsScheme: action.payload
        }
      }
    case actions.SelectModel:
      {
        return { ...state,
          selectedModelId: action.payload
        }
      }
    case actions.ToggleProbabilityDetails:
      {
        return { ...state,
          probabilityDetailsMatchId: action.payload
        }
      }
    case actions.SetDynParams:
      {
        return { ...state,
          dynParams: action.payload
        }
      }
    case actions.FetchFailed:
      {
        return {
          ...state,
          ...(action.loadingFlag ? { [action.loadingFlag]: false } : {}),
          error: action.message,
        }
      }
    case actions.DismissError:
      {
        return { ...state, error: null }
      }
    case actions.SetDynPreset:
      {
        return { ...state,
          dynPreset: action.payload
        }
      }
    default:
      return state
  }
}