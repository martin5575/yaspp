// The d3 functions the bar chart race uses, from the single d3 modules
// instead of the whole d3 bundle (zielbild-v2.md §5.1). Used as `import * as d3`.
// The line charts use components/charts/LineChart.
export { descending, max } from 'd3-array'
export { easeCubicInOut } from 'd3-ease'
export { interpolateNumber } from 'd3-interpolate'
export { scaleLinear } from 'd3-scale'
export { select } from 'd3-selection'
// adds selection.transition() / interrupt()
export { transition } from 'd3-transition'
