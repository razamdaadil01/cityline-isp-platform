import { useState, useEffect, useMemo } from 'react'
import { canFtth } from '../../utils/ftthAccess'
import { Link } from 'react-router-dom'
import { MapContainer, TileLayer, Marker, Popup, Polyline, useMap } from 'react-leaflet'
import { Navigation, ExternalLink, Info, X, Route, MapPinOff } from 'lucide-react'
import Badge from '../../components/ui/Badge'
import Button from '../../components/ui/Button'
import { Input, Select } from '../../components/ui/FormInputs'
import { TILE_URL, TILE_ATTRIBUTION, numberIcon, squareIcon } from '../../components/ftth/map/leafletSetup'
import { buildFieldJobs, optimiseOrder, navigateUrl, engineerForUser, fatDrawerInfo, MAP_CENTER } from '../../components/ftth/map/ftthMapModel'
import { FIELD_ENGINEERS } from '../../data/installationsStore'
import { subscribeFtth } from '../../data/ftthStore'
import { getCurrentUser } from '../../data/sessionStore'
import { useMicroPermission } from '../../data/rolesStore'
import { fmtDbm } from './ftthShared'

const DOT = { red: 'bg-red-500', amber: 'bg-amber-500', green: 'bg-emerald-500' }
const KIND_BADGE = { Installation: 'blue', Fault: 'red', 'Power check': 'purple' }
const todayIso = () => new Date().toISOString().slice(0, 10)

function Fit({ points }) {
  const map = useMap()
  useEffect(() => { if (points.length) map.fitBounds(points, { padding: [50, 50], maxZoom: 18 }) }, [points.map(p => p.join()).join('|')]) // eslint-disable-line react-hooks/exhaustive-deps
  return null
}

export default function FtthField() {
  const canView = useMicroPermission('FTTH', 'viewProjects')
  const me = engineerForUser(getCurrentUser())
  // An installation engineer (install key, no all-projects scope) sees only their own jobs.
  const ownOnly = canFtth('install') && !canFtth('viewAllProjects') && !!me
  const [engPick, setEngId] = useState((me ?? FIELD_ENGINEERS[0])?.id ?? '')
  const engId = ownOnly ? me.id : engPick
  const [date, setDate] = useState(todayIso())
  const [optimise, setOptimise] = useState(false)
  const [drawer, setDrawer] = useState(null)
  const [, tick] = useState(0)
  useEffect(() => subscribeFtth(() => tick(n => n + 1)), [])

  const engineer = FIELD_ENGINEERS.find(e => e.id === engId) ?? null
  const { jobs: byTime, start } = buildFieldJobs(engineer, date)
  const jobs = useMemo(() => (optimise ? optimiseOrder(byTime, start) : byTime), [optimise, byTime, start])
  const mapped = jobs.map((j, i) => ({ ...j, n: i + 1 })).filter(j => j.lat != null)
  const line = [...(start ? [[start.lat, start.lng]] : []), ...mapped.map(j => [j.lat, j.lng])]
  const info = drawer ? fatDrawerInfo(drawer.fatId, drawer.projectId) : null

  if (!canView) return <div className="p-6 text-sm text-gray-500">You do not have access to FTTH Projects.</div>

  return (
    <div className="p-6 space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-gray-900">FTTH field view</h1>
          <p className="text-sm text-gray-500">The day's FTTH installations and tickets for one engineer, on the map in visit order.</p>
        </div>
        <div className="flex flex-wrap items-end gap-3">
          {ownOnly
            ? <div className="text-sm text-gray-600 pb-2">Showing your jobs · <span className="font-medium text-gray-800">{me.name}</span></div>
            : <div className="w-52"><label className="block text-xs font-medium text-gray-600 mb-1">Engineer</label>
              <Select value={engId} onChange={e => setEngId(e.target.value)}>{FIELD_ENGINEERS.map(e => <option key={e.id} value={e.id}>{e.name}</option>)}</Select>
            </div>}
          <div><label className="block text-xs font-medium text-gray-600 mb-1">Date</label><Input type="date" value={date} onChange={e => setDate(e.target.value)} /></div>
          <Button size="sm" variant={optimise ? 'primary' : 'secondary'} icon={<Route size={14} />} onClick={() => setOptimise(o => !o)}>{optimise ? 'Optimised order' : 'Optimise order'}</Button>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-[26rem_minmax(0,1fr)] gap-4 items-start">
        <div className="space-y-3">
          {jobs.length === 0 && <div className="bg-white rounded-xl border border-surface-border p-8 text-center text-sm text-gray-400">No FTTH jobs for {engineer?.name ?? 'this engineer'} on {date}.</div>}
          {jobs.map((j, i) => (
            <div key={j.id} className="bg-white rounded-xl border border-surface-border p-3">
              <div className="flex items-start gap-3">
                <div className="w-7 h-7 rounded-full bg-brand-navy text-white text-sm font-bold flex items-center justify-center shrink-0">{i + 1}</div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <Badge variant={KIND_BADGE[j.kind] ?? 'gray'} size="sm">{j.kind}</Badge>
                    <span className={`w-2.5 h-2.5 rounded-full ${DOT[j.priority]}`} title={`Priority ${j.priorityLabel}`} />
                    <span className="text-xs text-gray-500 ml-auto">{j.time === '23:59' ? 'No time set' : j.time}{j.slot ? ` · ${j.slot}` : ''}</span>
                  </div>
                  <p className="text-sm font-semibold text-gray-900 mt-1">{j.customer}</p>
                  <p className="text-xs text-gray-500">Unit {j.unit} · FAT {j.fatCode}{j.portNo ? ` · port ${j.portNo}` : ''} · {j.status}</p>
                  {j.lat == null && <p className="text-xs text-amber-700 flex items-center gap-1 mt-1"><MapPinOff size={12} />No GIS point for this FAT</p>}
                </div>
              </div>
              <div className="flex flex-wrap gap-2 mt-3">
                {j.lat != null
                  ? <a href={navigateUrl(j.lat, j.lng)} target="_blank" rel="noreferrer"><Button size="xs" icon={<Navigation size={12} />}>Navigate</Button></a>
                  : <Button size="xs" disabled icon={<Navigation size={12} />}>Navigate</Button>}
                <Link to={j.openTo}><Button size="xs" variant="secondary" icon={<ExternalLink size={12} />}>Open job</Button></Link>
                <Button size="xs" variant="secondary" icon={<Info size={12} />} onClick={() => setDrawer({ fatId: j.fatId, projectId: j.projectId })}>FAT details</Button>
              </div>
            </div>
          ))}
        </div>

        <div className="rounded-xl overflow-hidden border border-surface-border bg-white" style={{ height: 'calc(100vh - 220px)', minHeight: 480 }}>
          <MapContainer center={start ? [start.lat, start.lng] : MAP_CENTER} zoom={15} maxZoom={20} scrollWheelZoom className="h-full w-full">
            <TileLayer attribution={TILE_ATTRIBUTION} url={TILE_URL} maxZoom={20} />
            <Fit points={line} />
            {start && <Marker position={[start.lat, start.lng]} icon={squareIcon('#1e3a8a', '#ffffff')}><Popup>Start · {start.name}</Popup></Marker>}
            {line.length > 1 && <Polyline positions={line} pathOptions={{ color: '#1e3a8a', weight: 4, opacity: 0.8, dashArray: '6 6' }} />}
            {mapped.map(j => (
              <Marker key={j.id} position={[j.lat, j.lng]} icon={numberIcon(j.n, j.kind === 'Installation' ? '#2563eb' : j.kind === 'Fault' ? '#dc2626' : '#7c3aed')}>
                <Popup>
                  <div className="text-sm space-y-0.5">
                    <p className="font-bold">{j.n}. {j.title}</p>
                    <p>FAT {j.fatCode}{j.portNo ? ` · port ${j.portNo}` : ''} · {j.time === '23:59' ? '—' : j.time}</p>
                    <a className="text-brand-blue underline" href={navigateUrl(j.lat, j.lng)} target="_blank" rel="noreferrer">Navigate</a>
                  </div>
                </Popup>
              </Marker>
            ))}
          </MapContainer>
        </div>
      </div>

      {info && (
        <div className="fixed inset-y-0 right-0 w-96 max-w-full bg-white shadow-2xl border-l border-surface-border z-[1100] p-5 overflow-y-auto">
          <div className="flex items-start justify-between">
            <div><p className="text-xs text-gray-400">FAT</p><h3 className="text-lg font-bold text-gray-900 font-mono">{info.code}</h3></div>
            <button type="button" onClick={() => setDrawer(null)} className="p-1 text-gray-400 hover:text-gray-700" aria-label="Close"><X size={18} /></button>
          </div>
          <dl className="mt-4 divide-y divide-surface-border text-sm">
            {[
              ['Short label', info.shortLabel], ['Floor', info.floor], ['Shaft', info.shaft], ['Photo', info.photo],
              ['Free ports', `${info.free} of ${info.total}`], ['Expected power', info.expected != null ? fmtDbm(info.expected) : '—'], ['Riser core', info.riserCore],
              ['GIS point', info.gis ? `${info.gis.lat.toFixed(5)}, ${info.gis.lng.toFixed(5)}` : 'not set'],
            ].map(([k, v]) => <div key={k} className="flex justify-between gap-3 py-2"><dt className="text-gray-500">{k}</dt><dd className="text-gray-900 text-right">{v}</dd></div>)}
          </dl>
          <Link to={`/ftth/projects/${drawer.projectId}/fats-ports?fat=${drawer.fatId}`} className="inline-block mt-4 text-sm text-brand-blue hover:underline">Open full FAT drawer →</Link>
        </div>
      )}
    </div>
  )
}
