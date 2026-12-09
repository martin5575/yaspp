// Historical match odds for BL1 + BL2 from football-data.co.uk, for the odds
// study (scripts/odds-study.ts). The site allows use by private individuals
// for league match prediction; the files are therefore kept locally in
// research/odds/ (git-ignored) and never committed or deployed.
//
//   node scripts/fetch-odds.mjs [firstYear] [lastYear]   (default 2016 2025)
import { mkdirSync, writeFileSync, existsSync } from 'node:fs'

const [first = 2016, last = 2025] = process.argv.slice(2).map(Number)
const dir = new URL('../research/odds/', import.meta.url)
mkdirSync(dir, { recursive: true })
const code = (y) => `${String(y % 100).padStart(2, '0')}${String((y + 1) % 100).padStart(2, '0')}`

for (let y = first; y <= last; y++) {
  for (const div of ['D1', 'D2']) {
    const file = new URL(`${div}-${y}.csv`, dir)
    if (existsSync(file) && y < last) continue
    const url = `https://www.football-data.co.uk/mmz4281/${code(y)}/${div}.csv`
    const res = await fetch(url)
    if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`)
    const text = await res.text()
    writeFileSync(file, text)
    console.log(`${div} ${y}: ${text.split('\n').filter(Boolean).length - 1} matches`)
    await new Promise((r) => setTimeout(r, 500))
  }
}
