import { outlookColumns } from '../stats/tableInsights'
import { getZones } from '../services/leagues'

test('outlook columns follow the league zones', () => {
  expect(outlookColumns(getZones('bl1'), 18).map((c) => [c.label, c.from, c.to])).toEqual([['1.', 1, 1], ['CL', 1, 4], ['Ab', 17, 18]])
  expect(outlookColumns(getZones('bl2'), 18).map((c) => [c.label, c.from, c.to])).toEqual([['1.', 1, 1], ['Auf', 1, 2], ['Ab', 17, 18]])
  expect(outlookColumns([], 4).map((c) => c.id)).toEqual(['p1'])
})
