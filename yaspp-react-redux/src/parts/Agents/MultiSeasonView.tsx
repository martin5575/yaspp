import LineChart, { type LineSeries } from '../../components/charts/LineChart'
import { getAgentColorScale, isEmphasized } from './colors'
import type { Series } from './AgentsView'

// Points per season of every model (last five seasons of the league)
function MultiSeasonView({ id, seasons, series }: { id: string; seasons: number[]; series: Series[] }) {
  const color = getAgentColorScale(series.map((s) => s.name))
  const lines: LineSeries[] = series.map((s) => ({
    id: s.name,
    label: s.name,
    color: color(s.name),
    strong: isEmphasized(s.name),
    values: s.values.map((v, i) => [seasons[i], v || 0] as [number, number]),
  }))

  // table of sums per strategy
  const totals = (series||[]).map(s => ({ name: s.name, total: Math.round(s.values.reduce((a, b) => a + (b || 0), 0)) }))
    .sort((a, b) => b.total - a.total)

  return (
    <div>
      <div id={id}>
        {seasons.length === 0
          ? <div className='text-muted'>Keine Saisons vorhanden.</div>
          : <LineChart series={lines} height={300} chips={false} xTicks={seasons}
              ariaLabel={`Punkte pro Saison ${seasons[0]}–${seasons[seasons.length - 1]}`}
              tipTitle={(y) => `Saison ${y}`} valueFormat={(v) => String(Math.round(v))} />}
      </div>
      <div className='table-responsive mt-3'>
        <table className='table table-sm table-striped align-middle'>
          <thead>
            <tr>
              <th style={{width:'40%'}}>Strategy</th>
              <th style={{width:'20%'}}>Total</th>
              <th style={{width:'40%'}}>Across seasons</th>
            </tr>
          </thead>
          <tbody>
            {totals.map(row => (
              <tr key={`ms-${row.name}`}>
                <td>{row.name}</td>
                <td>{row.total}</td>
                <td>
                  <div className='d-flex' style={{gap:6}}>
                    {series.find(s=>s.name===row.name)?.values.map((v,i)=> (
                      <span key={`v-${i}`} className='badge bg-light text-dark border' title={`${seasons[i]}: ${v}`}>{v}</span>
                    ))}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

export default MultiSeasonView
