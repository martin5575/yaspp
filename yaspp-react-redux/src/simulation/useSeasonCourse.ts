import { useEffect, useState } from 'react'
import { courseMatchDays, COURSE_PATHS, type Chances, type Match, type OutlookOptions } from '../model'

export interface CoursePoint { day: number; chances: Chances }
export interface CourseState {
  status: 'idle' | 'running' | 'done' | 'error'
  points: CoursePoint[]
  // all points of the curve (to show progress)
  total: number
}

// Curves per data state: opening the view again does not simulate again
const cache = new Map<string, CoursePoint[]>()

// Chances in the course of the season (league), simulated in a worker point
// by point. `key` must change whenever the input changes.
export function useSeasonCourse(enabled: boolean, key: string, seasonMatches: Match[], opts: OutlookOptions): CourseState {
  const [state, setState] = useState<CourseState>(() => {
    const c = cache.get(key)
    return c ? { status: 'done', points: c, total: c.length } : { status: 'idle', points: [], total: 0 }
  })

  useEffect(() => {
    if (!enabled) return undefined
    const cached = cache.get(key)
    if (cached) {
      setState({ status: 'done', points: cached, total: cached.length })
      return undefined
    }
    const days = courseMatchDays(seasonMatches, !!opts.preset)
    if (!days.length) {
      setState({ status: 'done', points: [], total: 0 })
      return undefined
    }
    const points: CoursePoint[] = []
    setState({ status: 'running', points: [], total: days.length })
    const worker = new Worker(new URL('./courseWorker.ts', import.meta.url), { type: 'module' })
    worker.onmessage = (e) => {
      if (e.data.type === 'point') {
        if (e.data.chances) points.push({ day: e.data.day, chances: e.data.chances })
        setState({ status: 'running', points: [...points], total: days.length })
      } else if (e.data.type === 'done') {
        cache.set(key, points)
        setState({ status: 'done', points, total: days.length })
        worker.terminate()
      }
    }
    worker.onerror = (err) => {
      console.error('Saisonverlauf fehlgeschlagen', err)
      setState({ status: 'error', points: [], total: 0 })
      worker.terminate()
    }
    worker.postMessage({ matches: seasonMatches, opts: { ...opts, nPaths: COURSE_PATHS }, days })
    return () => worker.terminate()
    // seasonMatches / opts are described by `key`
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, key])

  return state
}
