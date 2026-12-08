// Minimal promise wrapper around IndexedDB: one object store with a record
// per league season (see schema.ts).
import { isValidSeasonRecord, type SeasonRecord } from './schema.ts'

export const DB_NAME = 'yaspp'
// IndexedDB version of the object stores (not the record schema version)
const DB_VERSION = 1
const SEASONS = 'seasons'

const request = <T>(req: IDBRequest<T>): Promise<T> =>
  new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })

const done = (tx: IDBTransaction): Promise<void> =>
  new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
    tx.onabort = () => reject(tx.error)
  })

export interface SeasonDb {
  loadAll(): Promise<{ records: SeasonRecord[]; dropped: string[] }>
  write(put: SeasonRecord[], remove: string[]): Promise<void>
  clear(): Promise<void>
  close(): void
}

export async function openSeasonDb(factory: IDBFactory = indexedDB): Promise<SeasonDb> {
  const open = factory.open(DB_NAME, DB_VERSION)
  open.onupgradeneeded = () => {
    const db = open.result
    if (!db.objectStoreNames.contains(SEASONS)) db.createObjectStore(SEASONS, { keyPath: 'key' })
  }
  const db = await request(open)

  const write: SeasonDb['write'] = async (put, remove) => {
    if (put.length === 0 && remove.length === 0) return
    const tx = db.transaction(SEASONS, 'readwrite')
    const store = tx.objectStore(SEASONS)
    for (const r of put) store.put(r)
    for (const k of remove) store.delete(k)
    await done(tx)
  }

  return {
    // All valid season records. Records of another schema version (or broken
    // ones) are deleted, so the season is fetched again.
    async loadAll() {
      const tx = db.transaction(SEASONS, 'readonly')
      const all = (await request(tx.objectStore(SEASONS).getAll())) as unknown[]
      const records: SeasonRecord[] = []
      const dropped: string[] = []
      for (const r of all) {
        if (isValidSeasonRecord(r)) records.push(r)
        else dropped.push(String((r as { key?: unknown })?.key))
      }
      if (dropped.length) await write([], dropped)
      return { records, dropped }
    },
    write,
    async clear() {
      const tx = db.transaction(SEASONS, 'readwrite')
      tx.objectStore(SEASONS).clear()
      await done(tx)
    },
    close() {
      db.close()
    },
  }
}
