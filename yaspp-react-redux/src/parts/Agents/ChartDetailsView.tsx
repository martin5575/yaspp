import LineChart, { type LineSeries } from '../../components/charts/LineChart'
import { getAgentColorScale, isEmphasized } from './colors'
import type { Series } from './AgentsView'

const cumulative = (values: number[]) => values.reduce<number[]>((acc, v, i) => [...acc, (acc[i - 1] || 0) + (v || 0)], [])

// Points per matchday (or summed up) of the shown models
function ChartDetailsView(props: {
  id: string
  data: Series[]
  dateValues: (string | number)[]
  isCumulative: boolean
  allNames?: string[]
}) {
  const { id, data, dateValues, isCumulative, allNames } = props
  const color = getAgentColorScale(allNames || data.map((s) => s.name))
  const series: LineSeries[] = data.map((s) => ({
    id: s.name,
    label: s.name,
    color: color(s.name),
    strong: isEmphasized(s.name),
    values: (isCumulative ? cumulative(s.values) : s.values).map((v, i) => [i + 1, v || 0] as [number, number]),
  }))
  const day = (i: number) => String(dateValues[i - 1] ?? i)
  return (
    <div id={id}>
      <LineChart
        series={series}
        height={300}
        chips={false}
        ariaLabel={`Punkte ${isCumulative ? 'summiert ' : ''}pro Spieltag: ${series.map((s) => s.label).join(', ')}`}
        xFormat={(i) => day(i).replace(/\bspieltag\b\s*/i, '').trim()}
        tipTitle={day}
        valueFormat={(v) => String(Math.round(v))}
      />
    </div>
  )
}

export default ChartDetailsView
