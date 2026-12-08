// OpenLigaDB API (https://api.openligadb.de) and the static league list
import leagues from './leagues.ts'

function getLeagues() {
  return leagues.map((x) => {
    return { id: x.id, name: x.name }
  })
}

function getYears(leagueId: string) {
  const league = leagues.find((x) => x.id === leagueId)
  if (!league) return []
  return league.years.map((y) => {
    return { id: y, name: y, leagueId }
  })
}
// new urls: https://api.openligadb.de/getmatchdata/bl1/2020/1
const openligaBaseUrl = 'https://api.openligadb.de'

function fetchJson(url: string): Promise<any> {
  return fetch(url).then((res) => {
    if (!res.ok) throw new Error(`HTTP ${res.status} für ${url}`)
    return res.json()
  })
}
function getTeams(league: string, year: number | string) {
  if (!league) throw new Error('league is not defined')
  if (!year) throw new Error('year is not defined')
  const url = `${openligaBaseUrl}/getavailableteams/${league}/${year}`
  return fetchJson(url)
}
function getMatchDays(league: string, year: number | string) {
  if (!league) throw new Error('league is not defined')
  if (!year) throw new Error('year is not defined')
  const url = `${openligaBaseUrl}/getavailablegroups/${league}/${year}`
  return fetchJson(url)
}

function getMatchs(league: string, year: number | string, matchday: number) {
  if (!league) throw new Error('league is not defined')
  if (!year) throw new Error('year is not defined')
  if (!matchday) throw new Error('matchday is not defined')
  const url = `${openligaBaseUrl}/getmatchdata/${league}/${year}/${matchday}`
  return fetchJson(url)
}

function getAllMatchs(league: string, year: number | string) {
  if (!league) throw new Error('league is not defined')
  if (!year) throw new Error('year is not defined')
  const url = `${openligaBaseUrl}/getmatchdata/${league}/${year}`
  return fetchJson(url)
}

function getMatchsLastChangeDate(league: string, year: number | string, matchday: number) {
  if (!league) throw new Error('league is not defined')
  if (!year) throw new Error('year is not defined')
  if (!matchday) throw new Error('matchday is not defined')
  const url = `${openligaBaseUrl}/getlastchangedate/${league}/${year}/${matchday}`
  return fetchJson(url)
}

function getCurrentMatchDay(league: string) {
  if (!league) throw new Error('league is not defined')
  const url = `${openligaBaseUrl}/getcurrentgroup/${league}`
  return fetchJson(url)
}

export {
  getTeams,
  getLeagues,
  getYears,
  getMatchs,
  getAllMatchs,
  getMatchDays,
  getMatchsLastChangeDate,
  getCurrentMatchDay,
}
