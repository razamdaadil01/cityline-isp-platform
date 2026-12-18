import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend, ReferenceLine,
  ScatterChart, Scatter, ZAxis, Cell,
} from 'recharts'

const ChartBox = ({ title, children, height = 260 }) => (
  <div className="bg-white rounded-xl shadow-card border border-surface-border p-4">
    <p className="text-sm font-semibold text-gray-800 mb-3">{title}</p>
    <div style={{ height }}>{children}</div>
  </div>
)

// Capacity: stacked used / reserved / vacant / free per tower.
export function CapacityChart({ data }) {
  if (!data?.length) return null
  return (
    <ChartBox title="Ports by tower">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data}>
          <CartesianGrid strokeDasharray="3 3" vertical={false} />
          <XAxis dataKey="name" tick={{ fontSize: 11 }} />
          <YAxis tick={{ fontSize: 11 }} allowDecimals={false} />
          <Tooltip /><Legend />
          <Bar dataKey="Used" stackId="p" fill="#1e3a8a" />
          <Bar dataKey="Reserved" stackId="p" fill="#f59e0b" />
          <Bar dataKey="Vacant" stackId="p" fill="#8b5cf6" />
          <Bar dataKey="Free" stackId="p" fill="#10b981" />
        </BarChart>
      </ResponsiveContainer>
    </ChartBox>
  )
}

// PON: % per PON with an 80 % line.
export function PonChart({ data, warnPct }) {
  if (!data?.length) return null
  return (
    <ChartBox title="PON utilisation %">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data}>
          <CartesianGrid strokeDasharray="3 3" vertical={false} />
          <XAxis dataKey="name" tick={{ fontSize: 10 }} interval={0} />
          <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} unit="%" />
          <Tooltip />
          <ReferenceLine y={warnPct} stroke="#dc2626" strokeDasharray="4 4" label={{ value: `${warnPct}%`, fontSize: 11, fill: '#dc2626', position: 'right' }} />
          <Bar dataKey="Utilisation" radius={[4, 4, 0, 0]}>
            {data.map((d, i) => <Cell key={i} fill={d.Utilisation >= warnPct ? '#dc2626' : '#1e3a8a'} />)}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </ChartBox>
  )
}

// Faults by root cause.
export function CauseChart({ data }) {
  if (!data?.length) return null
  return (
    <ChartBox title="Tickets by root cause">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} layout="vertical" margin={{ left: 40 }}>
          <CartesianGrid strokeDasharray="3 3" horizontal={false} />
          <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11 }} />
          <YAxis type="category" dataKey="name" width={170} tick={{ fontSize: 10 }} />
          <Tooltip />
          <Bar dataKey="Tickets" fill="#1e3a8a" radius={[0, 4, 4, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </ChartBox>
  )
}

// Power: expected vs measured Rx.
export function PowerScatter({ data }) {
  if (!data?.length) return null
  const good = data.filter(d => !d.bad), bad = data.filter(d => d.bad)
  return (
    <ChartBox title="Expected vs measured Rx (dBm)">
      <ResponsiveContainer width="100%" height="100%">
        <ScatterChart margin={{ left: 8, right: 16 }}>
          <CartesianGrid strokeDasharray="3 3" />
          <XAxis type="number" dataKey="expected" name="Expected" unit=" dBm" domain={['dataMin - 1', 'dataMax + 1']} tick={{ fontSize: 11 }} />
          <YAxis type="number" dataKey="measured" name="Measured" unit=" dBm" domain={['dataMin - 1', 'dataMax + 1']} tick={{ fontSize: 11 }} />
          <ZAxis range={[50, 50]} />
          <Tooltip cursor={{ strokeDasharray: '3 3' }} formatter={(v, n) => [`${v} dBm`, n]} labelFormatter={() => ''} content={({ payload }) => payload?.length ? (
            <div className="bg-white border border-surface-border rounded px-2 py-1 text-xs shadow">
              <p className="font-semibold">{payload[0].payload.name}</p>
              <p>Expected {payload[0].payload.expected} · Measured {payload[0].payload.measured}</p>
            </div>
          ) : null} />
          <Legend />
          <Scatter name="Within tolerance" data={good} fill="#10b981" />
          <Scatter name="Exception" data={bad} fill="#dc2626" />
        </ScatterChart>
      </ResponsiveContainer>
    </ChartBox>
  )
}

// Penetration heat-map: towers as columns, floors as rows. red <10, amber 10–30, green >30.
export const heatColour = pct => (pct < 10 ? 'bg-red-100 text-red-800' : pct <= 30 ? 'bg-amber-100 text-amber-800' : 'bg-green-100 text-green-800')

export function PenetrationHeatmap({ heat }) {
  if (!heat?.length) return null
  return (
    <div className="space-y-4">
      {heat.map(h => (
        <div key={h.projectId} className="bg-white rounded-xl shadow-card border border-surface-border p-4 overflow-x-auto">
          <div className="flex items-center justify-between mb-3">
            <p className="text-sm font-semibold text-gray-800">{h.project} — % connected by floor</p>
            <div className="flex items-center gap-3 text-[11px] text-gray-500">
              <span className="flex items-center gap-1"><i className="w-3 h-3 rounded bg-red-100 border border-red-300" />&lt; 10%</span>
              <span className="flex items-center gap-1"><i className="w-3 h-3 rounded bg-amber-100 border border-amber-300" />10–30%</span>
              <span className="flex items-center gap-1"><i className="w-3 h-3 rounded bg-green-100 border border-green-300" />&gt; 30%</span>
            </div>
          </div>
          {!h.towers.length ? <p className="text-sm text-gray-400">No towers.</p> : (
            <table className="text-xs border-separate border-spacing-1">
              <thead>
                <tr><th className="w-14" />{h.towers.map(t => <th key={t} className="px-3 py-1 text-gray-500 font-semibold">Tower {t}</th>)}</tr>
              </thead>
              <tbody>
                {h.floors.map(f => (
                  <tr key={f}>
                    <td className="text-right pr-2 text-gray-500 font-medium">{f}</td>
                    {h.towers.map(t => {
                      const c = h.cells[`${f}|${t}`]
                      return c
                        ? <td key={t} title={`${c.connected}/${c.hp} connected`} className={`text-center rounded px-3 py-1.5 font-semibold min-w-[72px] ${heatColour(c.pct)}`}>{c.pct}%</td>
                        : <td key={t} className="text-center rounded bg-gray-50 text-gray-300 px-3 py-1.5">—</td>
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      ))}
    </div>
  )
}
