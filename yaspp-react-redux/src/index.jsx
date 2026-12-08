import 'bootstrap/dist/css/bootstrap.min.css';
import './index.css'
import * as React from 'react'
import { Provider } from 'react-redux'
import { createRoot } from 'react-dom/client'
import Root from './Root'

import { createStore, applyMiddleware } from 'redux'
import ReduxThunk from 'redux-thunk'

import { reducer } from './reducers'
import { initialState as initialModel } from './reducers/modelReducer'
import { openSeasonDb } from './data/db.ts'
import { loadModelData, createModelPersister } from './data/persist.ts'
import { throttle } from 'lodash'

import moment from 'moment'
import 'moment/locale/de'

/******************* Set globals ******************/
moment.locale("de")

/******************* Create Store ******************/
// Match data lives in IndexedDB (one record per season, see src/data). Without
// IndexedDB (e.g. some private modes) the app still runs, just without cache.
async function openPersistence() {
  try {
    const db = await openSeasonDb()
    const loaded = await loadModelData(db, window.localStorage)
    if (loaded.migratedSeasons) console.info(`${loaded.migratedSeasons} Saisons aus localStorage nach IndexedDB übernommen`)
    if (loaded.droppedSeasons.length) console.info('Veraltete Saisons verworfen:', loaded.droppedSeasons)
    return { db, loaded }
  } catch (err) {
    console.warn('IndexedDB nicht verfügbar – Daten werden nicht gespeichert', err)
    return null
  }
}

async function start() {
  const persistence = await openPersistence()
  const preloaded = persistence ? { model: { ...initialModel, ...persistence.loaded.data } } : undefined
  const store = createStore(reducer, preloaded, applyMiddleware(ReduxThunk))

  if (persistence) {
    const persist = createModelPersister(persistence.db, persistence.loaded.saved)
    let lastModel = store.getState().model
    const save = throttle(() => persist(store.getState().model), 1000)
    store.subscribe(() => {
      const model = store.getState().model
      if (model === lastModel) return
      lastModel = model
      save()
    })
    // don't lose the last second of changes when the tab is closed
    window.addEventListener('pagehide', () => save.flush())
  }

  const container = document.getElementById('root')
  const root = createRoot(container)
  root.render(
    <React.StrictMode>
      <Provider store={store}>
        <Root store={store} />
      </Provider>
    </React.StrictMode>
  )
}

start()
