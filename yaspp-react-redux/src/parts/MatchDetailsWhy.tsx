import { Icon } from '../components/Icon'
import type { ReactNode } from 'react'
import { explainDyn, getTippAdvice, calcResultProbs, Dynamic, getShort } from '../model'
import type { ExpectedGoals, OutcomeProbs, PointsScheme, PredictParams } from '../model'
import type { DynExplanation, TeamExplanation } from '../model'
import type { MatchContext } from './types.ts'
import './MatchDetailsWhy.css'

type Tone = 'good' | 'bad' | 'neutral'
interface TagInfo { text: string; tone: Tone }

const num = (x: number | null | undefined, d = 2) => (x == null || !Number.isFinite(x) ? '–' : x.toFixed(d).replace('.', ','))
const pct = (x: number | null | undefined) => (x == null ? '–' : `${(100 * x).toFixed(0)} %`)

// plain-language labels for the strength values
function attackTag(attack: number, leagueRate: number): TagInfo {
  const r = attack / leagueRate
  if (r >= 1.15) return { text: 'stark', tone: 'good' }
  if (r <= 0.85) return { text: 'harmlos', tone: 'bad' }
  return { text: 'Ø', tone: 'neutral' }
}
function defenseTag(defense: number | null): TagInfo | null {
  if (defense == null) return null
  if (defense <= 0.87) return { text: 'sicher', tone: 'good' }
  if (defense >= 1.15) return { text: 'wackelig', tone: 'bad' }
  return { text: 'Ø', tone: 'neutral' }
}
function formTag(t: TeamExplanation): TagInfo | null {
  if (t.formRate == null || !t.longTermRate) return null
  const r = t.formRate / t.longTermRate
  if (r >= 1.15) return { text: '↗ im Aufwind', tone: 'good' }
  if (r <= 0.85) return { text: '↘ schwächelt', tone: 'bad' }
  return { text: '→ normal', tone: 'neutral' }
}

const Tag = ({ tag }: { tag: TagInfo | null }) => (tag ? <span className={`why-tag why-tag-${tag.tone}`}>{tag.text}</span> : null)

function venueText(venue: DynExplanation['venue'], homeName: string, awayName: string) {
  const plus = Math.round((venue.factor - 1) * 100)
  switch (venue.kind) {
    case 'home':
      return `${homeName} spielt zu Hause: rund ${plus} % mehr Tore für ${homeName}, entsprechend weniger für ${awayName}.`
    case 'host-home':
      return `${homeName} ist Gastgeber: rund ${plus} % mehr Tore.`
    case 'host-away':
      return `${awayName} ist Gastgeber und hat damit den Platzvorteil.`
    default:
      return 'Neutraler Platz: kein Heimvorteil.'
  }
}

export function OutcomeBar({ probs, homeName, awayName }: { probs: OutcomeProbs; homeName: string; awayName: string }) {
  const parts = [
    { key: 'win', label: homeName, p: probs.win },
    { key: 'tie', label: 'Remis', p: probs.tie },
    { key: 'loss', label: awayName, p: probs.loss },
  ]
  return (
    <div className="why-outcome">
      <div className="why-bar" role="img" aria-label={parts.map((x) => `${x.label} ${pct(x.p)}`).join(', ')}>
        {parts.map((x) => (
          <span key={x.key} className={`why-bar-${x.key}`} style={{ width: `${100 * x.p}%` }} />
        ))}
      </div>
      <div className="why-bar-labels">
        {parts.map((x) => (
          <span key={x.key}>
            <span className={`why-dot why-bar-${x.key}`} />
            {x.label} <strong>{pct(x.p)}</strong>
          </span>
        ))}
      </div>
    </div>
  )
}

// how hard the opponents so far were (opponent-adjusted dyn)
function scheduleText(t: TeamExplanation, name: string) {
  const d = t.opponentDefense
  if (d == null || !t.played) return ''
  if (d < 0.95) return `${name} hatte bisher eher starke Gegner, die Tore zählen etwas mehr.`
  if (d > 1.05) return `${name} hatte bisher eher schwache Gegner, die Tore zählen etwas weniger.`
  return `${name} hatte bisher durchschnittliche Gegner.`
}

function DetailRow({
  label,
  home,
  away,
  hint,
  strong,
}: {
  label: string
  home: ReactNode
  away: ReactNode
  hint?: string
  strong?: boolean
}) {
  return (
    <tr className={strong ? 'why-strong' : undefined}>
      <th scope="row" title={hint}>{label}</th>
      <td>{home}</td>
      <td>{away}</td>
    </tr>
  )
}

// "Warum dieser Tipp?": how dyn gets from season, last season and form to the
// expected goals and from there to the tip. Friendly summary on top, the full
// calculation folded away below.
export function MatchDetailsWhy({
  teams,
  match,
  seasonInfo,
  previousMatchs,
  params,
  modelKey,
  scheme,
  stats,
}: MatchContext & { params: PredictParams; modelKey: string; scheme: PointsScheme; stats: ExpectedGoals }) {
  const homeName = teams[match.teamHomeId]?.shortName ?? 'Heim'
  const awayName = teams[match.teamAwayId]?.shortName ?? 'Gast'
  const ex = explainDyn(seasonInfo, match.teamHomeId, match.teamAwayId, previousMatchs, params)
  const advice = getTippAdvice(stats, scheme)

  if (modelKey !== Dynamic) {
    return (
      <div className="why">
        <p className="why-note">
          Die Erklärung gibt es für das Standardmodell dyn. Gewählt ist {getShort(modelKey)}
          {stats?.home != null && <> (erwartet {num(stats.home, 1)} : {num(stats.away, 1)} Tore)</>}.
        </p>
      </div>
    )
  }
  if (!ex) return <div className="why why-note">Für diese Teams gibt es noch keine Daten und kein Preset.</div>

  const { home, away, lambda, venue } = ex
  const matrix = calcResultProbs(lambda.home, lambda.away)
  const tipp = advice?.tipp
  const pExact = tipp ? matrix[tipp.fullTimeHome]?.[tipp.fullTimeAway] : null
  const defenseTerm = (d: number | null | undefined) => (ex.useDefenseFactor && d ? ` × Abwehr ${num(d)}` : '')
  const damped = ex.shrink !== 1
  const played = Math.min(home.played, away.played)
  const presetShare = Math.max(home.presetShare, away.presetShare)

  return (
    <div className="why">
      <div className="why-hero">
        <div className="why-score">
          <span className="why-team">{homeName}</span>
          <span className="why-goals">
            {num(lambda.home, 1)} <span className="why-colon">:</span> {num(lambda.away, 1)}
          </span>
          <span className="why-team">{awayName}</span>
        </div>
        <div className="why-caption">erwartete Tore</div>
        {tipp && (
          <div className="why-tipp">
            <span className="why-tipp-pill">Tipp {tipp.result}</span>
            <span className="why-tipp-text">
              {tipp.expectedPoints != null && <>bringt im Schnitt {num(tipp.expectedPoints)} Punkte – mehr als jeder andere Tipp. </>}
              Genau {tipp.result} kommt in {pct(pExact)} der Fälle.
              {advice.alternative && <> Knapp dahinter: {advice.alternative.result}.</>}
            </span>
          </div>
        )}
      </div>

      <OutcomeBar probs={ex.probs} homeName={homeName} awayName={awayName} />

      <h6 className="why-h">Kräfte im Vergleich</h6>
      <div className="why-compare">
        <div />
        <div className="why-col-head">{homeName}</div>
        <div className="why-col-head">{awayName}</div>

        <div className="why-label">Angriff<small>Tore pro Spiel{ex.adjusted ? ', gegen Ligaschnitt' : ''}</small></div>
        <div>{num(home.attack)} <Tag tag={attackTag(home.attack, ex.leagueRate)} /></div>
        <div>{num(away.attack)} <Tag tag={attackTag(away.attack, ex.leagueRate)} /></div>

        {ex.useDefenseFactor && (
          <>
            <div className="why-label">Abwehr<small>Gegentore, 1 = Ligaschnitt</small></div>
            <div>{num(home.defense)} <Tag tag={defenseTag(home.defense)} /></div>
            <div>{num(away.defense)} <Tag tag={defenseTag(away.defense)} /></div>
          </>
        )}

        <div className="why-label">Form<small>Tore, letzte {ex.recentN} Spiele</small></div>
        <div>{home.formGames ? <>{num(home.formRate)} <Tag tag={formTag(home)} /></> : '–'}</div>
        <div>{away.formGames ? <>{num(away.formRate)} <Tag tag={formTag(away)} /></> : '–'}</div>
      </div>

      <ul className="why-notes">
        <li>
          <span className="why-icon"><Icon icon="house" /></span>
          {venueText(venue, homeName, awayName)}
        </li>
        {presetShare > 0 && (
          <li>
            <span className="why-icon"><Icon icon="calendar" /></span>
            {played === 0
              ? 'Noch keine Spiele: die Stärke kommt ganz aus der Vorsaison.'
              : `Nach ${played} Spielen zählt die Vorsaison noch zu etwa ${pct(presetShare)}.`}
          </li>
        )}
        {ex.adjusted && played > 0 && (
          <li>
            <span className="why-icon"><Icon icon="calculator" /></span>
            {scheduleText(home, homeName)} {scheduleText(away, awayName)}
          </li>
        )}
        {damped && (
          <li>
            <span className="why-icon"><Icon icon="target" /></span>
            Die Stärken sind etwas zum Ligaschnitt hin gezogen: Einzelne Ergebnisse sind oft Zufall, so werden die Prozente realistischer.
          </li>
        )}
        <li>
          <span className="why-icon"><Icon icon="scale" /></span>
          Unentschieden sind im Fußball etwas häufiger, als die reinen Torerwartungen sagen ({pct(ex.dixonColes.tie)} statt{' '}
          {pct(ex.dixonColes.tieWithout)}).
        </li>
      </ul>

      <details className="why-details">
        <summary>Rechnung im Detail</summary>
        <table className="why-table">
          <thead>
            <tr>
              <th />
              <th scope="col">{homeName}</th>
              <th scope="col">{awayName}</th>
            </tr>
          </thead>
          <tbody>
            <DetailRow label="Spiele diese Saison" home={home.played} away={away.played} />
            <DetailRow label="Tore/Spiel Saison" home={num(home.seasonRate)} away={num(away.seasonRate)} />
            <DetailRow
              label="Tore/Spiel Vorsaison"
              home={num(home.presetRate)}
              away={num(away.presetRate)}
              hint="Preset: Stärke aus der Vorsaison (Aufsteiger: Vorlage aus der unteren Liga)"
            />
            <DetailRow
              label="Anteil Vorsaison"
              home={pct(home.presetShare)}
              away={pct(away.presetShare)}
              hint={`Die Vorsaison zählt wie ${ex.priorWeight} zusätzliche Spiele: ${ex.priorWeight} / (Spiele + ${ex.priorWeight})`}
            />
            <DetailRow label="= Langfristig" home={num(home.longTermRate)} away={num(away.longTermRate)} />
            <DetailRow
              label={`Form (letzte ${ex.recentN})`}
              home={home.formGames ? `${num(home.formRate)} (${home.formGames})` : '–'}
              away={away.formGames ? `${num(away.formRate)} (${away.formGames})` : '–'}
            />
            {ex.adjusted ? (
              <>
                <DetailRow
                  label={`Angriff roh (${Math.round(ex.alpha * 100)} % Form)`}
                  home={num(home.plainAttack)}
                  away={num(away.plainAttack)}
                  hint={`ohne Gegner: ${num(1 - ex.alpha)} × langfristig + ${num(ex.alpha)} × Form`}
                />
                <DetailRow label="Abwehr roh" home={num(home.plainDefense)} away={num(away.plainDefense)} />
                <DetailRow
                  label="Abwehr der Gegner bisher"
                  home={num(home.opponentDefense)}
                  away={num(away.opponentDefense)}
                  hint="Durchschnitt der Gegner: 1 = Ligaschnitt, kleiner = schwerere Gegner"
                />
                <DetailRow
                  label="Angriff der Gegner bisher"
                  home={num(home.opponentAttack)}
                  away={num(away.opponentAttack)}
                  hint="Durchschnitt der Gegner: 1 = Ligaschnitt, größer = schwerere Gegner"
                />
                <DetailRow
                  label="= Angriff gegnerbereinigt"
                  home={num(home.attack)}
                  away={num(away.attack)}
                  strong
                  hint="Tore pro Spiel gegen eine durchschnittliche Abwehr; alle Teams gemeinsam geschätzt, die Vorsaison zählt wie zusätzliche Spiele"
                />
                <DetailRow
                  label="= Abwehr gegnerbereinigt"
                  home={num(home.defense)}
                  away={num(away.defense)}
                  strong
                  hint="Gegentore gegen einen durchschnittlichen Angriff, 1 = Ligaschnitt, kleiner = besser"
                />
              </>
            ) : (
              <>
                <DetailRow
                  label={`= Angriff (${Math.round(ex.alpha * 100)} % Form)`}
                  home={num(home.attack)}
                  away={num(away.attack)}
                  strong
                  hint={`Angriff = ${num(1 - ex.alpha)} × langfristig + ${num(ex.alpha)} × Form`}
                />
                <DetailRow
                  label="Abwehr"
                  home={num(home.defense)}
                  away={num(away.defense)}
                  strong
                  hint="Gegentore im Verhältnis zum Ligaschnitt (inkl. Vorsaison): 1 = Durchschnitt, kleiner = besser"
                />
              </>
            )}
          </tbody>
        </table>
        <ul className="why-steps">
          <li>
            <strong>{homeName}:</strong> Angriff {num(home.attack)}{defenseTerm(away.defense)} (Gegner)
            {damped && <> = {num(ex.raw.home)}, gedämpft {num(ex.damped.home)}</>}
            {venue.factor !== 1 && <> × {num(venue.factor)}</>} = <strong>{num(lambda.home)}</strong> Tore
          </li>
          <li>
            <strong>{awayName}:</strong> Angriff {num(away.attack)}{defenseTerm(home.defense)} (Gegner)
            {damped && <> = {num(ex.raw.away)}, gedämpft {num(ex.damped.away)}</>}
            {venue.factor !== 1 && <> ÷ {num(venue.factor)}</>} = <strong>{num(lambda.away)}</strong> Tore
          </li>
          {damped && (
            <li>
              Dämpfung: L × (Wert / L)<sup>{num(ex.shrink)}</sup> mit Ligaschnitt L = {num(ex.leagueRate)} Tore. Einzelne Ergebnisse
              sind oft Zufall; ohne Dämpfung wären die Prognosen zu sicher (siehe Modellgüte).
            </li>
          )}
          <li>Dixon-Coles-Korrektur ρ = {num(ex.dixonColes.rho, 3)}</li>
        </ul>
      </details>
    </div>
  )
}

export default MatchDetailsWhy
