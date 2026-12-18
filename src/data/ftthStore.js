// FTTH Projects store — the single source of truth for every FTTH network
// element in a residential/commercial project. F1 (this file's first cut)
// only carries the Project entity, master data and settings; towers, floors,
// FATs and ports are added in later steps and will hang off `project.id`.
//
// Rules this store follows (from the FTTH pre-build audit):
//   * Standalone: it does NOT reuse hierarchyStore's FAT / virtual-port data
//     and never writes FTTH data into Site Projects (saveSiteProject replaces
//     the whole record). The only writes into other stores are the one-time
//     Site/Location/OLT seed below, done through hierarchyStore's own save
//     functions.
//   * Import direction: this file may import projectStore, hierarchyStore,
//     areaMappingStore, auditLogStore, customersData and leadsStore. No
//     existing store may import this file — only pages and components.
//   * Every record has an immutable `id` (UUID), a human `code` that can be
//     corrected later, and an optional `legacyName`. The human code is NEVER
//     used as a foreign key — link by `id`.
//   * get / save / subscribe, immutable row replacement, logAudit on every
//     change (module 'FTTH').

import { logAudit } from './auditLogStore'
import hierarchyStore from './hierarchyStore'

// ── Master data ──────────────────────────────────────────────────────────

// Admin can add more later (saveFtthCityCode).
export const FTTH_CITY_CODES = [
  { code: 'MUM', name: 'Mumbai' },
  { code: 'NOI', name: 'Noida' },
  { code: 'GZB', name: 'Ghaziabad' },
  { code: 'GRN', name: 'Greater Noida' },
  { code: 'GGN', name: 'Gurugram' },
  { code: 'DEL', name: 'Delhi' },
  { code: 'BLR', name: 'Bengaluru' },
]

export const PROJECT_CATEGORIES = ['Residential', 'Commercial', 'IT/ITES', 'Mixed', 'Township/Villa', 'Hospital/Hotel']
export const SERVICES_OFFERED = ['BB', 'ILL', 'Both']

// Order matters — the project detail stepper and "Move to next stage" follow it.
export const LIFECYCLE_STAGES = [
  'Lead / Agreement', 'Survey', 'Design', 'Approval', 'Build',
  'QC / As-built', 'RFS', 'Live / Expansion', 'Decommission',
]
// "Live" for KPI purposes = RFS or any later stage except Decommission.
export const LIVE_STAGES = ['RFS', 'Live / Expansion']

// Used later by towers / FATs / ports / cables.
export const LIFECYCLE_STATUSES = ['Planned', 'Installed', 'Active', 'Faulty', 'Retired']

// Defaults — stored now, editable later via saveFtthSettings().
export const FTTH_SETTINGS = {
  ponCapGpon: 128,
  ponCapXgs: 256,
  reservationDays: 7,
  vacantDropDays: 90,
  maxDropLengthM: 35,
  fatWarnPct: 80,
  ductWarnPct: 40,
  ductBlockPct: 60,
  marginDb: 3,
  rxThresholdDbm: -27,
  splitterLossDb: { '1:2': 3.7, '1:4': 7.5, '1:8': 10.5, '1:16': 13.5, '1:32': 17.5, '1:64': 20.5 },
  fibreLossDbPerKm: 0.40,
  connectorLossDb: 0.5,
  spliceLossDb: 0.1,
  classBudgetDb: { 'B+': 28, 'C+': 32, N1: 29, N2: 31 },
}

// ── Helpers ──────────────────────────────────────────────────────────────

function newId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  // Non-secure-context fallback (e.g. plain-http LAN dev) — still RFC4122 v4 shaped.
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
    const r = (Math.random() * 16) | 0
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16)
  })
}

// Relative to "now" so seed data never goes stale.
function daysFromNow(n) {
  const d = new Date()
  d.setDate(d.getDate() + n)
  return d.toISOString().slice(0, 10)
}
const nowIso = () => new Date().toISOString()

// ── State ────────────────────────────────────────────────────────────────

let _cityCodes = [...FTTH_CITY_CODES]
let _settings = { ...FTTH_SETTINGS }

// Per-city serial counters. They only ever go up: codes are issued once and
// never reused, even if the project that held the code is deleted/renamed.
const _counters = {}

let _projects = []
let _towers = []
let _floors = []
let _shafts = []
let _units = []
const _listeners = []

function notify() {
  const snap = [..._projects]
  _listeners.forEach(fn => fn(snap))
}

export function subscribeFtth(fn) {
  _listeners.push(fn)
  return () => { const i = _listeners.indexOf(fn); if (i >= 0) _listeners.splice(i, 1) }
}

// ── City codes ───────────────────────────────────────────────────────────

export function getFtthCityCodes() { return _cityCodes }

export function getCityName(code) { return _cityCodes.find(c => c.code === code)?.name ?? code }

export function saveFtthCityCode({ code, name }) {
  const c = String(code ?? '').trim().toUpperCase()
  const n = String(name ?? '').trim()
  if (!/^[A-Z]{3}$/.test(c)) throw new Error('City code must be exactly 3 letters.')
  if (!n) throw new Error('City name is required.')
  const exists = _cityCodes.some(x => x.code === c)
  _cityCodes = exists ? _cityCodes.map(x => x.code === c ? { code: c, name: n } : x) : [..._cityCodes, { code: c, name: n }]
  notify()
  logAudit({ action: exists ? 'Edit' : 'Create', module: 'FTTH', details: `${exists ? 'Updated' : 'Added'} FTTH city code ${c} (${n})` })
  return { code: c, name: n }
}

// ── Settings ─────────────────────────────────────────────────────────────

export function getFtthSettings() { return _settings }

export function saveFtthSettings(patch) {
  _settings = {
    ..._settings, ...patch,
    splitterLossDb: { ..._settings.splitterLossDb, ...(patch.splitterLossDb ?? {}) },
    classBudgetDb: { ..._settings.classBudgetDb, ...(patch.classBudgetDb ?? {}) },
  }
  notify()
  logAudit({ action: 'Edit', module: 'FTTH', details: `Updated FTTH settings (${Object.keys(patch).join(', ') || 'no changes'})` })
  return _settings
}

// ── Project codes ────────────────────────────────────────────────────────

function formatCode(cityCode, serial) { return `${cityCode}${String(serial).padStart(4, '0')}` }

function codeInUse(code) { return _projects.some(p => p.code === code) }

// Next code that WOULD be issued — does not consume the counter. Skips any
// code already taken (e.g. one set by a manual correction).
export function previewNextProjectCode(cityCode) {
  if (!cityCode) return ''
  let serial = (_counters[cityCode] ?? 0) + 1
  while (codeInUse(formatCode(cityCode, serial))) serial += 1
  return formatCode(cityCode, serial)
}

// Consumes the counter. Called only from saveFtthProject for a brand-new project.
export function issueProjectCode(cityCode) {
  if (!cityCode) throw new Error('City is required to issue a project code.')
  let serial = (_counters[cityCode] ?? 0) + 1
  while (codeInUse(formatCode(cityCode, serial))) serial += 1
  _counters[cityCode] = serial
  return formatCode(cityCode, serial)
}

// ── Getters ──────────────────────────────────────────────────────────────

export function getFtthProjects() { return _projects }
export function getFtthProject(id) { return _projects.find(p => p.id === id) ?? null }
export function getFtthProjectByCode(code) { return _projects.find(p => p.code === code) ?? null }
// The FTTH project created from a given Site Project, if any.
export function getFtthProjectBySiteProject(siteProjectId) {
  return siteProjectId ? (_projects.find(p => p.siteProjectId === siteProjectId) ?? null) : null
}

// ── Validation ───────────────────────────────────────────────────────────

export function validateFtthProject(project) {
  const errors = {}
  if (!String(project.name ?? '').trim()) errors.name = 'Name is required.'
  if (!project.cityCode) errors.cityCode = 'City is required.'
  else if (!_cityCodes.some(c => c.code === project.cityCode)) errors.cityCode = 'Unknown city.'
  if (!project.category) errors.category = 'Category is required.'
  else if (!PROJECT_CATEGORIES.includes(project.category)) errors.category = 'Unknown category.'
  if (project.services && !SERVICES_OFFERED.includes(project.services)) errors.services = 'Unknown services option.'
  if (project.lifecycleStage && !LIFECYCLE_STAGES.includes(project.lifecycleStage)) errors.lifecycleStage = 'Unknown lifecycle stage.'
  if (project.totalHP !== '' && project.totalHP != null && (Number.isNaN(Number(project.totalHP)) || Number(project.totalHP) < 0)) errors.totalHP = 'Enter a valid number of homes passed.'
  if (project.code && _projects.some(p => p.code === project.code && p.id !== project.id)) errors.code = 'This code is already in use.'
  if (project.siteProjectId && _projects.some(p => p.siteProjectId === project.siteProjectId && p.id !== project.id)) {
    errors.siteProjectId = 'An FTTH project already exists for this Site Project.'
  }
  return errors
}

// ── Save ─────────────────────────────────────────────────────────────────

const EMPTY_AREA_REF = { state: '', district: '', area: '', locality: '' }

// Create or update. `by` is the acting user's display name (callers pass it —
// this store does not read the session). Throws Error(message) with a
// `.errors` map on validation failure. A new project gets a fresh UUID, its
// code is issued here (and only here), and stageHistory starts with its
// opening stage.
export function saveFtthProject(project, by = 'System') {
  const existing = project.id ? getFtthProject(project.id) : null
  const errors = validateFtthProject(project)
  if (Object.keys(errors).length) {
    const err = new Error(Object.values(errors)[0])
    err.errors = errors
    throw err
  }

  let saved
  if (existing) {
    saved = {
      ...existing,
      ...project,
      id: existing.id,                  // immutable
      cityCode: existing.cityCode,      // code is derived from the city — locked after creation
      createdAt: existing.createdAt,
      createdBy: existing.createdBy,
      stageHistory: existing.stageHistory,
      areaRef: { ...EMPTY_AREA_REF, ...(project.areaRef ?? existing.areaRef) },
      updatedAt: nowIso(),
    }
    // Stage changes go through setLifecycleStage so they're always logged in history.
    saved.lifecycleStage = existing.lifecycleStage
    _projects = _projects.map(p => p.id === existing.id ? saved : p)
  } else {
    const stage = project.lifecycleStage || LIFECYCLE_STAGES[0]
    const at = nowIso()
    const code = issueProjectCode(project.cityCode)
    saved = {
      geo: { lat: null, lng: null }, gisPolygon: [], totalHP: 0, services: 'Both',
      homePopId: null, siteProjectId: null, hierarchySiteId: null,
      legacyName: '', notes: '', developer: '', address: '', rfsDate: null,
      ...project,
      areaRef: { ...EMPTY_AREA_REF, ...(project.areaRef ?? {}) },
      totalHP: Number(project.totalHP) || 0,
      lifecycleStage: stage,
      stageHistory: [{ stage, at, by, note: 'Project created' }],
      id: newId(),
      code,
      createdAt: at, updatedAt: at, createdBy: by,
    }
    _projects = [..._projects, saved]
  }
  if (typeof saved.totalHP !== 'number') saved.totalHP = Number(saved.totalHP) || 0
  notify()
  logAudit({
    action: existing ? 'Edit' : 'Create', module: 'FTTH',
    details: `${existing ? 'Updated' : 'Created'} FTTH project ${saved.name} (${saved.code})`,
  })
  return saved
}

// Moves a project to any valid stage (forward or back) and records it.
export function setLifecycleStage(id, stage, { by = 'System', note = '' } = {}) {
  const project = getFtthProject(id)
  if (!project) return null
  if (!LIFECYCLE_STAGES.includes(stage)) throw new Error('Unknown lifecycle stage.')
  if (project.lifecycleStage === stage) return project
  const at = nowIso()
  const saved = {
    ...project,
    lifecycleStage: stage,
    stageHistory: [...project.stageHistory, { stage, at, by, note: note.trim() }],
    updatedAt: at,
  }
  _projects = _projects.map(p => p.id === id ? saved : p)
  notify()
  logAudit({
    action: 'Edit', module: 'FTTH',
    details: `FTTH project ${project.code} stage ${project.lifecycleStage} → ${stage}${note.trim() ? ` (${note.trim()})` : ''}`,
  })
  return saved
}

// ── Location tree: Tower → Floor → Shaft / Unit (F2) ─────────────────────
// Everything below links by `id` only (tower.projectId, floor.towerId,
// unit.floorId/towerId/projectId, shaft.floorFromId/floorToId). The human
// `code` on each record is display-only and may be corrected later.

export const TOWER_TYPES = ['Tower', 'Villa-Row']
export const SHAFT_TYPES = ['LV vertical', 'Horizontal', 'ILL-dedicated']
export const DUCT_SIZES_MM = [32, 40]
export const DUCT_USES = ['BB', 'ILL']
export const UNIT_TYPES = ['Flat', 'Office', 'Shop', 'Common Area']
export const UNIT_STATUSES = ['Passed', 'Lead', 'Connected', 'Disconnected']
// Units of these types count as Homes Passed (HP).
export const HP_UNIT_TYPES = ['Flat', 'Office', 'Shop']
export const UNIT_CODE_PATTERNS = [
  { value: '{FLOOR}{NN}', label: '{FLOOR}{NN} — 0701, 0702…' },
  { value: '{TOWER}-{FLOOR}{NN}', label: '{TOWER}-{FLOOR}{NN} — A-0701…' },
  { value: '{NNN}', label: '{NNN} — running number (001, 002…)' },
]

const TOWER_CODE_RE = /^[A-Za-z0-9]{1,4}$/

// Sort number so B2 < B1 < GF < UG < 01 … < TR.
export function floorSeq(code) {
  const b = /^B(\d+)$/.exec(code)
  if (b) return -Number(b[1])
  if (code === 'GF' || code === 'FGF') return 0
  if (code === 'UG') return 0.5
  if (code === 'TR') return 1000
  if (/^\d+$/.test(code)) return Number(code)
  return 500
}

// Floor codes for a tower's shape: B<n>…B1, GF (FGF for a villa row),
// 01…<floorsAbove>, then TR when there is a terrace.
function floorCodesFor(type, { floorsBelow, floorsAbove, hasTerrace }) {
  const codes = []
  for (let i = Number(floorsBelow) || 0; i >= 1; i--) codes.push(`B${i}`)
  codes.push(type === 'Villa-Row' ? 'FGF' : 'GF')
  for (let i = 1; i <= (Number(floorsAbove) || 0); i++) codes.push(String(i).padStart(2, '0'))
  if (hasTerrace) codes.push('TR')
  return codes
}

const bySeq = (a, b) => a.seq - b.seq

// ── Getters ──────────────────────────────────────────────────────────────

export function getTowers(projectId) {
  return _towers.filter(t => t.projectId === projectId).sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true }))
}
export function getTower(id) { return _towers.find(t => t.id === id) ?? null }
export function getFloors(towerId) { return _floors.filter(f => f.towerId === towerId).sort(bySeq) }
export function getFloor(id) { return _floors.find(f => f.id === id) ?? null }
export function getShafts(towerId) {
  return _shafts.filter(s => s.towerId === towerId).sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true }))
}
export function getUnits({ towerId, floorId, projectId } = {}) {
  return _units.filter(u =>
    (!towerId || u.towerId === towerId) && (!floorId || u.floorId === floorId) && (!projectId || u.projectId === projectId))
}
export function getUnit(id) { return _units.find(u => u.id === id) ?? null }

// Placeholder until F3 introduces FAT boxes: a tower with any FAT can't be deleted.
function towerHasFats() { return false }

// Per-tower roll-up for the tower cards.
export function getTowerSummary(towerId) {
  const floors = getFloors(towerId)
  const units = getUnits({ towerId })
  const hp = units.filter(u => HP_UNIT_TYPES.includes(u.type))
  const connected = hp.filter(u => u.status === 'Connected').length
  return {
    floorCount: floors.length,
    floorRange: floors.length ? (floors.length === 1 ? floors[0].code : `${floors[0].code}–${floors[floors.length - 1].code}`) : '—',
    unitCount: units.length,
    hp: hp.length,
    shaftCount: _shafts.filter(s => s.towerId === towerId).length,
    connected,
    connectedPct: hp.length ? Math.round((connected / hp.length) * 100) : 0,
  }
}

// Project totals. HP = units of type Flat / Office / Shop.
export function getProjectCapacity(projectId) {
  const towers = _towers.filter(t => t.projectId === projectId)
  const towerIds = new Set(towers.map(t => t.id))
  const floors = _floors.filter(f => towerIds.has(f.towerId))
  const units = _units.filter(u => u.projectId === projectId)
  const byStatus = Object.fromEntries(UNIT_STATUSES.map(s => [s, 0]))
  const byType = Object.fromEntries(UNIT_TYPES.map(t => [t, 0]))
  units.forEach(u => { byStatus[u.status] += 1; byType[u.type] += 1 })
  const hpUnits = units.filter(u => HP_UNIT_TYPES.includes(u.type))
  const connected = hpUnits.filter(u => u.status === 'Connected').length
  const leads = hpUnits.filter(u => u.status === 'Lead').length
  return {
    towers: towers.length, floors: floors.length, units: units.length,
    hp: hpUnits.length, connected, leads,
    penetrationPct: hpUnits.length ? Math.round((connected / hpUnits.length) * 1000) / 10 : 0,
    byStatus, byType,
  }
}

// ── Internal mutators (no audit — used by the public ones and the seed) ──

function syncFloorCounts(towerId) {
  const counts = {}
  _units.forEach(u => { if (u.towerId === towerId) counts[u.floorId] = (counts[u.floorId] ?? 0) + 1 })
  _floors = _floors.map(f => f.towerId === towerId && f.unitsCount !== (counts[f.id] ?? 0) ? { ...f, unitsCount: counts[f.id] ?? 0 } : f)
}

function planFloors(tower, opts) {
  const existing = new Set(_floors.filter(f => f.towerId === tower.id).map(f => f.code))
  const wanted = floorCodesFor(tower.type, opts)
  return { toCreate: wanted.filter(c => !existing.has(c)), skipped: wanted.filter(c => existing.has(c)) }
}

function createFloors(towerId, codes) {
  const rows = codes.map(code => ({ id: newId(), towerId, code, seq: floorSeq(code), unitsCount: 0 }))
  _floors = [..._floors, ...rows]
  return rows
}

// Unit-code builder. Floors that are not plain numbers (B2/B1/GF/UG/TR/FGF)
// use their code in place of the number — GF01, GF02… — even for {NNN}.
function buildUnitCode(pattern, { towerCode, floorCode, n, pad, running }) {
  const NN = String(n).padStart(pad, '0')
  if (pattern === '{NNN}') return /^\d+$/.test(floorCode) ? String(running).padStart(3, '0') : `${floorCode}${NN}`
  return pattern.replace('{TOWER}', towerCode).replace('{FLOOR}', floorCode).replace('{NN}', NN)
}

function planUnits(tower, { floorIds, unitsPerFloor, pattern }) {
  const perFloor = Math.max(0, Math.min(500, Number(unitsPerFloor) || 0))
  const pad = perFloor > 99 ? 3 : 2
  const floors = getFloors(tower.id).filter(f => !floorIds || floorIds === 'all' || floorIds.includes(f.id))
  const taken = new Set(_units.filter(u => u.towerId === tower.id).map(u => u.code.toLowerCase()))
  let running = 1 + Math.max(0, ..._units.filter(u => u.towerId === tower.id && /^\d+$/.test(u.code)).map(u => Number(u.code)))
  const items = []
  let skipped = 0
  floors.forEach(f => {
    for (let n = 1; n <= perFloor; n++) {
      const code = buildUnitCode(pattern, { towerCode: tower.code, floorCode: f.code, n, pad, running })
      if (pattern === '{NNN}' && /^\d+$/.test(f.code)) running += 1
      if (taken.has(code.toLowerCase())) { skipped += 1; continue }
      taken.add(code.toLowerCase())
      items.push({ floorId: f.id, code })
    }
  })
  return { items, skipped, floorCount: floors.length }
}

function createUnits(tower, items, type) {
  const rows = items.map(it => ({
    id: newId(), floorId: it.floorId, towerId: tower.id, projectId: tower.projectId, code: it.code,
    type, status: 'Passed', coveringFatId: null, estDropLengthM: null, legacyName: '',
  }))
  _units = [..._units, ...rows]
  syncFloorCounts(tower.id)
  return rows
}

function fail(errors) {
  const err = new Error(Object.values(errors)[0])
  err.errors = errors
  throw err
}

// ── Towers ───────────────────────────────────────────────────────────────

function validateTower(t) {
  const errors = {}
  const code = String(t.code ?? '').trim()
  if (!TOWER_CODE_RE.test(code)) errors.code = 'Code must be 1–4 letters or digits.'
  else if (_towers.some(x => x.projectId === t.projectId && x.id !== t.id && x.code.toLowerCase() === code.toLowerCase())) errors.code = 'This code is already used in the project.'
  if (!String(t.name ?? '').trim()) errors.name = 'Name is required.'
  if (!TOWER_TYPES.includes(t.type)) errors.type = 'Pick a type.'
  const below = Number(t.floorsBelow) || 0
  const above = Number(t.floorsAbove) || 0
  if (below < 0 || below > 9 || !Number.isInteger(below)) errors.floorsBelow = 'Enter 0–9.'
  if (above < 0 || above > 99 || !Number.isInteger(above)) errors.floorsAbove = 'Enter 0–99.'
  if (t.status && !LIFECYCLE_STATUSES.includes(t.status)) errors.status = 'Unknown status.'
  return errors
}

export function saveTower(tower) {
  const project = getFtthProject(tower.projectId)
  if (!project) throw new Error('Project not found.')
  const existing = tower.id ? getTower(tower.id) : null
  const errors = validateTower({ ...tower, code: String(tower.code ?? '').trim().toUpperCase() })
  if (Object.keys(errors).length) fail(errors)

  const at = nowIso()
  const base = {
    code: String(tower.code).trim().toUpperCase(),
    name: tower.name.trim(),
    type: tower.type,
    floorsBelow: Number(tower.floorsBelow) || 0,
    floorsAbove: Number(tower.floorsAbove) || 0,
    hasTerrace: !!tower.hasTerrace,
    entryGeo: { lat: tower.entryGeo?.lat ?? null, lng: tower.entryGeo?.lng ?? null },
    entryFmsNote: (tower.entryFmsNote ?? '').trim(),
    status: tower.status || 'Planned',
    legacyName: (tower.legacyName ?? '').trim(),
  }
  let saved
  if (existing) {
    saved = { ...existing, ...base, id: existing.id, projectId: existing.projectId, createdAt: existing.createdAt, updatedAt: at }
    _towers = _towers.map(t => t.id === existing.id ? saved : t)
  } else {
    saved = { ...base, id: newId(), projectId: tower.projectId, createdAt: at, updatedAt: at }
    _towers = [..._towers, saved]
  }
  notify()
  logAudit({ action: existing ? 'Edit' : 'Create', module: 'FTTH', details: `${existing ? 'Updated' : 'Added'} tower ${saved.code} (${saved.name}) in project ${project.code}` })
  return saved
}

export function deleteTower(id) {
  const tower = getTower(id)
  if (!tower) return
  const active = _units.filter(u => u.towerId === id && (u.status === 'Lead' || u.status === 'Connected')).length
  if (active > 0) throw new Error(`Tower ${tower.code} has ${active} unit(s) with status Lead/Connected and can't be deleted.`)
  if (towerHasFats(id)) throw new Error(`Tower ${tower.code} has FAT boxes and can't be deleted.`)
  _towers = _towers.filter(t => t.id !== id)
  _floors = _floors.filter(f => f.towerId !== id)
  _shafts = _shafts.filter(s => s.towerId !== id)
  _units = _units.filter(u => u.towerId !== id)
  notify()
  logAudit({ action: 'Delete', module: 'FTTH', details: `Deleted tower ${tower.code} (${tower.name}) from project ${getFtthProject(tower.projectId)?.code ?? tower.projectId}` })
}

// ── Floors ───────────────────────────────────────────────────────────────

// What generateFloors WOULD do — nothing is written.
export function previewGenerateFloors(towerId, opts) {
  const tower = getTower(towerId)
  return tower ? planFloors(tower, opts) : { toCreate: [], skipped: [] }
}

// Creates the floor rows with correct codes + seq. Floors that already exist
// (same code in the tower) are never duplicated.
export function generateFloors(towerId, { floorsBelow, floorsAbove, hasTerrace }) {
  const tower = getTower(towerId)
  if (!tower) throw new Error('Tower not found.')
  const plan = planFloors(tower, { floorsBelow, floorsAbove, hasTerrace })
  const rows = createFloors(towerId, plan.toCreate)
  if (rows.length) {
    notify()
    logAudit({ action: 'Create', module: 'FTTH', details: `Generated ${rows.length} floor(s) for tower ${tower.code} (${plan.skipped.length} already existed)` })
  }
  return { created: rows, skipped: plan.skipped }
}

// ── Shafts ───────────────────────────────────────────────────────────────

export function saveShaft(shaft) {
  const tower = getTower(shaft.towerId)
  if (!tower) throw new Error('Tower not found.')
  const existing = shaft.id ? _shafts.find(s => s.id === shaft.id) : null
  // Shaft codes are fixed per tower — an existing shaft keeps its code.
  const code = existing ? existing.code : String(shaft.code ?? '').trim().toUpperCase()
  const errors = {}
  if (!/^[A-Z][A-Z0-9]{0,3}$/.test(code)) errors.code = 'Shaft code is required (e.g. S1, H1).'
  else if (_shafts.some(s => s.towerId === tower.id && s.id !== shaft.id && s.code.toLowerCase() === code.toLowerCase())) errors.code = 'This shaft code is already used in the tower.'
  if (!SHAFT_TYPES.includes(shaft.type)) errors.type = 'Pick a shaft type.'
  const from = shaft.floorFromId ? getFloor(shaft.floorFromId) : null
  const to = shaft.floorToId ? getFloor(shaft.floorToId) : null
  if (shaft.floorFromId && (!from || from.towerId !== tower.id)) errors.floorFromId = 'Floor does not belong to this tower.'
  if (shaft.floorToId && (!to || to.towerId !== tower.id)) errors.floorToId = 'Floor does not belong to this tower.'
  if (from && to && from.seq > to.seq) errors.floorToId = '"To" floor must be at or above the "From" floor.'
  const ducts = (shaft.ducts ?? []).map(d => ({ sizeMm: Number(d.sizeMm), use: d.use }))
  if (ducts.some(d => !DUCT_SIZES_MM.includes(d.sizeMm) || !DUCT_USES.includes(d.use))) errors.ducts = 'Each duct needs a size (32/40 mm) and a use (BB/ILL).'
  if (Object.keys(errors).length) fail(errors)

  const saved = {
    id: existing?.id ?? newId(), towerId: tower.id, code, type: shaft.type,
    floorFromId: shaft.floorFromId || null, floorToId: shaft.floorToId || null,
    ducts, photoName: shaft.photoName || null,
  }
  _shafts = existing ? _shafts.map(s => s.id === existing.id ? saved : s) : [..._shafts, saved]
  notify()
  logAudit({ action: existing ? 'Edit' : 'Create', module: 'FTTH', details: `${existing ? 'Updated' : 'Added'} shaft ${saved.code} (${saved.type}) in tower ${tower.code}` })
  return saved
}

// ── Units ────────────────────────────────────────────────────────────────

export function previewGenerateUnits(towerId, opts) {
  const tower = getTower(towerId)
  if (!tower) return { toCreate: 0, skipped: 0, sample: [], floorCount: 0 }
  const plan = planUnits(tower, opts)
  return { toCreate: plan.items.length, skipped: plan.skipped, sample: plan.items.slice(0, 3).map(i => i.code), floorCount: plan.floorCount }
}

// opts: { floorIds: string[] | 'all', unitsPerFloor, pattern, type }
export function generateUnits(towerId, opts) {
  const tower = getTower(towerId)
  if (!tower) throw new Error('Tower not found.')
  const type = UNIT_TYPES.includes(opts.type) ? opts.type : 'Flat'
  const plan = planUnits(tower, opts)
  const rows = createUnits(tower, plan.items, type)
  if (rows.length) {
    notify()
    logAudit({ action: 'Create', module: 'FTTH', details: `Generated ${rows.length} ${type} unit(s) for tower ${tower.code} (${plan.skipped} skipped, already existed)` })
  }
  return { created: rows, skipped: plan.skipped }
}

// Create or update one unit. Floor/tower/project links are validated by id.
export function saveUnit(unit) {
  const existing = unit.id ? getUnit(unit.id) : null
  const floor = getFloor(unit.floorId ?? existing?.floorId)
  if (!floor) throw new Error('Floor not found.')
  const tower = getTower(floor.towerId)
  const code = String(unit.code ?? existing?.code ?? '').trim()
  const type = unit.type ?? existing?.type ?? 'Flat'
  const status = unit.status ?? existing?.status ?? 'Passed'
  const errors = {}
  if (!code) errors.code = 'Unit code is required.'
  else if (_units.some(u => u.towerId === tower.id && u.id !== unit.id && u.code.toLowerCase() === code.toLowerCase())) errors.code = 'This unit code already exists in the tower.'
  if (!UNIT_TYPES.includes(type)) errors.type = 'Unknown unit type.'
  if (!UNIT_STATUSES.includes(status)) errors.status = 'Unknown unit status.'
  if (Object.keys(errors).length) fail(errors)

  const saved = existing
    ? { ...existing, ...unit, id: existing.id, code, type, status, floorId: floor.id, towerId: tower.id, projectId: tower.projectId }
    : { coveringFatId: null, estDropLengthM: null, legacyName: '', ...unit, id: newId(), code, type, status, floorId: floor.id, towerId: tower.id, projectId: tower.projectId }
  _units = existing ? _units.map(u => u.id === existing.id ? saved : u) : [..._units, saved]
  syncFloorCounts(tower.id)
  notify()
  const statusNote = existing && existing.status !== saved.status ? ` — status ${existing.status} → ${saved.status}` : ''
  logAudit({ action: existing ? 'Edit' : 'Create', module: 'FTTH', details: `${existing ? 'Updated' : 'Added'} unit ${saved.code} in tower ${tower.code}${statusNote}` })
  return saved
}

// Applies the same status and/or type to many units at once.
export function bulkUpdateUnits(unitIds, patch) {
  const ids = new Set(unitIds)
  const next = {}
  if (patch.status) {
    if (!UNIT_STATUSES.includes(patch.status)) throw new Error('Unknown unit status.')
    next.status = patch.status
  }
  if (patch.type) {
    if (!UNIT_TYPES.includes(patch.type)) throw new Error('Unknown unit type.')
    next.type = patch.type
  }
  const touched = _units.filter(u => ids.has(u.id))
  if (!touched.length || !Object.keys(next).length) return []
  _units = _units.map(u => ids.has(u.id) ? { ...u, ...next } : u)
  notify()
  logAudit({ action: 'Edit', module: 'FTTH', details: `Bulk-updated ${touched.length} unit(s): ${Object.entries(next).map(([k, v]) => `${k}=${v}`).join(', ')}` })
  return _units.filter(u => ids.has(u.id))
}

// ── Location-tree seed (no audit entries, like the project seed) ─────────

function seedTower(projectId, t, floorOpts) {
  const at = nowIso()
  const tower = {
    id: newId(), projectId, code: t.code, name: t.name, type: t.type || 'Tower',
    floorsBelow: floorOpts.floorsBelow, floorsAbove: floorOpts.floorsAbove, hasTerrace: !!floorOpts.hasTerrace,
    entryGeo: t.entryGeo ?? { lat: null, lng: null }, entryFmsNote: t.entryFmsNote ?? '',
    status: t.status ?? 'Planned', legacyName: '', createdAt: at, updatedAt: at,
  }
  _towers = [..._towers, tower]
  createFloors(tower.id, floorCodesFor(tower.type, floorOpts))
  return tower
}

function seedUnitsOnFloors(tower, floorCodes, perFloor, pattern, type, statusFn) {
  const ids = getFloors(tower.id).filter(f => floorCodes.includes(f.code)).map(f => f.id)
  const plan = planUnits(tower, { floorIds: ids, unitsPerFloor: perFloor, pattern })
  const rows = createUnits(tower, plan.items, type)
  if (statusFn) {
    const status = new Map(rows.map((u, i) => [u.id, statusFn(i)]))
    _units = _units.map(u => status.has(u.id) ? { ...u, status: status.get(u.id) } : u)
  }
}

function seedShaft(tower, code, type, fromCode, toCode, ducts) {
  const floors = getFloors(tower.id)
  _shafts = [..._shafts, {
    id: newId(), towerId: tower.id, code, type,
    floorFromId: floors.find(f => f.code === fromCode)?.id ?? null,
    floorToId: floors.find(f => f.code === toCode)?.id ?? null,
    ducts, photoName: null,
  }]
}

// Deterministic spread: ~15 Connected and 4 Lead per 160-flat tower.
const seedStatus = i => (i % 11 === 3 ? 'Connected' : i % 40 === 9 ? 'Lead' : 'Passed')

function seedLocationTree() {
  const mum1 = _projects.find(p => p.code === 'MUM0001')
  const mum2 = _projects.find(p => p.code === 'MUM0002')
  const upper = Array.from({ length: 10 }, (_, i) => String(i + 1).padStart(2, '0'))

  if (mum1) {
    const a = seedTower(mum1.id, { code: 'A', name: 'Tower A', status: 'Installed', entryGeo: { lat: 19.1138, lng: 72.8695 }, entryFmsNote: 'Entry from main gate, FMS in basement meter room' },
      { floorsBelow: 1, floorsAbove: 10, hasTerrace: true })
    seedUnitsOnFloors(a, upper, 16, '{TOWER}-{FLOOR}{NN}', 'Flat', seedStatus)
    seedShaft(a, 'S1', 'LV vertical', 'B1', 'TR', [{ sizeMm: 40, use: 'BB' }, { sizeMm: 32, use: 'ILL' }])

    const h = seedTower(mum1.id, { code: 'H1', name: 'Tower H1', status: 'Planned', entryGeo: { lat: 19.1133, lng: 72.8701 } },
      { floorsBelow: 0, floorsAbove: 10, hasTerrace: false })
    seedUnitsOnFloors(h, upper, 16, '{TOWER}-{FLOOR}{NN}', 'Flat', seedStatus)
    seedShaft(h, 'S1', 'LV vertical', 'GF', '10', [{ sizeMm: 40, use: 'BB' }])
    seedShaft(h, 'S2', 'LV vertical', 'GF', '10', [{ sizeMm: 40, use: 'BB' }])
  }

  if (mum2) {
    const t1 = seedTower(mum2.id, { code: 'T1', name: 'Main Block', status: 'Planned' },
      { floorsBelow: 0, floorsAbove: 6, hasTerrace: false })
    seedUnitsOnFloors(t1, ['GF', ...upper.slice(0, 6)], 8, '{FLOOR}{NN}', 'Office', null)
    seedShaft(t1, 'S1', 'LV vertical', 'GF', '06', [{ sizeMm: 40, use: 'BB' }])
    seedShaft(t1, 'I1', 'ILL-dedicated', 'GF', '06', [{ sizeMm: 40, use: 'ILL' }])
  }
}

// ── Seed ─────────────────────────────────────────────────────────────────
// Seed rows bypass issueProjectCode/validation on purpose: codes are fixed
// literals, and the per-city counters are bumped past them afterwards so a
// live-created project never collides. No audit entries are written for the
// project seed (same "no spurious boot-time audit noise" convention as
// popStore.js).

function seedProject(p) {
  const at = nowIso()
  const history = p.stageHistory.map(h => ({ ...h, by: 'System' }))
  return {
    gisPolygon: [], homePopId: null, siteProjectId: null, hierarchySiteId: null, legacyName: '', notes: '',
    createdBy: 'System', createdAt: at, updatedAt: at,
    ...p, stageHistory: history,
  }
}

// One hierarchy Site + Location + 8-port GPON OLT for MUM0001, created once at
// module init through hierarchyStore's own save functions. `site.siteProjectId`
// is left null. A Mumbai region + site group are created first so the Site
// doesn't hang off the Noida seed hierarchy. Guarded by name so a second
// evaluation (e.g. HMR) reuses what is already there.
function seedHierarchyForAndheriHeights() {
  const SITE_NAME = 'Andheri Heights'
  const existingSite = hierarchyStore.getSites().find(s => s.name === SITE_NAME)
  if (existingSite) return existingSite.id

  let region = hierarchyStore.getRegions().find(r => r.code === 'MUM')
  if (!region) region = hierarchyStore.saveRegion({ name: 'Mumbai', code: 'MUM', description: 'Mumbai metropolitan region', status: 'Active' })
  let group = hierarchyStore.getSiteGroups(region.id).find(g => g.name === 'Andheri East Cluster')
  if (!group) group = hierarchyStore.saveSiteGroup({ name: 'Andheri East Cluster', regionId: region.id, description: '', status: 'Active' })

  const site = hierarchyStore.saveSite({
    name: SITE_NAME, siteGroupId: group.id,
    address: 'Andheri Heights, Andheri East, Mumbai',
    geo: { lat: 19.1136, lng: 72.8697 }, status: 'Under Construction',
  })
  const location = hierarchyStore.saveLocation({ name: 'Tower A Server Room', siteId: site.id, description: 'OLT room for Andheri Heights' })
  hierarchyStore.saveOLT({
    name: 'OLT-MUM0001-01', locationId: location.id, type: 'GPON', portCount: 8,
    model: 'Syrotech SY-GPON-1040', status: 'Active',
  })
  return site.id
}

function initSeed() {
  const andheriSiteId = seedHierarchyForAndheriHeights()

  _projects = [
    seedProject({
      id: newId(), code: 'MUM0001', name: 'Andheri Heights', cityCode: 'MUM', category: 'Residential',
      developer: 'Skyline Developers', address: 'Andheri Heights, Marol, Andheri East, Mumbai',
      areaRef: { state: 'Maharashtra', district: 'Mumbai Suburban', area: 'Mumbai', locality: 'Andheri East' },
      geo: { lat: 19.1136, lng: 72.8697 }, totalHP: 320, services: 'Both',
      lifecycleStage: 'Build', rfsDate: daysFromNow(75),
      hierarchySiteId: andheriSiteId,
      notes: 'Four-tower residential complex. Backbone laid; tower risers in progress.',
      stageHistory: [
        { stage: 'Lead / Agreement', at: new Date(Date.now() - 150 * 864e5).toISOString(), note: 'Society agreement signed' },
        { stage: 'Survey',           at: new Date(Date.now() - 120 * 864e5).toISOString(), note: '' },
        { stage: 'Design',           at: new Date(Date.now() - 90 * 864e5).toISOString(),  note: '' },
        { stage: 'Approval',         at: new Date(Date.now() - 60 * 864e5).toISOString(),  note: 'Design approved' },
        { stage: 'Build',            at: new Date(Date.now() - 30 * 864e5).toISOString(),  note: 'Civil work started' },
      ],
    }),
    seedProject({
      id: newId(), code: 'MUM0002', name: 'Lokhandwala Tech Park', cityCode: 'MUM', category: 'IT/ITES',
      developer: 'Lokhandwala Infrastructure', address: 'Lokhandwala Complex, Andheri West, Mumbai',
      areaRef: { state: 'Maharashtra', district: 'Mumbai Suburban', area: 'Mumbai', locality: 'Andheri West' },
      geo: { lat: 19.1368, lng: 72.8280 }, totalHP: 180, services: 'Both',
      lifecycleStage: 'Design', rfsDate: daysFromNow(150), homePopId: 'POP-002',
      notes: 'Enterprise floors; ILL demand expected on towers 1-2.',
      stageHistory: [
        { stage: 'Lead / Agreement', at: new Date(Date.now() - 70 * 864e5).toISOString(), note: '' },
        { stage: 'Survey',           at: new Date(Date.now() - 40 * 864e5).toISOString(), note: 'Survey complete' },
        { stage: 'Design',           at: new Date(Date.now() - 10 * 864e5).toISOString(), note: '' },
      ],
    }),
  ]

  _projects.forEach(p => {
    const serial = parseInt(p.code.slice(p.cityCode.length), 10)
    if (!Number.isNaN(serial)) _counters[p.cityCode] = Math.max(_counters[p.cityCode] ?? 0, serial)
  })

  seedLocationTree()
}

initSeed()
