# YASPP Feature Plan

## Status legend
- ✅ Done  
- 🔄 In progress  
- ⬜ Pending

---

## 1. Team Form Chart (Letzte 5 Spiele) ✅

Replaced D3 SVG chart with a pure HTML/CSS flexbox layout.

**Problem fixed:** Fixed-width SVG (350 px) overflowed inside the ~160 px half-column on iPhone. Text was drawn outside the SVG viewport (form summary at y = −10, opponent labels at y = 100 = edge).

**Files:**
- `src/parts/TeamFormChart.jsx` — removed D3 entirely; renders 5 flex columns (venue · circle · score · opponent)
- `src/parts/TeamFormChart.css` — responsive flex layout, shrinks on ≤ 400 px

---

## 2. Navigation — remove stale leagues ✅

**Problem:** 3.Bundesliga and WM18 persisted in the menu after being commented out of `leagues.js`, because the full Redux model (including `leagues`) is saved to `localStorage` and `fetchInitial` only loaded fresh leagues when the store was empty.

**Fix:** `src/actions/ActionBuilder.js` — always call `fetchLeagues()` on init (unconditional), so `localStorage`-cached leagues are overwritten on every page load.

---

## 3. Season Simulator — League mode ✅

A new **Saison-Simulation** panel (chart-bar icon, top-right navbar).

### Model
- **Attack / Defense** ratings per team, normalised to league average: `attack = goals_scored / avg`, `defense = goals_conceded / avg`
- **Moving average** for params: `α × recent_N_games + (1−α) × long-term` (α and N configurable)
- **Poisson model**: `λ_home = attack_home × defense_away × homeAdvantage × leagueAvg`
- **Streak dynamics**: after every simulated match within a path, each team's attack and defense are updated via EMA at rate γ — hot/cold streaks propagate forward through the rest of the season
- **10 000 paths** default, runs in a Web Worker (no UI freeze)
- Progress bar updates every 200 paths

### Results
- Final standings table sorted by average predicted points
- Columns: Ø Punkte · Range · P(1st) · P(Top4) · P(Relegation)
- Color-coded cells (green = good, red = danger)

### UX
- Parameter inputs collapse automatically when results appear; clickable "Parameter ▸" header to re-expand
- Header shows active league + year (e.g. "— BL1 2025")
- Results auto-reset when league/year selection changes

### Files
- `src/simulation/params.js` — `computeTeamParams`, `getRemainingMatches`, `getCurrentPoints`, `getSeasonTeamIds`, `isTournamentLeague`, `detectHostNations`
- `src/simulation/simulationWorker.js` — Web Worker, Poisson RNG, EMA param update
- `src/parts/SimulationView.jsx`
- `src/parts/SimulationView.css`
- `src/components/MainNavbar.jsx` — adds SimulationView trigger
- `src/Root.jsx` — registers `faChartBar` icon

---

## 4. Season Simulator — Home/Away for WC vs League ✅

**Problem:** In a league, the listed home team genuinely plays at home. In a World Cup, all matches are on neutral ground — except the 3 host nations (USA, Canada, Mexico for WM26).

**Model:**
- **League**: `adv = homeAdvantage` for home team, `1/homeAdvantage` for away
- **Tournament**: `adv = hostAdvantage` if host nation is in home slot; `1/hostAdvantage` if in away slot; `1.0` for all other matches
- Auto-detect host nations by team name patterns (`detectHostNations` in `params.js`)
- UI switches between "Heimvorteil" (league) and "Gastgebervorteil + Gastgeber-list" (tournament)

**Detected host nations for WM26:** USA, Kanada, Mexiko (matched against `team.name`/`team.shortName`)

---

## 5. Season Simulator — WC Tournament mode ✅

### Why different from league
The WM26 OpenLigaDB data contains all 8 rounds (3 group + R32 + R16 + QF + SF + Final). Simulating knockouts with a points model is wrong: draws must resolve via extra time / penalties, and bracket matchups depend on simulated group results (R32 fixtures are not yet seeded in the API).

### Tournament format (WM26)
- 12 groups × 4 teams = 48 teams
- Group stage: 3 rounds, standard points (W=3, D=1, L=0)
- Advance: top 2 per group (24) + best 8 thirds = **32 teams** to R32
- Knockout: R32 → R16 → QF → SF → Final (5 rounds)

### Algorithm per simulation path
1. **Group stage**: Poisson match simulation → group standings (pts → GD → GF → random tiebreak)
2. **Best-8 thirds**: sort all 12 third-place teams by pts/GD/GF, keep top 8
3. **Seeding 32 teams**: group winners ranked by performance (seeds 1–12), then runners-up (13–24), then best thirds (25–32)
4. **Bracket**: `team[i] vs team[31−i]` standard protection bracket — top seed plays bottom seed, 1 & 2 can only meet in the Final
5. **Knockout match**: 90 min Poisson (neutral, `adv = 1.0`); draw → extra time (`λ/3` for 30 min); still draw → 50/50 penalties
6. **Param EMA**: applied after every match (group + knockout) within the path

### Results display
- **Group stage**: one card per group (A–L), teams sorted by avg position, columns: P(1st) · P(2nd) · P(3rd adv.) · P(exit)
- **Knockout table**: all teams sorted by P(champion), columns: Group exit · R32 · R16 · QF · SF · Final · Win
- **Additional probs** (per user request): P(top 8) and P(top 16) derived from knockout round counts

### Files to create/update
- `src/simulation/tournament.js` ✅ — `deriveGroups` (Union-Find), `getTournamentConfig`
- `src/simulation/simulationWorker.js` ✅ — `runTournamentSimulation`, `runLeagueSimulation`
- `src/parts/SimulationView.jsx` ✅ — tournament data prep, tournament results UI
- `src/parts/SimulationView.css` ✅ — group cards, knockout table styles

---

## 6. Long-term params from historical JSON ✅

`wc26-matches.json` contains historical friendly/qualifier results per national team (attack, defense, form). Integrate as the long-term baseline for WM26 team params, blended with any in-tournament results via the existing `α` moving average.

**Planned approach:**
- Load `public/data/wc26-params.json` (pre-processed from `wc26-matches.json`) on SimulationView open when league = wm26
- Use as `longTermParams` fallback in `computeTeamParams` instead of defaulting to 1.0/1.0

---

## Key architectural decisions

| Decision | Rationale |
|---|---|
| Web Worker for simulation | Keeps UI responsive during 10k-path run |
| EMA param update per simulated match | Generates realistic up/down streaks within each path |
| `teamIds` from season matches, not Redux teams | Avoids including teams from other loaded leagues |
| Always call `fetchLeagues()` on init | Prevents localStorage-cached league list from surviving config changes |
| Poisson RNG (Knuth algorithm) | Simple, correct for λ < 30 (all realistic goal expectations) |
| Union-Find for group derivation | No hardcoded group assignments; works for any tournament structure |
| Protection bracket seeding | Seeds 1 and 2 can only meet in the Final; realistic title favorite simulation |

---

## 7. Prognose-Modelle: Heimvorteil, Dixon-Coles, Preset-Prior ✅

- **Heimvorteil im `dyn`-Modell**: λ_heim × HA, λ_auswärts ÷ HA. HA kommt aus dem Preset (`homeAdvantage`), sonst wird er aus der laufenden Saison geschätzt und zum Default 1.1 hin geschrumpft. Bei Turnieren gilt neutraler Platz, außer für Gastgeber (`hosts`, `hostAdvantage` in `wc26-params.json`).
- **Dixon-Coles**: `calcResultProbs` korrigiert 0:0 / 1:0 / 0:1 / 1:1 mit ρ = −0.105 (MLE über 6 732 BL1+BL2-Spiele 2015–2025, `research/calibrate-rho.py`). Unentschieden im Modell: 22,3 % → 24,5 % (beobachtet 25,9 %).
- **Preset-Prior für alle torbasierten Modelle**: Das Vorjahres-Preset geht mit k = 10 Pseudo-Spielen in die Saisonwerte ein (`applyPrior`), Gewicht k / (n + k). Feste Modelle (2:1, p-p, …) bleiben unverändert. Presets gelten nur für ihre eigene Liga und Saison (`presetFitsSeason`), auch in der Mehrsaison-Agentenansicht.
- **BL2-Presets**: `research/bl1/calibrate.py <ziel> <quelle> bl2` → `bl2-2025/2026-params.json`. Absteiger aus der BL1 bekommen das Mittel der BL2-Aufsteiger (`source: promoted_avg`).
- **Backtest** (BL1+BL2, 2016–2025, 6 120 Spiele, 1X2-Log-Loss / Kicktipp-Punkte pro Spiel):

| Modell | alt | neu |
|---|---|---|
| dyn | 1.133 / 1.185 | 1.044 / 1.261 |
| t-t | 1.174 / 1.147 | 1.046 / 1.215 |
| t-t* | 1.225 / 1.164 | 1.050 / 1.225 |
| h-a | 1.269 / 1.150 | 1.039 / 1.225 |
| h-a* | 1.358 / 1.146 | 1.047 / 1.233 |

---

## 8. Tipp-Spalte und WM-Tabelle ✅

- **Tipp in der Spielzeile**: Neue Spalte „Tipp“ mit dem empfohlenen Kicktipp-Tipp (höchste erwartete Punkte, bei festen Modellen deren Ergebnis). Tooltip zeigt die erwarteten Punkte. Nach Spielende eingefärbt: 4 P dunkelgrün, 3 P grün, 2 P hellgrün, 0 P durchgestrichen. Auf Handys ≤ 400 px entfällt dafür die Halbzeit-Spalte. Logik: `getRecommendedTipp`, `getEarnedPoints` in `src/kicktipp/index.js`.
- **WM-Tabelle** (`src/parts/TournamentTable.jsx`, `src/stats/tournamentTable.js`): Statt einer Tabelle mit 48 Teams gibt es 12 Gruppentabellen (Stand vor dem gewählten Spieltag; Markierung für die ersten zwei und die 8 besten Dritten) und den K.-o.-Baum. Der Baum wird vom Finale rückwärts über die Sieger geordnet, sodass Spiel 2i und 2i+1 jeweils Spiel i der nächsten Runde speisen; das Spiel um Platz 3 steht separat. Umschalter „Gruppen | K.-o.-Runde“, Standard je nach Spieltag.
  - OpenLigaDB liefert keine Gruppenbuchstaben → Gruppen sind nach ihrem ersten Anstoß nummeriert (Gruppe 1 … 12).
  - Reihenfolge nur nach Punkten, Tordifferenz, Toren (FIFA zieht zusätzlich direkten Vergleich und Fair Play heran).
- **Elfmeterschießen**: OpenLigaDB speichert das Ergebnis des Elfmeterschießens als „Endergebnis“ (z. B. 4:5 statt 1:1). `mapMatch` nimmt jetzt das Ergebnis nach Verlängerung als Endstand und legt das Elfmeterschießen in `penaltyHome/penaltyAway` ab (`afterExtraTime` für n.V.). Bereits im localStorage gespeicherte Spiele behalten das alte Format, bis sie neu geladen werden.

---

## 9. Direkter Vergleich und aussagekräftigere Tabelle ✅

- **Direkter Vergleich** im Tab „Fakten“ (`stats/headToHead.js`): alle Duelle der beiden Teams in den geladenen Saisons (ligaübergreifend, nur vor dem aktuellen Spiel). Darstellung: S/U/N-Bilanz mit Balken, Torverhältnis, die letzten 6 Duelle. Button „Ältere Saisons laden“ holt die letzten 5 Saisons von BL1 und BL2 nach (gleicher Weg wie die Mehrsaison-Agentenansicht, Auswahl bleibt unverändert). Bei Turnieren ausgeblendet.
  - Die nachgeladenen Saisons landen wie alle Spiele im localStorage (≈ 1 MB für 10 Saisons).
- **Tabelle** (`parts/Table.jsx`, `stats/tableInsights.js`):
  - **Zonen** pro Liga in `services/leagues.js` (BL1: CL 1–4, EL 5, ECL 6, Relegation 16, Abstieg 17–18; BL2: Aufstieg 1–2, Relegation 3 und 16, Abstieg 17–18) als Farbbalken plus Legende. Übliche Verteilung; die tatsächliche Zahl der Europapokalplätze kann abweichen.
  - **Form**: letzte 5 Ergebnisse als Punkte (grün/grau/rot).
  - **±xP**: Punkte minus erwartete Punkte laut gewähltem Modell. xP pro Spiel = 3·P(Sieg) + P(Remis), berechnet nur mit den Daten vor dem jeweiligen Spieltag. Positiv = mehr geholt, als die Prognosen erwarten ließen. Im Durchschnitts-Modus pro Spiel.
  - Mittlere Bildschirme (768–1199 px) blenden Form und ±xP aus, Handys ≤ 480 px dafür Tore/Gegentore.

---

## 10. Modellgüte und Simulator-Abschluss ✅

- **Modellgüte** (Agenten → „Modellgüte“, `stats/modelQuality.js`, `parts/Agents/QualityView.jsx`): pro Modell Log-Loss, Brier-Score, Trefferquote (wahrscheinlichstes Ergebnis eingetreten) und Kicktipp-Punkte über die gewählte Saison, walk-forward (jeder Spieltag nur mit den Daten davor). Referenzzeile *Basisrate* = bisherige 1/X/2-Verteilung ohne Teamwissen. Kalibrierungsdiagramm (vorhergesagt vs. eingetreten in 10-%-Bereichen) für das per Klick gewählte Modell.
- **Simulator-Parameter**: `computeTeamParams` hat α und das Preset bisher ignoriert, und wegen String- vs. Zahl-IDs wurde kein Spiel gefunden → alle Teams liefen mit 1,0/1,0, außer man drückte den Preset-Knopf. Jetzt: `param = α · letzte N Spiele + (1 − α) · Langzeitwert`, Langzeitwert = Saisonschnitt ergänzt um das Preset (10 Pseudo-Spiele); Teams ohne Spiel starten mit dem Preset. Gilt für Liga (Vorsaison-Preset) und WM (historische Länderspieldaten, Abschnitt 6).
- **Turniermodus, echte K.-o.-Runden**: Sobald die Paarungen einer K.-o.-Runde feststehen, übernimmt die Simulation sie in Turnierbaum-Reihenfolge samt bereits gespielter Ergebnisse; nur offene Spiele werden simuliert, spätere Runden aus den Nachbarn gepaart. Vorher wie bisher die Setzliste (1 vs. 32 …). Für das abgeschlossene WM26-Turnier ergibt sich Spanien 100 % Weltmeister.
- **Gruppen** im Simulator wie in der WM-Tabelle nach erstem Anstoß nummeriert (`orderGroupsByKickoff`), Teams pro Gruppe nach erwarteter Platzierung sortiert.

---

## 11. V2.0 Fundament ✅

- **Vite + Vitest** statt Create React App. `index.html` liegt im Projektwurzelverzeichnis, Ausgabe weiter nach `build/` (relativer `base`). `build/` ist nicht mehr eingecheckt; GitHub Actions baut und deployt.
- **Modellkern `src/model/`** (TypeScript, strict): `probs` (Poisson + Dixon-Coles, Ziehen von Ergebnissen), `models` (Modelldefinitionen), `seasonStats`, `strength` (Preset, Prior, Heimvorteil, dyn-Rating), `predict` (`calcStats`), `tipp` (Kicktipp), `quality` (Modellgüte), `tournament` (Turnierformate), `simulate` (Liga/Turnier). UI, Worker und Skripte importieren nur von dort; Formatierung liegt in `utils/format.js`.
- **Simulator = Prognosemodell**: `simulationStrengths` liefert für jedes Spiel genau die erwarteten Tore von `dyn` (Test in `strength.spec.js`). Standardwerte α = 0,35, N = 6, Heimvorteil aus Preset bzw. Saison statt fest 1,15. Ergebnisse werden mit Dixon-Coles gezogen (Rejection Sampling). Gastgebervorteil gilt jetzt auch in K.-o.-Spielen, wie in der Prognose.
- **Fehler behoben**: In der Liga-Simulation wurden ab dem zweiten Pfad die Punkte den falschen Teams zugeordnet (Puffer wurde in-place sortiert und per Index befüllt). Platzierungs-Wahrscheinlichkeiten aus V1 waren dadurch verwaschen. Gleichstand nach Punkten wird jetzt zufällig aufgelöst.
- **Turnierformate als Konfiguration**: `TOURNAMENTS` / `FORMATS` in `model/tournament.ts` (WM 48 Teams, WM 32 Teams, EM 24 Teams); K.-o.-Runden werden aus der Teilnehmerzahl abgeleitet, die Simulator-Tabellen daraus erzeugt. Gastgeber-Namen stehen in der Konfiguration.
- **Backtest in CI**: `scripts/backtest.ts` (Daten: `research/data/matches-bl.json`, Presets wie `calibrate.py` aus der Vorsaison) reproduziert Abschnitt 7 exakt (dyn 1,0442 / 1,261). `.github/workflows/ci.yml` prüft Typen, Tests, Backtest (Toleranz 0,0005 Log-Loss / 0,002 Punkte) und Build.

## 12. V2.1 Spieltag-Cockpit ✅

- **Cockpit-Leiste** über der Spieleliste (`parts/MatchdayCockpit.jsx`): „Tipps kopieren“ legt alle Tipps des Spieltags in Anstoßreihenfolge als Text in die Zwischenablage (`Heim – Gast  2:1`, eine Zeile pro Spiel). Tippen = App öffnen, ein Klick.
- **Punkte nach dem Spieltag**: Punkte des gewählten Modells am Spieltag und in der Saison bis dahin, jeweils mit dem Durchschnitt aller Modelle (Platz unter den Modellen im Tooltip). Walk-forward wie in der Spieleliste (`model/matchday.ts`, `computeAgentPoints`); die Agenten-Ansicht nutzt dieselbe Funktion.
- **Knappe Tipps**: Liegt der zweitbeste Tipp höchstens 0,01 erwartete Punkte zurück, steht er klein unter dem Tipp (≈ 2:1), das Cockpit zählt sie. Die Schwelle kommt aus dem Backtest: Der Abstand ist im Median 0,024; mit 0,01 ist etwa jeder fünfte Tipp knapp, 0,05 hätte 85 % markiert.
- **Punkteschema einstellbar** (Ergebnis / Tordifferenz / Tendenz): Vorgaben 4/3/2, 3/2/1, 3/1, 5/3/2 oder eigene Werte. Gilt für Tipp-Empfehlung, Färbung, Top-3, Cockpit, Agenten und Modellgüte. Der Backtest in CI bleibt bei 4/3/2.
- **dyn ist Standardmodell**: Der Knopf zum Durchschalten der Modelle ist weg; Modell und Schema stellt man im Cockpit ein (nur zielbasierte Modelle, feste Modelle bleiben Vergleich unter Agenten). Beides wird in `localStorage` (`yaspp_tipp_settings`) gespeichert.

## 13. V2.2 Daten ✅

- **IndexedDB statt localStorage** für Spieldaten (`src/data/`, TypeScript): je Liga-Saison ein Eintrag (`bl1-2026`) mit Spielen, Spieltagen, Teams und Zeitpunkt des letzten vollständigen Abrufs. Kein 5-MB-Limit mehr; gespeichert werden nur Saisons, deren Signatur (Ergebnisse, Updates, Spieltage, Teams) sich geändert hat.
- **Schema-Version** (`SCHEMA_VERSION` in `data/schema.ts`): Einträge mit anderer Version oder kaputter Form werden beim Start verworfen und die Saison neu geladen. Der alte Stand aus `localStorage` (`yaspp_state`) wird einmalig übernommen und dann gelöscht.
- **Einstellungen getrennt** (`data/settings.ts`): ein versionierter Eintrag `yaspp_settings` mit Modell, Punkteschema, dyn-Parametern und Prozentanzeige; jedes Feld wird einzeln geprüft. Die V2.1-Schlüssel werden übernommen.
- **Nachladen optimiert** (`data/refresh.ts`): Die laufende Saison wird nur noch alle 12 h komplett geladen; dazwischen nur Spieltage mit angepfiffenen Spielen ohne Endergebnis (bei mehr als 3 doch die ganze Saison). Neuladen der App mit frischem Cache: nur noch `getcurrentgroup` statt der ganzen Saison.
- Ohne IndexedDB (manche private Modi) läuft die App weiter, nur ohne Cache. Die Speicher-Ansicht zeigt den belegten Platz.

## 14. V2.3 Erklärung & Tabelle ✅

- **„Warum?“** ist der erste Tab der Spieldetails (`parts/MatchDetailsWhy.jsx`, `model/explain.ts`): Tore pro Spiel in Saison und Vorsaison, Anteil der Vorsaison, Form der letzten N Spiele, daraus Angriff und Abwehr beider Teams, Heim- bzw. Gastgebervorteil, erwartete Tore λ, Dixon-Coles-Effekt aufs Unentschieden und warum der Tipp die meisten Punkte bringt. Ein Test stellt sicher, dass die Zerlegung genau die λ von `calcStats` ergibt.
- **Warum-Tab freundlicher** (nachträglich in V2.4): oben die erwarteten Tore groß, der Tipp als Badge mit erwarteten Punkten, ein Balken für Sieg/Remis/Niederlage, „Kräfte im Vergleich“ (Angriff, Abwehr, Form) mit Wörtern wie *stark*, *sicher*, *im Aufwind* gemessen am Ligaschnitt, Heimvorteil und Vorsaison-Anteil in Sätzen. Die vollständige Rechnung ist unter „Rechnung im Detail“ eingeklappt.
- **Saisonprognose in der Tabelle**: zuschaltbare Spalten „1.“, CL bzw. Aufstieg und Abstieg (aus den Tabellenzonen der Liga), simuliert im Worker mit den dyn-Standardwerten (5 000 Pfade, ≈ 1 s). Ergebnisse werden je Datenstand zwischengespeichert; der Schalter wird in den Einstellungen gespeichert.
- **Code-Splitting und Bundle**: Agenten, Simulator, Einzelspiel, Spieldetails, Turniertabelle, Speicher- und Agenten-Info-Ansicht laden erst bei Bedarf. moment.js ist durch `utils/dates.ts` (Intl) ersetzt (aus V2.4 vorgezogen, ≈ 120 KB), FontAwesome durch eine eigene `Icon`-Komponente mit denselben Icon-Daten (≈ 40 KB, die `defaultProps`-Warnung ist weg), die reactstrap-Dropdowns durch `components/Dropdown.jsx` ohne Popper (≈ 30 KB), lodash im Hauptpfad durch eigene Zeilen. **Haupt-Bundle: 287 KB (90 KB gzip), vorher 729 KB** – Ziel < 300 KB erreicht.

## 15. V2.4 TypeScript & Aufräumen ✅

- **Redux Toolkit** statt redux + redux-thunk + ramda (`src/store/`, TypeScript): `modelSlice` und `uiSlice` (`createSlice`), Thunks in `store/actions.ts`, alle Selektoren in `store/selectors.ts` (ersetzt `reducers/selectors`, `utils/filter`, `utils/storeHelpers`). `makeStore` in `store/index.ts`; die alten Reducer-Tests laufen in `store/store.spec.js` weiter.
- **Services in TypeScript** (`services/index.ts`, `mapOpenLigaDB.ts`, `leagues.ts`): Typen für die OpenLigaDB-Antworten und die Liga-Konfiguration; `tsc` prüft jetzt `src/model`, `src/data`, `src/store`, `src/services` und `src/utils`.
- **Abhängigkeiten raus**: ramda, redux, redux-thunk, axios (war ungenutzt), moment, @popperjs/core (kommt über reactstrap).
- **`research/README.md`**: was in `research/` liegt, welche Skripte die Presets erzeugen und wie man sie startet. Die WM-Skripte heißen `.cjs` (das Projekt ist ESM), der feste Ausgabepfad in `fetch-wc26-data.cjs` ist relativ zum Skript.
- Haupt-Bundle 294 KB (94 KB gzip), 106 Tests.
- **Repo aufgeräumt**: Der alte Ordner `analysis/` (Abruf- und ML-Skripte von 2024, Quelle aller 38 Dependabot-Warnungen) ist gelöscht; vorher wurden axios und lodash dort aktualisiert. Dependabot meldet 0 offene Warnungen.

## 16. V2.5 Modellgüte ✅

- **Alle Ziele aus zielbild-v2.md §6 werden gemessen**:
  - Der Backtest zeigt jetzt die Kalibrierung: die größte Abweichung über die 10-%-Bereiche mit mindestens 100 Prognosen.
  - Er trennt die Saisons in Training (2016–2020) und Prüfung (2021–2025).
  - Er schlägt fehl, wenn sich dyn bei Log-Loss, Punkten oder Kalibrierung verschlechtert.
  - `npm run test:coverage` prüft, dass die Testabdeckung von `src/model` bei mindestens 90 % liegt; erreicht sind 96 %.
  - `npm run bench` misst den Simulator: 10 000 Pfade für die Rückrunde der BL1 dauern ≈ 0,6 s am PC, geschätzt ≈ 2 s auf dem Handy.
  - Die CI führt alle drei Prüfungen aus.
- **Befund: dyn war zu selbstsicher.** Die Kalibrierung lag bei 11 Prozentpunkten: Sagte dyn 74 %, trat das Ergebnis nur in 63 % der Fälle ein. Die gemessenen Teamstärken streuen breiter als die wahren, weil einzelne Ergebnisse oft Zufall sind.
- **Dämpfung** (`shrink` in `model/strength.ts`, `dynLambda`):
  - Formel: λ = L · (Angriff / L)^s · Abwehr(Gegner)^s · Heimvorteil, mit L = Ligaschnitt.
  - Prognose, Simulator, Saisonprognose und Warum-Tab rechnen alle damit; Tests sichern ab, dass sie übereinstimmen.
  - Zusätzlich ist eine Dämpfung der Vorsaison (`presetShrink`) einstellbar. Sie bringt nichts und bleibt bei 1.
- **Parametersuche** (`npm run tune`, nur auf den Trainingssaisons):

  | s | Log-Loss | Pkt/Spiel | Kalibrierung |
  |---|---|---|---|
  | 1 (V2.4) | 1,0442 | 1,261 | 11,0 pp |
  | **0,9 (neu)** | **1,0381** | **1,261** | **7,1 pp** |
  | 0,8 | 1,0339 | 1,251 | 4,9 pp |
  | 0,7 | 1,0317 | 1,250 | 2,1 pp |

  Werte über BL1+BL2 2016–2025. Mit 0,7 sind Log-Loss und Kalibrierung am besten. Die Kicktipp-Punkte sinken dann um 0,011 ± 0,008 pro Spiel (gepaart, nicht signifikant). 0,9 ist der Kompromiss: Die Punkte bleiben gleich, und der Log-Loss erreicht das V2-Ziel ≤ 1,040.
- Andere Parameter (Gewicht der Vorsaison k, Formanteil α, Formfenster N) bringen bei gedämpften Stärken nur noch ≈ 0,001 Log-Loss und bleiben deshalb unverändert.
- **Offen:**
  - Punkte ≥ 1,27: Keine der getesteten Varianten verbessert die Punkte verlässlich.
  - Kalibrierung ≤ 3 pp: nur mit s ≈ 0,7 erreichbar.
  - Ideen für später: gegnerbereinigte Stärken und ein eigener Heimvorteil je Team. Außerdem wird die Torzahl der Gäste leicht überschätzt (λ 1,37 statt 1,34 tatsächlich).

## 17. V2.6 Spielverlaufsmodell ✅

Entwurf: zielbild-v2.md §9. Umgesetzt sind Modellkern, Daten, Kalibrierung, das Vergleichsmodell „sv“ und die Live-Prognose (Abschnitt „In der App“ unten).

- **Daten**: `research/data/goals-bl.json` mit Halbzeitstand und Torminuten aller Backtest-Spiele 2015–2025.
  - BL1 ist fast vollständig: pro Saison haben 0–14 Spiele Lücken.
  - In BL2 fehlen in einigen Saisons viele Minuten, 2015 zum Beispiel bei 168 von 306 Spielen.
  - Geschätzt wird nur auf vollständigen Spielen: 2 750 von 3 060 in 2016–2020.
- **Modellkern** `src/model/flow.ts`:
  - `goalSlices` ordnet die Tore den 20 Abschnitten zu. Die Halbzeit entscheidet der Halbzeitstand, Nachspielzeit ist Minute ≥ 45/90 oder `isOvertime`.
  - `flowResultProbs` rechnet die Ergebnisverteilung exakt über alle Spielstände, auch ab einem Live-Spielstand.
  - Dazu `stakesOf` (Saisonphase) und `getTopTippsFromMatrix` (Tipp aus beliebiger Matrix).
- **Kalibrierung** (`npm run flow`, Maximum-Likelihood): μ = Basis (dyn-λ) · Zeit · Spielstand · Saisonphase.
- **Befunde**:
  - **Nachspielzeit wird länger.** Anteil der Tore in 45+x: 2016–2022 2,4–3,1 %, 2025 5,7 %. In 90+x: 2016–2022 5,9–7,5 %, 2025 9,0 %. Ein normaler 5-Minuten-Abschnitt hat 4,7–5,2 %.
  - **Spielstand, ab der 76. Minute** (Faktor gegenüber Gleichstand):

    | Tordifferenz aus Sicht des Teams | −3 | −2 | −1 | +1 | +2 | +3 |
    |---|---|---|---|---|---|---|
    | Faktor | 0,74 | 1,18 | 1,24 | 1,14 | 1,20 | 1,14 |

    Bei −1 wird am meisten investiert, bei −3 aufgegeben, und die Führenden treffen per Konter. Bei Gleichstand fallen die wenigsten Tore. In der 1. Halbzeit sind die Effekte klein (1,03–1,14).
  - **Saisonphase**: Spät in der Saison und bis 2 Punkte vor oder hinter einer Zonengrenze trifft ein Team bei Gleichstand oder −1 um 7,5 % häufiger.
- **Backtest gegen dyn** (gleiche Basis, Dämpfung 0,9):

  | | Log-Loss Prüfung | Pkt/Sp Prüfung | Kalibrierung |
  |---|---|---|---|
  | dyn | 1,0345 | 1,287 | 8,2 pp |
  | Spielverlauf: Zeit | 1,0354 | 1,284 | 9,7 pp |
  | + Spielstand | 1,0333 | 1,284 | 7,7 pp |
  | + Saisonphase | 1,0329 | 1,282 | 7,9 pp |
  | 3 Spielphasen | 1,0328 | 1,285 | 8,1 pp |

  - Zeitfaktoren rollierend aus den drei Vorsaisons ändern kaum etwas (1,0333).
  - Bei Dämpfung 0,8 und 1 zeigt sich dasselbe Bild: 0,0006–0,002 besserer Log-Loss.
  - Die Punkte unterscheiden sich gepaart um −0,002 ± 0,007. Das ist Rauschen.
- **Bewertung**:
  - Die Effekte sind echt und folgen der fachlichen Annahme. Die Vorhersage des Endstands verbessern sie aber nur wenig: etwa 0,0015 Log-Loss und leicht mehr Unentschieden (24,6 % statt 23,9 %, tatsächlich 25,2 %).
  - Für die Prognose vor dem Spiel ersetzt das Modell im Wesentlichen die Dixon-Coles-Korrektur.
  - Seine Stärke liegt in der **Live-Prognose** während des Spiels. Dort wirken Spielstand und Nachspielzeit direkt.
- **Teams in bestimmten Situationen** (`npm run flow:teams`): Gibt es Teams, die bei Rückstand, bei Führung oder ab der 76. Minute verlässlich mehr oder weniger leisten, als das Modell erwartet?
  - **Methode:** tatsächliche gegen erwartete Tore je Team und Saison, BL1+BL2 2016–2025, 339 Team-Saisons. Die Erwartung ist bereinigt um die Gesamtleistung des Teams in der Saison, sonst sähe ein unterschätzter Meister in jeder Lage stark aus.
  - **Signifikanz:** Nur 5–10 von etwa 335 Team-Saisons weichen je Kennzahl mit |z| > 1,96 ab. Bei reinem Zufall wären es etwa 17. Keine Abweichung übersteht die Korrektur für die vielen Tests (Bonferroni).
  - **Stabilität:** Die Abweichungen wiederholen sich in der Folgesaison nicht. Die Korrelation liegt bei r = −0,01 bis 0,09, keine ist signifikant.
  - **Über alle Saisons:** Die stärksten Teams liegen bei |z| ≈ 2, zum Beispiel Mainz mit 0,80× Toren bei Rückstand oder Stuttgart mit 1,20× Toren ab der 76. Minute. Bei etwa 40 Teams und 4 Kennzahlen ist das zufällig zu erwarten.
  - **Leverkusen 2023/24:** insgesamt 1,13× Tore und nur 0,64× Gegentore, also viel stärker, als dyn erwartete. Die Situationen selbst sind unauffällig: 10 statt 7,5 Tore bei Rückstand (z 0,9), 22 statt 20,5 Tore ab der 76. Minute (z 0,3). Die späten Tore erklärt das allgemeine Modell, also viele Tore in der Schlussphase und häufige Gleichstände.
  - **Bayern:** keine Saison mit |z| ≥ 2. 2025/26 kam am nächsten: 23 statt 15,2 Tore bei Rückstand (z 2,0).
  - **Folgerung:** Die Effekte von Spielstand und Spielzeit gelten für die ganze Liga. Teamspezifische Faktoren würden nur Rauschen anpassen.
- **In der App**:
  - **Modell „sv“** (Spielverlauf): Es nutzt die Teamstärken von dyn und rechnet das Spiel über die 20 Abschnitte. Die Faktoren stammen aus BL1+BL2 2022–2025 (`src/model/flowParams.ts`, erzeugt mit `npm run flow -- --app`). Die Saisonphase bleibt in der App draußen.
  - sv ist im Cockpit wählbar und erscheint unter Agenten und in der Modellgüte. dyn bleibt Standard.
  - Wahrscheinlichkeiten, Heatmap, Top 3, +/-, Tipp und Modellgüte nehmen die Ergebnismatrix des Modells, wenn es eine liefert (`statsMatrix`, `statsOutcomes`, `getTopTippsForStats`).
  - **Backtest**: sv 1,0366 Log-Loss / 1,256 Pkt / 6,6 pp gegen dyn 1,0381 / 1,261 / 7,1 pp. Die Jahre 2022–2025 stecken in den App-Faktoren und sind daher nicht ganz unabhängig.
  - **Tab „Live“** in den Spieldetails: Spielstand (+/−) und Minute (Regler über die 20 Abschnitte) sind einstellbar. Angezeigt werden die Ausgangswahrscheinlichkeiten, die vier wahrscheinlichsten Endstände und die noch erwarteten Tore.
  - Bei laufenden Spielen ist der Tab vorbelegt und öffnet sich zuerst; der Reiter zeigt einen roten Punkt. Der Spielstand kommt aus den OpenLigaDB-Toren (`liveHome`, `liveAway`, `liveMinute`). Die Minute wird aus der Anstoßzeit geschätzt (`liveState`), die Minute des letzten Tors gilt als Untergrenze.

## 18. V2.7 Gegnerbereinigte Stärken & Smoke-Test ✅

- **Gegnerbereinigte Stärken** (`src/model/ratings.ts`):
  - Angriff und Abwehr aller Teams werden gemeinsam geschätzt (Poisson-Modell, iterative Skalierung): Ein Tor gegen eine starke Abwehr zählt mehr als gegen eine schwache.
  - Die Vorsaison geht wie bisher als `priorWeight` (10) Zusatzspiele ein; die Form der letzten 6 Spiele wird gegen die Abwehr der Gegner gerechnet und mit α beigemischt.
  - Abwehrwerte sind auf den Ligaschnitt 1 normiert (nur Angriff × Abwehr ist bestimmt; die Prognosen ändern sich dadurch nicht).
  - Einmal pro Datenstand berechnet (Cache je Spieleliste und Einstellungen), daher kein Laufzeitnachteil.
- **Neuer dyn-Standard** (`adjusted: true`, α 0,1 statt 0,35, Dämpfung 0,9). Parametersuche auf 2016–2020 (`npm run tune -- adjusted=0,1`), geprüft auf 2021–2025; gewählt wurde Dämpfung 0,9 (kaum Punktverlust):

  | BL1+BL2 2016–2025 | Log-Loss | Pkt/Spiel | Kalibrierung |
  |---|---|---|---|
  | dyn bis V2.6 | 1,0381 | 1,261 | 7,1 pp |
  | **dyn V2.7** (bereinigt, Dämpfung 0,9) | **1,0333** | 1,258 | 6,8 pp |
  | bereinigt, Dämpfung 0,8 | 1,0306 | 1,254 | 5,3 pp |
  | sv (Spielverlauf auf dyn V2.7) | 1,0322 | 1,252 | 7,7 pp |

  Der Punkteunterschied (−0,003) liegt im Rauschen (Standardfehler etwa 0,007). Mit mehr Formgewicht wird der Log-Loss wieder schlechter: Die gemeinsame Schätzung trägt den Großteil des Signals schon.
- **Simulator und „Warum?“** rechnen mit denselben Stärken (`simulationStrengths`, `explainDyn`). Die Detailrechnung zeigt Rohwerte, die Stärke der bisherigen Gegner und die bereinigten Werte; ein Hinweis sagt, ob ein Team bisher eher starke oder schwache Gegner hatte.
- **Überschätzte Auswärtstore** (λ 1,365 statt tatsächlich 1,338): Kein systematischer Fehler im Modell, sondern einzelne Saisons, in denen der Heimvorteil der Vorsaison nicht passte (z. B. BL1 2020/21 nach den Geisterspielen, Gäste-λ 1,53 statt 1,36). Ein fester Heimvorteil (1,10) oder zwei Vorsaisons verbessern den Log-Loss nur um 0,001–0,002 und kosten 0,007–0,011 Punkte; daher bleibt der Heimvorteil der Vorsaison.
- **Smoke-Test der Oberfläche** (`npm run e2e`, `e2e/smoke.e2e.ts`, in CI nach dem Build):
  - Playwright gegen den Produktions-Build; OpenLigaDB wird durch feste Testdaten ersetzt (`e2e/fixtures.ts`: 18 Teams, 11 gespielte Spieltage, Daten relativ zu heute), es geht nichts ins Netz.
  - Prüft: Spieltag mit 9 Tipps, „Warum?“, Live-Tab mit Spielstand und Minute, Saison-Simulation mit 18 Teams, keine Fehler in der Konsole.
  - Gefunden und behoben: Ein Spiel, dessen Anstoß über 150 Minuten zurückliegt und das noch nicht beendet ist (verlegt oder nicht nachgetragen), galt im Live-Tab als „läuft, 90. Minute“; jetzt Status „kein Ergebnis eingetragen“.
- **Offen** nach V2.7: d3 nur mit benötigten Modulen (Zielbild 5.1, erledigt in V2.8); Eingaben im Simulator ohne Grenzen (z. B. Heimvorteil 500 lässt die Simulation hängen, eigene Aufgabe).

## 19. V2.8 Feinschliff ✅

- **Zeitgewichtung** (`halfLife` in `src/model/ratings.ts`): Jedes Saisonspiel zählt mit 0,5^(Alter in Tagen / Halbwertszeit), gemessen am jüngsten Spiel. Damit übernimmt die Gewichtung die Rolle der Form; die extra Formgewichtung α ist jetzt 0.
- **Neue dyn-Standardwerte**: Halbwertszeit 120 Tage, α 0, Vorsaison gedämpft auf 0,8 (`presetShrink`), Dämpfung 0,9, Vorsaison-Gewicht 10. Ausgewählt als bester Log-Loss auf 2016–2020 (`npm run tune -- halfLife=0,60,120,240 presetShrink=0.8,1 alpha=0,0.1 priorWeight=5,10`):

  | BL1+BL2 2016–2025 | Log-Loss | Pkt/Spiel | Kalibrierung |
  |---|---|---|---|
  | dyn V2.7 | 1,0333 | 1,258 | 6,8 pp |
  | **dyn V2.8** | **1,0300** | 1,257 | **3,4 pp** |
  | sv auf dyn V2.8 | 1,0295 | 1,255 | 3,7 pp |

  Die Kalibrierung ist der größte Abstand einer 10-%-Klasse und schwankt stark mit kleinen Änderungen (Dämpfung der Vorsaison 0,9 statt 0,8: 8,7 pp). Das Ziel von 3 pp ist damit fast erreicht, aber nicht stabil.
- `applyPrior` dämpft die Vorsaison nur, wenn das Modell es verlangt (Standard 1); die einfachen Modelle (t-t, h-a, …) bleiben unverändert.
- **Remis-Korrektur je Liga geprüft, nicht übernommen**: Der beste Dixon-Coles-Wert ρ unterscheidet sich zwischen BL1 und BL2 kaum, und der Gewinn (unter 0,0005 Log-Loss) dreht sich zwischen Trainings- und Prüfsaisons. ρ bleibt −0,105 für alle. Der Heimvorteil ist schon je Liga (aus der Vorsaison).
- **Bundles**:
  - d3 nur mit den benötigten Modulen (`src/parts/Agents/d3.js`; d3-array, -axis, -ease, -interpolate, -scale, -scale-chromatic, -selection, -shape, -transition).
  - lodash entfernt: Es steckte vollständig (CommonJS, kein Tree-Shaking) im Agenten-Bundle. Ersatz in `src/utils/listUtils.js` (`sortByKey`, `throttleTrailing`).
  - Agenten-Bundle 154 → 114 KB, Haupt-Bundle 301 → 298 KB (war durch V2.7 knapp über das 300-KB-Ziel gerutscht).
- **Smoke-Test** prüft zusätzlich die Agenten-Ansicht mit den d3-Diagrammen „Chart Details“ und „Multi Season“.

## 20. V2.9 Ziele je Liga & Quotenstudie ✅

- **Punkteziele je Liga** (zielbild-v2.md §6): BL2 ist deutlich schwerer vorherzusagen. Das gemeinsame Ziel ≥ 1,27 hat daher vor allem den Ligamix gemessen. Neu: BL1 ≥ 1,33 und BL2 ≥ 1,22, ausgehend von dyn V2.8 mit BL1 1,314 und BL2 1,200.
- **`npm run backtest`** zeigt dyn je Liga und den direkten Vergleich sv − dyn auf denselben Spielen mit Standardfehler über die 20 Ligasaisons. Der Standardfehler dieses Paarvergleichs liegt bei etwa 0,003 Punkten, der des Punkteschnitts allein bei 0,018. Modellvergleiche laufen deshalb über die Differenz.
- **Quotenstudie** (`npm run odds:fetch`, `npm run odds`; Quoten nur lokal, siehe research/README.md):
  - 1X2-Quoten von football-data.co.uk für BL1+BL2 2016–2025. 6116 von 6120 Spielen sind über Datum und Ergebnis zugeordnet.
  - Aus den Quoten werden Wahrscheinlichkeiten (Marge herausgerechnet). Daraus werden die erwarteten Tore bestimmt, bei denen Poisson + Dixon-Coles dieselben Sieg- und Niederlagenwahrscheinlichkeiten ergibt. Der Tipp wird wie bei dyn nach den erwarteten Punkten gewählt.
  - Mischung: λ = λ_Quoten^w · λ_dyn^(1−w). Auf den Trainingssaisons ist w = 1 am besten, also nur Quoten.

  | Schlussquoten, nur Quoten (w = 1) | Log-Loss | Pkt/Spiel | Δ Pkt zu dyn |
  |---|---|---|---|
  | Training 2016–2020 | 1,0225 (dyn 1,0356) | 1,260 | +0,019 ± 0,011 |
  | Prüfung 2021–2025 | 1,0031 (dyn 1,0250) | 1,326 | +0,053 ± 0,018 |
  | BL1 2016–2025 | 0,9777 (dyn 0,9994) | **1,345** | +0,031 ± 0,017 |
  | BL2 2016–2025 | 1,0480 (dyn 1,0612) | **1,241** | +0,041 ± 0,015 |

  Frühere Quoten (Marktschnitt vor dem Schlusskurs) sind fast genauso gut: Prüfung 1,322 Punkte, BL1 1,334, BL2 1,250.
- **Ergebnis**: Der Markt schlägt dyn deutlich, im Log-Loss und um 0,02–0,05 Punkte pro Spiel. Mit Quoten wären beide neuen Ziele erreicht; mit Toren allein ist der Abstand größer als alles, was die Modellschritte V2.5–V2.8 gebracht haben. Eine Mischung aus Modell und Quoten bringt nichts über die Quoten hinaus.
- **Offen, Entscheidung**: Quoten in der App bräuchten eine Quelle, deren Bedingungen eine öffentliche App erlauben. football-data.co.uk erlaubt nur private Nutzung. Möglich wäre eine nur lokal genutzte Erweiterung, z. B. eine Quoten-Spalte nur im Dev-Server.


## 21. V3.0 TypeScript ✅

Erste Etappe von zielbild-v3.md: Die Oberfläche ist auf TypeScript umgestellt, die Grundlage für die neuen Ansichten in V3.1–V3.4.

- **Alle Dateien in `src/` sind `.ts`/`.tsx`**, auch die 17 Specs. JS/JSX-Dateien in `src/`: 62 → 0. `allowJs` ist aus.
- **`npm run typecheck`** prüft zwei Projekte:
  - `tsconfig.json`: App, Skripte und Smoke-Test, `strict`. Props sind typisiert; `any` gibt es nur an der Grenze zu Rohdaten (OpenLigaDB, Worker-Nachrichten).
  - `tsconfig.spec.json`: die Specs, ohne `noImplicitAny`/`strictNullChecks`. Test-Fixtures setzen nur die Felder, die ein Test braucht; falsche Importe und geänderte Signaturen fallen trotzdem auf.
- **Gemeinsame Typen**:
  - `src/parts/types.ts`: Props der Spielliste und der Spieldetails (`MatchListProps`, `MatchContext`, `DynSettings`).
  - Daneben `Series` (Agenten-Diagramme), `OutlookState` (Saisonprognose) und die Ergebnis-Union im Simulator (Liga/Turnier).
- **Aufgeräumt**:
  - `ListNavigator` entfernt; die Agenten-Ansicht nutzt jetzt den `YearSelector` der Navbar.
  - `teamFormSelectors.ts` entfernt (unbenutzt, für das alte OpenLigaDB-Format).
  - In `listUtils` entfallen `groupByField`, `dictionarize` und `sum`, in `format` entfällt `getProbDescription`.
  - Die Redux-`connect`-Wrapper der kleinen Buttons sind durch Hooks ersetzt.
  - In der Bar-Chart-Race ersetzen ein Set und eine WeakMap die Felder an Funktion und DOM-Knoten.
- **Durch die Typen gefunden**:
  - Die Tabelle las `shrink`/`presetShrink` aus den dyn-Einstellungen, die es dort nicht gibt (immer leer). Entfernt, das Verhalten bleibt gleich.
  - `computeTeamFacts` bekam ein überzähliges Argument.
  - `index.html` verwies auf `src/index.jsx`.
- **Unverändert**:
  - Backtest: Log-Loss 1,030, 1,257 Punkte, Kalibrierung 3,4 pp.
  - Haupt-Bundle 297 KB.
  - 149 Tests und 3 Smoke-Tests grün.

## 22. V3.1 Simulator-Kern ✅

Zweite Etappe von zielbild-v3.md. Alles, was Was-wäre-wenn (V3.2), Schlüsselspiele (V3.2) und den Saisonverlauf (V3.3) braucht, steckt jetzt im Modellkern (`src/model/simulate.ts`). Die Oberfläche bleibt bis auf die Tordifferenz unverändert.

- **Tordifferenz**:
  - Der Liga-Simulator zählt Tore je Pfad, ausgehend von der heutigen Tabelle (`getCurrentStandings`: Punkte, Tore, Gegentore).
  - Reihenfolge: Punkte → Tordifferenz → mehr Tore → Los; der direkte Vergleich entfällt (zielbild-v3.md §7).
  - Bisher entschied bei Punktgleichheit sofort das Los.
  - Saisonprognose in der Tabelle und Simulator-Ansicht nutzen die Regel.
  - Neu im Ergebnis: `avgGoalDiff`.
- **Festgesetzte Ergebnisse** (`fixedResults`, nach Spiel-ID):
  - Möglich ist ein genaues Ergebnis oder nur der Ausgang (H/D/A). Beim Ausgang zieht der Simulator ein Ergebnis aus dem Modell, das zu diesem Ausgang passt.
  - Ein festgesetztes Spiel zählt wie ein gespieltes, auch für die Formanpassung der Stärken (γ).
- **Ausgänge je Pfad** (`trackMatches`, `simulateLeagueDetailed`):
  - Für jedes aufgezeichnete Spiel und jeden Ausgang zählt der Simulator, wie oft das vorkam und wo die Teams in diesen Pfaden landeten.
  - Daraus lassen sich alle Chancen „bei Heimsieg“ und „bei Auswärtssieg“ ablesen, in einem einzigen Lauf.
  - `simulateLeague` gibt wie bisher nur die Teamergebnisse zurück.
- **Start ab Spieltag**:
  - `seasonAsOf(matches, spieltag)` stellt die Saison so her, wie sie vor dem ersten Anpfiff dieses Spieltags bekannt war. Später nachgeholte Spiele früherer Spieltage sind wieder offen.
  - `leagueOutlookInput(…, { fromMatchDay })` simuliert ab dort, mit Stärken nur aus diesen Ergebnissen.
- **Schneller**: Die Rangfolge wird direkt im Pfad bestimmt statt in einem zweiten Durchlauf. Dadurch sinkt die Laufzeit für 10 000 Pfade von 0,60 auf 0,44 s.
- **`npm run bench`** prüft zusätzlich die V3-Ziele:

  | Messung | Ergebnis | Ziel |
  |---|---|---|
  | Was-wäre-wenn, 5 000 Pfade | 0,22 s | < 1 s |
  | Schlüsselspiele, 9 Spiele aufgezeichnet | +2 % | ≤ 20 % |

  In der CI bricht die Schlüsselspiel-Messung erst bei +50 % ab, weil die Laufzeiten dort stark schwanken.
- 9 neue Tests (`simulate.spec.ts`), insgesamt 158. Backtest und Haupt-Bundle (298 KB) unverändert.

## 23. V3.2 Was-wäre-wenn & Schlüsselspiele ✅

Dritte Etappe von zielbild-v3.md: die Oberfläche für §3.1 und §3.2, nur für Ligen.

- **Was-wäre-wenn** (Simulator, Abschnitt über den Ergebnissen):
  - Spieltag wählbar (nur Spieltage mit offenen Spielen). Pro Spiel die Knöpfe 1 / X / 2 oder ein genaues Ergebnis („2:1“, Enter oder Feld verlassen). Ein zweiter Klick auf denselben Knopf gibt das Spiel wieder frei.
  - Sind schon Ergebnisse da, rechnet der Simulator nach jeder Änderung sofort neu (250 ms gebündelt). Die alten Zahlen bleiben bis dahin stehen.
  - Die Ergebnistabelle zeigt die Änderung gegenüber dem Lauf ohne festgesetzte Spiele (▲▼ in Prozentpunkten). Fehlt dieser Lauf mit denselben Einstellungen, rechnet der Worker ihn vorher mit.
  - Spalten wie die Saisonprognose der Tabelle: Meister, CL bzw. Aufstieg, Abstieg (aus den Ligazonen). Neu: Ø Tordifferenz.
  - Festgesetzte Spiele liegen im Redux-Zustand (`ui.whatIf`, je Liga und Saison), nicht in den gespeicherten Einstellungen; nach dem Neuladen sind sie weg.
  - **Spielliste**: Statt „-:-“ eine Marke („1 ×“, „0:3 ×“). Klick gibt das Spiel frei.
  - **Tabelle**: Die Saisonprognose rechnet mit den festgesetzten Spielen und zeigt „mit N festgesetzten Spielen ×“. Klick gibt alle frei.
- **Schlüsselspiele** des gewählten Spieltags, unter den Ergebnissen:
  - `src/model/keyMatches.ts`: `rankKeyMatches(tracked, goals)` aus den Ausgängen je Pfad (V3.1). Wichtigkeit = Σ über Teams und Ziele von |Chance bei Heimsieg − Chance bei Auswärtssieg|. Ausgänge mit weniger als 50 Pfaden zählen nicht (z. B. festgesetzte Spiele).
  - `keyMatchSentence`: Satz aus Sicht des am stärksten betroffenen Teams, z. B. „Entscheidet vor allem den Abstieg: Team L 8 % bei Sieg, 28 % bei Niederlage“. Unter 3 Prozentpunkten Unterschied: „Ändert an den Saisonzielen kaum etwas.“
  - Balken relativ zum wichtigsten Spiel.
- `outlookColumns` liegt jetzt in `stats/tableInsights.ts` (von Simulator und Tabelle genutzt) und liefert die Formulierung des Ziels für die Sätze.
- Tests: 4 neue in `keyMatches.spec.ts` (insgesamt 162); neuer Smoke-Test „what if“ (Festsetzen, Änderungen, Schlüsselspiele, Marke in der Spielliste freigeben; insgesamt 4).
- Backtest und Bench unverändert. Haupt-Bundle 299,3 KB (knapp unter 300 KB; vorher 297,7 KB).

## 24. V3.3 Saisonverlauf & Überraschungen ✅

Vierte Etappe von zielbild-v3.md (§3.3, §3.4). Das Saison-Panel (Knopf „Saison-Simulation“) hat jetzt drei Reiter: **Simulation**, **Verlauf** (nur Ligen) und **Überraschungen**. Verlauf und Überraschungen liegen in einem eigenen Chunk (`SeasonReview`, 10,9 KB).

- **Verlauf**:
  - Für jeden komplett gespielten Spieltag simuliert der Simulator das Saisonende neu, jeweils nur mit den Ergebnissen bis dahin (`seasonAsOf`, wie der Backtest). Mit Preset der Vorsaison gibt es zusätzlich einen Startpunkt vor dem 1. Spieltag.
  - 2 000 Pfade pro Punkt in einem eigenen Worker (`courseWorker.ts`). Jeder Punkt erscheint, sobald er fertig ist. Das Ergebnis wird je Datenstand zwischengespeichert.
  - Modellkern: `src/model/seasonCourse.ts` mit `chancesBefore`, `courseMatchDays`, `finalPositions` und `COURSE_PATHS`. Ist die Saison zu dem Zeitpunkt schon vorbei, gilt die Abschlusstabelle als sicher.
  - Diagramm: Ziel wählbar (Meister, CL bzw. Aufstieg, Abstieg). Bis zu 6 Teams mit mindestens 5 % Chance sind farbig, die übrigen grau. Die Beschriftung steht direkt am Linienende und wird auseinandergeschoben, damit nichts überlappt.
  - Bedienung: Hover/Tippen zeigt die Werte des Spieltags, ein Klick auf Linie, Beschriftung oder Chip hebt ein Team hervor. Die y-Achse reicht bis knapp über den höchsten Wert.
  - Der Stil folgt §3.6; V3.4 übernimmt ihn für die übrigen Diagramme.
- **Überraschungen** (`src/stats/surprises.ts`, Modell dyn, nur aus den Spielen davor):
  - Die zehn Ergebnisse mit der kleinsten Wahrscheinlichkeit ihres Ausgangs (Heimsieg/Remis/Auswärtssieg). Angezeigt wird außerdem die Wahrscheinlichkeit des genauen Ergebnisses.
  - Teams nach Punkten minus erwarteten Punkten (xP), als Balken nach beiden Seiten.
  - Gemeinsamer Durchlauf mit dem xP der Tabelle: `forEachRatedMatch` in `tableInsights.ts`.
- **Simulator-Backtest** (`npm run backtest:sim`, auch in `check` und CI):
  - Gerechnet wird für BL1 und BL2 2016–2025 mit dem Stand vor jedem Spieltag ab dem 17.: 1 000 Pfade, Zufallszahlen mit festem Startwert, Vorsaison als Preset.
  - Gemessen wird der Brier-Score je Team und Spieltag. Als Vergleich dient die damalige Tabelle als sichere Prognose.
  - Ergebnis:

    | | Meister | Tabelle | besser | Abstieg | Tabelle | besser |
    |---|---|---|---|---|---|---|
    | gesamt | 0,0184 | 0,0275 | 33 % | 0,0394 | 0,0645 | 39 % |
    | BL1 | 0,0068 | 0,0105 | 36 % | 0,0305 | 0,0463 | 34 % |
    | BL2 | 0,0300 | 0,0444 | 32 % | 0,0483 | 0,0827 | 42 % |

  - Die Baseline liegt in `scripts/backtest-simulator-baseline.json`. Der Lauf schlägt fehl, wenn ein Wert mehr als 2 % schlechter wird.
- **Fehler behoben: Simulator konnte hängen bleiben.**
  - Ursache: Die Formanpassung γ führt Tore zurück in λ. Über eine ganze Saison konnte sich ein Pfad hochschaukeln, bis λ = ∞ war. Dann wurde die Dixon-Coles-Gewichtung NaN, und `sampleScore` zog endlos weiter.
  - Bisher war das selten, weil meist erst ab der Saisonmitte simuliert wurde. Der Verlauf ab dem 1. Spieltag traf es regelmäßig.
  - Behoben: λ ist im Simulator auf höchstens 8 begrenzt (`MAX_LAMBDA`), und `sampleScore` akzeptiert nur endliche λ. Dazu kommen 2 Regressionstests.
  - Backtest, Simulator-Backtest und Bench sind dadurch unverändert.
- `npm run bench`: neu „Saisonverlauf: 35 Punkte à 2 000 Pfade: 3,6 s“ (Ziel < 5 s).
- Tests: 171 (+9: `seasonCourse.spec.ts` 4, `surprises.spec.ts` 3, Simulator 2). Neuer Smoke-Test „season course and surprises“, insgesamt 5. Haupt-Bundle 299,4 KB.

## 25. V3.4 Icons & Diagramme ✅

Letzte Etappe von zielbild-v3.md (§3.5, §3.6).

- **Icons: ein Satz, Lucide.**
  - `components/Icon.tsx` zeichnet Lucide-Icons aus dem Paket `lucide`. Das sind reine SVG-Daten ohne React-Laufzeit.
  - Zuerst hatte ich `lucide-react` eingebaut (siehe §7 Entscheidung 1). Dessen Laufzeit brachte das Haupt-Bundle aber auf 300,4 KB, über die Grenze. Mit `lucide` sind es 294,9 KB, also 4,5 KB weniger als mit Font Awesome.
  - Ersetzt sind die 21 Font-Awesome-Icons und die 9 Emojis, die als Icons dienten: Hinweise in „Warum?“, Liga-Rankings in „Fakten“, Preset-Knopf und Turniersieger im Simulator.
  - Icon-Namen sind jetzt sprechend und getypt (`IconName`: `ball`, `bot`, `chart`, `chevron-left`, …).
  - `@fortawesome/free-solid-svg-icons` ist entfernt.
  - Jede Schaltfläche nur mit Icon hat einen zugänglichen Namen. Neu sind die Lösch-Knöpfe im Speicher-Menü (`IconButton` verlangt jetzt `label`).
- **App-Icon und Favicon neu:**
  - Motiv: Fußball und drei Tabellenzeilen (grün/grau/rot) auf dunklem Grund. Das Favicon zeigt nur den Ball und ist auch bei 16 px erkennbar.
  - Dateien: `favicon.svg` (moderne Browser), `favicon.ico` (16/32/48), `icon-192.png`, `icon-512.png` und `apple-touch-icon.png` (ohne transparente Ecken). Die Quelle liegt in `public/app-icon.svg`. Manifest und `index.html` sind angepasst.
- **Gemeinsamer Diagrammstil** (`components/charts/LineChart.tsx`, eigener Chunk):
  - Ruhige Achsen mit wenigen Ticks, dünne Gitterlinien, Beschriftung direkt am Linienende (wird auseinandergeschoben, damit nichts überlappt), Schrift ≥ 11 px.
  - Hover oder Tippen zeigt die Werte an dieser Stelle. Ein Klick auf Linie, Beschriftung oder Chip hebt sie hervor, die übrigen treten zurück.
  - Das Hover-Verhalten hängt am ganzen Diagramm. In V3.3 lag eine unsichtbare Fläche über den Linien und schluckte deren Klicks.
  - Ein einzelner Punkt (z. B. nur eine Saison) steht in der Mitte und wird als Punkt gezeichnet.
  - Farben (`Agents/colors.ts`): dyn blau, sv rot, beide dicker; die übrigen Modelle in gedämpften Tönen. `d3-scale-chromatic` und `d3-axis` entfallen.
  - Umgestellt:
    - **Chart Details** und **Multi Season** in der Agenten-Ansicht
    - **Saisonverlauf** (V3.3)
  - **Running Points** (Balkenrennen):
    - ruhiger, ohne Schatten
    - Namen links neben den Balken, dyn/sv in ihrer Farbe
    - Hover oder Tippen auf einen Balken zeigt Punkte, Platz und Spieltag und blendet die übrigen ab
    - Nach dem ersten Lauf verdeckt der Play-Knopf das Diagramm nicht mehr („Nochmal“ in der Ecke).
- Smoke-Test „agents view“ prüft jetzt Beschriftung, Tooltip und Hervorheben beider Liniendiagramme sowie den Tooltip im Balkenrennen. Check, 171 Unit-Tests und 5 Smoke-Tests sind grün; Backtests unverändert.
