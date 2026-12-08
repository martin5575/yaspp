/****************** Map open liga db data ******************/
function mapMatch(olMatch, league, year) {
  const id = olMatch.matchID
  const matchDateTime = olMatch.matchDateTime
  const teamHomeId = olMatch.team1.teamId
  const teamAwayId = olMatch.team2.teamId
  const isFinished = olMatch.matchIsFinished
  const matchDayId = olMatch.group.groupOrderID
  const leagueKey = olMatch.leagueId
  const lastUpdate = olMatch.lastUpdateDateTime
  const halfTimeResult = olMatch.matchResults.find(
    (x) => x.resultName === "Halbzeit" || x.resultName === "Halbzeitergebnis"
  )
  const fullTimeResult = olMatch.matchResults.find(
    (x) => x.resultName === "Endergebnis"
  )
  // Knockout matches: OpenLigaDB stores the penalty shoot-out score as
  // "Endergebnis" (e.g. 4:5 for a 1:1 after extra time). Goals for the
  // statistics and the shown result are the ones scored on the pitch, i.e.
  // after extra time; the shoot-out is kept separately.
  const byType = (id, name) =>
    olMatch.matchResults.find((x) => x.resultTypeID === id || x.resultName === name)
  const extraTimeResult = byType(4, 'nach Verlängerung')
  const penaltyResult = byType(5, 'nach Elfmeterschießen')
  const pitchResult = extraTimeResult || fullTimeResult
  const halfTimeHome = halfTimeResult ? halfTimeResult.pointsTeam1 : '-'
  const halfTimeAway = halfTimeResult ? halfTimeResult.pointsTeam2 : '-'
  const fullTimeHome = pitchResult ? pitchResult.pointsTeam1 : '-'
  const fullTimeAway = pitchResult ? pitchResult.pointsTeam2 : '-'
  return {
    id,
    teamHomeId,
    teamAwayId,
    matchDayId,
    league,
    leagueKey,
    year,
    lastUpdate,
    matchDateTime,
    isFinished,
    halfTimeHome,
    halfTimeAway,
    fullTimeHome,
    fullTimeAway,
    ...(extraTimeResult ? { afterExtraTime: true } : {}),
    ...(penaltyResult
      ? { penaltyHome: penaltyResult.pointsTeam1, penaltyAway: penaltyResult.pointsTeam2 }
      : {}),
  }
}

function mapTeam(olTeam) {
  const id = olTeam.teamId
  const shortName = olTeam.shortName
  const iconUrl = olTeam.teamIconUrl
  const name = olTeam.teamName
  return {
    id,
    shortName,
    iconUrl,
    name,
  }
}

function mapTeamFromMatch(olMatch) {
  const team1 = mapTeam(olMatch.team1)
  const team2 = mapTeam(olMatch.team2)
  return [team1, team2]
}

function mapTeamFromMatchs(olMatchs) {
  let teams = {}
  for (let i = 0; i < olMatchs.length; i++) {
    const twoTeams = mapTeamFromMatch(olMatchs[i])
    const t1 = twoTeams[0]
    teams[t1.id] = t1
    const t2 = twoTeams[1]
    teams[t2.id] = t2
  }
  return teams
}

function mapMatchDay(olGroup, league, year) {
  const id = toInt(olGroup.groupOrderID, 10)
  const name = olGroup.groupName
  const key = toInt(olGroup.groupID, 10)
  return {
    id,
    name,
    key,
    league,
    year
  }
}

function toInt(x) {
  if (Number.isInteger(x)) return x;
  if (typeof x === 'string') return parseInt(x, 10)
  throw new Error(`cannot convert ${x} to int`)
}

export {
  mapMatch,
  mapMatchDay,
  mapTeam,
  mapTeamFromMatchs
}