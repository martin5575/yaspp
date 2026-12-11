/* eslint-disable no-restricted-globals */
// Season course (model/seasonCourse.ts) off the UI thread: one simulation per
// point, each point posted as soon as it is done.
import { chancesBefore } from '../model/seasonCourse.ts'

self.onmessage = (e: MessageEvent) => {
  const { matches, opts, days } = e.data as { matches: never[]; opts: never; days: number[] }
  for (const day of days) {
    const chances = chancesBefore(matches, day + 1, opts)
    self.postMessage({ type: 'point', day, chances })
  }
  self.postMessage({ type: 'done' })
}
