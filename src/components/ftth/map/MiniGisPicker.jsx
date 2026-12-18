import { MapContainer, TileLayer, CircleMarker, useMapEvents } from 'react-leaflet'
import { TILE_URL, TILE_ATTRIBUTION } from './leafletSetup'

function ClickCatcher({ onPick }) {
  useMapEvents({ click: e => onPick({ lat: Number(e.latlng.lat.toFixed(6)), lng: Number(e.latlng.lng.toFixed(6)) }) })
  return null
}

// Click-to-set mini map. `value` = { lat, lng } or null; `center` is the fallback view.
export default function MiniGisPicker({ value, center, onPick, height = 240 }) {
  const has = value && value.lat != null && value.lng != null && value.lat !== '' && value.lng !== '' && !Number.isNaN(Number(value.lat))
  const c = has ? [Number(value.lat), Number(value.lng)] : center
  return (
    <div className="rounded-lg overflow-hidden border border-surface-border" style={{ height }}>
      <MapContainer key={`${c[0]}-${c[1]}`} center={c} zoom={has ? 19 : 17} maxZoom={20} scrollWheelZoom className="h-full w-full">
        <TileLayer attribution={TILE_ATTRIBUTION} url={TILE_URL} maxZoom={20} />
        <ClickCatcher onPick={onPick} />
        {has && <CircleMarker center={[Number(value.lat), Number(value.lng)]} radius={8} pathOptions={{ color: '#1e3a8a', fillColor: '#2563eb', fillOpacity: 0.9, weight: 3 }} />}
      </MapContainer>
    </div>
  )
}
