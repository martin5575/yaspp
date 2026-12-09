# research/

Offline-Skripte, mit denen die Langzeit-Stärken der Teams (Presets) und die
Modellkonstanten bestimmt werden. Die App selbst rechnet nur mit den
Ergebnissen: `public/data/*-params.json` und den Konstanten in `src/model/`.

## Presets der Bundesliga (`bl1/`)

`bl1/calibrate.py` schätzt Angriff und Abwehr jedes Teams aus der Vorsaison
(Tore pro Spiel geteilt durch Liga-Schnitt, geometrisches Mittel auf 1
normiert) und den Heimvorteil `sqrt(Heimtore / Auswärtstore)`. Aufsteiger
bekommen den Mittelwert der Absteiger der Vorsaison, Absteiger aus der Liga
darüber (nur BL2) den der Aufsteiger.

```bash
python3 research/bl1/calibrate.py 2026 2025        # BL1 2026 aus 2025
python3 research/bl1/calibrate.py 2026 2025 bl2    # BL2
```

Ergebnis: `public/data/<liga>-<jahr>-params.json`. Die Ordner `bl1/2025/` und
`bl1/2026/` enthalten nur Aufrufe mit festen Jahren.

Neue Saison: Nach dem letzten Spieltag beide Ligen für das neue Jahr
kalibrieren und das Jahr in `src/services/leagues.ts` ergänzen.

Dieselbe Methode steckt als TypeScript in `scripts/backtest-lib.ts`, damit der
Backtest Presets für jede Saison selbst bauen kann.

## Dixon-Coles ρ (`calibrate-rho.py`)

Schätzt die Korrektur für knappe Ergebnisse (0:0, 1:0, 0:1, 1:1) per Maximum
Likelihood über BL1 und BL2 2015–2025. Ergebnis −0,105, eingetragen als
`DEFAULT_RHO` in `src/model/probs.ts`.

```bash
python3 research/calibrate-rho.py 2015 2025
```

## WM 2026 (`wc26/`)

Nationalteams spielen zu selten gegeneinander, deshalb mischt
`calibrate-wc26.py` gegnerbereinigte Ergebnisse der letzten Länderspiele
(`wc26-stats.json`) mit einer Schätzung aus den FIFA-Punkten
(`wc26-teams.json`). Je weniger Spiele ein Team hat, desto mehr zählen die
FIFA-Punkte.

```bash
python3 research/wc26/calibrate-wc26.py     # → public/data/wc26-params.json
node research/wc26/analyze-wc26.cjs         # wc26-matches.json → wc26-stats.json
```

`fetch-wc26-data.cjs` ist eine Vorlage für den Abruf der Länderspiele; sie
braucht einen eigenen API-Schlüssel (api-football.com) und ist nicht aktiv.

## Daten für den Backtest (`data/`)

`data/matches-bl.json` enthält alle Spiele BL1 und BL2 2015–2025 von
OpenLigaDB in kompakter Form. Erzeugt mit `node scripts/fetch-backtest-data.mjs`;
genutzt von `npm run backtest` (auch in der CI).

## Modell ändern

Eine Änderung am Modell gilt nur als Verbesserung, wenn `npm run backtest`
besser wird (Log-Loss und Kicktipp-Punkte von `dyn`). Danach die Referenz mit
`node scripts/backtest.ts --update` neu schreiben und die Werte in `plan.md`
nachtragen.

## Spielverlaufsmodell (`flow/`, `data/goals-bl.json`)

`data/goals-bl.json` enthält zu jedem Backtest-Spiel den Halbzeitstand und die
Tore mit Minute (aus OpenLigaDB, `scripts/fetch-backtest-data.mjs`).
`src/model/flow.ts` ordnet die Tore 20 Abschnitten zu (je Halbzeit 9 × 5 Minuten
und Nachspielzeit) und rechnet die Ergebnisverteilung Abschnitt für Abschnitt.

```bash
npm run flow                 # Faktoren auf 2016–2020 schätzen, mit dyn vergleichen
npm run flow -- --write      # zusätzlich flow/flow-params.json schreiben
npm run flow -- shrink=0.8   # mit anderer Dämpfung der dyn-Basis
npm run flow:teams           # Teams in Situationen (Rückstand, Führung, ab 76.)
npm run flow:teams -- Mainz  # einzelne Teams je Saison
```

Spiele mit fehlenden Torminuten werden beim Schätzen weggelassen (BL1: wenige,
BL2 2015, 2018, 2019, 2023–2025: viele). Ergebnisse und Befunde: `plan.md` §17.

## Wettquoten (`odds/`, nur lokal)

Historische 1X2-Quoten für BL1 und BL2 von football-data.co.uk, geladen mit `npm run odds:fetch` (`scripts/fetch-odds.mjs`). Die Seite erlaubt die Nutzung nur Privatpersonen und zur Vorhersage von Ligaspielen. Der Ordner ist deshalb in `.gitignore`, die Dateien werden weder committet noch ausgeliefert. Ins Repo kommen nur das Ladeskript, die Studie (`scripts/odds-study.ts`, `npm run odds`) und die Kennzahlen in plan.md §20.

