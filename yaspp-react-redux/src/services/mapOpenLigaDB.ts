// Maps OpenLigaDB JSON to the stored shapes (data/schema.ts)
import type { MatchDay, StoredMatch, Team } from '../data/schema.ts'

/* eslint-disable @typescript-eslint/no-explicit-any -- raw API JSON */
type OlResult = { resultName?: string; resultTypeID?: number; pointsTeam1: number; pointsTeam2: number }
type OlGoal = { goalID?: number; scoreTeam1: number; scoreTeam2: number; matchMinute?: number | null }
export type OlTeam = { teamId: number; shortName: string; teamIconUrl: string; teamName: string }
export type OlMatch = {
  matchID: number
  matchDateTime: string
  team1: OlTeam
  team2: OlTeam
  matchIsFinished: boolean
  group: { groupOrderID: number }
  leagueId: number
  lastUpdateDateTime: string
  matchResults: OlResult[]
  goals?: OlGoal[]
}
export type OlGroup = { groupOrderID: number | string; groupName: string; groupID: number | string }
function mapMatch(olMatch: OlMatch, league: string, year: number): StoredMatch {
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
  const byType = (id: number, name: string) =>
    olMatch.matchResults.find((x) => x.resultTypeID === id || x.resultName === name)
  const extraTimeResult = byType(4, 'nach Verlängerung')
  const penaltyResult = byType(5, 'nach Elfmeterschießen')
  const pitchResult = extraTimeResult || fullTimeResult
  const halfTimeHome = halfTimeResult ? halfTimeResult.pointsTeam1 : '-'
  const halfTimeAway = halfTimeResult ? halfTimeResult.pointsTeam2 : '-'
  const fullTimeHome = pitchResult ? pitchResult.pointsTeam1 : '-'
  const fullTimeAway = pitchResult ? pitchResult.pointsTeam2 : '-'
  // running match: current score and minute from the goals (live prediction)
  const lastGoal = !isFinished && olMatch.goals?.length
    ? olMatch.goals.reduce((a, b) => (b.scoreTeam1 + b.scoreTeam2 > a.scoreTeam1 + a.scoreTeam2 ? b : a))
    : null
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
    ...(lastGoal
      ? {
          liveHome: lastGoal.scoreTeam1,
          liveAway: lastGoal.scoreTeam2,
          ...(lastGoal.matchMinute != null ? { liveMinute: lastGoal.matchMinute } : {}),
        }
      : {}),
    ...(penaltyResult
      ? { penaltyHome: penaltyResult.pointsTeam1, penaltyAway: penaltyResult.pointsTeam2 }
      : {}),
  }
}

function mapTeam(olTeam: OlTeam): Team {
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

function mapTeamFromMatch(olMatch: OlMatch): Team[] {
  const team1 = mapTeam(olMatch.team1)
  const team2 = mapTeam(olMatch.team2)
  return [team1, team2]
}

function mapTeamFromMatchs(olMatchs: OlMatch[]): Record<string, Team> {
  const teams: Record<string, Team> = {}
  for (let i = 0; i < olMatchs.length; i++) {
    const twoTeams = mapTeamFromMatch(olMatchs[i])
    const t1 = twoTeams[0]
    teams[t1.id] = t1
    const t2 = twoTeams[1]
    teams[t2.id] = t2
  }
  return teams
}

function mapMatchDay(olGroup: OlGroup, league: string, year: number): MatchDay {
  const id = toInt(olGroup.groupOrderID)
  const name = olGroup.groupName
  const key = toInt(olGroup.groupID)
  return {
    id,
    name,
    key,
    league,
    year
  }
}

function toInt(x: unknown): number {
  if (typeof x === 'number' && Number.isInteger(x)) return x;
  if (typeof x === 'string') return parseInt(x, 10)
  throw new Error(`cannot convert ${x} to int`)
}

export {
  mapMatch,
  mapMatchDay,
  mapTeam,
  mapTeamFromMatchs
}
