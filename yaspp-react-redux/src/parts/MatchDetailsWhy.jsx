import React from 'react'
import { explainDyn, getTippAdvice, calcResultProbs, Dynamic, getShort } from '../model'
import './MatchDetailsWhy.css'

const num = (x, d = 2) => (x == null || !Number.isFinite(x) ? '–' : x.toFixed(d).replace('.', ','))
const pct = (x) => (x == null ? '–' : `${(100 * x).toFixed(0)} %`)

const VENUE_TEXT = {
  home: (f) => `Heimvorteil ×${num(f)} auf die Heimtore, ÷${num(f)} auf die Auswärtstore`,
  'host-home': (f) => `Gastgeber spielt zu Hause: ×${num(f)}`,
  'host-away': (f) => `Gastgeber ist der Gast: Heimteam ×${num(f)}`,
  neutral: () => 'Neutraler Platz: kein Heimvorteil',
}

function Row({ label, home, away, hint, strong }) {
  return (
    <tr className={strong ? 'why-strong' : undefined}>
      <th scope="row" title={hint}>{label}</th>
      <td>{home}</td>
      <td>{away}</td>
    </tr>
  )
}

// "Warum dieser Tipp?": how dyn gets from season, last season and form to the
// expected goals and from there to the tip.
export function MatchDetailsWhy({ teams, match, seasonInfo, previousMatchs, params, modelKey, scheme, stats }) {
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
  const outcome = tipp ? (tipp.fullTimeHome > tipp.fullTimeAway ? 'win' : tipp.fullTimeHome < tipp.fullTimeAway ? 'loss' : 'tie') : null
  const outcomeLabel = { win: `${homeName} gewinnt`, tie: 'Unentschieden', loss: `${awayName} gewinnt` }

  const defenseTerm = (d) => (ex.useDefenseFactor && d ? ` × Abwehr ${num(d)}` : '')

  return (
    <div className="why">
      {tipp && (
        <p className="why-summary">
          Erwartet: <strong>{homeName} {num(lambda.home, 1)}</strong> : <strong>{num(lambda.away, 1)} {awayName}</strong> Tore.
          Tipp <strong>{tipp.result}</strong>, weil er mit {num(tipp.expectedPoints)} die meisten Punkte erwarten lässt
          ({outcomeLabel[outcome]} {pct(ex.probs[outcome])}, genau {tipp.result} {pct(pExact)}).
          {advice.alternative && (
            <> Knapp dahinter: {advice.alternative.result} mit {num(advice.alternative.expectedPoints)}.</>
          )}
        </p>
      )}

      <table className="why-table">
        <thead>
          <tr>
            <th />
            <th scope="col">{homeName}</th>
            <th scope="col">{awayName}</th>
          </tr>
        </thead>
        <tbody>
          <Row label="Spiele diese Saison" home={home.played} away={away.played} />
          <Row label="Tore/Spiel Saison" home={num(home.seasonRate)} away={num(away.seasonRate)} />
          <Row
            label="Tore/Spiel Vorsaison"
            home={num(home.presetRate)}
            away={num(away.presetRate)}
            hint="Preset: Stärke aus der Vorsaison (Aufsteiger: Vorlage aus der unteren Liga)"
          />
          <Row
            label="Anteil Vorsaison"
            home={pct(home.presetShare)}
            away={pct(away.presetShare)}
            hint={`Die Vorsaison zählt wie ${ex.priorWeight} zusätzliche Spiele: ${ex.priorWeight} / (Spiele + ${ex.priorWeight})`}
          />
          <Row label="= Langfristig" home={num(home.longTermRate)} away={num(away.longTermRate)} />
          <Row
            label={`Form (letzte ${ex.recentN})`}
            home={home.formGames ? `${num(home.formRate)} (${home.formGames})` : '–'}
            away={away.formGames ? `${num(away.formRate)} (${away.formGames})` : '–'}
          />
          <Row
            label={`= Angriff (${Math.round(ex.alpha * 100)} % Form)`}
            home={num(home.attack)}
            away={num(away.attack)}
            strong
            hint={`Angriff = ${num(1 - ex.alpha)} × langfristig + ${num(ex.alpha)} × Form`}
          />
          <Row
            label="Abwehr"
            home={num(home.defense)}
            away={num(away.defense)}
            strong
            hint="Gegentore im Verhältnis zum Ligaschnitt (inkl. Vorsaison): 1 = Durchschnitt, kleiner = besser"
          />
        </tbody>
      </table>

      <ul className="why-steps">
        <li>
          <strong>{homeName}:</strong> Angriff {num(home.attack)}{defenseTerm(away.defense)} (Gegner)
          {venue.factor !== 1 && <> × {num(venue.factor)}</>} = <strong>{num(lambda.home)}</strong> Tore
        </li>
        <li>
          <strong>{awayName}:</strong> Angriff {num(away.attack)}{defenseTerm(home.defense)} (Gegner)
          {venue.factor !== 1 && <> ÷ {num(venue.factor)}</>} = <strong>{num(lambda.away)}</strong> Tore
        </li>
        <li>{VENUE_TEXT[venue.kind](venue.factor)}</li>
        <li>
          Dixon-Coles (ρ = {num(ex.dixonColes.rho, 3)}): knappe Ergebnisse etwas häufiger, Unentschieden {pct(ex.dixonColes.tie)} statt{' '}
          {pct(ex.dixonColes.tieWithout)}
        </li>
      </ul>
    </div>
  )
}

export default MatchDetailsWhy
