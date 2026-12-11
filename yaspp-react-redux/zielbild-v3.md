# YASPP – Zielbild V3

Stand: 10.12.2026 · beschlossen · Grundlage: zielbild-v2.md (umgesetzt, plan.md §11–20)

---

## 1. Zielbild in einem Satz

**YASPP V3 zeigt nicht nur, wie die Saison wahrscheinlich ausgeht, sondern auch, welche Spiele sie entscheiden, was ein einzelnes Ergebnis ändert, wann sie gekippt ist und was niemand erwartet hat – in einer durchgehend getypten App mit klaren Icons und ruhigen, gut lesbaren Diagrammen.**

---

## 2. Ausgangslage (Ende V2)

- Modellkern, Backtest und Smoke-Test in der CI; dyn mit gegnerbereinigten, zeitgewichteten Stärken.
- Der Simulator rechnet Meister-, Europa- und Abstiegschancen, aber nur für den heutigen Stand und ohne Tordifferenz: Bei Punktgleichheit entscheidet das Los.
- TypeScript in `model/`, `data/`, `store/`, `services/`, `utils/`. Die Oberfläche (62 JS/JSX-Dateien, etwa 6 500 Zeilen) ist ungetypt.
- Icons: Font Awesome 5 (free-solid), gemischt mit Emojis im „Warum?“-Tab; Favicon und App-Icons sind schlicht.
- d3-Diagramme der Agenten-Ansicht (Running Points, Chart Details, Multi Season) funktionieren, wirken aber technisch: dichte Achsen, viele Linien in ähnlichen Farben, Werte nur über die Browser-Tooltips der Punkte (SVG-`title`), kein Hervorheben einzelner Linien, auf dem Handy eng.

---

## 3. Produkt-Zielbild

### 3.1 Was-wäre-wenn

- Im Simulator lassen sich offene Spiele auf ein Ergebnis festsetzen (Sieg / Remis / Niederlage oder genaues Ergebnis). Die Chancen aller Teams werden sofort neu gerechnet und **als Änderung** angezeigt (z. B. Meister 62 % → 48 %, ▼ 14).
- Festgesetzte Spiele sind in Spielliste und Tabelle erkennbar und mit einem Klick wieder frei.
- Grundlage: Der Simulator rechnet die **Tordifferenz** mit (heutige Tordifferenz + simulierte Tore) und nutzt sie bei Punktgleichheit (Regel siehe 7).
- Nur für Ligen; die WM-Gruppenphase bleibt wie in V2 (siehe 7).

### 3.2 Schlüsselspiele des Spieltags

- Pro Spieltag eine Rangliste „wichtigste Spiele“: Wie stark verschiebt der Ausgang dieses Spiels die Chancen auf Meisterschaft, Europa und Abstieg?
- Rechnung in **einem** Simulationslauf: Jeder Pfad merkt sich den Ausgang der Spiele des Spieltags; die Wichtigkeit ist der Unterschied der Chancen zwischen Heimsieg und Auswärtssieg, summiert über die betroffenen Teams und Ziele.
- Pro Spiel ein Satz wie „Entscheidet vor allem den Abstieg: Bochum 41 % bei Sieg, 19 % bei Niederlage“.

### 3.3 Chancen im Saisonverlauf

- Kurve der Meister-, Europa- und Abstiegschancen je Team über alle gespielten Spieltage.
- Jeder Punkt der Kurve nutzt nur, was an diesem Spieltag bekannt war (wie der Backtest).
- Dieselbe Rechnung über 2016–2025 als **Backtest des Simulators**: Wie gut waren die Chancen zur Saisonmitte (Brier-Score für Meister und Abstieg)?

### 3.4 Überraschungen der Saison

- Die zehn Ergebnisse, die das Modell vor dem Spiel für am unwahrscheinlichsten hielt (Wahrscheinlichkeit des genauen Ausgangs bzw. der Tendenz).
- Teams, die am weitesten über oder unter ihrer Prognose liegen: tatsächliche Punkte gegen erwartete Punkte (baut auf `computeExpectedPoints` auf).

### 3.5 Icons

- Ein einheitlicher Icon-Satz für Navigation, Aktionen und Hinweise statt Font Awesome 5 plus Emojis: **Lucide** (`lucide-react`, siehe 7).
- Jede Schaltfläche ohne Text hat ein Icon, das ohne Tooltip verständlich ist, und einen zugänglichen Namen.
- Neues App-Icon und Favicon (Ball/Tabelle, erkennbar bei 16 px), passend zum Manifest.

### 3.6 Schönere Diagramme

- Ein gemeinsamer Diagrammstil für alle d3-Ansichten: ruhige Achsen (wenige Ticks, keine Rahmen), dünne Gitterlinien, eine Farbpalette, in der dyn und sv hervorgehoben und die übrigen Modelle zurückgenommen sind.
- Hover/Tippen zeigt Werte (Tooltip mit Modell, Spieltag, Punkte); Linien beim Hover hervorheben, die übrigen abblenden.
- Beschriftung direkt an den Linienenden statt nur in der Legende; auf dem Handy lesbar (≥ 11 px, keine überlappenden Beschriftungen).
- Die neuen Diagramme aus 3.3 nutzen von Anfang an diesen Stil.

### 3.7 Nicht-Ziele für V3

- Weiterhin kein Backend, keine Konten, keine Wettquoten in der öffentlichen App.
- Keine neuen Ligen und keine neuen Prognosemodelle; das Tormodell bleibt dyn (V2.8).
- Kein Umbau auf ein anderes UI-Framework oder eine Diagramm-Bibliothek statt d3.

---

## 4. Technik-Zielbild

### 4.1 TypeScript überall

- Alle Dateien in `src/` sind `.ts`/`.tsx`; `allowJs` entfällt, `tsc` prüft die ganze App im Strict-Modus.
- Props der Komponenten getypt; `any` nur an der Grenze zu Rohdaten der API.
- Reihenfolge: zuerst die Komponenten, die V3 anfasst (Simulator, Tabelle, Agenten), dann der Rest.

### 4.2 Simulator

- Neue Fähigkeiten im Modellkern (`simulate.ts`), nicht in der Oberfläche: Tordifferenz, festgesetzte Ergebnisse, Aufzeichnung der Ausgänge ausgewählter Spiele je Pfad, Simulation ab einem früheren Spieltag.
- Rechnungen im Web Worker wie heute; neue Ansichten werden nachgeladen (Haupt-Bundle bleibt < 300 KB).

---

## 5. Messbare Ziele

| Ziel | Messung | Stand V2 | Ziel V3 |
|---|---|---|---|
| Was-wäre-wenn | Neu rechnen nach Festsetzen, 5 000 Pfade, Desktop | – | < 1 s (Kern: 0,22 s, V3.1; UI ✓ V3.2) |
| Tordifferenz | Simulierte Tordifferenz bei Punktgleichheit | Los | wie Liga-Regel (✓ V3.1) |
| Schlüsselspiele | Zusatzzeit gegenüber normaler Simulation | – | ≤ 20 % (Kern: +2 %, V3.1; UI ✓ V3.2) |
| Saisonverlauf | Kurve für eine ganze Saison, Desktop | – | < 5 s (✓ V3.3: 3,6 s) |
| Simulator-Güte | Brier-Score Meister/Abstieg ab Spieltag 17, BL1+BL2 2016–2025 | nicht gemessen | gemessen, im Backtest geprüft (✓ V3.3: Brier Meister 0,018, Abstieg 0,039; 33 % bzw. 39 % besser als die Tabelle) |
| TypeScript | JS/JSX-Dateien in `src/` | 62 | 0 (✓ V3.0) |
| Icons | Icon-Sätze bzw. Emojis als Icons | 2 | 1 (✓ V3.4: Lucide) |
| Diagramme | Diagramme mit eigenem Tooltip und Hervorheben beim Hover/Tippen | 0 von 3 | alle (✓ V3.4: 3 von 3, dazu der Saisonverlauf) |
| Haupt-Bundle | wie V2 | 298 KB | < 300 KB (V3.4: 294,9 KB) |
| Smoke-Test | deckt neue Ansichten ab | 3 Fälle | + Was-wäre-wenn, Schlüsselspiele (✓ V3.2), Verlauf (✓ V3.3) |

---

## 6. Etappen

| Etappe | Inhalt | Ergebnis |
|---|---|---|
| **V3.0 TypeScript** | Oberfläche auf TS/TSX, `allowJs` aus, `tsc` über ganz `src/` in CI | Sichere Grundlage für die neuen Ansichten |
| **V3.1 Simulator-Kern** | Tordifferenz, festgesetzte Ergebnisse, Ausgänge je Pfad, Start ab Spieltag; Tests | Alles Nötige für 3.1–3.3 im Modellkern |
| **V3.2 Was-wäre-wenn & Schlüsselspiele** ✅ | UI für 3.1 und 3.2 | Die zwei neuen Fragen im Simulator |
| **V3.3 Saisonverlauf & Überraschungen** ✅ | 3.3 inkl. Backtest des Simulators, 3.4 | Rückblick auf die Saison |
| **V3.4 Icons & Diagramme** ✅ | 3.5 und 3.6 | Einheitliches, ruhigeres Erscheinungsbild |

V3.0 zuerst, weil V3.2–V3.4 fast nur Oberfläche anfassen. V3.4 kann auch früher kommen; der Diagrammstil sollte aber spätestens vor der Verlaufskurve (V3.3) stehen.

---

## 7. Entscheidungen

1. **Icon-Satz: Lucide** (entschieden 10.12.2026). Einheitliche Strichstärke, Icons einzeln importierbar (`lucide-react`); Font Awesome 5 und die Emojis als Icons entfallen. Umgesetzt (V3.4) mit dem Paket `lucide` statt `lucide-react`: gleiche Icons als reine SVG-Daten, ohne die React-Laufzeit, die das Haupt-Bundle über 300 KB gebracht hätte.
2. **Tordifferenz-Regel** (entschieden 10.12.2026): Punkte → Tordifferenz → mehr erzielte Tore → Los. Der direkte Vergleich entfällt im Simulator, weil er selten entscheidet.
3. **Turniere** (entschieden 10.12.2026): Was-wäre-wenn und Schlüsselspiele vorerst nur für Ligen. Die WM-Gruppenphase hat eigene Regeln (beste Dritte, K.-o.-Baum) und bleibt wie in V2.
