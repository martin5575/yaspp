import { calcResultProbs,
} from '../maths/probabilities'
import _ from 'lodash'

// Results considered for tip recommendations: 0…6 goals per team
export const TIPP_GOALS = [0, 1, 2, 3, 4, 5, 6]


export function getPointsForTipp(observedHg, observedAg, tippedHg, tippedAg) {
    if (observedHg === tippedHg && observedAg === tippedAg) {
      return 4
    }
    if (observedHg === observedAg && tippedHg === tippedAg) {
      return 2
    }
    if (observedHg - observedAg === tippedHg - tippedAg) {
      return 3
    }
    if (
      (observedHg > observedAg && tippedHg > tippedAg) ||
      (observedHg < observedAg && tippedHg < tippedAg)
    ) {
      return 2
    }
    return 0
  }

  
export function calcExpectedPointsForResult(hg, ag, probs, numberOfGoals) {
    let expectedValue = 0;
    numberOfGoals.forEach(x=>{
      numberOfGoals.forEach(y=> {
        const pointForTip = getPointsForTipp(x,y, hg, ag)
        expectedValue += probs[x][y] * pointForTip
      })
    });
    return expectedValue;
  }

export function calcExpectedPointsForAllResults(hg, ag, numberOfGoals) {
    const probs = calcResultProbs(hg, ag, numberOfGoals.length, 0.01)
    const expectedGoalsForResult = [];
    numberOfGoals.forEach(x=>{
      expectedGoalsForResult[x]=[];
      numberOfGoals.forEach(y=> {
        expectedGoalsForResult[x][y]= calcExpectedPointsForResult(x,y, probs, numberOfGoals)
      })
    });
    return expectedGoalsForResult;
  }

export function getTopTippResults(hg, ag, numberOfGoals, numberOfResults) {
    const expectedPoints = calcExpectedPointsForAllResults(hg, ag, numberOfGoals)
    const expectedPointsList = []
    numberOfGoals.forEach(x=>{
      numberOfGoals.forEach(y=> {
        expectedPointsList.push(({expectedPoints: expectedPoints[x][y], result:`${x}:${y}`, fullTimeHome: x, fullTimeAway: y}))
      })
    })
    const sortedExpectedPoints = _.sortBy(expectedPointsList, x=>-x.expectedPoints); 
    return sortedExpectedPoints.slice(0, numberOfResults)
}

export function getTopTippResult(hg, ag, numberOfGoals) {
    const topTippResults = getTopTippResults(hg, ag, numberOfGoals, 1)
    return topTippResults[0]
}

// Recommended tip for a model prediction. Fixed models (2:1, p-p, …) tip their
// fixed result; goal-based models the result with the highest expected
// Kicktipp points. Returns null when the model has no prediction.
export function getRecommendedTipp(stats, numberOfGoals = TIPP_GOALS) {
  if (!stats || stats.home == null || stats.away == null) return null
  if (stats.isFixed) {
    return { fullTimeHome: stats.home, fullTimeAway: stats.away, result: `${stats.home}:${stats.away}`, expectedPoints: null }
  }
  return getTopTippResult(stats.home, stats.away, numberOfGoals)
}

// Kicktipp points of a tip for a finished match, else null
export function getEarnedPoints(match, tipp) {
  if (!tipp || !match?.isFinished) return null
  const hg = Number(match.fullTimeHome)
  const ag = Number(match.fullTimeAway)
  if (!Number.isFinite(hg) || !Number.isFinite(ag) || match.fullTimeHome === '-') return null
  return getPointsForTipp(hg, ag, tipp.fullTimeHome, tipp.fullTimeAway)
}
