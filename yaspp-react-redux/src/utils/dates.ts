// Date formatting with Intl (German, local time) – replaces moment.js.
type DateLike = string | number | Date | null | undefined

const toDate = (d: DateLike): Date | null => {
  if (d == null || d === '') return null
  const x = d instanceof Date ? d : new Date(d)
  return Number.isNaN(x.getTime()) ? null : x
}

const pad = (n: number) => String(n).padStart(2, '0')
const WEEKDAYS = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa']
const MONTHS = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez']

const parts = (x: Date) => ({
  wd: WEEKDAYS[x.getDay()],
  dd: pad(x.getDate()),
  mm: pad(x.getMonth() + 1),
  yyyy: String(x.getFullYear()),
  yy: String(x.getFullYear()).slice(-2),
  HH: pad(x.getHours()),
  MM: pad(x.getMinutes()),
  ss: pad(x.getSeconds()),
  mon: MONTHS[x.getMonth()],
})

const fmt = (d: DateLike, f: (p: ReturnType<typeof parts>) => string): string => {
  const x = toDate(d)
  return x ? f(parts(x)) : ''
}

// "Fr 04.12 20:30"
export const formatKickoff = (d: DateLike) => fmt(d, (p) => `${p.wd} ${p.dd}.${p.mm} ${p.HH}:${p.MM}`)
// "Fr 20:30"
export const formatWeekdayTime = (d: DateLike) => fmt(d, (p) => `${p.wd} ${p.HH}:${p.MM}`)
// "Fr, 04 Dez"
export const formatDayLabel = (d: DateLike) => fmt(d, (p) => `${p.wd}, ${p.dd} ${p.mon}`)
// "2026-12-04" (local date, for grouping)
export const formatDateKey = (d: DateLike) => fmt(d, (p) => `${p.yyyy}-${p.mm}-${p.dd}`)
// "04.12.26"
export const formatDateShort = (d: DateLike) => fmt(d, (p) => `${p.dd}.${p.mm}.${p.yy}`)
// "04.12.26 20:30:15"
export const formatTimestamp = (d: DateLike) => fmt(d, (p) => `${p.dd}.${p.mm}.${p.yy} ${p.HH}:${p.MM}:${p.ss}`)

// "Freitag, 4. Dezember 2026 um 20:30"
export const formatLong = (d: DateLike): string => {
  const x = toDate(d)
  return x
    ? new Intl.DateTimeFormat('de-DE', { dateStyle: 'full', timeStyle: 'short' }).format(x)
    : ''
}

// "vor 2 Tagen" within a year, else "04.12.25 20:30"
export function formatUpdateDate(d: DateLike, now: number = Date.now()): string {
  const x = toDate(d)
  if (!x) return ''
  const diffSec = (x.getTime() - now) / 1000
  const abs = Math.abs(diffSec)
  if (abs >= 365 * 86400) return fmt(x, (p) => `${p.dd}.${p.mm}.${p.yy} ${p.HH}:${p.MM}`)
  const rtf = new Intl.RelativeTimeFormat('de', { numeric: 'auto' })
  const units: [Intl.RelativeTimeFormatUnit, number][] = [
    ['month', 30 * 86400],
    ['week', 7 * 86400],
    ['day', 86400],
    ['hour', 3600],
    ['minute', 60],
  ]
  for (const [unit, sec] of units) {
    if (abs >= sec) return rtf.format(Math.round(diffSec / sec), unit)
  }
  return rtf.format(Math.round(diffSec), 'second')
}
