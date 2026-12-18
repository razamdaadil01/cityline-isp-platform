// Read-only view model for the Tower Grid (tab, Overview mini-grid, Excel export).
// Everything is derived from ftthStore; nothing here is stored.
import {
  getTowers, getFloors, getShafts, getUnits, getFats, getFatUsage, getFatPorts, getUnitPort,
  isDropOverLimit, getFtthSettings, USED_PORT_STATES,
} from '../../data/ftthStore'

export const fmtDbm = v => `${String(v).replace('-', '−')} dBm`

// One FAT as the grid needs it: usage, latest reading and the issue flags.
function fatInfo(fat) {
  const usage = getFatUsage(fat.id)
  const warnPct = getFtthSettings().fatWarnPct
  const reading = fat.powerReadings.length ? fat.powerReadings[fat.powerReadings.length - 1] : null
  const dropsOver = getFatPorts(fat.id).filter(p => USED_PORT_STATES.includes(p.state) && isDropOverLimit(p)).length
  const full = usage.capacity > 0 && usage.used >= usage.capacity
  const warn = usage.pct >= warnPct
  const color = full ? 'red' : warn ? 'amber' : 'green'
  return { fat, usage, reading, dropsOver, full, warn, color, noReading: !reading, issue: warn || full || !reading || dropsOver > 0 }
}

export function buildGridModel(projectId) {
  const allFats = getFats(projectId)
  const infoByFat = new Map(allFats.map(f => [f.id, fatInfo(f)]))
  const seqByCode = new Map()
  const towers = getTowers(projectId).map(tower => {
    const floors = getFloors(tower.id)
    floors.forEach(f => seqByCode.set(f.code, f.seq))
    const shafts = getShafts(tower.id)
    const units = getUnits({ towerId: tower.id })
    const fats = allFats.filter(f => f.towerId === tower.id)
    const used = fats.reduce((s, f) => s + infoByFat.get(f.id).usage.used, 0)
    const total = fats.reduce((s, f) => s + infoByFat.get(f.id).usage.capacity, 0)

    const cells = new Map()
    floors.forEach(floor => {
      const fu = units.filter(u => u.floorId === floor.id)
      const mounted = fats.filter(f => f.mountFloorId === floor.id).map(f => infoByFat.get(f.id))
      const servedBy = fats.filter(f => f.servedFloorIds.includes(floor.id)).map(f => infoByFat.get(f.id))
      cells.set(floor.code, {
        floor, units: fu, connected: fu.filter(u => u.status === 'Connected').length,
        mounted, servedBy,
        // red only when the floor has units and no FAT covers it
        uncovered: fu.length > 0 && servedBy.length === 0,
      })
    })
    return { tower, shafts, units, fats, used, total, pct: total ? Math.round((used / total) * 100) : 0, cells }
  })
  const floorCodes = [...seqByCode.entries()].sort((a, b) => b[1] - a[1]).map(([code]) => code)
  return { towers, floorCodes, infoByFat }
}

export function unitRows(cell) {
  return cell.units.map(u => ({ unit: u, fat: u.coveringFatId, port: getUnitPort(u.id) }))
}

// Plain-text version of a cell for the Excel export.
export function cellText(cell) {
  if (!cell) return ''
  const parts = []
  if (cell.units.length) parts.push(`${cell.units.length} flats`)
  cell.mounted.forEach(i => {
    parts.push(`FAT ${i.fat.shortLabel} ${i.usage.used}/${i.usage.capacity}${i.reading ? ` · ${String(i.reading.dbm).replace('-', '−')}` : ' · no reading'}`)
  })
  if (cell.uncovered) parts.push('NOT COVERED')
  return parts.join(' · ')
}
