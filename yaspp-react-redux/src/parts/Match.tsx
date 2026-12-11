import { Suspense, lazy } from 'react'
import { formatTimestamp } from '../utils/dates.ts'
import './Match.css'
import { calcStats, presetFitsSeason, statsOutcomes, getKey, getTippAdvice, getEarnedPoints } from '../model'
import { formatStats, formatProbs, formatRate, formatPercentage } from '../utils/format'
import { Icon } from '../components/Icon'
import { Button, Collapse } from 'reactstrap'
import type { PointsScheme, PredictParams } from '../model'
import type { StoredMatch } from '../data/schema.ts'
import type { MatchListProps } from './types.ts'
// details (tabs, heatmap, facts) are a separate chunk and only rendered when open
const MatchDetails = lazy(() => import('./MatchDetails'))


// colour class of the earned points: exact / difference / tendency / none
const tippClass = (earned: number, scheme: PointsScheme | undefined) => {
  if (!scheme || earned === 0) return earned
  if (earned >= scheme.exact) return 4
  if (earned >= scheme.diff && scheme.diff > scheme.tendency) return 3
  return earned > 0 ? 2 : 0
}

const formatProbOrRate = (showPercentage: boolean, value: number) =>
  showPercentage ? formatPercentage(value) : formatRate(value)

function Match(props: MatchListProps & { match: StoredMatch }) {
  const logoSize = 22
  const match = props.match
  const teams = props.teams
  const seasonInfo = props.seasonInfo
  const selectedModelId = props.selectedModelId
  const probabilityDetailsMatchId = props.probabilityDetailsMatchId
  const isProbabilityDetailsShown = match.id === probabilityDetailsMatchId
  const previousMatchs = props.previousMatchs

  const teamHome = teams[match.teamHomeId]
  const teamAway = teams[match.teamAwayId]

  const modelKey = getKey(selectedModelId)
  const dynParams = props.dynParams
  const dynPreset = props.dynPreset
  const effectiveDynParams: PredictParams = {
    ...(dynParams || {}),
    preset: presetFitsSeason(dynPreset, match.league, match.year) ? dynPreset : null,
  }
  const stats = calcStats(
    seasonInfo,
    match.teamHomeId,
    match.teamAwayId,
    modelKey,
    previousMatchs,
    effectiveDynParams
  )
  const digits = 1
  const formatedStats = formatStats(stats, digits)
  const probs = statsOutcomes(stats)
  const formatedProbs = formatProbs(probs)
  const showPercentage = props.showPercentage
  const scheme = props.scheme
  const advice = getTippAdvice(stats, scheme)
  const tipp = advice?.tipp
  const alternative = advice?.alternative
  const earned = getEarnedPoints(match, tipp, scheme)
  const tippTitle = !tipp
    ? 'keine Prognose'
    : [
        `Tipp ${tipp.result}`,
        tipp.expectedPoints != null && `erwartet ${tipp.expectedPoints.toFixed(2)} Punkte`,
        alternative && `knapp: ${alternative.result} erwartet ${(alternative.expectedPoints ?? 0).toFixed(2)} Punkte`,
        earned != null && `${earned} ${earned === 1 ? 'Punkt' : 'Punkte'} erhalten`,
      ].filter(Boolean).join(' · ')
  const penalties = match.penaltyHome != null
    ? ` n.E. ${match.penaltyHome}:${match.penaltyAway}`
    : match.afterExtraTime ? ' n.V.' : ''
  const fixed = !match.isFinished ? props.fixedResults?.[String(match.id)] : undefined
  const fixedText = !fixed ? '' : 'outcome' in fixed ? ({ H: '1', D: 'X', A: '2' } as const)[fixed.outcome] : `${fixed.home}:${fixed.away}`
  const toggleDetails = () =>
    props.toggleProbabilityDetails(isProbabilityDetailsShown ? null : match.id)
  return (
    <>
      <div
        className={`match-grid match-row${isProbabilityDetailsShown ? ' open' : ''}`}
        onClick={toggleDetails}
        title={
          'aktualisiert: ' +
          formatTimestamp(match.lastUpdate)
        }
      >
        <div className="mg-logos">
          <img src={teamHome.iconUrl} alt={teamHome.shortName} height={logoSize} width={logoSize} />
          <img src={teamAway.iconUrl} alt={teamAway.shortName} height={logoSize} width={logoSize} />
        </div>
        <div className="mg-half">
          ({match.halfTimeHome}:{match.halfTimeAway})
        </div>
        <div
          className={`mg-final${match.isFinished ? ' final' : ''}`}
          title={penalties ? `${match.fullTimeHome}:${match.fullTimeAway}${penalties}` : undefined}
        >
          {fixed ? (
            <button
              type="button"
              className="wi-fixed"
              title={`Was-wäre-wenn: im Simulator auf ${fixedText} festgesetzt. Klicken zum Freigeben`}
              aria-label={`Festgesetzt auf ${fixedText}, freigeben`}
              onClick={(e) => { e.stopPropagation(); props.onReleaseFixed?.(String(match.id)) }}
            >
              {fixedText} ×
            </button>
          ) : (
            <>
              {match.fullTimeHome}:{match.fullTimeAway}
              {penalties && <sup>{match.penaltyHome != null ? 'nE' : 'nV'}</sup>}
            </>
          )}
        </div>
        <div className="mg-stats">{formatedStats}</div>
        <div className="mg-prob">{formatProbOrRate(showPercentage, probs.win)}</div>
        <div className="mg-prob">{formatProbOrRate(showPercentage, probs.tie)}</div>
        <div className="mg-prob">{formatProbOrRate(showPercentage, probs.loss)}</div>
        <div className="mg-tip" title={tippTitle}>
          {tipp ? (
            <>
              <span className={`tip-pill${earned != null ? ` tip-p${tippClass(earned, scheme)}` : ''}`}>{tipp.result}</span>
              {alternative && <span className="tip-alt" aria-label={`knapp vor ${alternative.result}`}>{alternative.result}</span>}
            </>
          ) : '-'}
        </div>
        <div className="mg-toggle">
          <Button
            size='sm'
            color="link"
            aria-expanded={isProbabilityDetailsShown}
            aria-label={isProbabilityDetailsShown ? 'Details ausblenden' : 'Details anzeigen'}
            onClick={(e) => { e.stopPropagation(); toggleDetails() }}
          >
            <Icon icon="angle-double-down" color="gray" />
          </Button>
        </div>
      </div>
      <div>
        <Collapse isOpen={isProbabilityDetailsShown}>
          {isProbabilityDetailsShown && (
          <Suspense fallback={<div className="p-2 text-muted small">Lade Details…</div>}>
          <MatchDetails className="p-1" match={match} teams={teams} seasonInfo={seasonInfo} 
            selectedModelId={selectedModelId} stats={stats} previousMatchs={previousMatchs} scheme={scheme} params={effectiveDynParams} />
          </Suspense>
          )}
        </Collapse>
      </div>
  </>
  )
}

export default Match
