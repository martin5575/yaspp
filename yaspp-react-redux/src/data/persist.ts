// Keeps the Redux model state in IndexedDB: load once at start, then write
// only the seasons that changed.
import type { SeasonDb } from './db.ts'
import type { ModelData, SeasonRecord } from './schema.ts'
import { splitSeasons, joinSeasons, diffSeasons, fromLegacyState, seasonSignature } from './seasons.ts'

// V1 kept the whole model as one JSON string in localStorage (≈ 5 MB limit)
export const LEGACY_STATE_KEY = 'yaspp_state'

type KeyValueStorage = Pick<Storage, 'getItem' | 'removeItem'>

export interface LoadResult {
  data: ModelData
  // signatures of what is stored, for the first diff
  saved: Map<string, string>
  migratedSeasons: number
  droppedSeasons: string[]
}

export async function loadModelData(db: SeasonDb, storage?: KeyValueStorage | null): Promise<LoadResult> {
  const { records, dropped } = await db.loadAll()
  const byKey = new Map<string, SeasonRecord>(records.map((r) => [r.key, r]))

  // one-time migration of the V1 localStorage state; IndexedDB wins on conflicts
  let migratedSeasons = 0
  const legacyRaw = storage?.getItem(LEGACY_STATE_KEY)
  if (legacyRaw) {
    let legacy: unknown = null
    try {
      legacy = JSON.parse(legacyRaw)
    } catch {
      legacy = null
    }
    const legacyData = fromLegacyState(legacy)
    if (legacyData) {
      const fresh = [...splitSeasons(legacyData).values()].filter((r) => !byKey.has(r.key))
      await db.write(fresh, [])
      for (const r of fresh) byKey.set(r.key, r)
      migratedSeasons = fresh.length
    }
    storage?.removeItem(LEGACY_STATE_KEY)
  }

  const all = [...byKey.values()]
  return {
    data: joinSeasons(all),
    saved: new Map(all.map((r) => [r.key, seasonSignature(r)])),
    migratedSeasons,
    droppedSeasons: dropped,
  }
}

// Returns a function that saves the model state. Writes are queued so they
// never overlap; each write stores only the seasons whose signature changed.
export function createModelPersister(
  db: SeasonDb,
  saved: Map<string, string>,
  onError: (err: unknown) => void = (err) => console.warn('Speichern fehlgeschlagen', err)
): (model: ModelData) => Promise<void> {
  let signatures = new Map(saved)
  let queue: Promise<void> = Promise.resolve()
  return (model) => {
    queue = queue.then(async () => {
      const { put, remove, signatures: next } = diffSeasons(splitSeasons(model), signatures)
      try {
        await db.write(put, remove)
        signatures = next
      } catch (err) {
        onError(err)
      }
    })
    return queue
  }
}
