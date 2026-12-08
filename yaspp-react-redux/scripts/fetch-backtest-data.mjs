// Downloads finished BL1/BL2 seasons from OpenLigaDB into a compact snapshot
// for the backtest (scripts/backtest.ts) and the goal times for the match-flow
// model (research/flow/). Run once per new finished season:
//   node scripts/fetch-backtest-data.mjs [firstYear] [lastYear]
import { writeFileSync } from 'node:fs'

const API = 'https://api.openligadb.de'
const LEAGUES = ['bl1', 'bl2']
const first = Number(process.argv[2] ?? 2015)
const last = Number(process.argv[3] ?? 2025)
const out = new URL('../research/data/matches-bl.json', import.meta.url)
const outGoals = new URL('../research/data/goals-bl.json', import.meta.url)
const outTeams = new URL('../research/data/teams-bl.json', import.meta.url)
// team id → short name (the latest name wins)
const teams = {}

const fullTime = (m) => m.matchResults.find((r) => r.resultTypeID === 2 || r.resultName === 'Endergebnis')
const halfTime = (m) => m.matchResults.find((r) => r.resultTypeID === 1 || r.resultName === 'Halbzeit')

const data = { source: API, fields: ['id', 'matchDayId', 'matchDateTime', 'teamHomeId', 'teamAwayId', 'fullTimeHome', 'fullTimeAway'], seasons: {} }
// per match id: half-time score and the goals in order (minute may be null;
// stoppage time is recorded inconsistently, see src/model/flow.ts goalSlices)
const goalData = {
  source: API,
  fields: { halfTime: ['home', 'away'], goals: ['minute', 'scoreHome', 'scoreAway', 'isOvertime'] },
  matches: {},
}
for (const league of LEAGUES) {
  for (let year = first; year <= last; year++) {
    const res = await fetch(`${API}/getmatchdata/${league}/${year}`)
    if (!res.ok) throw new Error(`${league} ${year}: HTTP ${res.status}`)
    const finished = (await res.json()).filter((m) => m.matchIsFinished && fullTime(m))
    for (const m of finished) {
      for (const t of [m.team1, m.team2]) teams[t.teamId] = t.shortName || t.teamName
      const ht = halfTime(m)
      goalData.matches[m.matchID] = {
        halfTime: ht ? [ht.pointsTeam1, ht.pointsTeam2] : null,
        goals: m.goals
          .slice()
          .sort((a, b) => a.scoreTeam1 + a.scoreTeam2 - (b.scoreTeam1 + b.scoreTeam2) || a.goalID - b.goalID)
          .map((g) => [g.matchMinute ?? null, g.scoreTeam1, g.scoreTeam2, g.isOvertime ? 1 : 0]),
      }
    }
    const rows = finished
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
writeFileSync(outTeams, JSON.stringify(Object.fromEntries(Object.entries(teams).sort(([a], [b]) => a - b)), null, 1) + '\n')
writeFileSync(outGoals, JSON.stringify(goalData).replace(/\},"/g, '},\n"'))
