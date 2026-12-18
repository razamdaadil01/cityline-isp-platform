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
import { CUSTOMERS, updateCustomer } from './customersData'
import { getLeads, saveLead } from './leadsStore'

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
let _fats = []
let _fatPorts = []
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
function towerHasFats(towerId) { return _fats.some(f => f.towerId === towerId) }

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
    // 4 shops on the ground floor with no FAT yet — shows as an uncovered floor in the Tower Grid.
    seedUnitsOnFloors(h, ['GF'], 4, '{TOWER}-{FLOOR}{NN}', 'Shop', null)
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

// ── FAT register + FAT ports (F3) ─────────────────────────────────────────
// A FAT's identity (id/code/shortLabel) comes ONLY from where it physically
// sits: project, tower, mount floor, shaft, seq. The linked PON port and the
// S1 label are attributes shown next to the id — re-linking never touches it.

export const FAT_RATIOS = ['1:8', '1:16', '1:32']
export const FAT_STAGES = ['S2', 'S3']
export const FAT_PHYSICAL_PORTS = [8, 16, 32]
export const FAT_STATUSES = ['Planned', 'Installed', 'Active', 'Faulty', 'Retired']
export const PORT_STATES = ['Free', 'Reserved', 'Active', 'Suspended', 'Vacant', 'Faulty']
export const USED_PORT_STATES = ['Reserved', 'Active', 'Suspended', 'Vacant']
export const WAVELENGTHS_NM = [1310, 1490, 1550]

const ratioOutputs = r => Number(String(r).split(':')[1]) || 0
const pad2 = v => String(v).padStart(2, '0')
const floorTag = floorCode => `F${String(floorCode).padStart(2, '0')}`
const isUsed = p => USED_PORT_STATES.includes(p.state)

function fatLabels(project, tower, floor, shaft, seq) {
  const shortLabel = `${tower.code}-${floorTag(floor.code)}-${shaft.code}-${pad2(seq)}`
  return { shortLabel, code: `${project.code}-${shortLabel}` }
}

// Deterministic 8–30 m estimate from the unit code (seed / default only).
function estDropFor(code) {
  let h = 0
  for (let i = 0; i < code.length; i++) h = (h * 31 + code.charCodeAt(i)) >>> 0
  return 8 + (h % 23)
}

// ── Getters (reads auto-release expired reservations) ───────────────────

export function getFats(projectId) {
  expireReservations()
  return _fats.filter(f => f.projectId === projectId).sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true }))
}
export function getFat(id) { return _fats.find(f => f.id === id) ?? null }
export function getFatByCode(code) { return _fats.find(f => f.code === code) ?? null }
export function getFatPorts(fatId) {
  expireReservations()
  return _fatPorts.filter(p => p.fatId === fatId).sort((a, b) => a.portNo - b.portNo)
}
export function getFatPort(id) { expireReservations(); return _fatPorts.find(p => p.id === id) ?? null }

// The used port serving a unit (if any).
export function getUnitPort(unitId) {
  expireReservations()
  return _fatPorts.find(p => p.unitId === unitId && isUsed(p)) ?? null
}

export function getFatUsage(fatId) {
  expireReservations()
  const fat = getFat(fatId)
  const ports = _fatPorts.filter(p => p.fatId === fatId)
  const byState = Object.fromEntries(PORT_STATES.map(s => [s, 0]))
  ports.forEach(p => { byState[p.state] += 1 })
  const capacity = fat?.portCapacity ?? ports.length
  const used = ports.filter(isUsed).length
  return { capacity, used, free: byState.Free, faulty: byState.Faulty, pct: capacity ? Math.round((used / capacity) * 100) : 0, byState }
}

export function isDropOverLimit(port) {
  return port?.dropLengthM != null && Number(port.dropLengthM) > _settings.maxDropLengthM
}

export function getProjectFatSummary(projectId) {
  const fats = getFats(projectId)
  let totalPorts = 0, used = 0, free = 0, faulty = 0, warn = 0, drops = 0
  fats.forEach(f => {
    const u = getFatUsage(f.id)
    totalPorts += u.capacity; used += u.used; free += u.free; faulty += u.faulty
    if (u.pct >= _settings.fatWarnPct) warn += 1
    drops += _fatPorts.filter(p => p.fatId === f.id && isUsed(p) && isDropOverLimit(p)).length
  })
  return {
    fats: fats.length, totalPorts, used, free, faulty,
    utilPct: totalPorts ? Math.round((used / totalPorts) * 100) : 0, fatsWarn: warn, dropsOver: drops,
  }
}

// PON ports selectable for a project: every PON port of the OLTs under its hierarchy site.
export function getProjectPonPorts(projectId) {
  const project = getFtthProject(projectId)
  if (!project?.hierarchySiteId) return []
  const locIds = hierarchyStore.getLocations(project.hierarchySiteId).map(l => l.id)
  const out = []
  hierarchyStore.getOLTs().filter(o => locIds.includes(o.locationId)).forEach(olt => {
    hierarchyStore.getPONPorts(olt.id).forEach(pp => out.push({
      id: pp.id, oltId: olt.id, oltName: olt.name, portNumber: pp.portNumber, label: `${olt.name} · PON ${pad2(pp.portNumber)}`,
    }))
  })
  return out.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true }))
}

export function describePonPort(ponPortId) {
  if (!ponPortId) return ''
  const pp = hierarchyStore.getPONPorts().find(p => p.id === ponPortId)
  if (!pp) return ponPortId
  const olt = hierarchyStore.getOLTs().find(o => o.id === pp.oltId)
  return `${olt?.name ?? pp.oltId} · PON ${pad2(pp.portNumber)}`
}

// Live code preview for the Add FAT modal.
export function previewFatCode(projectId, towerId, shaftId, floorId) {
  const project = getFtthProject(projectId), tower = getTower(towerId), shaft = _shafts.find(s => s.id === shaftId), floor = getFloor(floorId)
  if (!project || !tower || !shaft || !floor) return null
  const seq = nextFatSeq(shaftId, floorId)
  return { seq, ...fatLabels(project, tower, floor, shaft, seq) }
}
function nextFatSeq(shaftId, floorId) {
  const used = _fats.filter(f => f.shaftId === shaftId && f.mountFloorId === floorId).map(f => f.seq)
  return (used.length ? Math.max(...used) : 0) + 1
}

// ── Internals ────────────────────────────────────────────────────────────

function mkPort(fatId, portNo) {
  return {
    id: newId(), fatId, portNo, state: 'Free', unitId: null, customerId: null, leadId: null, legacyName: '',
    reservedUntil: null, dropLengthM: null, ontSerial: '', lastRxDbm: null, vacatedAt: null, lastCustomerId: null, history: [],
  }
}

function setPort(next) { _fatPorts = _fatPorts.map(p => p.id === next.id ? next : p) }

// Missing items that stop a FAT going Active (V12).
export function fatActiveBlockers(fat) {
  const miss = []
  if (fat.geo?.lat == null || fat.geo?.lng == null || fat.geo.lat === '' || fat.geo.lng === '') miss.push('geo location')
  if (!fat.photoName) miss.push('photo')
  if (!(fat.powerReadings?.length > 0)) miss.push('at least one power reading')
  return miss
}

function checkStatusChange(fat, status) {
  if (status === fat.status) return
  if (status === 'Active') {
    const miss = fatActiveBlockers(fat)
    if (miss.length) throw new Error(`${fat.code} can't go Active — missing: ${miss.join(', ')}.`)
  }
  if (status === 'Retired') {
    const used = _fatPorts.filter(p => p.fatId === fat.id && isUsed(p)).length
    if (used > 0) throw new Error(`${fat.code} still has ${used} used port(s). Free them before retiring the FAT.`)
  }
}

// Writes covering-FAT + est drop onto the units of the FAT's served floors.
// Throws (writes nothing) when a unit is already covered by another FAT.
function applyCoverage(fat, { dry = false } = {}) {
  const served = new Set(fat.servedFloorIds)
  const conflicts = _units.filter(u => u.towerId === fat.towerId && served.has(u.floorId) && u.coveringFatId && u.coveringFatId !== fat.id && getFat(u.coveringFatId))
  if (conflicts.length) {
    const u = conflicts[0]
    throw new Error(`Unit ${u.code} is already covered by ${getFat(u.coveringFatId).code}; it can't also be covered by ${fat.code}.`)
  }
  if (dry) return
  _units = _units.map(u => {
    if (u.towerId !== fat.towerId) return u
    if (served.has(u.floorId)) return u.coveringFatId === fat.id ? u : { ...u, coveringFatId: fat.id, estDropLengthM: u.estDropLengthM ?? estDropFor(u.code) }
    if (u.coveringFatId === fat.id) return { ...u, coveringFatId: null, estDropLengthM: null }
    return u
  })
}

function validateFat(f, existing) {
  const errors = {}
  const tower = getTower(f.towerId)
  const shaft = _shafts.find(s => s.id === f.shaftId)
  const floor = getFloor(f.mountFloorId)
  if (!tower) errors.towerId = 'Pick a tower.'
  else if (!getFtthProject(tower.projectId)) errors.towerId = 'Tower has no project.'
  if (!shaft || (tower && shaft.towerId !== tower.id)) errors.shaftId = 'Pick a shaft of this tower.'
  if (!floor || (tower && floor.towerId !== tower.id)) errors.mountFloorId = 'Pick a mount floor of this tower.'
  if (!(f.servedFloorIds?.length > 0)) errors.servedFloorIds = 'Select at least one served floor.'
  else if (tower && f.servedFloorIds.some(id => getFloor(id)?.towerId !== tower.id)) errors.servedFloorIds = 'Served floors must belong to the same tower.'
  if (!FAT_RATIOS.includes(f.splitterRatio)) errors.splitterRatio = 'Pick a splitter ratio.'
  if (!FAT_STAGES.includes(f.splitterStage)) errors.splitterStage = 'Pick S2 or S3.'
  if (!FAT_PHYSICAL_PORTS.includes(Number(f.physicalPorts))) errors.physicalPorts = 'Physical ports must be 8, 16 or 32.'
  if (f.status && !FAT_STATUSES.includes(f.status)) errors.status = 'Unknown status.'
  if (f.linkedPonPortId) {
    const ok = getProjectPonPorts(tower?.projectId).some(p => p.id === f.linkedPonPortId)
    if (!ok) errors.linkedPonPortId = "Pick a PON port of this project's OLTs."
  }
  return errors
}

// ── FAT CRUD ─────────────────────────────────────────────────────────────

export function saveFat(fat, by = 'System') {
  const existing = fat.id ? getFat(fat.id) : null
  // Location (tower / shaft / mount floor / seq) is identity: fixed once created.
  const src = existing ? { ...fat, towerId: existing.towerId, shaftId: existing.shaftId, mountFloorId: existing.mountFloorId } : fat
  const errors = validateFat(src, existing)
  if (Object.keys(errors).length) fail(errors)

  const tower = getTower(src.towerId)
  const project = getFtthProject(tower.projectId)
  const shaft = _shafts.find(s => s.id === src.shaftId)
  const floor = getFloor(src.mountFloorId)
  const seq = existing ? existing.seq : nextFatSeq(shaft.id, floor.id)
  const labels = fatLabels(project, tower, floor, shaft, seq)
  if (!existing && _fats.some(f => f.code === labels.code)) fail({ code: `FAT code ${labels.code} already exists.` })

  const ratio = src.splitterRatio
  const physicalPorts = Number(src.physicalPorts)
  const portCapacity = Math.min(ratioOutputs(ratio), physicalPorts)
  const at = nowIso()
  const status = src.status || existing?.status || 'Planned'
  const base = {
    servedFloorIds: [...new Set(src.servedFloorIds)], splitterRatio: ratio, splitterStage: src.splitterStage,
    physicalPorts, portCapacity,
    linkedPonPortId: src.linkedPonPortId || null, linkedS1Label: (src.linkedS1Label ?? '').trim(),
    geo: { lat: src.geo?.lat === '' ? null : src.geo?.lat ?? null, lng: src.geo?.lng === '' ? null : src.geo?.lng ?? null },
    photoName: src.photoName || null, status, legacyName: (src.legacyName ?? '').trim(),
  }
  const saved = existing
    ? { ...existing, ...base, updatedAt: at }
    : {
        id: newId(), projectId: project.id, towerId: tower.id, shaftId: shaft.id, mountFloorId: floor.id, seq, ...labels,
        labelVerified: false, labelVerifiedAt: null, powerReadings: [], repatchLog: [], createdAt: at, updatedAt: at, ...base,
      }

  // V1: capacity can't drop below used ports; only untouched Free ports are removed.
  const ports = _fatPorts.filter(p => p.fatId === saved.id)
  if (existing && portCapacity < ports.length) {
    const used = ports.filter(isUsed).length
    if (portCapacity < used) fail({ splitterRatio: `Capacity ${portCapacity} is below the ${used} used port(s) (V1).` })
    const doomed = ports.filter(p => p.portNo > portCapacity)
    if (doomed.some(p => p.state !== 'Free' || p.history.length > 0)) fail({ splitterRatio: 'Ports above the new capacity have state or history; free them first.' })
  }
  if (existing) checkStatusChange(existing.status === saved.status ? saved : { ...saved, status: existing.status }, saved.status)
  else if (saved.status === 'Active') checkStatusChange({ ...saved, status: 'Planned' }, 'Active')
  applyCoverage(saved, { dry: true })

  _fats = existing ? _fats.map(f => f.id === saved.id ? saved : f) : [..._fats, saved]
  if (existing) {
    _fatPorts = _fatPorts.filter(p => p.fatId !== saved.id || p.portNo <= portCapacity)
  }
  const have = _fatPorts.filter(p => p.fatId === saved.id).length
  const add = []
  for (let n = have + 1; n <= portCapacity; n++) add.push(mkPort(saved.id, n))
  if (add.length) _fatPorts = [..._fatPorts, ...add]
  applyCoverage(saved)
  notify()
  logAudit({ action: existing ? 'Edit' : 'Create', module: 'FTTH', details: `${existing ? 'Updated' : 'Added'} FAT ${saved.code} (${saved.splitterRatio}, ${saved.portCapacity} ports) by ${by}` })
  return saved
}

export function setFatStatus(fatId, status, by = 'System') {
  const fat = getFat(fatId)
  if (!fat) throw new Error('FAT not found.')
  if (!FAT_STATUSES.includes(status)) throw new Error('Unknown status.')
  checkStatusChange(fat, status)
  const saved = { ...fat, status, updatedAt: nowIso() }
  _fats = _fats.map(f => f.id === fat.id ? saved : f)
  notify()
  logAudit({ action: 'Edit', module: 'FTTH', details: `FAT ${fat.code} status ${fat.status} → ${status} by ${by}` })
  return saved
}

export function deleteFat(fatId, by = 'System') {
  const fat = getFat(fatId)
  if (!fat) return
  const used = _fatPorts.filter(p => p.fatId === fatId && isUsed(p)).length
  if (used > 0) throw new Error(`${fat.code} has ${used} used port(s) and can't be deleted (V13). Free the ports and Retire it instead.`)
  _fats = _fats.filter(f => f.id !== fatId)
  _fatPorts = _fatPorts.filter(p => p.fatId !== fatId)
  _units = _units.map(u => u.coveringFatId === fatId ? { ...u, coveringFatId: null, estDropLengthM: null } : u)
  notify()
  logAudit({ action: 'Delete', module: 'FTTH', details: `Deleted FAT ${fat.code} by ${by}` })
}

// Updates ONLY linkedPonPortId + the repatch log: code, ports, customers unchanged.
export function relinkFatPon(fatId, newPonPortId, reason, by = 'System') {
  const fat = getFat(fatId)
  if (!fat) throw new Error('FAT not found.')
  if (!String(reason ?? '').trim()) throw new Error('A reason is required to re-link a FAT.')
  if (!getProjectPonPorts(fat.projectId).some(p => p.id === newPonPortId)) throw new Error("Pick a PON port of this project's OLTs.")
  if (newPonPortId === fat.linkedPonPortId) throw new Error('The FAT is already linked to this PON port.')
  const entry = { at: nowIso(), by, fromPon: fat.linkedPonPortId, toPon: newPonPortId, reason: reason.trim() }
  const saved = { ...fat, linkedPonPortId: newPonPortId, repatchLog: [...fat.repatchLog, entry], updatedAt: entry.at }
  _fats = _fats.map(f => f.id === fat.id ? saved : f)
  notify()
  logAudit({ action: 'Edit', module: 'FTTH', details: `Re-linked FAT ${fat.code}: ${describePonPort(entry.fromPon) || 'none'} → ${describePonPort(newPonPortId)} (${entry.reason})` })
  return saved
}

export function addPowerReading(fatId, { dbm, wavelengthNm, meter, engineer }, by = 'System') {
  const fat = getFat(fatId)
  if (!fat) throw new Error('FAT not found.')
  const v = Number(dbm)
  if (dbm === '' || dbm == null || Number.isNaN(v) || v > 5 || v < -40) throw new Error('Enter a power reading in dBm (e.g. -17.5).')
  if (!WAVELENGTHS_NM.includes(Number(wavelengthNm))) throw new Error('Wavelength must be 1310, 1490 or 1550 nm.')
  const reading = { dbm: Math.round(v * 10) / 10, wavelengthNm: Number(wavelengthNm), meter: (meter ?? '').trim(), engineer: (engineer ?? '').trim() || by, at: nowIso() }
  const saved = { ...fat, powerReadings: [...fat.powerReadings, reading], updatedAt: reading.at }
  _fats = _fats.map(f => f.id === fat.id ? saved : f)
  notify()
  logAudit({ action: 'Create', module: 'FTTH', details: `Power reading ${v} dBm @ ${reading.wavelengthNm} nm on FAT ${fat.code}` })
  return reading
}

export function setFatLabelVerified(fatId, verified, by = 'System') {
  const fat = getFat(fatId)
  if (!fat) throw new Error('FAT not found.')
  const at = nowIso()
  _fats = _fats.map(f => f.id === fatId ? { ...f, labelVerified: !!verified, labelVerifiedAt: verified ? at : null, updatedAt: at } : f)
  notify()
  logAudit({ action: 'Edit', module: 'FTTH', details: `FAT ${fat.code} label ${verified ? 'verified' : 'un-verified'} by ${by}` })
}

// ── Port state machine ──────────────────────────────────────────────────

const CLEARED = { unitId: null, customerId: null, leadId: null, legacyName: '', reservedUntil: null, dropLengthM: null, ontSerial: '', lastRxDbm: null, vacatedAt: null, lastCustomerId: null }

function portCtx(portId) {
  expireReservations()
  const port = _fatPorts.find(p => p.id === portId)
  if (!port) throw new Error('Port not found.')
  const fat = getFat(port.fatId)
  return { port, fat }
}

function commitPort(fat, port, toState, patch, { by, reason, action }) {
  const at = nowIso()
  const next = {
    ...port, ...patch, state: toState,
    history: [...port.history, { at, by, fromState: port.state, toState, customerId: patch.customerId ?? port.customerId ?? null, unitId: patch.unitId ?? port.unitId ?? null, reason: reason ?? '' }],
  }
  setPort(next)
  notify()
  logAudit({ action: 'Edit', module: 'FTTH', details: `${action}: FAT ${fat.code} port ${next.portNo} ${port.state} → ${toState}${reason ? ` (${reason})` : ''}` })
  return next
}

function setUnitStatus(unitId, status) {
  const u = getUnit(unitId)
  if (u && u.status !== status) { _units = _units.map(x => x.id === unitId ? { ...x, status } : x); syncFloorCounts(u.towerId) }
}

// V5: the unit must be in the FAT's tower and on a served floor.
function checkUnitServed(fat, unitId) {
  const u = getUnit(unitId)
  if (!u) throw new Error('Pick the unit this port serves.')
  if (u.towerId !== fat.towerId || (!fat.servedFloorIds.includes(u.floorId) && u.coveringFatId !== fat.id)) {
    throw new Error(`Unit ${u.code} is not on a floor served by ${fat.code} (V5).`)
  }
  return u
}

// V4: a unit holds one port; (below) a customer holds one port.
function checkNotAlreadyHeld(portId, { unitId, customerId }) {
  const other = _fatPorts.find(p => p.id !== portId && isUsed(p) && ((unitId && p.unitId === unitId) || (customerId && p.customerId === customerId)))
  if (other) {
    const f = getFat(other.fatId)
    throw new Error(`Already holds ${f?.code ?? 'another FAT'} port ${other.portNo} (${other.state}) — one service holds one port (V4). Free that port first.`)
  }
}

export function reservePort(portId, { leadId = null, unitId, days } = {}, by = 'System') {
  const { port, fat } = portCtx(portId)
  // A Vacant port still holding this unit's drop is re-used as-is.
  const reuse = port.state === 'Vacant' && port.unitId === unitId
  if (port.state !== 'Free' && !reuse) throw new Error(`Port ${port.portNo} is ${port.state}; only a Free port can be reserved.`)
  if (fat.status === 'Retired') throw new Error(`${fat.code} is Retired.`)
  const usage = getFatUsage(fat.id)
  if (!reuse && usage.used >= usage.capacity) throw new Error(`${fat.code} is full (${usage.used}/${usage.capacity}) — reservations are blocked (V1).`)
  checkUnitServed(fat, unitId)
  checkNotAlreadyHeld(portId, { unitId })
  const d = Number(days ?? _settings.reservationDays) || _settings.reservationDays
  const reservedUntil = new Date(Date.now() + d * 864e5).toISOString()
  const next = commitPort(fat, port, 'Reserved', { unitId, leadId: leadId || null, reservedUntil, vacatedAt: null }, { by, reason: reuse ? `Existing drop re-used, reserved for ${d} day(s)` : `Reserved for ${d} day(s)`, action: 'Reserve port' })
  const u = getUnit(unitId)
  if (u.status === 'Passed' || u.status === 'Disconnected') setUnitStatus(unitId, 'Lead')
  return next
}

export function activatePort(portId, { customerId = null, customerName = '', unitId, dropLengthM, ontSerial = '', rxDbm = null, reason = '' } = {}, by = 'System') {
  const { port, fat } = portCtx(portId)
  if (port.state !== 'Free' && port.state !== 'Reserved') throw new Error(`Port ${port.portNo} is ${port.state}; only a Free or Reserved port can be activated.`)
  const uid = unitId ?? port.unitId
  checkUnitServed(fat, uid)
  if (!customerId && !String(customerName).trim()) throw new Error('Pick the customer (or enter a name) for this service.')
  checkNotAlreadyHeld(portId, { unitId: uid, customerId })
  if (port.state === 'Free') {
    const usage = getFatUsage(fat.id)
    if (usage.used >= usage.capacity) throw new Error(`${fat.code} is full — no more ports can be used (V1).`)
  }
  const drop = dropLengthM === '' || dropLengthM == null ? null : Number(dropLengthM)
  if (drop != null && (Number.isNaN(drop) || drop < 0)) throw new Error('Drop length must be a positive number of metres.')
  const over = drop != null && drop > _settings.maxDropLengthM
  if (over && !String(reason).trim()) throw new Error(`Drop length ${drop} m exceeds ${_settings.maxDropLengthM} m — a reason is required (V15).`)
  const next = commitPort(fat, port, 'Active', {
    unitId: uid, customerId: customerId || null, legacyName: customerId ? '' : String(customerName).trim(),
    leadId: port.leadId, reservedUntil: null, dropLengthM: drop, ontSerial: (ontSerial ?? '').trim(),
    lastRxDbm: rxDbm === null || rxDbm === '' || Number.isNaN(Number(rxDbm)) ? null : Math.round(Number(rxDbm) * 10) / 10,
  }, { by, reason: over ? `Drop >${_settings.maxDropLengthM} m: ${String(reason).trim()}` : String(reason).trim(), action: 'Activate port' })
  setUnitStatus(uid, 'Connected')
  return next
}

export function suspendPort(portId, reason = '', by = 'System') {
  const { port, fat } = portCtx(portId)
  if (port.state !== 'Active') throw new Error('Only an Active port can be suspended.')
  return commitPort(fat, port, 'Suspended', {}, { by, reason, action: 'Suspend port' })
}

export function resumePort(portId, reason = '', by = 'System') {
  const { port, fat } = portCtx(portId)
  if (port.state !== 'Suspended') throw new Error('Only a Suspended port can be resumed.')
  return commitPort(fat, port, 'Active', {}, { by, reason, action: 'Resume port' })
}

// Customer left, drop stays: unit is kept, customer cleared.
export function vacatePort(portId, reason = '', by = 'System') {
  const { port, fat } = portCtx(portId)
  if (port.state !== 'Active' && port.state !== 'Suspended') throw new Error('Only an Active or Suspended port can be vacated.')
  const next = commitPort(fat, port, 'Vacant', { customerId: null, legacyName: '', vacatedAt: nowIso(), lastCustomerId: port.customerId ?? null }, { by, reason, action: 'Vacate port' })
  if (port.unitId) setUnitStatus(port.unitId, 'Disconnected')
  return next
}

export function freePort(portId, reason = '', by = 'System') {
  const { port, fat } = portCtx(portId)
  if (!['Vacant', 'Reserved', 'Faulty'].includes(port.state)) throw new Error('Only a Vacant, Reserved or Faulty port can be freed.')
  const unitId = port.unitId
  const next = commitPort(fat, port, 'Free', CLEARED, { by, reason, action: 'Free port' })
  if (unitId && port.state === 'Vacant') setUnitStatus(unitId, 'Passed')
  return next
}

export function markPortFaulty(portId, reason = '', by = 'System') {
  const { port, fat } = portCtx(portId)
  if (!['Free', 'Reserved', 'Vacant'].includes(port.state)) throw new Error('Vacate an Active/Suspended port before marking it faulty.')
  if (!String(reason).trim()) throw new Error('A reason is required to mark a port faulty.')
  return commitPort(fat, port, 'Faulty', CLEARED, { by, reason, action: 'Mark port faulty' })
}

// Moves a reservation or service to another Free port on the same FAT.
export function swapPort(fromPortId, toPortId, reason = '', by = 'System') {
  const { port: from, fat } = portCtx(fromPortId)
  const to = _fatPorts.find(p => p.id === toPortId)
  if (!to || to.fatId !== from.fatId) throw new Error('The target port must be on the same FAT.')
  if (to.state !== 'Free') throw new Error(`Target port ${to.portNo} is ${to.state}; pick a Free port.`)
  if (!['Reserved', 'Active', 'Suspended'].includes(from.state)) throw new Error('Only a Reserved, Active or Suspended port can be swapped.')
  if (!String(reason).trim()) throw new Error('A reason is required to swap a port.')
  const moved = { unitId: from.unitId, customerId: from.customerId, leadId: from.leadId, legacyName: from.legacyName, reservedUntil: from.reservedUntil, dropLengthM: from.dropLengthM, ontSerial: from.ontSerial, lastRxDbm: from.lastRxDbm }
  const at = nowIso()
  setPort({ ...from, ...CLEARED, state: 'Free', history: [...from.history, { at, by, fromState: from.state, toState: 'Free', customerId: from.customerId, unitId: from.unitId, reason: `Swapped to port ${to.portNo}: ${reason}` }] })
  setPort({ ...to, ...moved, state: from.state, history: [...to.history, { at, by, fromState: 'Free', toState: from.state, customerId: from.customerId, unitId: from.unitId, reason: `Swapped from port ${from.portNo}: ${reason}` }] })
  notify()
  logAudit({ action: 'Edit', module: 'FTTH', details: `Swapped FAT ${fat.code} port ${from.portNo} → ${to.portNo} (${reason})` })
}

// Rule V14: Reserved past reservedUntil → Free. Runs on every store read; it
// deliberately does not notify (it is called while components render).
export function expireReservations(now = Date.now()) {
  const due = _fatPorts.filter(p => p.state === 'Reserved' && p.reservedUntil && Date.parse(p.reservedUntil) <= now)
  // A Vacant port is released after vacantDropDays (lazy check, no timers).
  const stale = _fatPorts.filter(p => p.state === 'Vacant' && p.vacatedAt && Date.parse(p.vacatedAt) <= now - _settings.vacantDropDays * 864e5)
  if (stale.length) releaseStaleVacant(stale, now)
  if (!due.length) return stale.length
  const at = new Date(now).toISOString()
  const ids = new Set(due.map(p => p.id))
  _fatPorts = _fatPorts.map(p => !ids.has(p.id) ? p : {
    ...p, ...CLEARED, state: 'Free',
    history: [...p.history, { at, by: 'System', fromState: 'Reserved', toState: 'Free', customerId: null, unitId: p.unitId, reason: 'Reservation expired (auto-release)' }],
  })
  due.forEach(p => logAudit({ action: 'Edit', module: 'FTTH', details: `Reservation expired: FAT ${getFat(p.fatId)?.code ?? p.fatId} port ${p.portNo} auto-released` }))
  return due.length
}

function releaseStaleVacant(stale, now) {
  const at = new Date(now).toISOString()
  const ids = new Set(stale.map(p => p.id))
  _fatPorts = _fatPorts.map(p => !ids.has(p.id) ? p : {
    ...p, ...CLEARED, state: 'Free',
    history: [...p.history, { at, by: 'System', fromState: 'Vacant', toState: 'Free', customerId: p.lastCustomerId ?? null, unitId: p.unitId, reason: `Vacant for ${_settings.vacantDropDays} days — drop released` }],
  })
  stale.forEach(p => {
    if (p.unitId && getUnit(p.unitId)?.status === 'Disconnected') setUnitStatus(p.unitId, 'Passed')
    logAudit({ action: 'Edit', module: 'FTTH', details: `Vacant port released: FAT ${getFat(p.fatId)?.code ?? p.fatId} port ${p.portNo}` })
  })
}

// ── FAT seed (MUM0001, no audit entries) ─────────────────────────────────

function seedFat(project, tower, shaftCode, floorCode, o) {
  const shaft = getShafts(tower.id).find(s => s.code === shaftCode)
  const floor = getFloors(tower.id).find(f => f.code === floorCode)
  const seq = 1
  const labels = fatLabels(project, tower, floor, shaft, seq)
  const at = nowIso()
  const fat = {
    id: newId(), projectId: project.id, towerId: tower.id, shaftId: shaft.id, mountFloorId: floor.id, seq, ...labels,
    servedFloorIds: [floor.id], splitterRatio: '1:16', splitterStage: 'S2', physicalPorts: 16, portCapacity: 16,
    linkedPonPortId: o.ponPortId, linkedS1Label: o.s1Label,
    geo: { lat: (tower.entryGeo?.lat ?? 19.1136) + Number(floorCode) * 0.000012, lng: (tower.entryGeo?.lng ?? 72.8697) + 0.00004 },
    photoName: o.photo ? `fat-${labels.shortLabel}.jpg` : null,
    labelVerified: !!o.verified, labelVerifiedAt: o.verified ? at : null,
    powerReadings: o.dbm == null ? [] : [{ dbm: o.dbm, wavelengthNm: 1490, meter: 'EXFO PPM-352C', engineer: 'Field Team', at }],
    status: o.status, repatchLog: [], legacyName: '', createdAt: at, updatedAt: at,
  }
  _fats = [..._fats, fat]
  _fatPorts = [..._fatPorts, ...Array.from({ length: fat.portCapacity }, (_, i) => mkPort(fat.id, i + 1))]
  applyCoverage(fat)
  return fat
}

function seedFats() {
  const project = _projects.find(p => p.code === 'MUM0001')
  if (!project) return
  const olt = hierarchyStore.getOLTs().find(o => o.name === 'OLT-MUM0001-01')
  const pon = n => hierarchyStore.getPONPorts(olt?.id).find(p => p.portNumber === n)?.id ?? null
  const [A, H1] = ['A', 'H1'].map(c => _towers.find(t => t.projectId === project.id && t.code === c))
  const floors = Array.from({ length: 10 }, (_, i) => pad2(i + 1))

  // Tower A — one Active FAT per floor; floor 07 reads ~3 dB worse than the rest.
  floors.forEach((fc, i) => {
    const n = i + 1
    seedFat(project, A, 'S1', fc, {
      ponPortId: pon(n <= 8 ? 1 : 2), s1Label: `SPL1-A-0${n <= 8 ? 1 : 2} out ${pad2(n)}`,
      status: 'Active', photo: true, verified: n !== 4, dbm: n === 7 ? -19.4 : Math.round((-15.2 - (n % 3) * 0.6) * 10) / 10,
    })
  })
  // Tower H1 — Installed, no power reading yet (can't go Active: V12).
  floors.forEach((fc, i) => {
    const n = i + 1
    seedFat(project, H1, n <= 5 ? 'S1' : 'S2', fc, {
      ponPortId: pon(n <= 5 ? 3 : 4), s1Label: `SPL1-H1-0${n <= 5 ? 3 : 4} out ${pad2(n)}`,
      status: 'Installed', photo: true, verified: false, dbm: null,
    })
  })

  // Push Tower A floor 05 to ~85% used: extra Connected flats on that floor.
  const aFloor05 = getFloors(A.id).find(f => f.code === '09')
  const f05 = getUnits({ floorId: aFloor05.id }).sort((a, b) => a.code.localeCompare(b.code))
  let connected05 = f05.filter(u => u.status === 'Connected').length
  f05.forEach(u => { if (connected05 < 13 && u.status === 'Passed') { setUnitStatus(u.id, 'Connected'); connected05 += 1 } })

  const customers = CUSTOMERS.filter(c => c.status === 'active' && String(c.id).startsWith('RES-')).slice(0, 30)
  let custIdx = 0
  let serial = 1
  const seedStates = {} // portId → special state requests

  _fats.filter(f => f.projectId === project.id).forEach(fat => {
    const units = getUnits({ towerId: fat.towerId }).filter(u => u.coveringFatId === fat.id).sort((a, b) => a.code.localeCompare(b.code))
    const ports = _fatPorts.filter(p => p.fatId === fat.id).sort((a, b) => a.portNo - b.portNo)
    let slot = 0
    units.forEach(u => {
      if (!['Connected', 'Lead'].includes(u.status)) return
      const port = ports[slot++]
      const at = nowIso()
      let next
      if (u.status === 'Connected') {
        const cust = customers[custIdx++]
        next = {
          ...port, state: 'Active', unitId: u.id, customerId: cust?.id ?? null, legacyName: cust ? '' : `Resident ${u.code}`,
          dropLengthM: Math.min(35, (u.estDropLengthM ?? 15) + 2), ontSerial: `CLNT${String(serial++).padStart(6, '0')}`,
          lastRxDbm: Math.round(((_fats.find(f => f.id === fat.id)?.powerReadings[0]?.dbm ?? -17) - 3 - (port.portNo % 5) * 0.5) * 10) / 10,
        }
      } else {
        const expired = !seedStates.expiredDone
        seedStates.expiredDone = true
        next = { ...port, state: 'Reserved', unitId: u.id, reservedUntil: new Date(Date.now() + (expired ? -2 : 5) * 864e5).toISOString() }
      }
      next.history = [{ at, by: 'System', fromState: 'Free', toState: next.state, customerId: next.customerId, unitId: u.id, reason: 'Seeded' }]
      _fatPorts = _fatPorts.map(p => p.id === next.id ? next : p)
    })
  })

  const portOf = (towerCode, unitCode) => {
    const t = _towers.find(x => x.code === towerCode && x.projectId === project.id)
    const u = _units.find(x => x.towerId === t.id && x.code === unitCode)
    return { u, p: _fatPorts.find(x => x.unitId === u?.id && x.state === 'Active') }
  }
  const patchPort = (p, patch, toState, reason) => {
    const next = { ...p, ...patch, state: toState, history: [...p.history, { at: nowIso(), by: 'System', fromState: p.state, toState, customerId: p.customerId, unitId: p.unitId, reason }] }
    _fatPorts = _fatPorts.map(x => x.id === p.id ? next : x)
  }
  // 2 Vacant, 1 Suspended (floor 05 FAT, so it reads ≥85% used), 1 Faulty.
  const active05 = _fatPorts.filter(p => p.state === 'Active' && f05.some(u => u.id === p.unitId)).sort((a, b) => a.portNo - b.portNo)
  if (active05[0]) { patchPort(active05[0], { customerId: null, legacyName: '', lastCustomerId: active05[0].customerId, vacatedAt: new Date(Date.now() - 10 * 864e5).toISOString() }, 'Vacant', 'Customer left, drop in place'); setUnitStatus(active05[0].unitId, 'Disconnected') }
  if (active05[1]) patchPort(active05[1], {}, 'Suspended', 'Non-payment')
  const vac2 = portOf('A', 'A-0201').p ?? _fatPorts.find(p => p.state === 'Active' && getUnit(p.unitId)?.floorId !== aFloor05.id)
  if (vac2) { patchPort(vac2, { customerId: null, legacyName: '', lastCustomerId: vac2.customerId, vacatedAt: new Date(Date.now() - 40 * 864e5).toISOString() }, 'Vacant', 'Customer moved out'); setUnitStatus(vac2.unitId, 'Disconnected') }
  const fat08 = _fats.find(f => f.code === 'MUM0001-A-F08-S1-01')
  const freeP = _fatPorts.filter(p => p.fatId === fat08.id && p.state === 'Free').pop()
  if (freeP) patchPort(freeP, {}, 'Faulty', 'Dead port reported by field engineer')

  // A couple of drops over the 35 m limit (flagged).
  const longs = _fatPorts.filter(p => p.state === 'Active' && p.unitId).slice(4, 6)
  longs.forEach((p, i) => {
    const len = i === 0 ? 38 : 42
    _fatPorts = _fatPorts.map(x => x.id === p.id ? { ...x, dropLengthM: len } : x)
    _units = _units.map(u => u.id === p.unitId ? { ...u, estDropLengthM: len } : u)
  })

  // One weak ONT Rx (warn) on the FAT with the weakest reading.
  const weakFat = _fats.find(f => f.code === 'MUM0001-A-F07-S1-01')
  const weakPort = _fatPorts.filter(p => p.fatId === weakFat.id && p.state === 'Active').sort((a, b) => a.portNo - b.portNo)[0]
  if (weakPort) _fatPorts = _fatPorts.map(p => p.id === weakPort.id ? { ...p, lastRxDbm: -27.5 } : p)

  // Link the real customers to their ports (customer.ftth) — customersData never imports this store.
  _fatPorts.filter(p => p.customerId && (p.state === 'Active' || p.state === 'Suspended')).forEach(p => {
    const fat = getFat(p.fatId)
    const patch = { ftth: { projectId: fat.projectId, unitId: p.unitId, fatId: fat.id, portId: p.id } }
    if (p.state === 'Suspended') patch.status = 'suspended'
    updateCustomer(p.customerId, patch)
  })
}

// ── Unit feasibility (F5) ────────────────────────────────────────────────

const roundDbm = v => Math.round(Number(v) * 10) / 10

// PON load = used ports on every FAT linked to the same PON port (for now).
function ponLoad(ponPortId) {
  if (!ponPortId) return null
  const cap = _settings.ponCapGpon
  const used = _fats.filter(f => f.linkedPonPortId === ponPortId)
    .reduce((s, f) => s + _fatPorts.filter(p => p.fatId === f.id && isUsed(p)).length, 0)
  return { label: describePonPort(ponPortId), used, cap, pct: cap ? Math.round((used / cap) * 100) : 0 }
}

export function fatDisplayCard(fat) {
  if (!fat) return null
  const u = getFatUsage(fat.id)
  return {
    id: fat.id, code: fat.code, shortLabel: fat.shortLabel, status: fat.status, splitterRatio: fat.splitterRatio,
    ponLabel: describePonPort(fat.linkedPonPortId), s1Label: fat.linkedS1Label, used: u.used, capacity: u.capacity,
  }
}

export function checkUnitFeasibility(unitId, service = 'BB') {
  expireReservations()
  const unit = getUnit(unitId)
  const base = { unit, tower: null, floor: null, project: null, fat: null, freePorts: 0, suggestedPortId: null, fatUsagePct: 0, estDropLengthM: null, pon: null }
  if (!unit) return { ...base, result: 'Not feasible', reasons: ['Unit not found.'] }
  const tower = getTower(unit.towerId)
  const floor = getFloor(unit.floorId)
  const project = getFtthProject(unit.projectId)
  const blocking = []
  const warnings = []
  const warnPct = _settings.fatWarnPct

  if (project && LIFECYCLE_STAGES.indexOf(project.lifecycleStage) < LIFECYCLE_STAGES.indexOf('RFS')) blocking.push('Project not Ready For Service yet.')
  if (unit.status === 'Connected') blocking.push(`Unit ${unit.code} is already Connected.`)

  const fatRow = unit.coveringFatId ? getFat(unit.coveringFatId) : null
  let usage = null, freePorts = 0, suggestedPortId = null, pon = null
  if (!fatRow) {
    blocking.push(`No FAT covers floor ${floor?.code ?? '?'} of Tower ${tower?.code ?? '?'}.`)
  } else {
    usage = getFatUsage(fatRow.id)
    const ports = _fatPorts.filter(p => p.fatId === fatRow.id).sort((a, b) => a.portNo - b.portNo)
    const free = ports.filter(p => p.state === 'Free')
    freePorts = free.length
    // A Vacant port already holding this unit's drop can be reused.
    const reuse = unit.status === 'Disconnected' ? ports.find(p => p.state === 'Vacant' && p.unitId === unit.id) : null
    suggestedPortId = reuse ? reuse.id : (free[0]?.id ?? null)
    if (fatRow.status !== 'Installed' && fatRow.status !== 'Active') blocking.push(`FAT ${fatRow.shortLabel} is ${fatRow.status}.`)
    if (!reuse && freePorts === 0) blocking.push(`FAT ${fatRow.shortLabel} has no free ports.`)
    if (reuse) warnings.push(`Existing drop can be reused, port P${pad2(reuse.portNo)}.`)
    if (usage.pct >= warnPct) warnings.push(`FAT ${fatRow.shortLabel} is ${usage.pct}% used.`)
    if (fatRow.powerReadings.length === 0) warnings.push(`FAT ${fatRow.shortLabel} has no power reading.`)
    pon = ponLoad(fatRow.linkedPonPortId)
    if (pon) {
      if (pon.used >= pon.cap) blocking.push(`${pon.label} is at its cap (${pon.used}/${pon.cap}).`)
      else if (pon.pct >= warnPct) warnings.push(`${pon.label} is ${pon.pct}% of its cap (${pon.used}/${pon.cap}).`)
    }
  }
  if (unit.estDropLengthM != null && unit.estDropLengthM > _settings.maxDropLengthM) warnings.push(`Estimated drop ${unit.estDropLengthM} m is over ${_settings.maxDropLengthM} m.`)

  if (service === 'ILL') {
    const hasIll = tower && getShafts(tower.id).some(s => s.ducts.some(d => d.use === 'ILL'))
    if (!hasIll) blocking.push(`No ILL duct in tower ${tower?.code ?? ''}.`.trim())
    else warnings.push('ILL path needs planner (Phase 2).')
  }

  const result = blocking.length ? 'Not feasible' : warnings.length ? 'Feasible with warning' : 'Feasible'
  const reasons = blocking.length ? [...blocking, ...warnings] : warnings
  return {
    ...base, result, reasons, unit, tower, floor, project,
    fat: fatDisplayCard(fatRow), freePorts, suggestedPortId, fatUsagePct: usage?.pct ?? 0,
    estDropLengthM: unit.estDropLengthM ?? null, pon,
  }
}

// Cascading pickers for the lead / customer forms (master data only).
export function getFeasibleProjects() {
  return _projects.filter(p => LIFECYCLE_STAGES.indexOf(p.lifecycleStage) >= LIFECYCLE_STAGES.indexOf('RFS') && p.lifecycleStage !== 'Decommission')
}

// ── Customer network path + port moves (F6) ──────────────────────────────

const HOP_RANK = { ok: 0, warn: 1, fault: 2 }
const worst = list => list.reduce((w, s) => (HOP_RANK[s] > HOP_RANK[w] ? s : w), 'ok')

// Ordered hops, customer → core, for a customer.ftth = { projectId, unitId, fatId, portId }.
export function getCustomerNetworkPath(customerFtth) {
  if (!customerFtth?.portId) return null
  expireReservations()
  const port = _fatPorts.find(p => p.id === customerFtth.portId)
  const fat = port ? getFat(port.fatId) : null
  if (!port || !fat) return null
  const unit = getUnit(port.unitId ?? customerFtth.unitId)
  const tower = getTower(fat.towerId)
  const floor = unit ? getFloor(unit.floorId) : null
  const project = getFtthProject(fat.projectId)
  const shaft = _shafts.find(s => s.id === fat.shaftId)
  const usage = getFatUsage(fat.id)
  const lastReading = fat.powerReadings.length ? fat.powerReadings[fat.powerReadings.length - 1] : null
  const pon = ponLoad(fat.linkedPonPortId)
  const ponPort = fat.linkedPonPortId ? hierarchyStore.getPONPorts().find(p => p.id === fat.linkedPonPortId) : null
  const olt = ponPort ? hierarchyStore.getOLTs().find(o => o.id === ponPort.oltId) : null
  const site = project?.hierarchySiteId ? hierarchyStore.getSites().find(s => s.id === project.hierarchySiteId) : null
  const warnPct = _settings.fatWarnPct
  const base = `/ftth/projects/${project?.id}`

  // Rx: this port's own activation reading, else the FAT's latest reading.
  const rx = port.lastRxDbm ?? lastReading?.dbm ?? null
  let rxStatus = 'ok'
  if (rx == null) rxStatus = 'warn'
  else if (rx < -28) rxStatus = 'fault'
  else if (rx < -27) rxStatus = 'warn'

  const dropOver = isDropOverLimit(port)
  let fatStatus = 'ok'
  if (usage.pct >= warnPct) fatStatus = 'warn'
  if (!lastReading) fatStatus = 'warn'
  if (port.state === 'Faulty') fatStatus = 'fault'

  const hops = [
    {
      type: 'premises', title: `Unit ${unit?.code ?? '—'}`,
      sub: `Tower ${tower?.code ?? '—'} · Floor ${floor?.code ?? '—'} · ONT ${port.ontSerial || '—'} · Rx ${rx != null ? `${(Math.round(rx * 10) / 10).toFixed(1).replace('-', '−')} dBm` : 'no reading'}`,
      status: rxStatus, link: `${base}/tower-grid`,
    },
    {
      type: 'drop', title: 'Drop cable',
      sub: port.dropLengthM != null ? `${port.dropLengthM} m${dropOver ? ` — over ${_settings.maxDropLengthM} m limit` : ''}` : 'length not recorded',
      status: dropOver ? 'warn' : 'ok', link: null,
    },
    {
      type: 'fat', title: `FAT ${fat.shortLabel}`,
      sub: `${fat.code} · ${fat.splitterRatio} · ${usage.used}/${usage.capacity} used · port ${port.portNo} (${port.state}) · ${lastReading ? `${(Math.round(lastReading.dbm * 10) / 10).toFixed(1).replace('-', '−')} dBm on ${lastReading.at.slice(0, 10)}` : 'no power reading'} · label ${fat.labelVerified ? 'verified' : 'not verified'}`,
      status: fatStatus, link: `${base}/fats-ports?fat=${fat.id}`,
    },
    {
      type: 'shaft', title: `Riser ${shaft?.code ?? '—'}`,
      sub: `${shaft?.type ?? ''} · Tower ${tower?.code ?? ''}`.trim(), status: 'ok', link: `${base}/tower-grid`,
    },
    {
      type: 'pon', title: `Splitter ${fat.splitterRatio} (${fat.splitterStage})`,
      sub: `${fat.linkedS1Label || 'S1 not labelled'} · ${pon ? `${pon.label} ${pon.used}/${pon.cap} (${pon.pct}%)` : 'PON not linked'}`,
      status: !pon ? 'warn' : pon.pct >= warnPct ? 'warn' : 'ok', link: null,
    },
    {
      type: 'olt', title: olt ? olt.name : 'OLT not linked',
      sub: ponPort ? `Slot 1 / Port ${pad2(ponPort.portNumber)}` : '—', status: olt ? 'ok' : 'warn', link: null,
    },
    {
      type: 'site', title: site ? site.name : 'Site not linked',
      sub: site ? `Hierarchy site · ${project?.code ?? ''}` : '—', status: 'ok',
      link: site ? `/network/hierarchy/sites/${site.id}` : null,
    },
  ]
  return {
    hops, health: worst(hops.map(h => h.status)),
    port, fat, unit, tower, project,
    summary: {
      project: project ? `${project.code} · ${project.name}` : '—',
      unit: unit?.code ?? '—', fatPort: `${fat.shortLabel} · P${pad2(port.portNo)}`, pon: pon?.label ?? 'PON not linked',
    },
  }
}

// FATs a customer can be moved to: same tower, with free ports, on or next to the unit's floor.
export function getMoveTargetFats(unitId, currentFatId) {
  const unit = getUnit(unitId)
  if (!unit) return []
  const floors = getFloors(unit.towerId)
  const idx = floors.findIndex(f => f.id === unit.floorId)
  return _fats.filter(f => f.towerId === unit.towerId && f.id !== currentFatId && (f.status === 'Installed' || f.status === 'Active'))
    .filter(f => f.servedFloorIds.includes(unit.floorId) || Math.abs(floors.findIndex(x => x.id === f.mountFloorId) - idx) <= 1)
    .map(f => ({ fat: f, free: _fatPorts.filter(p => p.fatId === f.id && p.state === 'Free').sort((a, b) => a.portNo - b.portNo) }))
    .filter(x => x.free.length > 0)
}

// Moves a live service (Active/Suspended) to a Free port on another FAT.
export function movePortToFat(fromPortId, toPortId, reason = '', by = 'System') {
  const { port: from, fat: fromFat } = portCtx(fromPortId)
  const to = _fatPorts.find(p => p.id === toPortId)
  const toFat = to ? getFat(to.fatId) : null
  if (!to || !toFat) throw new Error('Target port not found.')
  if (to.state !== 'Free') throw new Error(`Target port ${to.portNo} is ${to.state}; pick a Free port.`)
  if (!['Active', 'Suspended'].includes(from.state)) throw new Error('Only an Active or Suspended service can be moved.')
  if (toFat.id === fromFat.id) throw new Error('Use "Change port" to stay on the same FAT.')
  if (toFat.towerId !== fromFat.towerId) throw new Error('The target FAT must be in the same tower.')
  if (!String(reason).trim()) throw new Error('A reason is required to move a customer to another FAT.')
  const at = nowIso()
  const moved = { unitId: from.unitId, customerId: from.customerId, leadId: from.leadId, legacyName: from.legacyName, reservedUntil: null, dropLengthM: from.dropLengthM, ontSerial: from.ontSerial, lastRxDbm: from.lastRxDbm }
  setPort({ ...from, ...CLEARED, state: 'Free', history: [...from.history, { at, by, fromState: from.state, toState: 'Free', customerId: from.customerId, unitId: from.unitId, reason: `Moved to ${toFat.shortLabel} P${pad2(to.portNo)}: ${reason}` }] })
  setPort({ ...to, ...moved, state: from.state, history: [...to.history, { at, by, fromState: 'Free', toState: from.state, customerId: from.customerId, unitId: from.unitId, reason: `Moved from ${fromFat.shortLabel} P${pad2(from.portNo)}: ${reason}` }] })
  // The unit is now served by the new FAT.
  _units = _units.map(u => u.id === from.unitId ? { ...u, coveringFatId: toFat.id } : u)
  notify()
  logAudit({ action: 'Edit', module: 'FTTH', details: `Moved service ${fromFat.code} P${from.portNo} → ${toFat.code} P${to.portNo} (${reason})` })
  return _fatPorts.find(p => p.id === toPortId)
}

// Customer fault on a live port: optionally move the service to a Free port on the
// same FAT first, then mark the old port Faulty. Without a move the port goes
// Faulty in place and keeps its customer so the outage stays visible.
export function reportPortFault(portId, reason = '', moveToPortId = null, by = 'System') {
  const { port, fat } = portCtx(portId)
  if (!String(reason).trim()) throw new Error('A reason is required to report a fault.')
  if (!['Active', 'Suspended'].includes(port.state)) throw new Error('Only an Active or Suspended port can be reported faulty here.')
  if (moveToPortId) {
    swapPort(portId, moveToPortId, `Fault: ${reason}`, by)
    markPortFaulty(portId, reason, by)
    return _fatPorts.find(p => p.id === moveToPortId)
  }
  return commitPort(fat, port, 'Faulty', {}, { by, reason, action: 'Report port fault' })
}

// ── Lead seed (feasible + not-feasible example) ──────────────────────────

function seedFtthLeads() {
  const project = _projects.find(p => p.code === 'MUM0001')
  if (!project || getLeads().some(l => l.id === 'LD-401')) return
  const unitBy = (tower, code) => {
    const t = _towers.find(x => x.projectId === project.id && x.code === tower)
    return _units.find(u => u.towerId === t.id && u.code === code)
  }
  const mk = (id, name, phone, tower, unit) => {
    const u = unitBy(tower, unit)
    const fe = checkUnitFeasibility(u.id, 'BB')
    if (u.status === 'Passed') setUnitStatus(u.id, 'Lead')
    saveLead({
      id, pipeline: 'B2C', name, phone, email: '', area: 'Andheri East', source: 'Walk-in', stage: 'New Inquiry', plan: '100 Mbps Home',
      assigned: 'Arjun Kumar', salesExecutive: 'Arjun Kumar', assignedInitials: 'AK', assignedColor: 'bg-brand-blue', daysInStage: 1,
      lastActivity: 'Lead filed', followUp: '', priority: 'medium', ekycStatus: null, hwAssigned: null, createdAt: daysFromNow(-2),
      address: `${unit}, ${project.name}`, city: 'Mumbai', pincode: '400059', state: 'Maharashtra', district: 'Mumbai Suburban',
      locality: 'Andheri East', subLocality: project.name, siteType: 'FTTH', branchCode: 'CNPL-MUM-01', alternateMobile: '', createdBy: 'Arjun Kumar',
      ftth: {
        projectId: project.id, towerId: u.towerId, floorId: u.floorId, unitId: u.id,
        feasibility: { result: fe.result, reasons: fe.reasons, checkedAt: nowIso() }, reservedPortId: null, reservedUntil: null,
      },
    })
  }
  mk('LD-401', 'Neha Kulkarni', '9820011001', 'A', 'A-0503')
  mk('LD-402', 'Imran Shaikh', '9820011002', 'H1', 'H1-GF01')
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
      lifecycleStage: 'RFS', rfsDate: daysFromNow(-5),
      hierarchySiteId: andheriSiteId,
      notes: 'Residential complex. Network built and tested; ready for service.',
      stageHistory: [
        { stage: 'Lead / Agreement', at: new Date(Date.now() - 150 * 864e5).toISOString(), note: 'Society agreement signed' },
        { stage: 'Survey',           at: new Date(Date.now() - 120 * 864e5).toISOString(), note: '' },
        { stage: 'Design',           at: new Date(Date.now() - 90 * 864e5).toISOString(),  note: '' },
        { stage: 'Approval',         at: new Date(Date.now() - 60 * 864e5).toISOString(),  note: 'Design approved' },
        { stage: 'Build',            at: new Date(Date.now() - 30 * 864e5).toISOString(),  note: 'Civil work started' },
        { stage: 'QC / As-built',    at: new Date(Date.now() - 12 * 864e5).toISOString(),  note: 'Build complete' },
        { stage: 'RFS',              at: new Date(Date.now() - 5 * 864e5).toISOString(),   note: 'Ready for service' },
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
  seedFats()
  seedFtthLeads()
}

initSeed()
