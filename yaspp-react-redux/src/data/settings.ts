// User settings, kept apart from the match data: small, read synchronously at
// start, one versioned localStorage entry.
import { getParams, getDefinitions, isFixedModel, DEFAULT_MODEL } from '../model/models.ts'
import { DEFAULT_SCHEME, isValidScheme, type PointsScheme } from '../model/tipp.ts'

export const SETTINGS_KEY = 'yaspp_settings'
export const SETTINGS_VERSION = 1
// V2.1 and earlier: one key per setting
const LEGACY_DYN_KEY = 'yaspp_dyn_params'
const LEGACY_TIPP_KEY = 'yaspp_tipp_settings'

export interface DynParams {
  alpha: number
  recentN: number
  useDefenseFactor: boolean
}

export interface Settings {
  version: number
  modelKey: string
  scheme: PointsScheme
  dynParams: DynParams
  showPercentage: boolean
  // simulated end-of-season columns in the league table
  tableOutlook: boolean
}

type KeyValueStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

const defaultStorage = (): KeyValueStorage | null => {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch {
    return null
  }
}

export const defaultSettings = (): Settings => ({
  version: SETTINGS_VERSION,
  modelKey: DEFAULT_MODEL,
  scheme: DEFAULT_SCHEME,
  dynParams: { ...(getParams(DEFAULT_MODEL) as DynParams) },
  showPercentage: false,
  tableOutlook: false,
})

const parse = (raw: string | null): Record<string, unknown> | null => {
  if (!raw) return null
  try {
    const x = JSON.parse(raw)
    return x && typeof x === 'object' ? x : null
  } catch {
    return null
  }
}

const isValidDyn = (p: unknown): p is DynParams => {
  const d = p as DynParams
  return !!d && Number.isFinite(d.alpha) && d.alpha >= 0 && d.alpha <= 1 && Number.isInteger(d.recentN) && d.recentN > 0
}

// Every field is checked on its own: one broken value does not reset the rest.
export function normalizeSettings(raw: Record<string, unknown> | null): Settings {
  const s = defaultSettings()
  if (!raw) return s
  const key = raw.modelKey
  if (typeof key === 'string' && getDefinitions().some((d) => d.key === key) && !isFixedModel(key)) s.modelKey = key
  if (isValidScheme(raw.scheme)) s.scheme = { ...raw.scheme }
  if (isValidDyn(raw.dynParams)) s.dynParams = { ...s.dynParams, ...raw.dynParams }
  if (typeof raw.showPercentage === 'boolean') s.showPercentage = raw.showPercentage
  if (typeof raw.tableOutlook === 'boolean') s.tableOutlook = raw.tableOutlook
  return s
}

export function loadSettings(storage: KeyValueStorage | null = defaultStorage()): Settings {
  if (!storage) return defaultSettings()
  const current = parse(storage.getItem(SETTINGS_KEY))
  if (current) return normalizeSettings(current)

  // migrate the V2.1 keys once
  const tipp = parse(storage.getItem(LEGACY_TIPP_KEY))
  const dyn = parse(storage.getItem(LEGACY_DYN_KEY))
  const settings = normalizeSettings({
    ...(tipp ? { modelKey: tipp.modelKey, scheme: tipp.scheme } : {}),
    ...(dyn ? { dynParams: dyn } : {}),
  })
  if (tipp || dyn) {
    saveSettings(settings, storage)
    storage.removeItem(LEGACY_TIPP_KEY)
    storage.removeItem(LEGACY_DYN_KEY)
  }
  return settings
}

export function saveSettings(settings: Settings, storage: KeyValueStorage | null = defaultStorage()): void {
  try {
    storage?.setItem(SETTINGS_KEY, JSON.stringify({ ...settings, version: SETTINGS_VERSION }))
  } catch {
    // private mode / quota: settings just don't survive the reload
  }
}

export function updateSettings(patch: Partial<Settings>, storage: KeyValueStorage | null = defaultStorage()): Settings {
  const next = normalizeSettings({ ...loadSettings(storage), ...patch } as unknown as Record<string, unknown>)
  saveSettings(next, storage)
  return next
}
