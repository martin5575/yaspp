# YASPP – Yet Another SPorts Page

Kicktipp-Prognosen für die 1. und 2. Bundesliga und große Turniere wie die WM 2026.
Die App läuft komplett im Browser, die Spieldaten kommen von [OpenLigaDB](https://www.openligadb.de).

**App:** <https://martin5575.github.io/yaspp/yaspp-react-redux/build/>

- **Spieltag-Cockpit:** Tipps für den ganzen Spieltag mit einem Klick kopieren, Punkteschema einstellbar
- **„Warum?“:** zu jedem Tipp erwartete Tore, Wahrscheinlichkeiten und Kräftevergleich
- **Tabelle mit Saisonprognose:** Chancen auf Meisterschaft, Europapokal und Abstieg aus 5 000 simulierten Saisonverläufen
- **Modellgüte:** Backtest über BL1 und BL2 von 2016 bis 2025, in der CI geprüft

## Aufbau

| Ordner | Inhalt |
|---|---|
| [`yaspp-react-redux/`](yaspp-react-redux) | die App (React, Vite, TypeScript). Entwicklung, Tests und Backtest: [README](yaspp-react-redux/README.md) |
| [`simple/`](simple) | einfache Einzelseite ohne Build |
| [`model/`](model) | frühe Modell-Experimente (TypeScript, Notebooks) |
| `index.html` | Startseite auf GitHub Pages |

Zielbild und Etappen: [zielbild-v2.md](yaspp-react-redux/zielbild-v2.md) · Feature-Historie: [plan.md](yaspp-react-redux/plan.md)

Ein Push auf `master` baut die App und veröffentlicht sie über GitHub Actions auf GitHub Pages.
