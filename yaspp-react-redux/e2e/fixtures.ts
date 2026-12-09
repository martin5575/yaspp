// Fake OpenLigaDB for the UI smoke test: one league season with 18 teams,
// a double round robin of 34 matchdays, the first PLAYED matchdays finished
// with fixed results. Same answer for every league and year.
const TEAMS = 18
const PLAYED = 11

export const teams = Array.from({ length: TEAMS }, (_, i) => ({
  teamId: 100 + i,
  teamName: `Testverein ${i + 1}`,
  shortName: `Team ${String.fromCharCode(65 + i)}`,
  teamIconUrl: '',
}))

// circle method: every team meets every other once per half season
function rounds(): [number, number][][] {
  const ids = teams.map((t) => t.teamId)
  const out: [number, number][][] = []
  for (let r = 0; r < TEAMS - 1; r++) {
    const pairs: [number, number][] = []
    for (let i = 0; i < TEAMS / 2; i++) {
      const a = ids[i]
      const b = ids[TEAMS - 1 - i]
      pairs.push(r % 2 ? [b, a] : [a, b])
    }
    out.push(pairs)
    ids.splice(1, 0, ids.pop()!)
  }
  return [...out, ...out.map((r) => r.map(([a, b]) => [b, a] as [number, number]))]
}

// dates relative to today: the first open matchday is two days ahead, so
// nothing counts as running whatever day the test runs
const today = Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), new Date().getUTCDate())
const day = (md: number) => new Date(today + ((md - PLAYED - 1) * 7 + 2) * 86400000).toISOString().slice(0, 10)

export const groups = Array.from({ length: 34 }, (_, i) => ({ groupOrderID: i + 1, groupName: `${i + 1}. Spieltag`, groupID: 50000 + i }))

export const matches = rounds().flatMap((pairs, r) =>
  pairs.map(([h, a], i) => {
    const md = r + 1
    const finished = md <= PLAYED
    // deterministic results: stronger teams have lower ids
    const hg = finished ? (3 * (TEAMS - (h - 100)) + md + i) % 4 : 0
    const ag = finished ? (2 * (TEAMS - (a - 100)) + md * 3 + i) % 3 : 0
    return {
      matchID: 90000 + r * 100 + i,
      matchDateTime: `${day(md)}T15:30:00`,
      team1: teams[h - 100],
      team2: teams[a - 100],
      matchIsFinished: finished,
      group: groups[r],
      leagueId: 5000,
      lastUpdateDateTime: `${day(PLAYED)}T18:00:00`,
      matchResults: finished
        ? [{ resultName: 'Endergebnis', resultTypeID: 2, pointsTeam1: hg, pointsTeam2: ag }]
        : [],
      goals: [],
    }
  })
)

export const currentGroup = groups[PLAYED]

// response for a path of api.openligadb.de, or undefined
export function respond(path: string): unknown {
  const p = path.split('/').filter(Boolean)
  switch (p[0]) {
    case 'getavailableteams':
      return teams
    case 'getavailablegroups':
      return groups
    case 'getcurrentgroup':
      return currentGroup
    case 'getlastchangedate':
      return `${day(PLAYED)}T18:00:00`
    case 'getmatchdata':
      return p[3] ? matches.filter((m) => m.group.groupOrderID === Number(p[3])) : matches
    default:
      return undefined
  }
}
