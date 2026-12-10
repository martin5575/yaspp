import { useEffect, useState } from 'react'
import { connect } from 'react-redux'
import ClearAllButton from './ClearAllButton'
import ClearSeasonButton from './ClearSeasonButton'
import { getStorageStats, type StorageStats } from '../../utils/stateStats'
import type { RootState } from '../../store/types.ts'

const renderSeasonRow = (league: string, year: number, count: number) => {
  return (
    <div className="storage-row" key={`${league}_${year}`}>
      {year} ({count}) <ClearSeasonButton league={league} year={year} />
    </div>
  )
}

// Space used by this site (IndexedDB) and the browser's quota for it
function useStorageEstimate() {
  const [estimate, setEstimate] = useState<StorageEstimate | null>(null)
  useEffect(() => {
    navigator.storage?.estimate?.().then(setEstimate).catch(() => setEstimate(null))
  }, [])
  return estimate
}

const mb = (bytes: number) => `${(bytes / 1024 / 1024).toFixed(1).replace('.', ',')} MB`

const StorageTemplate = ({ teamCount, leagues }: StorageStats) => {
  const estimate = useStorageEstimate()
  return (
    <div>
      <h3>
        Lokaler Speicher <ClearAllButton />
      </h3>
      <div className="storage-header">Allgemeine Informationen</div>
      <div className="storage-row">Mannschaften ({teamCount})</div>
      {estimate && (
        <div className="storage-row">
          Belegt {mb(estimate.usage || 0)} von {mb(estimate.quota || 0)} (IndexedDB, je Saison ein Eintrag)
        </div>
      )}
      <div className="storage-header">Ligen</div>
      {leagues.map((l) => (
        <div key={l.league}>
          <div className="storage-sub-header">{l.name}</div>
          {l.seasons.map((s) => renderSeasonRow(l.league, s.year, s.count))}
        </div>
      ))}
    </div>
  )
}

const mapStateToProps = (state: RootState) => getStorageStats(state)

const Storage = connect(mapStateToProps)(StorageTemplate)

export default Storage
