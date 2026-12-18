import { useState, useEffect, useMemo } from 'react'
import { visibleProjects } from '../../utils/ftthAccess'
import { Link, useSearchParams } from 'react-router-dom'
import { MapContainer, TileLayer, CircleMarker, Marker, Popup, Polyline, useMap, useMapEvents } from 'react-leaflet'
import { Search, MapPinOff, Layers, AlertTriangle } from 'lucide-react'
import Badge from '../../components/ui/Badge'
import Button from '../../components/ui/Button'
import { Input, Select } from '../../components/ui/FormInputs'
import { TILE_URL, TILE_ATTRIBUTION, squareIcon, badgeIcon } from '../../components/ftth/map/leafletSetup'
import { buildMapModel, searchMap, BAND_COLOUR, BUDGET_COLOUR, MAP_CENTER } from '../../components/ftth/map/ftthMapModel'
import { subscribeFtth, getFtthProjects } from '../../data/ftthStore'
import { useMicroPermission } from '../../data/rolesStore'
import { formatDateTime } from './ftthShared'

const LAYERS = [['projects', 'Projects'], ['pops', 'POPs'], ['fats', 'FATs'], ['faults', 'Open faults'], ['ill', 'ILL paths']]
const FAT_ZOOM = 16

function Controller({ target, bounds, onZoom }) {
  const map = useMap()
  useMapEvents({ zoomend: () => onZoom(map.getZoom()) })
  useEffect(() => { onZoom(map.getZoom()) }, []) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (target && !target.notFound) map.flyTo([target.lat, target.lng], target.zoom ?? 17, { duration: 0.8 }) }, [target]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (bounds?.length) map.fitBounds(bounds, { padding: [60, 60], maxZoom: 18 }) }, [bounds]) // eslint-disable-line react-hooks/exhaustive-deps
  return null
}

const Chip = ({ label, value }) => (
  <div className="bg-white rounded-lg border border-surface-border px-3 py-1.5 flex items-baseline gap-1.5">
    <span className="text-base font-bold text-gray-900">{value}</span><span className="text-[11px] text-gray-500">{label}</span>
  </div>
)

export default function FtthMap() {
  const canView = useMicroPermission('FTTH', 'viewProjects')
  const [params] = useSearchParams()
  const [, tick] = useState(0)
  useEffect(() => subscribeFtth(() => tick(n => n + 1)), [])

  const [projectId, setProjectId] = useState(params.get('project') ?? '')
  const [stage, setStage] = useState('')
  const [band, setBand] = useState('')
  const [onlyFaults, setOnlyFaults] = useState(false)
  const [layers, setLayers] = useState({ projects: true, pops: true, fats: true, faults: true, ill: true })
  const [zoom, setZoom] = useState(12)
  const [q, setQ] = useState('')
  const [target, setTarget] = useState(null)
  const [searchMsg, setSearchMsg] = useState('')

  const model = buildMapModel({ stage, band, onlyFaults, projectId })
  const projects = visibleProjects(getFtthProjects())

  // fit to everything that has a point whenever the scope changes
  const bounds = useMemo(() => {
    const pts = [...model.projects.map(p => [p.lat, p.lng]), ...model.pops.map(p => [p.lat, p.lng]), ...(projectId ? model.fats.map(f => [f.lat, f.lng]) : [])]
    return pts.length ? pts : null
  }, [projectId, stage, band, onlyFaults]) // eslint-disable-line react-hooks/exhaustive-deps

  const showFats = layers.fats && (zoom >= FAT_ZOOM || !!projectId)
  const doSearch = e => {
    e?.preventDefault()
    const r = searchMap(model, q)
    if (!r) { setSearchMsg(''); return }
    if (r.notFound) { setSearchMsg('No project, FAT or customer matches that.'); return }
    setSearchMsg(r.label)
    setTarget({ ...r, key: Date.now() })
  }

  if (!canView) return <div className="p-6 text-sm text-gray-500">You do not have access to FTTH Projects.</div>
  const S = model.summary

  return (
    <div className="p-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-gray-900">FTTH Map</h1>
          <p className="text-sm text-gray-500">Projects, POPs, FATs, open faults and ILL uplink paths. Read-only.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Chip label="projects" value={S.projects} /><Chip label="POPs" value={S.pops} />
          <Chip label="FATs mapped" value={`${S.fatsMapped} / ${S.fatsTotal}`} /><Chip label="open faults" value={S.openFaults} />
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[19rem_minmax(0,1fr)] gap-4 items-start">
        {/* left panel */}
        <div className="space-y-4">
          <form onSubmit={doSearch} className="bg-white rounded-xl border border-surface-border p-3 space-y-2">
            <label className="text-xs font-semibold text-gray-500 uppercase tracking-wide">Search</label>
            <div className="flex gap-2">
              <div className="relative flex-1"><Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400" /><Input className="pl-8" placeholder="Project, FAT code, customer ID" value={q} onChange={e => setQ(e.target.value)} /></div>
              <Button size="sm" type="submit">Go</Button>
            </div>
            {searchMsg && <p className="text-xs text-gray-500">{searchMsg}</p>}
          </form>

          <div className="bg-white rounded-xl border border-surface-border p-3 space-y-2">
            <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide">Filters</p>
            <Select value={projectId} onChange={e => setProjectId(e.target.value)}>
              <option value="">All projects</option>
              {projects.map(p => <option key={p.id} value={p.id}>{p.code} · {p.name}</option>)}
            </Select>
            <Select value={stage} onChange={e => setStage(e.target.value)}>
              <option value="">Any lifecycle stage</option>
              {model.stages.map(s => <option key={s}>{s}</option>)}
            </Select>
            <Select value={band} onChange={e => setBand(e.target.value)}>
              <option value="">Any utilisation</option>
              <option value="green">Below 50%</option><option value="amber">50–80%</option><option value="red">Above 80%</option>
            </Select>
            <label className="flex items-center gap-2 text-sm text-gray-700"><input type="checkbox" checked={onlyFaults} onChange={e => setOnlyFaults(e.target.checked)} />Only with open faults</label>
          </div>

          <div className="bg-white rounded-xl border border-surface-border p-3 text-xs text-gray-600 space-y-1.5">
            <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1">Legend</p>
            <p><span className="inline-block w-3 h-3 rounded-full align-middle mr-1.5" style={{ background: BAND_COLOUR.green }} />Project &lt; 50% · <span className="inline-block w-3 h-3 rounded-full align-middle mx-1" style={{ background: BAND_COLOUR.amber }} />50–80% · <span className="inline-block w-3 h-3 rounded-full align-middle mx-1" style={{ background: BAND_COLOUR.red }} />&gt; 80% (size = HP)</p>
            <p><span className="inline-block w-3 h-3 rounded-sm align-middle mr-1.5 border-2 border-gray-900 bg-blue-900" />POP (red outline = shared uplink path)</p>
            <p><span className="inline-block w-2.5 h-2.5 rounded-full align-middle mr-1.5 bg-emerald-500" />FAT &lt; 80% · <span className="inline-block w-2.5 h-2.5 rounded-full align-middle mx-1 bg-amber-500" />≥ 80% · <span className="inline-block w-2.5 h-2.5 rounded-full align-middle mx-1 bg-red-500" />full</p>
            <p>Ring colour = power budget: <span style={{ color: BUDGET_COLOUR.Pass }}>Pass</span> · <span style={{ color: BUDGET_COLOUR.Marginal }}>Marginal</span> · <span style={{ color: BUDGET_COLOUR.Fail }}>Fail</span></p>
            <p><span className="inline-block w-4 h-4 rounded-full align-middle mr-1.5 bg-red-600 text-white text-[9px] text-center leading-4 font-bold">2</span>Open FTTH faults</p>
            <p><span className="inline-block w-5 h-0.5 align-middle mr-1.5 bg-blue-600" />Path A · <span className="inline-block w-5 h-0.5 align-middle mx-1 bg-gray-900" />Path B · red chamber = shared</p>
          </div>

          <div className="bg-white rounded-xl border border-surface-border">
            <p className="px-3 py-2 text-sm font-semibold text-gray-800 border-b border-surface-border flex items-center gap-2"><MapPinOff size={14} className="text-amber-500" />No GIS point ({model.noGis.length})</p>
            {model.noGis.length === 0 ? <p className="px-3 py-3 text-sm text-gray-400">Every FAT has a GIS point.</p> : (
              <ul className="divide-y divide-surface-border max-h-64 overflow-auto">
                {model.noGis.map(f => (
                  <li key={f.id} className="px-3 py-2 flex items-center justify-between gap-2 text-sm">
                    <span><span className="font-mono text-xs">{f.code}</span><span className="block text-[11px] text-gray-400">{f.projectCode} · tower {f.tower}</span></span>
                    <Link className="text-xs text-brand-blue hover:underline whitespace-nowrap" to={`/ftth/projects/${f.projectId}/fats-ports?fat=${f.id}&gis=1`}>Fix →</Link>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

        {/* map */}
        <div className="relative rounded-xl overflow-hidden border border-surface-border bg-white" style={{ height: 'calc(100vh - 220px)', minHeight: 520 }}>
          <MapContainer center={MAP_CENTER} zoom={12} maxZoom={20} scrollWheelZoom className="h-full w-full">
            <TileLayer attribution={TILE_ATTRIBUTION} url={TILE_URL} maxZoom={20} />
            <Controller target={target} bounds={bounds} onZoom={setZoom} />

            {layers.projects && model.projects.map(p => (
              <CircleMarker key={p.id} center={[p.lat, p.lng]} radius={Math.min(26, 8 + Math.sqrt(p.hp) / 2)} pathOptions={{ color: '#111827', weight: 1.5, fillColor: BAND_COLOUR[p.band], fillOpacity: 0.7 }}>
                <Popup>
                  <div className="text-sm space-y-0.5 min-w-[200px]">
                    <p className="font-bold">{p.code} · {p.name}</p>
                    <p>Stage: {p.stage}</p>
                    <p>HP {p.hp.toLocaleString('en-IN')} · connected {p.connectedPct}%</p>
                    <p>Port utilisation {p.utilPct}% · busiest PON {p.ponPct}%</p>
                    <p className={p.openFaults ? 'text-red-600 font-medium' : ''}>Open faults: {p.openFaults}</p>
                    <Link to={`/ftth/projects/${p.id}`} className="text-brand-blue underline">Open project</Link>
                  </div>
                </Popup>
              </CircleMarker>
            ))}

            {layers.pops && model.pops.map(p => (
              <Marker key={`pop-${p.projectId}`} position={[p.lat, p.lng]} icon={squareIcon('#1e3a8a', p.shared ? '#dc2626' : '#ffffff')}>
                <Popup>
                  <div className="text-sm space-y-0.5 min-w-[200px]">
                    <p className="font-bold">POP · {p.name}</p>
                    {p.olts.length === 0 ? <p>No OLT</p> : p.olts.map(o => <p key={o.name}>{o.name}: PON used {o.used} / free {o.free}</p>)}
                    {p.switches.length > 0 && <p>Switch: {p.switches.join(', ')}</p>}
                    <p className={p.shared ? 'text-red-600 font-medium' : ''}>Path diversity (V9): {p.diversity === 'shared' ? `shared — ${p.sharedNote}` : p.diversity === 'ok' ? 'diverse' : 'n/a'}</p>
                    <Link to={`/ftth/projects/${p.projectId}/network?sub=pop`} className="text-brand-blue underline">Open POP view</Link>
                  </div>
                </Popup>
              </Marker>
            ))}

            {showFats && model.fats.map(f => (
              <CircleMarker key={f.id} center={[f.lat, f.lng]} radius={6} pathOptions={{ color: BUDGET_COLOUR[f.budget] ?? '#6b7280', weight: 3, fillColor: BAND_COLOUR[f.level], fillOpacity: 1 }}>
                <Popup>
                  <div className="text-sm space-y-0.5 min-w-[190px]">
                    <p className="font-bold">{f.code}</p>
                    <p>Ports {f.used}/{f.total} ({f.pct}%)</p>
                    <p>Last reading: {f.reading ? `${f.reading.dbm} dBm · ${formatDateTime(f.reading.at)}` : 'none'}</p>
                    <p>Power budget: {f.budget ?? '—'}</p>
                    {f.openFaults > 0 && <p className="text-red-600 font-medium">Open faults: {f.openFaults}</p>}
                    <Link to={`/ftth/projects/${f.projectId}/fats-ports?fat=${f.id}`} className="text-brand-blue underline">Open FAT</Link>
                  </div>
                </Popup>
              </CircleMarker>
            ))}

            {layers.faults && model.faultBadges.map(b => (
              <Marker key={b.key} position={[b.lat, b.lng]} icon={badgeIcon(b.count)}>
                <Popup><p className="text-sm">{b.count} open FTTH ticket(s) on {b.label}</p><Link to={`/ftth/reports/faults`} className="text-brand-blue underline text-sm">Faults report</Link></Popup>
              </Marker>
            ))}

            {layers.ill && model.routes.map(r => (
              <Polyline key={`${r.projectId}-${r.switchCode}-${r.path}`} positions={r.path === 'B' ? r.points.map(([la, ln]) => [la + 0.00012, ln + 0.00018]) : r.points}
                pathOptions={{ color: r.path === 'A' ? '#2563eb' : '#111827', weight: 4, opacity: 0.85, dashArray: r.path === 'B' ? '8 6' : undefined }}>
                <Popup><p className="text-sm font-medium">{r.switchCode} · path {r.path}{r.chamber ? ` via ${r.chamber}` : ''}</p>{r.shared && <p className="text-sm text-red-600">Shares {r.sharedElements.join(', ')} with the other path</p>}</Popup>
              </Polyline>
            ))}
            {layers.ill && model.chambers.map(c => (
              <CircleMarker key={`${c.projectId}-${c.code}`} center={[c.lat, c.lng]} radius={c.shared ? 10 : 7} pathOptions={{ color: c.shared ? '#7f1d1d' : '#374151', weight: 2, fillColor: c.shared ? '#dc2626' : '#9ca3af', fillOpacity: 0.95 }}>
                <Popup><p className="text-sm font-medium">{c.code}</p><p className="text-xs text-gray-500">{c.name}</p>{c.shared && <p className="text-sm text-red-600 flex items-center gap-1"><AlertTriangle size={12} />Shared by path A and B (V9)</p>}</Popup>
              </CircleMarker>
            ))}
            {layers.ill && model.terminations.map(t => (
              <CircleMarker key={t.id} center={[t.lat, t.lng]} radius={5} pathOptions={{ color: '#581c87', weight: 2, fillColor: '#a855f7', fillOpacity: 1 }}>
                <Popup><p className="text-sm">{t.code}</p><p className="text-xs text-gray-500">Termination box · floor {t.floor}</p></Popup>
              </CircleMarker>
            ))}
          </MapContainer>

          {/* layer toggles */}
          <div className="absolute top-3 right-3 z-[1000] bg-white/95 rounded-lg border border-surface-border shadow p-2.5 text-sm space-y-1">
            <p className="text-[11px] font-semibold text-gray-500 uppercase tracking-wide flex items-center gap-1"><Layers size={12} />Layers</p>
            {LAYERS.map(([k, l]) => (
              <label key={k} className="flex items-center gap-2 text-gray-700">
                <input type="checkbox" checked={layers[k]} onChange={e => setLayers(v => ({ ...v, [k]: e.target.checked }))} />{l}
                {k === 'fats' && layers.fats && !showFats && <Badge variant="gray" size="sm">zoom in</Badge>}
              </label>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}
