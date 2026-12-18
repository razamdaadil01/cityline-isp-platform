// Pure layout maths for the POP rack elevation. Input: drawingData.buildRackData().
export const U_H = 24
export const RACK_X = 36
export const RACK_W = 470
export const TOP = 30
const LABEL_W = 124
const PAD = 6

const ORDER = { ODF: 0, Shelf: 1, Entry: 2, IFMS: 2, Switch: 3, OLT: 4 }

// Devices that have no rackU yet go to the highest free slot, in a sensible top-down order.
export function placeDevices(devices, totalU) {
  const taken = new Set()
  const span = d => Array.from({ length: d.rackHeightU }, (_, i) => d.rackU + i)
  devices.filter(d => d.rackU != null).forEach(d => span(d).forEach(u => taken.add(u)))
  const out = devices.map(d => ({ ...d }))
  out.filter(d => d.rackU == null).sort((a, b) => (ORDER[a.kind] ?? 9) - (ORDER[b.kind] ?? 9)).forEach(d => {
    for (let top = totalU; top - d.rackHeightU + 1 >= 1; top -= 1) {
      const u0 = top - d.rackHeightU + 1
      const cells = Array.from({ length: d.rackHeightU }, (_, i) => u0 + i)
      if (cells.every(u => !taken.has(u))) { d.rackU = u0; cells.forEach(u => taken.add(u)); d.autoPlaced = true; break }
    }
  })
  return out.filter(d => d.rackU != null)
}

export const ROLE_COLOUR = { 'OLT-uplink': '#2563eb', 'ILL-customer': '#9333ea', Uplink: '#111827', Spare: '#9ca3af' }
export const FRAME_PORT_COLOUR = { Free: '#d1d5db', Patched: '#2563eb', Spliced: '#0d9488', Faulty: '#dc2626' }
export const PON_COLOUR = { free: '#d1d5db', ok: '#16a34a', warn: '#f59e0b', full: '#dc2626' }

function row(items, x0, y, areaW, size = 14, gap = 3) {
  const per = Math.max(1, Math.floor((areaW + gap) / (size + gap)))
  const s = items.length > per ? Math.max(6, Math.floor((areaW + gap) / items.length) - gap) : size
  return items.map((it, i) => ({ ...it, x: x0 + i * (s + gap), y, s }))
}

export function layoutRack(data, { highlight = null } = {}) {
  const totalU = data.totalU
  const devices = placeDevices(data.devices, totalU)
  const slots = Array.from({ length: totalU }, (_, i) => ({ u: totalU - i, y: TOP + i * U_H }))
  const areaX = RACK_X + 8 + LABEL_W
  const areaW = RACK_W - 16 - LABEL_W
  const hlPorts = highlight?.ports ?? new Set(), hlS1 = highlight?.s1Ids ?? new Set()
  const placed = devices.map(d => {
    const y = TOP + (totalU - (d.rackU + d.rackHeightU - 1)) * U_H
    const h = d.rackHeightU * U_H
    const base = { ...d, x: RACK_X, y, w: RACK_W, h, labelX: RACK_X + 8, areaX }
    if (d.kind === 'OLT') {
      const chips = row(d.ports.map(p => ({ ...p, colour: PON_COLOUR[p.level], hl: highlight?.ponPortId === p.id, tip: `${d.label} ${p.label} · ${p.used} subscribers (${p.pct}%)` })), areaX, y + h / 2 - 8, areaW, 16, 4)
      return { ...base, chips, fill: '#eff6ff', stroke: '#1e3a8a' }
    }
    if (d.kind === 'Switch') {
      const chips = row(d.ports.map(p => ({ ...p, colour: ROLE_COLOUR[p.role] ?? '#9ca3af', tip: `${d.label} ${p.label} · ${p.role} · ${p.state}${p.circuitId ? ' · circuit' : ''}` })), areaX, y + h / 2 - 7, areaW, 14, 3)
      return { ...base, chips, fill: '#f5f3ff', stroke: '#6d28d9' }
    }
    if (d.kind === 'Shelf') {
      const n = Math.max(1, d.tiles.length), gap = 6
      const tw = Math.min(150, (areaW - gap * (n - 1)) / n)
      const tiles = d.tiles.map((t, i) => ({ ...t, x: areaX + i * (tw + gap), y: y + 3, w: tw, h: h - 6, hl: hlS1.has(t.id), tip: `${t.code} · ${t.ratio} · ${t.used}/${t.total} outputs used` }))
      return { ...base, tiles, fill: '#fefce8', stroke: '#a16207' }
    }
    // ODF / Entry / IFMS
    const trays = d.kind === 'ODF' ? d.trays : 1
    const rows = []
    for (let t = 0; t < trays; t += 1) {
      const ports = d.kind === 'ODF' ? d.ports.filter(p => p.tray === t + 1) : d.ports
      rows.push(row(ports.map(p => ({ ...p, colour: FRAME_PORT_COLOUR[p.state] ?? '#d1d5db', hl: hlPorts.has(`${d.id}:${p.no}`), tip: `${d.label} port ${String(p.no).padStart(2, '0')} · ${p.state}` })), areaX, y + t * U_H + U_H / 2 - 6, areaW, 12, 2))
    }
    return { ...base, rows, fill: d.kind === 'ODF' ? '#f0fdf4' : '#fff7ed', stroke: d.kind === 'ODF' ? '#15803d' : '#c2410c' }
  })
  const used = new Set()
  const conflicts = new Set()
  placed.forEach(d => { for (let u = d.rackU; u < d.rackU + d.rackHeightU; u += 1) { if (used.has(u)) conflicts.add(d.key); used.add(u) } })
  const width = RACK_X + RACK_W + 16
  const height = TOP + totalU * U_H + 54
  return { width, height, totalU, slots, devices: placed, conflicts, legendY: TOP + totalU * U_H + 14 }
}
