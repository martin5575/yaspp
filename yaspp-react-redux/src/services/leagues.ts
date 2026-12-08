export interface Zone {
  from: number
  to: number
  id: string
  label: string
}

export interface LeagueConfig {
  id: string
  name: string
  key?: number
  zones?: Zone[]
  years: number[]
}

// Table zones (ranks are 1-based, inclusive). Usual allocation; the exact
// number of European places can vary with cup winners and UEFA coefficients.
const zonesBl1: Zone[] = [
  { from: 1, to: 4, id: 'cl', label: 'Champions League' },
  { from: 5, to: 5, id: 'el', label: 'Europa League' },
  { from: 6, to: 6, id: 'ecl', label: 'Conference League' },
  { from: 16, to: 16, id: 'rel', label: 'Relegation' },
  { from: 17, to: 18, id: 'down', label: 'Abstieg' },
]
const zonesBl2: Zone[] = [
  { from: 1, to: 2, id: 'up', label: 'Aufstieg' },
  { from: 3, to: 3, id: 'relup', label: 'Relegation (Aufstieg)' },
  { from: 16, to: 16, id: 'rel', label: 'Relegation' },
  { from: 17, to: 18, id: 'down', label: 'Abstieg' },
]

const leagues: LeagueConfig[] = [
  {
    id: 'bl1',
    name: '1.Bundesliga',
    key: 3005,
    zones: zonesBl1,
    years: [
      2026, 2025, 2024, 2023, 2022, 2021, 2020, 2019, 2018, 2017, 2016, 2015,
    ],
  },
  {
    id: 'bl2',
    name: '2.Bundesliga',
    zones: zonesBl2,
    years: [
      2026, 2025, 2024, 2023, 2022, 2021, 2020, 2019, 2018, 2017, 2016, 2015,
    ],
  },
  // {
  //   id: 'bl3',
  //   name: '3.Bundesliga',
  //   years: [2025, 2024, 2023, 2022, 2021, 2020, 2019, 2018, 2017, 2016, 2015],
  // },
  // { id: 'fifa18', name: 'WM18', years: [2018] },
  { id: 'wm26', name: 'WM26', years: [2026] },
]

export const getZones = (leagueId: string): Zone[] => leagues.find((l) => l.id === leagueId)?.zones || []

export default leagues
