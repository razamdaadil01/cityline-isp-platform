// Same react-leaflet + Vite icon-URL fix and OSM tile settings as FibreNetwork.jsx / TechnicianDashboard.jsx.
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import markerIcon2x from 'leaflet/dist/images/marker-icon-2x.png'
import markerIcon from 'leaflet/dist/images/marker-icon.png'
import markerShadow from 'leaflet/dist/images/marker-shadow.png'

delete L.Icon.Default.prototype._getIconUrl
L.Icon.Default.mergeOptions({ iconRetinaUrl: markerIcon2x, iconUrl: markerIcon, shadowUrl: markerShadow })

export const TILE_URL = 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png'
export const TILE_ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'

// Small coloured div markers (no default pin needed).
export const squareIcon = (colour, outline = '#111827', size = 18) => L.divIcon({
  className: '',
  html: `<div style="width:${size}px;height:${size}px;background:${colour};border:3px solid ${outline};border-radius:3px;box-shadow:0 1px 3px rgba(0,0,0,.4)"></div>`,
  iconSize: [size, size], iconAnchor: [size / 2, size / 2],
})
export const badgeIcon = count => L.divIcon({
  className: '',
  html: `<div style="width:20px;height:20px;border-radius:10px;background:#dc2626;color:#fff;font:700 11px sans-serif;display:flex;align-items:center;justify-content:center;border:2px solid #fff;box-shadow:0 1px 3px rgba(0,0,0,.5)">${count}</div>`,
  iconSize: [20, 20], iconAnchor: [-4, 24],
})
export const numberIcon = (n, colour = '#1e3a8a') => L.divIcon({
  className: '',
  html: `<div style="width:26px;height:26px;border-radius:13px;background:${colour};color:#fff;font:700 13px sans-serif;display:flex;align-items:center;justify-content:center;border:2px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.5)">${n}</div>`,
  iconSize: [26, 26], iconAnchor: [13, 13],
})
export { L }
