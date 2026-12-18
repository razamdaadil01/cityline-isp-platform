// FTTH Excel import — file reading, column auto-mapping, templates and the
// error report. Pure browser/xlsx plumbing; every write goes through ftthStore.
import * as XLSX from 'xlsx'
import { exportWorkbook } from './excelExport'
import {
  IMPORT_TYPES, normHeader, getTowers, getFloors, getShafts, getUnits, getFats, getFatPorts, getUnitPort, getFtthProject,
} from '../data/ftthStore'

// ── Reading ──────────────────────────────────────────────────────────────

// → [{ name, rows: any[][] }] — every sheet as raw rows (first row = headers).
export async function readImportFile(file) {
  const buf = await file.arrayBuffer()
  const wb = XLSX.read(buf, { type: 'array', cellDates: false })
  return wb.SheetNames.map(name => ({
    name,
    rows: XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, defval: '', blankrows: false, raw: false }),
  })).filter(s => s.rows.length > 0)
}

// Header text → column index for every field we know; -1 when not found.
export function autoMapColumns(typeKey, headers) {
  const used = new Set()
  const map = {}
  IMPORT_TYPES[typeKey].columns.forEach(col => {
    const wanted = [col.label, col.key, ...(col.aliases ?? [])].map(normHeader)
    let idx = headers.findIndex((h, i) => !used.has(i) && wanted[0] === normHeader(h))
    if (idx < 0) idx = headers.findIndex((h, i) => !used.has(i) && wanted.includes(normHeader(h)))
    map[col.key] = idx
    if (idx >= 0) used.add(idx)
  })
  return map
}

// rows (arrays, first = headers) + mapping → [{ rowNo, values }]; blank rows skipped.
export function buildImportRows(typeKey, rows, mapping) {
  const out = []
  rows.slice(1).forEach((r, i) => {
    if (!r.some(c => String(c ?? '').trim() !== '')) return
    const values = {}
    IMPORT_TYPES[typeKey].columns.forEach(col => {
      const idx = mapping[col.key]
      values[col.key] = idx >= 0 ? String(r[idx] ?? '').trim() : ''
    })
    out.push({ rowNo: i + 2, values })
  })
  return out
}

// ── Templates ────────────────────────────────────────────────────────────

const headerLabel = col => (col.required ? `${col.label} *` : col.label)
const NOTES = {
  towers: {
    towerCode: '1–4 letters/digits, e.g. A, H1', towerName: 'Defaults to "Tower <code>"', type: 'Residential / Commercial / Mixed / Villa-Row',
    lowestFloor: 'B2, B1 or GF (default GF)', topFloor: 'Highest numbered floor, 0–99', hasTerrace: 'Y or N',
  },
  units: {
    towerCode: 'Must already exist (import Towers first)', floorCode: 'e.g. GF, 01, 07 — must already exist', unitCode: 'Unique within the tower',
    unitType: 'Flat / Shop / Office / Villa (Villa is stored as Flat)', shaftCode: 'Optional; informational', estDropLengthM: 'Metres; above 35 m shows a warning',
  },
  shafts: {
    towerCode: 'Must already exist', shaftCode: 'e.g. S1, H1', type: 'LV vertical / Horizontal / ILL-dedicated (default LV vertical)',
    fromFloor: 'Floor code, e.g. GF', toFloor: 'Floor code at or above From floor', ducts: 'size:use pairs separated by ;  e.g. 40:BB;32:ILL (sizes 32/40, use BB/ILL)',
  },
  fats: {
    towerCode: 'Must already exist', floorCode: 'Mount floor', shaftCode: 'Must already exist in the tower', ratio: '1:8 / 1:16 (default 1:16)',
    ports: '8, 16 or 32', status: 'Planned / Installed / Active (Active is imported as Installed — it needs geo, photo and a reading)',
    covers: 'Floors served, e.g. 05-08 or 05,06,07 (default: the mount floor)', ponLabel: 'e.g. OLT-MUM0001-01 · PON 03',
    splitterLabel: 'S1 splitter label', legacyName: 'Name used on the old sheet; helps match connections later',
  },
  connections: {
    towerCode: 'Must already exist', floorCode: 'Must already exist', unitCode: 'Unknown units go to the Unmatched queue',
    fatRef: 'FAT code (e.g. MUM0001-A-F05-S1-01) or the legacy FAT name', portNo: 'Within the FAT’s port count',
    customerRef: 'Customer ID, or exact name. Several matches go to the Unmatched queue', ontSerial: 'Optional', dropLengthM: 'Metres; above 35 m is allowed with reason "Imported"',
    rxDbm: 'e.g. -19.5', connectedOn: 'Optional date',
  },
}

function sampleRows(typeKey, projectId) {
  const towers = getTowers(projectId)
  const tower = towers[0]
  if (typeKey === 'towers') {
    const taken = new Set(towers.map(t => t.code.toUpperCase()))
    const codes = ['B', 'C', 'D', 'E', 'F', 'G', 'K', 'L'].filter(c => !taken.has(c)).slice(0, 3)
    const kinds = ['Residential', 'Commercial', 'Mixed']
    return codes.map((c, i) => ({ towerCode: c, towerName: `Tower ${c}`, type: kinds[i], lowestFloor: i === 0 ? 'B1' : 'GF', topFloor: 12 + i * 2, hasTerrace: i === 0 ? 'Y' : 'N' }))
  }
  if (!tower) return []
  if (typeKey === 'units') {
    const withGround = towers.find(t => getFloors(t.id).some(f => ['GF', 'FGF'].includes(f.code))) ?? tower
    const floor = getFloors(withGround.id).find(f => ['GF', 'FGF'].includes(f.code)) ?? getFloors(withGround.id)[0]
    const taken = new Set(getUnits({ towerId: withGround.id }).map(u => u.code.toLowerCase()))
    const shaft = getShafts(withGround.id)[0]
    const out = []
    for (let n = 1; out.length < 3; n++) if (!taken.has(`shop-${n}`)) out.push({ towerCode: withGround.code, floorCode: floor?.code ?? 'GF', unitCode: `SHOP-${n}`, unitType: 'Shop', shaftCode: shaft?.code ?? '', estDropLengthM: 10 + out.length * 2 })
    return out
  }
  if (typeKey === 'shafts') {
    const floors = getFloors(tower.id)
    const taken = new Set(getShafts(tower.id).map(s => s.code))
    const codes = ['S3', 'S4', 'S5', 'S6', 'H2', 'H3'].filter(c => !taken.has(c)).slice(0, 3)
    const top = floors[floors.length - 1]?.code ?? '10'
    return codes.map((c, i) => ({ towerCode: tower.code, shaftCode: c, type: i === 2 ? 'ILL-dedicated' : 'LV vertical', fromFloor: floors[0]?.code ?? 'GF', toFloor: top, ducts: i === 2 ? '40:ILL' : '40:BB;32:ILL' }))
  }
  if (typeKey === 'fats') {
    // Prefer a tower/floors that no FAT covers yet so the sample imports cleanly.
    for (const t of towers) {
      const shaft = getShafts(t.id)[0]
      if (!shaft) continue
      const covered = new Set(getFats(projectId).filter(f => f.towerId === t.id && f.status !== 'Retired').flatMap(f => f.servedFloorIds))
      const free = getFloors(t.id).filter(f => !covered.has(f.id))
      if (free.length >= 1) {
        return free.slice(0, 3).map((f, i) => ({ towerCode: t.code, floorCode: f.code, shaftCode: shaft.code, ratio: '1:16', ports: 16, status: 'Planned', covers: f.code, ponLabel: '', splitterLabel: '', legacyName: `${t.code}-${f.code}-BOX-${i + 1}` }))
      }
    }
    const shaft = getShafts(tower.id)[0]
    return getFloors(tower.id).slice(0, 3).map((f, i) => ({ towerCode: tower.code, floorCode: f.code, shaftCode: shaft?.code ?? 'S1', ratio: '1:16', ports: 16, status: 'Planned', covers: f.code, ponLabel: '', splitterLabel: '', legacyName: `${tower.code}-${f.code}-BOX-${i + 1}` }))
  }
  // connections: free ports paired with units on the same FAT that have no port yet
  const rows = []
  for (const fat of getFats(projectId)) {
    if (rows.length >= 3) break
    const t = towers.find(x => x.id === fat.towerId)
    const free = getFatPorts(fat.id).filter(p => p.state === 'Free')
    const units = getUnits({ towerId: fat.towerId }).filter(u => fat.servedFloorIds.includes(u.floorId) && u.status === 'Passed' && !getUnitPort(u.id))
    for (let i = 0; i < Math.min(free.length, units.length) && rows.length < 3; i++) {
      const fl = getFloors(fat.towerId).find(f => f.id === units[i].floorId)
      rows.push({ towerCode: t.code, floorCode: fl?.code ?? '', unitCode: units[i].code, fatRef: fat.code, portNo: free[i].portNo, customerRef: `Sample Customer ${rows.length + 1}`, ontSerial: `ZTEG0000${rows.length + 1}`, dropLengthM: 15 + rows.length, rxDbm: -19.5 + rows.length * -0.4, connectedOn: '' })
    }
  }
  return rows
}

export function downloadImportTemplate(typeKey, projectId) {
  const type = IMPORT_TYPES[typeKey]
  const project = getFtthProject(projectId)
  const rows = sampleRows(typeKey, projectId).map(r => Object.fromEntries(type.columns.map(c => [headerLabel(c), r[c.key] ?? ''])))
  const header = Object.fromEntries(type.columns.map(c => [headerLabel(c), '']))
  const instructions = [
    { Column: 'Import type', Required: '', Notes: type.label },
    { Column: 'Project', Required: '', Notes: project ? `${project.code} — ${project.name}` : '' },
    { Column: '', Required: '', Notes: 'The first sheet holds the data. Keep the header row; delete the 3 sample rows before uploading your own data.' },
    ...type.columns.map(c => ({ Column: c.label, Required: c.required ? 'Yes' : 'No', Notes: NOTES[typeKey]?.[c.key] ?? '' })),
  ]
  exportWorkbook(`FTTH_${typeKey}_import_template${project ? `_${project.code}` : ''}.xlsx`, [
    { name: type.label.slice(0, 31), rows: rows.length ? rows : [header] },
    { name: 'Instructions', rows: instructions },
  ])
}

// ── Error report ─────────────────────────────────────────────────────────

export function downloadErrorReport(typeKey, results, baseName = 'import') {
  const type = IMPORT_TYPES[typeKey]
  const rows = results.filter(r => ['Error', 'Duplicate', 'Unmatched'].includes(r.status)).map(r => ({
    'Row #': r.rowNo, Status: r.status, Reason: [...r.reasons, ...r.warnings].join(' | '),
    ...Object.fromEntries(type.columns.map(c => [c.label, r.values[c.key] ?? ''])),
  }))
  exportWorkbook(`${baseName.replace(/\.[^.]+$/, '')}_error_report.xlsx`, [{ name: 'Errors', rows }])
}
