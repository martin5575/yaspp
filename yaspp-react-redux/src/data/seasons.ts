// Splitting the model state into season records and joining them again.
// Pure functions: no IndexedDB, no Redux.
import {
  SCHEMA_VERSION,
  seasonKey,
  isValidMatch,
  isValidMatchDay,
  type ModelData,
  type SeasonRecord,
  type StoredMatch,
  type Team,
} from './schema.ts'

const keyOf = (x: { league: string; year: number }) => seasonKey(x.league, x.year)

export function splitSeasons(model: ModelData): Map<string, SeasonRecord> {
  const records = new Map<string, SeasonRecord>()
  const get = (league: string, year: number): SeasonRecord => {
    const key = seasonKey(league, year)
    let r = records.get(key)
    if (!r) {
      r = {
        key,
        schemaVersion: SCHEMA_VERSION,
        league,
        year,
        fetchedAt: model.fetchedAt?.[key] ?? null,
        matchs: [],
        matchDays: [],
        teamsOfSeason: [],
        teams: {},
      }
      records.set(key, r)
    }
    return r
  }
  const addTeam = (r: SeasonRecord, id: number | string) => {
    const t = model.teams?.[String(id)]
    if (t) r.teams[String(id)] = t
  }
  for (const m of model.matchs || []) {
    if (!isValidMatch(m)) continue
    const r = get(m.league, m.year)
    r.matchs.push(m)
    addTeam(r, m.teamHomeId)
    addTeam(r, m.teamAwayId)
  }
  for (const d of model.matchDays || []) {
    if (isValidMatchDay(d)) get(d.league, d.year).matchDays.push(d)
  }
  for (const t of model.teamsByLeagueAndYear || []) {
    if (!t || t.league == null || t.year == null) continue
    const r = get(t.league, t.year)
    r.teamsOfSeason.push(t)
    addTeam(r, t.teamId)
  }
  return records
}

export function joinSeasons(records: SeasonRecord[]): ModelData {
  const teams: Record<string, Team> = {}
  const matchs: StoredMatch[] = []
  const data: ModelData = { teams, matchs, matchDays: [], teamsByLeagueAndYear: [], fetchedAt: {} }
  for (const r of records) {
    Object.assign(teams, r.teams)
    matchs.push(...r.matchs)
    data.matchDays.push(...r.matchDays)
    data.teamsByLeagueAndYear.push(...r.teamsOfSeason)
    if (r.fetchedAt != null) data.fetchedAt![r.key] = r.fetchedAt
  }
  return data
}

// Cheap fingerprint of a season: changes whenever something worth saving
// changes (results, updates, matchdays, teams, fetch time).
export function seasonSignature(r: SeasonRecord): string {
  let lastUpdate = ''
  let finished = 0
  let goals = 0
  for (const m of r.matchs) {
    if (m.lastUpdate && m.lastUpdate > lastUpdate) lastUpdate = m.lastUpdate
    if (m.isFinished) finished++
    goals += (Number(m.fullTimeHome) || 0) * 31 + (Number(m.fullTimeAway) || 0)
  }
  return [
    r.matchs.length,
    finished,
    goals,
    lastUpdate,
    r.matchDays.length,
    r.teamsOfSeason.length,
    Object.keys(r.teams).length,
    r.fetchedAt ?? '',
  ].join('|')
}

// Which records to write and which keys to delete, given the signatures of
// the last save.
export function diffSeasons(
  records: Map<string, SeasonRecord>,
  saved: Map<string, string>
): { put: SeasonRecord[]; remove: string[]; signatures: Map<string, string> } {
  const put: SeasonRecord[] = []
  const signatures = new Map<string, string>()
  for (const [key, r] of records) {
    const sig = seasonSignature(r)
    signatures.set(key, sig)
    if (saved.get(key) !== sig) put.push(r)
  }
  const remove = [...saved.keys()].filter((k) => !records.has(k))
  return { put, remove, signatures }
}

// Model state of the V1 format (localStorage key yaspp_state: { model: … })
export function fromLegacyState(legacy: unknown): ModelData | null {
  const model = (legacy as { model?: Partial<ModelData> } | null)?.model
  if (!model || !Array.isArray(model.matchs)) return null
  return {
    teams: model.teams && typeof model.teams === 'object' ? model.teams : {},
    matchs: model.matchs.filter(isValidMatch),
    matchDays: Array.isArray(model.matchDays) ? model.matchDays.filter(isValidMatchDay) : [],
    teamsByLeagueAndYear: Array.isArray(model.teamsByLeagueAndYear) ? model.teamsByLeagueAndYear : [],
  }
}
