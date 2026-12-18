import { Link } from 'react-router-dom'
import { MapContainer, TileLayer, CircleMarker } from 'react-leaflet'
import { TILE_URL, TILE_ATTRIBUTION } from './leafletSetup'
import { buildMapModel, BAND_COLOUR, BUDGET_COLOUR, MAP_CENTER } from './ftthMapModel'

// Overview card: the project marker plus its FAT dots. Non-interactive; links to the full map.
export default function ProjectMapCard({ project }) {
  const m = buildMapModel({ projectId: project.id })
  const p = m.projects[0]
  const pts = [...(p ? [[p.lat, p.lng]] : []), ...m.fats.map(f => [f.lat, f.lng])]
  const centre = pts.length ? [pts.reduce((a, b) => a + b[0], 0) / pts.length, pts.reduce((a, b) => a + b[1], 0) / pts.length] : MAP_CENTER
  return (
    <div className="rounded-lg border border-surface-border bg-white overflow-hidden">
      <div className="flex items-center justify-between px-3 py-2 border-b border-surface-border">
        <p className="text-sm font-semibold text-gray-800">Map · {m.summary.fatsMapped}/{m.summary.fatsTotal} FATs with a GIS point</p>
        <Link to={`/ftth/map?project=${project.id}`} className="text-xs text-brand-blue hover:underline">Open map →</Link>
      </div>
      <div style={{ height: 220 }}>
        <MapContainer center={centre} zoom={18} maxZoom={20} dragging={false} zoomControl={false} scrollWheelZoom={false} doubleClickZoom={false} touchZoom={false} keyboard={false} attributionControl={false} className="h-full w-full">
          <TileLayer attribution={TILE_ATTRIBUTION} url={TILE_URL} maxZoom={20} />
          {p && <CircleMarker center={[p.lat, p.lng]} radius={10} pathOptions={{ color: '#111827', weight: 2, fillColor: BAND_COLOUR[p.band], fillOpacity: 0.6 }} />}
          {m.fats.map(f => <CircleMarker key={f.id} center={[f.lat, f.lng]} radius={4} pathOptions={{ color: BUDGET_COLOUR[f.budget] ?? '#6b7280', weight: 2, fillColor: BAND_COLOUR[f.level], fillOpacity: 1 }} />)}
        </MapContainer>
      </div>
    </div>
  )
}
