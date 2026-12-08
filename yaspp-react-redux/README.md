# YASPP – Yet Another SPorts Page

Kicktipp-Prognosen für 1. und 2. Bundesliga und große Turniere. Läuft komplett im
Browser (GitHub Pages), Daten von [OpenLigaDB](https://www.openligadb.de).

Zielbild: [zielbild-v2.md](zielbild-v2.md) · Feature-Historie: [plan.md](plan.md)

## Entwicklung

```bash
npm install
npm start          # Dev-Server (Vite)
npm test           # Unit-Tests (Vitest)
npm run typecheck  # TypeScript-Prüfung des Modellkerns
npm run backtest   # Backtest BL1+BL2 2016–2025, schlägt fehl, wenn dyn schlechter wird
npm run check      # alles drei
npm run build      # Produktions-Build nach build/
```

Deploy: Push auf `master` → GitHub Actions baut und veröffentlicht auf GitHub Pages.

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
Backtest-Jahre in `scripts/backtest.ts` anpassen, `npm run backtest -- --update`.
