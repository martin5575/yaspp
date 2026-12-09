# YASPP – Zielbild V2

Stand: 09.12.2026 · beschlossen, Abschnitt 9 (Spielverlaufsmodell) umgesetzt, siehe plan.md §17 · Grundlage: `plan.md` Abschnitte 1–10

---

## 1. Zielbild in einem Satz

**YASPP V2 sagt dir pro Spieltag in einer Minute, was du bei Kicktipp tippen sollst, wie sicher dieser Tipp ist und wie gut das Modell bisher wirklich war. Es läuft komplett im Browser, auch auf dem Handy.**

---

## 2. Ausgangslage (V1)

Was V1 heute kann:

| Bereich | Stand |
|---|---|
| Spiele & Prognose | 9 Modelle (5 torbasiert, 1 punktebasiert, 3 feste), Dixon-Coles, Heimvorteil, Preset-Prior, Tipp-Spalte mit erwarteten Punkten |
| Details | Top 3 Ergebnisse, Heatmap, Fakten, direkter Vergleich, Form |
| Tabelle | Zonen, Form, ±xP; WM: 12 Gruppen + K.-o.-Baum |
| Agenten | Punkte pro Modell, Mehrsaison-Ansicht, Bar-Chart-Race, Modellgüte (Log-Loss, Brier, Kalibrierung) |
| Simulator | Liga und Turnier, 10 000 Pfade im Web Worker |
| Daten | OpenLigaDB, kalibrierte Presets (`public/data/*-params.json`) aus Python-Skripten in `research/` |

Was V1 bremst:

- **Modelllogik an zwei Stellen.** Die Prognose (`maths/probabilities.js`) und der Simulator (`simulation/params.js`, `simulationWorker.js`) rechnen Teamstärken getrennt. Abschnitt 10 hat genau so einen Fehler behoben (α und Preset wurden im Simulator ignoriert). Das kann wieder passieren.
- **Zu viele gleichwertige Modelle.** Im Backtest liegen alle torbasierten Modelle bei Log-Loss 1,04–1,05. Neun Modelle stehen gleichberechtigt nebeneinander, obwohl `dyn` bei Kicktipp-Punkten klar vorne liegt (1,261 pro Spiel).
- **Ein Spieltag lässt sich nicht auf einen Blick tippen.** Der Tipp steht in der Spielzeile, aber es gibt keine kompakte Liste zum Übertragen nach Kicktipp und keinen Hinweis, welche Tipps knapp sind.
- **Der ganze Redux-State liegt im localStorage.** Mit 10 nachgeladenen Saisons sind das ≈ 1 MB, das Limit liegt bei ≈ 5 MB. Alte Formate (z. B. Elfmeterschießen vor Abschnitt 8) bleiben stehen, bis man sie neu lädt.
- **Technik von 2017/2018.** Create React App (eingestellt, braucht `--openssl-legacy-provider`), ~20 Babel-Proposal-Plugins, moment, ramda *und* lodash, Haupt-Bundle 657 KB. `build/` ist noch eingecheckt, obwohl GitHub Actions baut und deployt.
- **Kein Test für die UI, keine Prüfung der Modellgüte bei Änderungen.** Es gibt 8 Spec-Dateien (≈ 830 Zeilen), aber der Backtest aus Abschnitt 7 läuft nur von Hand.

---

## 3. Für wen und wofür

**Nutzer:** Kicktipp-Spieler, die Bundesliga (1. und 2.) und große Turniere tippen und dabei Statistik einer Bauchentscheidung vorziehen. Primär der Entwickler selbst und seine Tipprunde.

**Die Fragen, die V2 beantworten muss:**

1. *Was tippe ich an diesem Spieltag?* → Spieltag-Cockpit
2. *Wie sicher ist das?* → Unsicherheit pro Tipp sichtbar
3. *Kann ich dem Modell trauen?* → Modellgüte, laufend gemessen
4. *Wie geht die Saison / das Turnier aus?* → Simulator
5. *Warum sagt das Modell das?* → Erklärung: Teamstärken, Form, Heimvorteil, direkter Vergleich

---

## 4. Produkt-Zielbild

### 4.1 Spieltag-Cockpit (neu, Kern von V2)

Eine Ansicht pro Spieltag, die man vor dem Tippen öffnet:

- Alle Spiele mit **empfohlenem Tipp**, erwarteten Punkten und 1/X/2-Wahrscheinlichkeiten in einer kompakten Liste.
- **Knappe Tipps markieren:** Wenn der zweitbeste Tipp höchstens 0,01 erwartete Punkte schlechter ist, zeigt die Zeile beide Varianten. (Im Backtest trifft das etwa jeden fünften Tipp; die ursprünglich angedachten 0,05 hätten 85 % markiert.)
- **Kopieren für Kicktipp:** Tipps als Text (`2:1`, `1:1`, …) in Spielreihenfolge in die Zwischenablage.
- **Nach dem Spieltag:** erzielte Punkte des Modells vs. Durchschnitt aller Modelle, Summe der Saison.
- **Punkteschema einstellbar** (heute fest 4/3/2). Andere Tipprunden zählen anders, und der beste Tipp hängt davon ab.

### 4.2 Ein Standardmodell, die anderen als Vergleich

- **`dyn` wird das Standardmodell** (Dixon-Coles, Heimvorteil, Preset-Prior). Alle Ansichten nutzen es, solange man nichts anderes wählt.
- Die übrigen Modelle bleiben, wandern aber in **Agenten / Modellgüte** als Vergleich und Basislinie. Die Modellauswahl in der Spielansicht wird eine Einstellung, keine Hauptnavigation.
- **Ein Modellkern für alles:** Prognose, ±xP, Modellgüte, Mehrsaison-Ansicht und Simulator rufen dieselben Funktionen auf (siehe 5.2). Was in der Spielansicht gilt, gilt auch im Simulator.
- Weiterentwicklung des Modells nur, wenn der Backtest besser wird (siehe 6).

### 4.3 Simulator

- Bleibt in Funktion und Umfang wie V1 (Liga und Turnier).
- Nutzt den gemeinsamen Modellkern statt eigener Parameter-Logik.
- Ergebnis direkt aus der Tabelle erreichbar (z. B. P(Meister), P(Abstieg) als zuschaltbare Spalten), nicht nur über das Navbar-Icon.

### 4.4 Erklärbarkeit

- Pro Spiel ein Abschnitt **„Warum dieser Tipp?“**: Angriff/Abwehr beider Teams (Saison, Form, Preset-Anteil), Heimvorteil, erwartete Tore λ, Dixon-Coles-Korrektur.
- Die bestehenden Tabs (Top 3, Heatmap, Fakten, ±) bleiben, werden aber um diese Erklärung als ersten Tab ergänzt.

### 4.5 Nicht-Ziele für V2

- **Kein Backend, keine Konten.** Alles läuft statisch auf GitHub Pages.
- **Keine Automatisierung von Kicktipp** (kein Login, kein automatisches Eintragen). Kopieren reicht.
- **Keine neuen Ligen** außer bei Bedarf eines Turniers (z. B. EM 2028). 3. Liga und internationale Ligen bleiben draußen.
- **Keine Wettquoten** als Datenquelle in V2 (siehe Entscheidungen).
- **Kein Machine Learning** jenseits der Poisson-/Dixon-Coles-Familie. Der Backtest zeigt, dass der Gewinn eher in Kalibrierung und Datenpflege liegt.

---

## 5. Technik-Zielbild

### 5.1 Build und Sprache

| Heute | Ziel V2 |
|---|---|
| Create React App 5, `--openssl-legacy-provider` | **Vite** |
| JavaScript, ~20 Babel-Proposal-Plugins | **TypeScript** für Modellkern, Datenzugriff und Store; UI schrittweise |
| Jest über react-scripts | **Vitest** (gleiche API, läuft mit Vite) |
| moment, ramda, lodash | `Intl`/`date-fns`, ein Hilfspaket (lodash-es) oder eigene Helfer |
| d3 komplett | nur benötigte d3-Module (`d3-scale`, `d3-shape`, …), umgesetzt in V2.8 |
| Haupt-Bundle 657 KB | < 300 KB (unkomprimiert); Agenten und Simulator per Code-Splitting nachladen |
| `build/` eingecheckt + GitHub Actions | nur GitHub Actions, `build/` aus Git entfernen, `build.md` streichen |

### 5.2 Architektur

```
src/
  model/        ← reiner Modellkern (TypeScript, keine React-/Redux-Abhängigkeit)
    strength.ts     Teamstärken: Saison, Form (α, N), Preset-Prior, Heimvorteil
    probs.ts        Poisson + Dixon-Coles → Ergebnismatrix, 1/X/2
    tipp.ts         bester Tipp und erwartete Punkte für ein Punkteschema
    simulate.ts     Liga/Turnier, nutzt strength + probs; läuft im Worker
    quality.ts      Log-Loss, Brier, Kalibrierung, walk-forward
  data/         ← OpenLigaDB-Zugriff, Mapping, Cache (IndexedDB), Presets
  store/        ← Redux Toolkit: UI-Zustand + Auswahl; Spiele über den Cache
  features/     ← matchday (Cockpit), match, table, agents, simulator
  components/   ← gemeinsame UI-Bausteine
```

Regeln:

- **`model/` ist die einzige Stelle, an der gerechnet wird.** UI und Worker importieren von dort. Damit ist der Fehler aus Abschnitt 10 strukturell ausgeschlossen.
- **Walk-forward ist Standard:** Jede Prognose bekommt explizit „Daten bis Spieltag X“. Kein versehentlicher Blick in die Zukunft.
- **Redux Toolkit** statt handgeschriebener Reducer; Klassenkomponenten gibt es schon keine mehr, der Rest wird auf Hooks umgestellt.

### 5.3 Daten

- **IndexedDB statt localStorage** für Spiele (z. B. über `idb-keyval` oder Dexie), getrennt nach Liga und Saison. localStorage nur noch für Einstellungen.
- **Schema-Version** im Cache: Bei geändertem Mapping (wie beim Elfmeterschießen) werden betroffene Saisons automatisch neu geladen.
- **Abgeschlossene Saisons** werden nie neu abgefragt, laufende nur für offene Spieltage.
- **Presets als Teil der Pipeline:** `research/` wird zu einem dokumentierten Ablauf (`research/README.md`: welches Skript, welche Eingaben, wann neu kalibrieren – z. B. jeden Sommer vor Saisonstart).

### 5.4 Qualitätssicherung

- **Unit-Tests** für den gesamten `model/`-Kern (Ziel: hohe Abdeckung, da hier jeder Fehler die Tipps verfälscht).
- **Backtest in CI:** Ein Skript rechnet BL1+BL2 2016–2025 durch und schlägt fehl, wenn Log-Loss oder Kicktipp-Punkte von `dyn` schlechter werden als die festgehaltenen Werte.
- **Ein Smoke-Test der UI** (Playwright, seit V2.7 in CI): App lädt, Spieltag zeigt Tipps, Simulator läuft durch.
- PRs auf `master` erst nach grüner CI.

---

## 6. Messbare Ziele

| Ziel | Messung | Wert V1 | Ziel V2 |
|---|---|---|---|
| Prognosegüte | 1X2-Log-Loss `dyn`, Backtest BL1+BL2 2016–2025 | 1,044 | ≤ 1,040, nie schlechter |
| Kicktipp-Ertrag | Punkte pro Spiel `dyn`, gleicher Backtest, je Liga (seit V2.9; vorher ≥ 1,27 über beide Ligen) | BL1 1,314 / BL2 1,200 (Stand V2.8) | BL1 ≥ 1,33, BL2 ≥ 1,22 |
| Modellvergleich | Punktedifferenz auf denselben Spielen, Standardfehler über die Saisons (`npm run backtest`) | – | Verbesserung nur, wenn größer als 2 Standardfehler |
| Abstand zum Markt | Punkte nach Wettquoten minus `dyn`, Prüfsaisons (`npm run odds`) | – (Stand V2.9: +0,05) | kleiner werden |
| Kalibrierung | max. Abweichung im Kalibrierungsdiagramm (10-%-Bereiche mit ≥ 100 Spielen) | nicht gemessen | ≤ 3 Prozentpunkte |
| Tippen in einer Minute | Spieltag-Cockpit öffnen bis Tipps kopiert | nicht möglich | ≤ 3 Klicks |
| Ladezeit Handy | Haupt-Bundle | 657 KB | < 300 KB |
| Simulator | 10 000 Pfade BL1 auf dem Handy | nicht gemessen | < 5 s |
| Testabdeckung Modellkern | Vitest Coverage `src/model` | – | ≥ 90 % |

---

## 7. Etappen

| Etappe | Inhalt | Ergebnis |
|---|---|---|
| **V2.0 Fundament** | Vite + Vitest, `build/` aus Git, `model/` herauslösen (Prognose + Simulator auf einen Kern), Turnier-Konfiguration verallgemeinern, Backtest-Skript in CI | Gleiche App, aber ein Modellkern und automatische Gütekontrolle |
| **V2.1 Spieltag-Cockpit** | Cockpit-Ansicht, knappe Tipps, Kopieren, Punkteschema einstellbar, `dyn` als Standard | Kernnutzen von V2 sichtbar |
| **V2.2 Daten** | IndexedDB mit Schema-Version, Einstellungen getrennt, Nachladen optimiert | Kein Speicherlimit, keine Altformate |
| **V2.3 Erklärung & Tabelle** | „Warum dieser Tipp?“, Simulator-Spalten in der Tabelle, Code-Splitting | Bundle-Ziel erreicht |
| **V2.4 TypeScript & Aufräumen** | TS für `data/` und `store/`, Redux Toolkit, moment/ramda raus (moment schon in V2.3 fürs Bundle-Ziel), `research/README.md` | Technik auf Stand |
| **V2.5 Modellgüte** | Kalibrierung, Abdeckung und Simulator-Zeit messen und in CI prüfen; Modell per Backtest verbessern (Dämpfung der Teamstärken) | Ziele aus §6 messbar, Log-Loss-Ziel erreicht |
| **V2.6 Spielverlaufsmodell** | Torminuten in die Backtest-Daten, Modell mit 20 Abschnitten pro Spiel und Faktoren für Spielstand, Spielzeit, Serie und Saisonphase (siehe 9), Kalibrierung und Vergleich mit `dyn` | Neues Standardmodell, wenn es auf den Prüfsaisons besser ist |
| **V2.7 Stärken & Smoke-Test** | Gegnerbereinigte Teamstärken für `dyn`, Ursache der überschätzten Auswärtstore, Smoke-Test der Oberfläche in CI (5.4) | Besserer Log-Loss ohne Punktverlust, UI automatisch geprüft |
| **V2.8 Feinschliff** | Zeitgewichtung der Spiele, Vorsaison-Gewicht, Remis-Korrektur je Liga, d3 nur mit benötigten Modulen (5.1) | Kalibrierung nahe am Ziel, Bundles kleiner |

V2.0 zuerst, weil jede spätere Etappe auf dem gemeinsamen Modellkern und dem Backtest in CI aufbaut. Die Reihenfolge von V2.2–V2.4 ist flexibel.

---

## 8. Entscheidungen (08.12.2026)

1. **Wettquoten:** nicht in der App von V2. Kandidat für V3 („schlägt das Modell den Markt?“), sobald es eine Datenquelle gibt, die ohne Backend und legal abrufbar ist. Studie V2.9 (plan.md §20): Ja, der Markt schlägt das Modell, Tipps nach Quoten bringen etwa +0,05 Punkte pro Spiel. football-data.co.uk erlaubt die Nutzung aber nur Privatpersonen; die Quoten bleiben deshalb lokal und kommen nicht in die öffentliche App.
2. **TypeScript:** Pflicht für `model/` und `data/`. UI-Dateien werden umgestellt, wenn man sie ohnehin anfasst.
3. **Store:** Redux Toolkit, weil der Umbau kleiner ist. Mit IndexedDB als Datenhaltung bleibt im Store nur der UI-Zustand.
4. **Feste Modelle (2:1, 1:0, 1:1) und `p-p`:** bleiben als Basislinie in der Modellgüte, werden in der Spielansicht aber nicht mehr angeboten.
5. **Weitere Turniere:** `getTournamentConfig` wird in V2.0 verallgemeinert (Anzahl Teams, Gruppen, beste Dritte), damit ein neues Turnier wie die EM 2028 nur Konfiguration ist.

---

## 9. Spielverlaufsmodell (V2.6)

`dyn` schätzt die Tore für die ganzen 90 Minuten auf einmal. Wie ein Spiel verläuft, spielt dabei keine Rolle. Das Spielverlaufsmodell rechnet das Spiel dagegen Abschnitt für Abschnitt durch. Wie viele Tore im nächsten Abschnitt zu erwarten sind, hängt vom bisherigen Verlauf ab. Wer zurückliegt, greift an; wer führt, kontert.

### 9.1 Abschnitte

- **2 × 10 Abschnitte:** je Halbzeit 9 × 5 Minuten (1–5, 6–10, …, 41–45) und ein Abschnitt Nachspielzeit (45+x bzw. 90+x).
- Die Nachspielzeit bekommt einen eigenen Abschnitt, weil dort besonders viele Tore fallen. In BL1 2023 waren es etwa 59 Tore in 45+x und 73 in 90+x, ein normaler 5-Minuten-Abschnitt hat etwa 50. Jeder Abschnitt hat einen eigenen Zeitfaktor, deshalb spielt es keine Rolle, wie lang die Nachspielzeit im Einzelfall war.

### 9.2 Erwartete Tore pro Abschnitt

Für jedes Team und jeden Abschnitt t gilt:

```
λ_team(t) = Basis · Zeit(t) · Spielstand(d, t) · Serie · Saisonphase
```

Alle Faktoren werden kalibriert:

| Faktor | Bedeutung | fachliche Annahme |
|---|---|---|
| **Basis** | Angriff des Teams × Abwehr des Gegners, getrennt für Heim und Auswärts, Preset-Prior wie bei `dyn` | wie heute |
| **Zeit(t)** | ein Faktor je Abschnitt (20 Werte) | gegen Ende mehr Tore, besonders in der Nachspielzeit |
| **Spielstand(d, t)** | Tordifferenz d aus Sicht des Teams (≤ −3 … ≥ +3) | bei −1 wird am meisten in den Ausgleich investiert; der Gegner trifft dann leichter per Konter. Bei ±3 ist das Spiel entschieden, beide Effekte werden schwächer. Spät im Spiel sind sie stärker als früh. |
| **Serie** | Torausbeute der letzten 5–10 Spiele (Fenster und Gewicht kalibrierbar) | Teams in Serie treffen mehr oder weniger als ihr Saisonschnitt |
| **Saisonphase** | Spieltag und Abstand zu einem Platz, um den es geht (Meister, Europapokal, Relegation, Abstieg) | zu Saisonbeginn wenig Risiko; gegen Ende, wenn ein Sieg statt eines Unentschiedens einen Platz bringt, mehr Offensive |

### 9.3 Rechnung

- **Exakt statt Zufall:** Für jeden Abschnitt wird die Wahrscheinlichkeit aller Spielstände (bis 10:10) fortgeschrieben, 20 Schritte. Das dauert Millisekunden pro Spiel und braucht keine Zufallszahlen.
- **Ergebnis:** eine vollständige Ergebnismatrix. Tipp, erwartete Punkte, 1/X/2, Warum-Tab und Simulator arbeiten damit wie heute.
- Die **Dixon-Coles-Korrektur entfällt**: Den Effekt, dass knappe Ergebnisse und Unentschieden häufiger sind, erzeugt das Modell über den Spielstand selbst.
- Das Modell bleibt in der Poisson-Familie (stückweise Poisson-Prozess) und verletzt damit nicht das Nicht-Ziel „kein Machine Learning“ (4.5).

### 9.4 Daten

- OpenLigaDB liefert zu jedem Tor die Minute und den Spielstand danach, dazu bei jedem Spiel den Halbzeitstand. `scripts/fetch-backtest-data.mjs` speichert künftig auch die Tore.
- **Nachspielzeit uneinheitlich erfasst:** Ein Tor in 45+2 steht mal als 45, mal als 47 in den Daten, teils mit `isOvertime`. Die Halbzeit entscheidet der Halbzeitstand: Die ersten n Tore gehören zur 1. Halbzeit. Dann gilt:
  - 1. Halbzeit: Minute ≥ 45 oder `isOvertime` → Abschnitt 45+x.
  - 2. Halbzeit: Minute ≥ 90 oder `isOvertime` → Abschnitt 90+x.
- **Lücken:** Tore ohne Minute (BL1 2023: 18 von 985) und Spiele, deren Torzahl nicht zum Endstand passt (6 von 306), werden beim Kalibrieren weggelassen. Im Backtest zählen sie mit ihrem Endergebnis.
- Die App braucht keine neuen Daten: Die Faktoren werden offline kalibriert und wie die Presets als Datei ausgeliefert.

### 9.5 Kalibrierung und Abnahme

- **Schätzung** per Maximum-Likelihood aus den Torzeitpunkten der Trainingssaisons 2016–2020. Skript in `research/`, Ergebnis als Parameterdatei.
- **Abnahme im Backtest** auf den Prüfsaisons 2021–2025 gegen `dyn` (mit Dämpfung 0,9). Gemessen werden Log-Loss, Kicktipp-Punkte und Kalibrierung.
- Das Modell wird **Standardmodell**, wenn Log-Loss und Kalibrierung besser sind und die Punkte nicht schlechter. Sonst bleibt es als Vergleichsmodell unter Agenten.
- **Jeder Faktor einzeln:** Zeit, Spielstand, Serie und Saisonphase werden nacheinander zugeschaltet. Bleibt nur, was im Backtest hilft.

### 9.6 Erwartungen und offene Punkte

- Der Spielstand-Effekt ist in der Literatur gut belegt. Er dürfte vor allem die Verteilung der knappen Ergebnisse verbessern und damit die exakten Tipps, also das offene Punkteziel.
- Die Saisonphase ist schwerer zu messen: Pro Saison gibt es nur wenige Spiele, in denen es am Ende wirklich um etwas geht. Ihren Effekt erwarten wir klein. Für die Prognose muss die Tabellenlage vor dem Spieltag bekannt sein, Walk-forward ist dabei Pflicht.
- Platzverweise und Elfmeter bleiben draußen. Sie stehen nicht verlässlich in den Daten.
- **Später möglich:** eine Live-Prognose während des Spiels („2:1 in der 70. Minute, wie geht es aus?“). Das Modell kann das von Haus aus, die App müsste dazu den Spielstand während des Spiels laden.

