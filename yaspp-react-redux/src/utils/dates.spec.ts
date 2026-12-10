import { formatKickoff, formatWeekdayTime, formatDayLabel, formatDateKey, formatDateShort, formatTimestamp, formatLong, formatUpdateDate } from './dates.ts'

const d = new Date(2026, 11, 4, 20, 30, 15) // Fr 04.12.2026 20:30:15 local

test('fixed formats', () => {
  expect(formatKickoff(d)).toBe('Fr 04.12 20:30')
  expect(formatWeekdayTime(d)).toBe('Fr 20:30')
  expect(formatDayLabel(d)).toBe('Fr, 04 Dez')
  expect(formatDateKey(d)).toBe('2026-12-04')
  expect(formatDateShort(d)).toBe('04.12.26')
  expect(formatTimestamp(d)).toBe('04.12.26 20:30:15')
  expect(formatLong(d)).toMatch(/Freitag, 4\. Dezember 2026.*20:30/)
  expect(formatKickoff('2026-12-04T20:30:00')).toBe('Fr 04.12 20:30')
  expect(formatKickoff(null)).toBe('')
  expect(formatKickoff('kaputt')).toBe('')
})

test('relative update time in German', () => {
  const now = d.getTime()
  expect(formatUpdateDate(now - 2 * 86400 * 1000, now)).toBe('vorgestern')
  expect(formatUpdateDate(now - 3 * 3600 * 1000, now)).toBe('vor 3 Stunden')
  expect(formatUpdateDate(now - 10 * 86400 * 1000, now)).toBe('letzte Woche')
  expect(formatUpdateDate(now - 400 * 86400 * 1000, now)).toMatch(/^\d\d\.\d\d\.\d\d \d\d:\d\d$/)
})
