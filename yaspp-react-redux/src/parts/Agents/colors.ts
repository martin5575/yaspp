import * as d3 from './d3.ts'

// Returns a stable ordinal color scale for agent names
export function getAgentColorScale(names: string[]) {
  const uniqueSorted = Array.from(new Set(names)).sort()
  const palette = [...d3.schemeTableau10, ...d3.schemeSet3]
  return d3.scaleOrdinal<string, string>().domain(uniqueSorted).range(palette)
}
