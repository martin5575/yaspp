# YASPP – Yet Another SPorts Page

Kicktipp-Prognosen für 1. und 2. Bundesliga und große Turniere. Läuft komplett im
Browser (GitHub Pages), Daten von [OpenLigaDB](https://www.openligadb.de).

Zielbild: [zielbild-v2.md](zielbild-v2.md) · Feature-Historie: [plan.md](plan.md)

## Entwicklung

```bash
npm install
npm start          # Dev-Server (Vite)
npm test           # Unit-Tests (Vitest)
npm run test:coverage  # dazu Testabdeckung src/model (mindestens 90 %)
npm run typecheck  # TypeScript-Prüfung
npm run backtest   # Backtest BL1+BL2 2016–2025, schlägt fehl, wenn dyn schlechter wird
                   # (Log-Loss, Punkte, Kalibrierung)
npm run tune       # Parametersuche für dyn auf den Trainingssaisons 2016–2020
npm run bench      # Laufzeit Simulator, 10 000 Pfade
npm run flow       # Spielverlaufsmodell: Faktoren schätzen, mit dyn vergleichen
npm run check      # Typen, Tests mit Abdeckung, Backtest, Simulator-Zeit
npm run e2e        # Smoke-Test der Oberfläche (Playwright, feste Testdaten statt OpenLigaDB)
npm run odds       # Studie: Tipps nach Wettquoten gegen dyn (Quoten nur lokal, npm run odds:fetch)
npm run build      # Produktions-Build nach build/
```

Deploy: Push auf `master` → GitHub Actions baut und veröffentlicht auf GitHub Pages.
Parallel deployt Coolify per GitHub-Webhook automatisch; gebaut wird mit dem `Dockerfile`
(Node 24, Auslieferung über nginx).

## Aufbau

- `src/model/` – Modellkern (TypeScript, ohne React/Redux): Teamstärken, Prognose,
  Kicktipp-Tipp, Modellgüte, Turnierformate, Simulation. Einzige Stelle, an der gerechnet wird.
- `src/data/` – Speicherung (TypeScript): Spieldaten je Saison in IndexedDB mit Schema-Version,
  Einstellungen in `localStorage`, Plan fürs Nachladen
- `src/store/` – Redux Toolkit (TypeScript): Slices, Thunks, Selektoren
- `src/services/` – OpenLigaDB-Abruf und Liga-Konfiguration (TypeScript)
- `src/parts/`, `src/components/` – UI (React)
- `src/stats/` – Ansichtsdaten (Tabelle, direkter Vergleich, Turniertabellen)
- `src/simulation/simulationWorker.js` – Web Worker für den Simulator
- `scripts/` – Backtest und Download der Backtest-Daten
- `research/` – Kalibrierung der Presets (`public/data/*-params.json`), siehe `research/README.md`

Nach einer abgeschlossenen Saison: `node scripts/fetch-backtest-data.mjs 2015 <jahr>`,
Backtest-Jahre in `scripts/backtest-lib.ts` anpassen, `npm run backtest -- --update`.
