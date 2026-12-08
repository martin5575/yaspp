// Prediction models ("agents"). Every model turns the data before a match
// into expected goals (see predict.ts).

export interface ModelParams {
  alpha?: number
  recentN?: number
  useDefenseFactor?: boolean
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
        description: "Kombiniert den Saisondurchschnitt mit der aktuellen Form (gleitender Durchschnitt der letzten N Spiele). α gewichtet die Formstärke gegenüber dem Langzeitdurchschnitt. Zusätzlich werden die Defensivstärke des Gegners und der Heimvorteil berücksichtigt (bei Turnieren nur für Gastgeber).",
        params: {
            alpha: 0.35,
            recentN: 6,
            useDefenseFactor: true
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

// Standard model of all views (Zielbild V2, 4.2)
export const DEFAULT_MODEL = Dynamic

export const getId = (key: string): number => Math.max(0, definitions.findIndex((x) => x.key === key))

export const getKey = (currentId: number) => definitions[currentId].key
export const isFixedModel = (key: string): boolean => !!find(key)?.isFixed
