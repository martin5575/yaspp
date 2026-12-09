// Prediction models ("agents"). Every model turns the data before a match
// into expected goals (see predict.ts).
import { DEFAULT_SHRINK, DEFAULT_PRESET_SHRINK, DEFAULT_ALPHA, DEFAULT_RECENT_N, DEFAULT_ADJUSTED, DEFAULT_HALF_LIFE } from './strength.ts'

export interface ModelParams {
  alpha?: number
  recentN?: number
  useDefenseFactor?: boolean
  // dyn: exponent on the team ratings relative to the league average
  // (1 = as measured, < 1 = pulled towards the average; see dynLambda)
  shrink?: number
  // dyn: exponent on the preset ratings (1 = last season as is, < 1 = regressed towards the average)
  presetShrink?: number
  // dyn: opponent-adjusted ratings fitted for all teams together (ratings.ts)
  adjusted?: boolean
  // dyn: half-life of a game's weight in days (0 = all games count the same)
  halfLife?: number
}

export interface ModelDefinition {
  key: string
  short: string
  description: string
  params?: ModelParams
  isFixed?: boolean
}

export const TotalGoalsVsTotalGoals = "tg_vs_tg"
export const TotalGoalsVsTotalGoalsWithDefenseFactor = "tgdf_vs_tgdf"
export const HomeGoalsVsAwayGoals = "hg_vs_ag"
export const HomeGoalsVsAwayGoalsWithDefenseFactor = "hgdf_vs_agdf"
export const Dynamic = "dyn"
export const Flow = "flow"
export const TwoToOne = "2_1"
export const OneToZero = "1_0"
export const OneToOne = "1_1"
export const TotalPointsVsTotalPoints = "tp_vs_tp"

export const getKeys = (): string[] => {
    return [
        TotalGoalsVsTotalGoals,
        TotalGoalsVsTotalGoalsWithDefenseFactor,
        HomeGoalsVsAwayGoals,
        HomeGoalsVsAwayGoalsWithDefenseFactor,
        Dynamic,
        Flow,
        TotalPointsVsTotalPoints,
        TwoToOne,
        OneToZero,
        OneToOne
    ]
}

const definitions: ModelDefinition[] = [
    {
        key: TotalGoalsVsTotalGoals,
        short: "t-t",
        description: "Zur Bestimmung der Torwahrscheinlichkeit der beiden Mannschaften werden jeweils alle Tore (heim & auswärts) genutzt."
    },
    {
        key: TotalGoalsVsTotalGoalsWithDefenseFactor,
        short: "t-t*",
        description: "Zur Bestimmung der Torwahrscheinlichkeit der beiden Mannschaften werden jeweils alle Tore (heim & auswärts) genutzt. Zusätzlich wird die Verteidigungsstärke der gegnerischen Mannschaft berücksichtigt."
    },
    {
        key: HomeGoalsVsAwayGoals,
        short: "h-a",
        description: "Zur Bestimmung der Torwahrscheinlichkeit der Heimmannschaft werden nur die Heimtore genutzt und für die Auswärtsmannschaft die Auswärtstore."
    },
    {
        key: HomeGoalsVsAwayGoalsWithDefenseFactor,
        short: "h-a*",
        description: "Zur Bestimmung der Torwahrscheinlichkeit der Heimmannschaft werden nur die Heimtore genutzt und für die Auswärtsmannschaft die Auswärtstore. Zusätzlich wird die Verteidigungsstärke der gegnerischen Mannschaft berücksichtigt."
    },
    {
        key: Dynamic,
        short: "dyn",
        description: "Schätzt Angriff und Abwehr aller Teams gemeinsam: Tore gegen eine starke Abwehr zählen mehr als gegen eine schwache. Die Vorsaison geht als Startwert ein; jüngere Spiele zählen mehr (Gewicht halbiert sich alle 120 Tage). Zusätzlich wird der Heimvorteil berücksichtigt (bei Turnieren nur für Gastgeber). Die Stärken werden leicht zum Ligaschnitt hin gedämpft, weil einzelne Ergebnisse oft Zufall sind; so passen die Wahrscheinlichkeiten besser zur Wirklichkeit.",
        params: {
            alpha: DEFAULT_ALPHA,
            recentN: DEFAULT_RECENT_N,
            useDefenseFactor: true,
            shrink: DEFAULT_SHRINK,
            presetShrink: DEFAULT_PRESET_SHRINK,
            adjusted: DEFAULT_ADJUSTED,
            halfLife: DEFAULT_HALF_LIFE
        }
    },
    {
        key: Flow,
        short: "sv",
        description: "Spielverlauf: Teamstärken wie dyn, aber das Spiel wird in 20 Abschnitten durchgerechnet (je Halbzeit 9 × 5 Minuten und Nachspielzeit). Wie viele Tore im nächsten Abschnitt fallen, hängt von der Spielzeit und vom Spielstand ab: Wer knapp zurückliegt, greift an und trifft öfter, der Gegner kontert. Die Faktoren stammen aus den Torminuten der Bundesliga 2022–2025.",
        params: {
            alpha: DEFAULT_ALPHA,
            recentN: DEFAULT_RECENT_N,
            useDefenseFactor: true,
            shrink: DEFAULT_SHRINK,
            presetShrink: DEFAULT_PRESET_SHRINK,
            adjusted: DEFAULT_ADJUSTED,
            halfLife: DEFAULT_HALF_LIFE
        }
    },
    {
        key: TwoToOne,
        short: "2:1",
        description: "Feste Erwartung der Tore: Heim 2, Auswärts 1",
        isFixed: true
    },
    {
        key: OneToZero,
        short: "1:0",
        description: "Feste Erwartung der Tore: Heim 1, Auswärts 0",
        isFixed: true
    },
    {
        key: OneToOne,
        short: "1:1",
        description: "Feste Erwartung der Tore: Heim 1, Auswärts 1",
        isFixed: true
    },
    {
        key: TotalPointsVsTotalPoints,
        short: "p-p",
        description: "Feste Erwartung der Tore anhand der Tabellenposition. Annahme 2:1 für den besser platzierten",
        isFixed: true
    }
]

const find = (key: string) => definitions.find(x=>x.key===key)

export const getDescription = (key: string) => {
    const item = find(key)
    return item ? item.description : ""
}

export const getShort = (key: string) => {
    const item = find(key)
    return item ? item.short : ""
}

export const getParams = (key: string) => {
    const item = find(key)
    return item ? item.params : undefined
}

export const getDefinitions = () => definitions

// Models that rate teams with the dyn ratings (preset shrink, league average)
export const usesDynRating = (key: string): boolean => key === Dynamic || key === Flow

// Standard model of all views (Zielbild V2, 4.2)
export const DEFAULT_MODEL = Dynamic

export const getId = (key: string): number => Math.max(0, definitions.findIndex((x) => x.key === key))

export const getKey = (currentId: number) => definitions[currentId].key
export const isFixedModel = (key: string): boolean => !!find(key)?.isFixed
