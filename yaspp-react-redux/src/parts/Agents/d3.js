// The d3 functions the agent charts use, from the single d3 modules instead
// of the whole d3 bundle (zielbild-v2.md §5.1). Used as `import * as d3`.
export { descending, max, range } from 'd3-array'
export { axisBottom, axisLeft } from 'd3-axis'
export { easeCubicInOut, easeCubicOut } from 'd3-ease'
export { interpolateNumber } from 'd3-interpolate'
export { scaleLinear, scaleOrdinal, scalePoint } from 'd3-scale'
export { schemeSet3, schemeTableau10 } from 'd3-scale-chromatic'
export { select } from 'd3-selection'
export { curveMonotoneX, line } from 'd3-shape'
// adds selection.transition() / interrupt()
export { transition } from 'd3-transition'
