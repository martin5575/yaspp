// Downloads finished BL1/BL2 seasons from OpenLigaDB into a compact snapshot
// for the backtest (scripts/backtest.ts). Run once per new finished season:
//   node scripts/fetch-backtest-data.mjs [firstYear] [lastYear]
import { writeFileSync } from 'node:fs'

const API = 'https://api.openligadb.de'
const LEAGUES = ['bl1', 'bl2']
const first = Number(process.argv[2] ?? 2015)
const last = Number(process.argv[3] ?? 2025)
const out = new URL('../research/data/matches-bl.json', import.meta.url)

const fullTime = (m) => m.matchResults.find((r) => r.resultTypeID === 2 || r.resultName === 'Endergebnis')

const data = { source: API, fields: ['id', 'matchDayId', 'matchDateTime', 'teamHomeId', 'teamAwayId', 'fullTimeHome', 'fullTimeAway'], seasons: {} }
for (const league of LEAGUES) {
  for (let year = first; year <= last; year++) {
    const res = await fetch(`${API}/getmatchdata/${league}/${year}`)
    if (!res.ok) throw new Error(`${league} ${year}: HTTP ${res.status}`)
    const rows = (await res.json())
      .filter((m) => m.matchIsFinished && fullTime(m))
      .map((m) => {
        const r = fullTime(m)
        return [m.matchID, m.group.groupOrderID, m.matchDateTime, m.team1.teamId, m.team2.teamId, r.pointsTeam1, r.pointsTeam2]
      })
      .sort((a, b) => a[1] - b[1] || a[2].localeCompare(b[2]) || a[0] - b[0])
    data.seasons[`${league}-${year}`] = rows
    console.log(`${league} ${year}: ${rows.length} matches`)
  }
}
writeFileSync(out, JSON.stringify(data).replace(/\],\[/g, '],\n['))
