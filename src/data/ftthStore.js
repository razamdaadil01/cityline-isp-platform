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

import { logAudit, diffObjects } from './auditLogStore'
import { getCurrentUser } from './sessionStore'
import hierarchyStore from './hierarchyStore'
import { CUSTOMERS, getAllCustomers, updateCustomer } from './customersData'
import { getLeads, saveLead } from './leadsStore'
import { getProducts } from './productStore'
import { getStores } from './storeStore'
import { getInstallations, saveInstallation } from './installationsStore'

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
  maxS1PerPon: 1,
  reservationDays: 7,
  vacantDropDays: 90,
  maxDropLengthM: 35,
  fatWarnPct: 80,
  ductWarnPct: 40,
  ductBlockPct: 60,
  cableAllowancePct: 10,
  drumSizesM: [1000, 2000],
  floorHeightM: 3.2,
  wastageFlagPct: 10,
  rackUnits: 42,
  power: {
    splitterLossDb: { '1:2': 3.7, '1:4': 7.3, '1:8': 10.5, '1:16': 13.7, '1:32': 17.1 },
    fibreDbPerKm1310: 0.40,
    fibreDbPerKm1490: 0.30,
    connectorLossDb: 0.5,
    spliceLossDb: 0.1,
    marginDb: 3,
    classBudgetDb: { 'B+': 28, 'C+': 32, N1: 29, N2: 31 },
    rxWarnDbm: -27,
    rxFaultDbm: -28,
    defaultTxDbm: 3.0,
  },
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

// Batch import mutes per-row audit entries; the accumulated change is written
// once per chunk via flushAudit(…, 'Import') instead.
let _muteAudit = false
// Seed code mutates the stores directly; nothing is logged while it runs.
let _seeding = true
// Default audit source for rows written by mutators ('Screen' = UI call);
// importers / lazy expiry pass their own source explicitly.
const AUDIT_IGNORE = ['history', 'updatedAt', 'stageHistory', 'snapshot', 'diffFromPrev', 'designVersions', 'boms']

// Shadow snapshot of every audited collection (id → record reference). Each
// audit() call diffs the live collections against it, so ONE central place
// turns every mutator's state change into field-level old/new rows — no
// mutator can forget to record what it changed.
let _shadow = null
const projectSummary = p => ({
  ...p,
  designVersions: (p.designVersions ?? []).map(v => `v${v.no}:${v.status}`).join(', '),
  boms: (p.boms ?? []).map(b => `${b.id}:${b.status}`).join(', '),
})
function auditCollections() {
  const fatCode = id => _fats.find(f => f.id === id)?.code ?? id
  const cableCode = id => _cables.find(c => c.id === id)?.code ?? id
  const towerProject = id => _towers.find(t => t.id === id)?.projectId ?? null
  const nm = o => o.code ?? o.label ?? o.name ?? o.id
  return [
    { type: 'Project',  list: _projects,  code: p => p.code,  project: p => p.id },
    { type: 'Tower',    list: _towers,    code: nm,           project: o => o.projectId },
    { type: 'Floor',    list: _floors,    code: o => `${_towers.find(t => t.id === o.towerId)?.code ?? ''} ${o.code}`.trim(), project: o => towerProject(o.towerId) },
    { type: 'Shaft',    list: _shafts,    code: nm,           project: o => towerProject(o.towerId) },
    { type: 'Unit',     list: _units,     code: o => `${_towers.find(t => t.id === o.towerId)?.code ?? ''} ${o.code}`.trim(), project: o => o.projectId ?? towerProject(o.towerId) },
    { type: 'FAT',      list: _fats,      code: nm,           project: o => o.projectId },
    { type: 'Port',     list: _fatPorts,  code: o => `${fatCode(o.fatId)} P${o.portNo}`, project: o => _fats.find(f => f.id === o.fatId)?.projectId ?? null },
    { type: 'Splitter', list: _splitters, code: nm,           project: o => o.projectId ?? _fats.find(f => f.id === o.fatId)?.projectId ?? null },
    { type: 'Frame',    list: _frames,    code: nm,           project: o => o.projectId },
    { type: 'Cable',    list: _cables,    code: nm,           project: o => o.projectId },
    { type: 'Core',     list: _cores,     code: o => `${cableCode(o.cableId)} #${o.no}`, project: o => _cables.find(c => c.id === o.cableId)?.projectId ?? null },
    { type: 'Duct',     list: _ducts,     code: nm,           project: o => o.projectId },
    { type: 'Circuit',  list: _circuits,  code: nm,           project: o => o.projectId },
    { type: 'Settings', list: [{ id: 'ftth-settings', code: 'FTTH settings', ..._settings }], code: () => 'FTTH settings', project: () => null },
  ]
}
function syncShadow() {
  _shadow = {}
  for (const c of auditCollections()) _shadow[c.type] = new Map(c.list.map(o => [o.id, o]))
}
const keyFields = (o, kind) => Object.entries(o)
  .filter(([k, v]) => !AUDIT_IGNORE.includes(k) && k !== 'id' && v !== null && v !== '' && typeof v !== 'object')
  .slice(0, 8).map(([k, v]) => (kind === 'new' ? { field: k, old: '—', new: String(v) } : { field: k, old: String(v), new: '—' }))

// Diff live collections against the shadow → audit rows (one per changed
// object; more than 3 objects of one type & kind collapse into one summary row).
function diffRows() {
  const rows = []
  for (const c of auditCollections()) {
    const before = _shadow?.[c.type] ?? new Map()
    const now = new Map(c.list.map(o => [o.id, o]))
    const group = { added: [], removed: [], edited: [] }
    for (const [id, o] of now) {
      const prev = before.get(id)
      if (!prev) group.added.push(o)
      else if (prev !== o) group.edited.push([prev, o])
    }
    for (const [id, o] of before) if (!now.has(id)) group.removed.push(o)
    const mk = (action, o, changes, typeOverride) => ({ action, objectType: typeOverride ?? c.type, objectId: o.id, objectCode: c.code(o), changes, projectId: c.project(o) ?? null })
    const grouped = (action, objs, changesFor) => {
      if (objs.length <= 3) { objs.forEach(o => { const ch = changesFor(o); if (ch.length || action !== 'Edit') rows.push(mk(action, Array.isArray(o) ? o[1] : o, ch)) }); return }
      const first = Array.isArray(objs[0]) ? objs[0][1] : objs[0]
      let changes = [{ field: 'count', old: '—', new: `${objs.length} ${c.type.toLowerCase()}(s)` }]
      if (action === 'Edit') {
        const tally = new Map()
        objs.forEach(o => changesFor(o).forEach(ch => { const k = `${ch.field}|${ch.old}|${ch.new}`; tally.set(k, { ...ch, n: (tally.get(k)?.n ?? 0) + 1 }) }))
        changes = [...tally.values()].slice(0, 10).map(t => ({ field: `${t.field} ×${t.n}`, old: t.old, new: t.new }))
      }
      if (changes.length) rows.push({ action, objectType: c.type, objectId: first.id, objectCode: `${objs.length} ${c.type.toLowerCase()}s`, changes, projectId: c.project(first) ?? null })
    }
    grouped('Create', group.added, o => keyFields(o, 'new'))
    grouped('Delete', group.removed, o => keyFields(o, 'old'))
    const prep = c.type === 'Project' ? projectSummary : o => o
    grouped('Edit', group.edited, ([a, b]) => diffObjects(prep(a), prep(b), { ignore: AUDIT_IGNORE.filter(k => c.type === 'Project' ? !['designVersions', 'boms'].includes(k) : true) }))
  }
  // Project design-version / BoM changes are typed separately from the project record.
  return rows.flatMap(r => {
    if (r.objectType !== 'Project' || r.action !== 'Edit') return [r]
    const own = r.changes.filter(ch => !/^(designVersions|boms)/.test(ch.field))
    const dv = r.changes.filter(ch => ch.field.startsWith('designVersions'))
    const bm = r.changes.filter(ch => ch.field.startsWith('boms'))
    return [
      ...(own.length ? [{ ...r, changes: own }] : []),
      ...(dv.length ? [{ ...r, objectType: 'DesignVersion', changes: dv }] : []),
      ...(bm.length ? [{ ...r, objectType: 'BoM', changes: bm }] : []),
    ]
  })
}

// Writes the rows for everything that changed since the last flush. `e` is the
// mutator's own audit payload (details/action/module); if the diff finds
// nothing (e.g. a pure side-effect action) the payload is logged as given.
function flushAudit(e, { onlyIfChanges = false } = {}) {
  if (_seeding) return
  const rows = diffRows()
  syncShadow()
  const source = e.source ?? 'Screen'
  const user = e.user ?? getCurrentUser()?.email
  if (!rows.length) { if (!onlyIfChanges) logAudit({ ...e, user, source }); return }
  rows.forEach(r => {
    const keep = ['Create', 'Edit', 'Delete'].includes(e.action) || !e.action
    const single = rows.length === 1
    const base = e.details || `${r.action} ${r.objectType} ${r.objectCode}`
    logAudit({
      ...e, user, source, ...r,
      action: keep ? r.action : e.action,
      module: e.module ?? 'FTTH',
      details: single ? base : `${base} — ${r.objectType} ${r.objectCode}`,
    })
  })
}
const audit = e => { if (!_muteAudit) flushAudit(e) }
// Mutators that change state but never call audit() are still caught: the
// microtask runs after the mutator returns; if audit() already ran there is
// no diff left and nothing is written.
let _flushQueued = false
function queueAuditSweep() {
  if (_flushQueued || _seeding) return
  _flushQueued = true
  queueMicrotask(() => { _flushQueued = false; if (!_muteAudit) flushAudit({ action: 'Edit', module: 'FTTH', source: 'Screen' }, { onlyIfChanges: true }) })
}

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
  queueAuditSweep()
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
  audit({ action: exists ? 'Edit' : 'Create', module: 'FTTH', details: `${exists ? 'Updated' : 'Added'} FTTH city code ${c} (${n})` })
  return { code: c, name: n }
}

// ── Settings ─────────────────────────────────────────────────────────────

export function getFtthSettings() { return _settings }

export function saveFtthSettings(patch) {
  _settings = {
    ..._settings, ...patch,
    power: {
      ..._settings.power, ...(patch.power ?? {}),
      splitterLossDb: { ..._settings.power.splitterLossDb, ...(patch.power?.splitterLossDb ?? {}) },
      classBudgetDb: { ..._settings.power.classBudgetDb, ...(patch.power?.classBudgetDb ?? {}) },
    },
  }
  notify()
  audit({ action: 'Edit', module: 'FTTH', details: `Updated FTTH settings (${Object.keys(patch).join(', ') || 'no changes'})` })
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
      designVersions: existing.designVersions,
      overrides: existing.overrides ?? [],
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
      designVersions: [{ no: 1, status: 'Draft', createdAt: at, createdBy: by, submittedAt: null, submittedBy: null, approvedAt: null, approvedBy: null, rejectedReason: '', note: 'Initial design', snapshot: null, diffFromPrev: [] }],
      overrides: [],
      id: newId(),
      code,
      createdAt: at, updatedAt: at, createdBy: by,
    }
    _projects = [..._projects, saved]
  }
  if (typeof saved.totalHP !== 'number') saved.totalHP = Number(saved.totalHP) || 0
  notify()
  audit({
    action: existing ? 'Edit' : 'Create', module: 'FTTH',
    details: `${existing ? 'Updated' : 'Created'} FTTH project ${saved.name} (${saved.code})`,
  })
  return saved
}

// Project team — [{ userId, name, role }]. Edited from the Overview "Project team"
// card (permission editProject); drives list / map / report scoping.
export function getProjectTeam(projectId) { return getFtthProject(projectId)?.team ?? [] }
export function setProjectTeam(projectId, team) {
  const project = getFtthProject(projectId)
  if (!project) throw new Error('Project not found.')
  const clean = team.filter(t => t.name || t.userId).map(t => ({ userId: t.userId ?? null, name: t.name ?? '', role: t.role ?? 'Planner' }))
  _projects = _projects.map(p => (p.id === projectId ? { ...p, team: clean, updatedAt: nowIso() } : p))
  notify()
  audit({ action: 'Edit', module: 'FTTH', details: `Project team of ${project.code} updated (${clean.length} member${clean.length === 1 ? '' : 's'})` })
  return clean
}

// Moves a project to any valid stage (forward or back) and records it.
export function setLifecycleStage(id, stage, { by = 'System', note = '' } = {}) {
  const project = getFtthProject(id)
  if (!project) return null
  if (!LIFECYCLE_STAGES.includes(stage)) throw new Error('Unknown lifecycle stage.')
  if (project.lifecycleStage === stage) return project
  checkStageGate(project, stage)
  const at = nowIso()
  const saved = {
    ...project,
    lifecycleStage: stage,
    stageHistory: [...project.stageHistory, { stage, at, by, note: note.trim() }],
    updatedAt: at,
  }
  _projects = _projects.map(p => p.id === id ? saved : p)
  notify()
  audit({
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
  audit({ action: existing ? 'Edit' : 'Create', module: 'FTTH', details: `${existing ? 'Updated' : 'Added'} tower ${saved.code} (${saved.name}) in project ${project.code}` })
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
  audit({ action: 'Delete', module: 'FTTH', details: `Deleted tower ${tower.code} (${tower.name}) from project ${getFtthProject(tower.projectId)?.code ?? tower.projectId}` })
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
    audit({ action: 'Create', module: 'FTTH', details: `Generated ${rows.length} floor(s) for tower ${tower.code} (${plan.skipped.length} already existed)` })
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
  audit({ action: existing ? 'Edit' : 'Create', module: 'FTTH', details: `${existing ? 'Updated' : 'Added'} shaft ${saved.code} (${saved.type}) in tower ${tower.code}` })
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
    audit({ action: 'Create', module: 'FTTH', details: `Generated ${rows.length} ${type} unit(s) for tower ${tower.code} (${plan.skipped} skipped, already existed)` })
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
  audit({ action: existing ? 'Edit' : 'Create', module: 'FTTH', details: `${existing ? 'Updated' : 'Added'} unit ${saved.code} in tower ${tower.code}${statusNote}` })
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
  audit({ action: 'Edit', module: 'FTTH', details: `Bulk-updated ${touched.length} unit(s): ${Object.entries(next).map(([k, v]) => `${k}=${v}`).join(', ')}` })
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
    const t1 = seedTower(mum2.id, { code: 'T1', name: 'Main Block', status: 'Planned', entryGeo: { lat: 19.1366, lng: 72.8282 } },
      { floorsBelow: 0, floorsAbove: 8, hasTerrace: false })
    seedUnitsOnFloors(t1, ['GF', ...upper.slice(0, 8)], 8, '{FLOOR}{NN}', 'Office', null)
    seedShaft(t1, 'S1', 'LV vertical', 'GF', '08', [{ sizeMm: 40, use: 'BB' }, { sizeMm: 32, use: 'ILL' }])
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

function _saveFat(fat, by = 'System') {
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
    // PON link + S1 label are derived from the splitter tree; never typed in.
    linkedPonPortId: existing?.linkedPonPortId ?? null, linkedS1Label: existing?.linkedS1Label ?? '',
    geo: { lat: src.geo?.lat === '' ? null : src.geo?.lat ?? null, lng: src.geo?.lng === '' ? null : src.geo?.lng ?? null, capturedAt: src.geo?.capturedAt ?? null, by: src.geo?.by ?? null },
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
  if (existing && ratio !== existing.splitterRatio) {
    const parent = getSplitter(getSplitter(existing.s2SplitterId)?.parentSplitterId)
    if (parent && ratioOutputs(parent.ratio) * ratioOutputs(ratio) > ponCapFor(parent.inputPonPortId)) {
      fail({ splitterRatio: `S1 ${parent.ratio} × S2 ${ratio} = ${ratioOutputs(parent.ratio) * ratioOutputs(ratio)} exceeds the ${ponCapFor(parent.inputPonPortId)}-port PON cap.` })
    }
  }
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
  if (existing) syncS2Ratio(saved)
  else {
    createS2(saved)
    const want = src.linkedPonPortId
    const s1 = want ? _splitters.find(s => s.level === 'S1' && s.inputPonPortId === want && s.outputs.some(o => !o.toSplitterId)) : null
    if (s1) { try { connectFat(saved.id, s1.id, s1.outputs.find(o => !o.toSplitterId).no, '', by) } catch { /* stays unconnected; flagged in the Network tab */ } }
  }
  syncFatLinks()
  notify()
  audit({ action: existing ? 'Edit' : 'Create', module: 'FTTH', details: `${existing ? 'Updated' : 'Added'} FAT ${saved.code} (${saved.splitterRatio}, ${saved.portCapacity} ports) by ${by}` })
  return getFat(saved.id)
}

export function setFatStatus(fatId, status, by = 'System') {
  const fat = getFat(fatId)
  if (!fat) throw new Error('FAT not found.')
  if (!FAT_STATUSES.includes(status)) throw new Error('Unknown status.')
  checkStatusChange(fat, status)
  const saved = { ...fat, status, updatedAt: nowIso() }
  _fats = _fats.map(f => f.id === fat.id ? saved : f)
  notify()
  audit({ action: 'Edit', module: 'FTTH', details: `FAT ${fat.code} status ${fat.status} → ${status} by ${by}` })
  return saved
}

function _deleteFat(fatId, by = 'System') {
  const fat = getFat(fatId)
  if (!fat) return
  const used = _fatPorts.filter(p => p.fatId === fatId && isUsed(p)).length
  if (used > 0) throw new Error(`${fat.code} has ${used} used port(s) and can't be deleted (V13). Free the ports and Retire it instead.`)
  dropS2OfFat(fatId)
  _fats = _fats.filter(f => f.id !== fatId)
  _fatPorts = _fatPorts.filter(p => p.fatId !== fatId)
  _units = _units.map(u => u.coveringFatId === fatId ? { ...u, coveringFatId: null, estDropLengthM: null } : u)
  notify()
  audit({ action: 'Delete', module: 'FTTH', details: `Deleted FAT ${fat.code} by ${by}` })
}

// Re-parents the FAT's S2 to another S1 output (code, ports and customers unchanged).
// target = { s1Id, outputNo }
export function relinkFatPon(fatId, target, reason, by = 'System') {
  if (!String(reason ?? '').trim()) throw new Error('A reason is required to re-link a FAT.')
  return connectFat(fatId, target?.s1Id, target?.outputNo, reason, by)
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
  audit({ action: 'Create', module: 'FTTH', details: `Power reading ${v} dBm @ ${reading.wavelengthNm} nm on FAT ${fat.code}` })
  return reading
}

export function setFatLabelVerified(fatId, verified, by = 'System') {
  const fat = getFat(fatId)
  if (!fat) throw new Error('FAT not found.')
  const at = nowIso()
  const promote = !!verified && fat.verification === 'Unverified'
  _fats = _fats.map(f => f.id === fatId ? { ...f, labelVerified: !!verified, labelVerifiedAt: verified ? at : null, updatedAt: at, ...(promote ? { verification: 'Verified', verifiedAt: at, verifiedBy: by } : {}) } : f)
  if (promote) _fatPorts = _fatPorts.map(p => p.fatId === fatId && p.verification === 'Unverified' ? { ...p, verification: 'Verified' } : p)
  notify()
  audit({ action: 'Edit', module: 'FTTH', details: `FAT ${fat.code} label ${verified ? 'verified' : 'un-verified'} by ${by}` })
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
  audit({ action: 'Edit', module: 'FTTH', details: `${action}: FAT ${fat.code} port ${next.portNo} ${port.state} → ${toState}${reason ? ` (${reason})` : ''}` })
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
  audit({ action: 'Edit', module: 'FTTH', details: `Swapped FAT ${fat.code} port ${from.portNo} → ${to.portNo} (${reason})` })
}

// Rule V14: Reserved past reservedUntil → Free. Runs on every store read; it
// deliberately does not notify (it is called while components render).
export function expireReservations(now = Date.now()) {
  const due = _fatPorts.filter(p => p.state === 'Reserved' && p.reservedUntil && Date.parse(p.reservedUntil) <= now)
  // A Vacant port is released after vacantDropDays (lazy check, no timers).
  const stale = _fatPorts.filter(p => p.state === 'Vacant' && p.vacatedAt && Date.parse(p.vacatedAt) <= now - _settings.vacantDropDays * 864e5)
  // Anything still un-audited belongs to whoever made it, not to this System sweep.
  if (due.length || stale.length) flushAudit({ action: 'Edit', module: 'FTTH', source: 'Screen' }, { onlyIfChanges: true })
  if (stale.length) releaseStaleVacant(stale, now)
  if (!due.length) return stale.length
  const at = new Date(now).toISOString()
  const ids = new Set(due.map(p => p.id))
  _fatPorts = _fatPorts.map(p => !ids.has(p.id) ? p : {
    ...p, ...CLEARED, state: 'Free',
    history: [...p.history, { at, by: 'System', fromState: 'Reserved', toState: 'Free', customerId: null, unitId: p.unitId, reason: 'Reservation expired (auto-release)' }],
  })
  audit({ action: 'Edit', module: 'FTTH', source: 'System', user: 'System', details: `Reservation expired: ${due.length} port(s) auto-released${due.length === 1 ? ` (FAT ${getFat(due[0].fatId)?.code ?? due[0].fatId} port ${due[0].portNo})` : ''}` })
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
  })
  audit({ action: 'Edit', module: 'FTTH', source: 'System', user: 'System', details: `Vacant ports released after ${_settings.vacantDropDays} days: ${stale.length} port(s)` })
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
    geo: { lat: (tower.entryGeo?.lat ?? 19.1136) + Number(floorCode) * 0.000012, lng: (tower.entryGeo?.lng ?? 72.8697) + 0.00004, capturedAt: at, by: 'Field Team' },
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

  // Two H1 FATs have no GIS point yet (V12, Data quality and the map's "No GIS point" list).
  _fats = _fats.map(f => (f.towerId === H1.id && /^H1-F(09|10)-/.test(f.shortLabel) ? { ...f, geo: { lat: null, lng: null, capturedAt: null, by: null } } : f))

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
  const cap = ponCapFor(ponPortId)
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
  if (service === 'ILL') return illFeasibility(unit, base)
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
  const s2x = getSplitter(fat.s2SplitterId)
  const s1x = s2x?.parentSplitterId ? getSplitter(s2x.parentSplitterId) : null
  const trace = traceFat(fat.id, { port })

  // Rx: this port's own activation reading, else the FAT's latest reading.
  const rx = port.lastRxDbm ?? lastReading?.dbm ?? null
  let rxStatus = 'ok'
  if (rx == null) rxStatus = 'warn'
  else if (rx < _settings.power.rxFaultDbm) rxStatus = 'fault'
  else if (rx < _settings.power.rxWarnDbm) rxStatus = 'warn'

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
      type: 's2', title: s2x ? `S2 · ${s2x.code}` : 'S2 missing',
      sub: s2x ? `inside FAT ${fat.shortLabel} · ${s2x.ratio} · port ${pad2(port.portNo)}` : 'No S2 splitter', status: s2x ? 'ok' : 'warn', link: null,
    },
    ...passiveHops(fat, base),
    {
      type: 'shaft', title: `Shaft ${shaft?.code ?? '—'}`,
      sub: `${shaft?.type ?? ''} · Tower ${tower?.code ?? ''}`.trim(), status: 'ok', link: `${base}/tower-grid`,
    },
    {
      type: 's1', title: s1x ? `S1 · ${s1x.code}` : 'S1 not connected',
      sub: `${s1x ? `${s1x.ratio} · out ${pad2(s2x.parentOutput)} · ` : ''}${pon ? `${pon.label} ${pon.used}/${pon.cap} (${pon.pct}%)` : 'PON not linked'}`,
      status: !pon ? 'warn' : pon.pct >= warnPct ? 'warn' : 'ok', link: `${base}/network`,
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
  const LOSS_KEY = { premises: 'ONT', drop: 'Drop', fat: 'FAT', s2: 'S2', riser: 'Riser', fms: 'FMS', feeder: 'Feeder', odf: 'ODF', s1: 'S1', olt: 'OLT' }
  hops.forEach(h => {
    const th = trace?.hops.find(x => x.type === LOSS_KEY[h.type])
    if (th) h.lossDb = th.lossDb
  })
  return {
    hops, health: worst(hops.map(h => h.status)),
    port, fat, unit, tower, project, trace,
    summary: {
      project: project ? `${project.code} · ${project.name}` : '—',
      unit: unit?.code ?? '—', fatPort: `${fat.shortLabel} · P${pad2(port.portNo)}`, pon: pon?.label ?? 'PON not linked',
      budget: trace ? `${trace.budget.result} · margin ${trace.budget.marginDb.toFixed(1)} dB` : '—',
      rx: trace ? `${trace.measuredRxDbm != null ? trace.measuredRxDbm.toFixed(1) : '—'} measured / ${trace.expectedRxDbm.toFixed(1)} expected dBm` : '—',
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
  audit({ action: 'Edit', module: 'FTTH', details: `Moved service ${fromFat.code} P${from.portNo} → ${toFat.code} P${to.portNo} (${reason})` })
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
    geo: { lat: 19.1129, lng: 72.8689 }, status: 'Under Construction',
  })
  const location = hierarchyStore.saveLocation({ name: 'Tower A Server Room', siteId: site.id, description: 'OLT room for Andheri Heights' })
  hierarchyStore.saveOLT({
    name: 'OLT-MUM0001-01', locationId: location.id, type: 'GPON', portCount: 8,
    model: 'Syrotech SY-GPON-1040', status: 'Active',
  })
  return site.id
}

// ── OLT → PON → S1 → S2 (FAT) splitter tree (P2-1) ───────────────────────
// OLTs and PON ports stay in hierarchyStore. Splitters of FTTH projects live
// here. fat.linkedPonPortId / fat.linkedS1Label are a cache derived from the
// tree (syncFatLinks) so Tower Grid, customer path and feasibility keep working.

export const S1_RATIOS = ['1:2', '1:4', '1:8', '1:16', '1:32']
export const SPLITTER_TYPES = ['PLC', 'FBT']
export const SPLITTER_STATUSES = ['Planned', 'Installed']
export const S1_LOCATION_KINDS = ['POP', 'ODF']

let _splitters = []

function ponCapFor(ponPortId) {
  const pp = hierarchyStore.getPONPorts().find(p => p.id === ponPortId)
  const olt = pp ? hierarchyStore.getOLTs().find(o => o.id === pp.oltId) : null
  return /xgs/i.test(olt?.type ?? '') ? _settings.ponCapXgs : _settings.ponCapGpon
}
const ponTypeFor = ponPortId => {
  const pp = hierarchyStore.getPONPorts().find(p => p.id === ponPortId)
  return hierarchyStore.getOLTs().find(o => o.id === pp?.oltId)?.type ?? 'GPON'
}
const usedPortsOf = fatId => _fatPorts.filter(p => p.fatId === fatId && isUsed(p)).length

export function getSplitters(projectId) { return _splitters.filter(s => s.projectId === projectId) }
export function getSplitter(id) { return _splitters.find(s => s.id === id) ?? null }

// Re-derives the cached PON link + S1 label of every FAT that has an S2.
function syncFatLinks() {
  _fats = _fats.map(f => {
    if (!f.s2SplitterId) return f
    const s2 = _splitters.find(s => s.id === f.s2SplitterId)
    const s1 = s2?.parentSplitterId ? _splitters.find(s => s.id === s2.parentSplitterId) : null
    const pon = s1?.inputPonPortId ?? null
    const label = s1 ? `${s1.code} out ${pad2(s2.parentOutput)}` : ''
    return f.linkedPonPortId === pon && f.linkedS1Label === label ? f : { ...f, linkedPonPortId: pon, linkedS1Label: label }
  })
}

function createS2(fat) {
  const s2 = {
    id: newId(), projectId: fat.projectId, code: `S2-${fat.code}`, level: 'S2', ratio: fat.splitterRatio, type: 'PLC',
    location: { kind: 'FAT', refId: fat.id }, inputPonPortId: null, parentSplitterId: null, parentOutput: null,
    outputs: Array.from({ length: ratioOutputs(fat.splitterRatio) }, (_, i) => ({ no: i + 1, toFatId: fat.id })),
    status: fat.status === 'Planned' ? 'Planned' : 'Installed', legacyName: '', createdAt: nowIso(), history: [],
  }
  _splitters = [..._splitters, s2]
  _fats = _fats.map(f => (f.id === fat.id ? { ...f, s2SplitterId: s2.id } : f))
  return s2
}

function syncS2Ratio(fat) {
  const s2 = _splitters.find(s => s.id === fat.s2SplitterId)
  if (!s2 || s2.ratio === fat.splitterRatio) return
  _splitters = _splitters.map(s => (s.id === s2.id
    ? { ...s, ratio: fat.splitterRatio, outputs: Array.from({ length: ratioOutputs(fat.splitterRatio) }, (_, i) => ({ no: i + 1, toFatId: fat.id })), history: [...s.history, { at: nowIso(), by: 'System', action: 'Ratio', detail: `${s.ratio} → ${fat.splitterRatio}` }] }
    : s))
}

// Removes a FAT's S2 and frees the S1 output that fed it.
function dropS2OfFat(fatId) {
  const fat = _fats.find(f => f.id === fatId)
  const s2Id = fat?.s2SplitterId
  if (!s2Id) return
  _splitters = _splitters.filter(s => s.id !== s2Id).map(s => (s.level === 'S1' && s.outputs.some(o => o.toSplitterId === s2Id)
    ? { ...s, outputs: s.outputs.map(o => (o.toSplitterId === s2Id ? { ...o, toSplitterId: null } : o)) } : s))
}

// Core re-parent, no validation (callers validate).
function linkS2(s1Id, s2Id, no, entry) {
  _splitters = _splitters.map(sp => {
    if (sp.id === s1Id) return { ...sp, outputs: sp.outputs.map(o => (o.no === no ? { ...o, toSplitterId: s2Id } : o.toSplitterId === s2Id ? { ...o, toSplitterId: null } : o)), history: entry ? [...sp.history, entry] : sp.history }
    if (sp.level === 'S1' && sp.outputs.some(o => o.toSplitterId === s2Id)) return { ...sp, outputs: sp.outputs.map(o => (o.toSplitterId === s2Id ? { ...o, toSplitterId: null } : o)) }
    if (sp.id === s2Id) return { ...sp, parentSplitterId: s1Id, parentOutput: no, history: entry ? [...sp.history, entry] : sp.history }
    return sp
  })
}

function nextS1Code(project, tag) {
  const t = String(tag ?? '').trim().toUpperCase()
  const prefix = `S1-${project.code}${t ? `-${t}` : ''}-`
  const seqs = _splitters.filter(s => s.code.startsWith(prefix)).map(s => Number(s.code.slice(prefix.length)) || 0)
  return `${prefix}${pad2((seqs.length ? Math.max(...seqs) : 0) + 1)}`
}

function _saveS1(input, by = 'System') {
  const project = getFtthProject(input.projectId)
  if (!project) throw new Error('Project not found.')
  const errors = {}
  const pon = getProjectPonPorts(project.id).find(p => p.id === input.ponPortId)
  const ratio = input.ratio || '1:8'
  const type = input.type || 'PLC'
  const kind = input.locationKind || 'ODF'
  const ref = String(input.locationRef ?? '').trim()
  const tag = String(input.tag ?? '').trim()
  if (!pon) errors.ponPortId = "Pick a PON port of this project's OLTs."
  else if (_splitters.filter(s => s.level === 'S1' && s.inputPonPortId === pon.id).length >= _settings.maxS1PerPon) errors.ponPortId = `${pon.label} already has ${_settings.maxS1PerPon} S1 splitter(s) — the maximum (maxS1PerPon).`
  if (!S1_RATIOS.includes(ratio)) errors.ratio = 'Pick an S1 ratio.'
  else if (pon && ratioOutputs(ratio) > ponCapFor(pon.id)) errors.ratio = `S1 ${ratio} exceeds the ${ponCapFor(pon.id)}-port PON cap.`
  if (!SPLITTER_TYPES.includes(type)) errors.type = 'Pick PLC or FBT.'
  if (!S1_LOCATION_KINDS.includes(kind)) errors.locationKind = 'Pick POP or ODF.'
  if (!ref) errors.locationRef = 'Enter the POP / ODF name.'
  if (tag && !/^[A-Za-z0-9]{1,6}$/.test(tag)) errors.tag = 'Tag must be 1–6 letters or digits.'
  if (Object.keys(errors).length) fail(errors)
  const at = nowIso()
  const s1 = {
    id: newId(), projectId: project.id, code: nextS1Code(project, tag), level: 'S1', ratio, type,
    location: { kind, refId: ref }, inputPonPortId: pon.id, parentSplitterId: null, parentOutput: null,
    outputs: Array.from({ length: ratioOutputs(ratio) }, (_, i) => ({ no: i + 1, toSplitterId: null })),
    status: input.status === 'Planned' ? 'Planned' : 'Installed', legacyName: String(input.legacyName ?? '').trim(), createdAt: at,
    history: [{ at, by, action: 'Create', detail: `${ratio} ${type} on ${pon.label}` }],
  }
  _splitters = [..._splitters, s1]
  notify()
  audit({ action: 'Create', module: 'FTTH', details: `Added S1 splitter ${s1.code} (${ratio} ${type}) on ${pon.label} in ${project.code} by ${by}` })
  return s1
}

// Blocked when it would break the PON cap or strand FATs on removed outputs.
function _changeS1Ratio(s1Id, ratio, by = 'System') {
  const s1 = getSplitter(s1Id)
  if (!s1 || s1.level !== 'S1') throw new Error('S1 splitter not found.')
  if (!S1_RATIOS.includes(ratio)) throw new Error('Pick an S1 ratio.')
  if (ratio === s1.ratio) throw new Error(`S1 is already ${ratio}.`)
  const cap = ponCapFor(s1.inputPonPortId)
  const newOuts = ratioOutputs(ratio)
  const label = describePonPort(s1.inputPonPortId)
  const fed = s1.outputs.filter(o => o.toSplitterId).map(o => ({ no: o.no, fat: _fats.find(f => f.s2SplitterId === o.toSplitterId) }))
  const stranded = fed.filter(x => x.no > newOuts)
  if (stranded.length) {
    const x = stranded[0]
    const used = x.fat ? usedPortsOf(x.fat.id) : 0
    throw new Error(`${ratio} has only ${newOuts} outputs, but output ${pad2(x.no)} feeds ${x.fat?.code ?? 'a FAT'} with ${used} used port(s). Move it to another S1 first.`)
  }
  if (newOuts > cap) throw new Error(`S1 ${ratio} alone exceeds the ${cap}-port cap of ${label}.`)
  const worst = fed.map(x => x.fat).filter(Boolean).reduce((m, f) => Math.max(m, ratioOutputs(f.splitterRatio)), 0)
  if (worst && newOuts * worst > cap) throw new Error(`S1 ${ratio} × S2 1:${worst} = ${newOuts * worst} exceeds the ${cap}-port ${ponTypeFor(s1.inputPonPortId)} cap of ${label}.`)
  const at = nowIso()
  _splitters = _splitters.map(s => (s.id === s1.id
    ? { ...s, ratio, outputs: Array.from({ length: newOuts }, (_, i) => s.outputs[i] ?? { no: i + 1, toSplitterId: null }), history: [...s.history, { at, by, action: 'Ratio', detail: `${s.ratio} → ${ratio}` }] }
    : s))
  notify()
  audit({ action: 'Edit', module: 'FTTH', details: `S1 ${s1.code} ratio ${s1.ratio} → ${ratio} by ${by}` })
  return getSplitter(s1.id)
}

// Connects (or moves) a FAT's S2 to an S1 output.
function _connectFat(fatId, s1Id, outputNo, reason = '', by = 'System') {
  const fat = getFat(fatId)
  if (!fat) throw new Error('FAT not found.')
  const s1 = getSplitter(s1Id)
  if (!s1 || s1.level !== 'S1') throw new Error('Pick an S1 splitter output.')
  if (s1.projectId !== fat.projectId) throw new Error('The S1 splitter belongs to another project.')
  const s2 = getSplitter(fat.s2SplitterId)
  if (!s2) throw new Error(`${fat.code} has no S2 splitter.`)
  const no = Number(outputNo)
  const out = s1.outputs.find(o => o.no === no)
  if (!out) throw new Error(`${s1.code} has no output ${outputNo}.`)
  if (out.toSplitterId && out.toSplitterId !== s2.id) {
    const other = _fats.find(f => f.s2SplitterId === out.toSplitterId)
    throw new Error(`Output ${pad2(no)} of ${s1.code} already feeds ${other?.code ?? 'another FAT'} — an S1 output feeds only one S2.`)
  }
  if (s2.parentSplitterId === s1.id && s2.parentOutput === no) throw new Error('The FAT is already fed from this output.')
  const moving = !!s2.parentSplitterId
  if (moving && !String(reason).trim()) throw new Error('A reason is required to move a FAT to another S1 output.')
  const cap = ponCapFor(s1.inputPonPortId)
  const prod = ratioOutputs(s1.ratio) * ratioOutputs(s2.ratio)
  if (prod > cap) throw new Error(`S1 ${s1.ratio} × S2 ${s2.ratio} = ${prod} exceeds the ${cap}-port cap of ${describePonPort(s1.inputPonPortId)}.`)
  const used = usedPortsOf(fat.id)
  const load = ponLoad(s1.inputPonPortId)
  if (fat.linkedPonPortId !== s1.inputPonPortId && load && load.used + used > cap) throw new Error(`Moving ${fat.code} (${used} used ports) would put ${describePonPort(s1.inputPonPortId)} at ${load.used + used}/${cap} — over its cap.`)
  const at = nowIso()
  const fromPon = fat.linkedPonPortId, fromLabel = fat.linkedS1Label
  const toLabel = `${s1.code} out ${pad2(no)}`
  linkS2(s1.id, s2.id, no, { at, by, action: moving ? 'Move' : 'Connect', detail: `${fat.code} → out ${pad2(no)}${reason ? ` (${String(reason).trim()})` : ''}` })
  _fats = _fats.map(f => (f.id === fat.id ? { ...f, repatchLog: [...f.repatchLog, { at, by, fromPon, toPon: s1.inputPonPortId, fromLabel, toLabel, reason: String(reason).trim() }], updatedAt: at } : f))
  syncFatLinks()
  notify()
  audit({ action: 'Edit', module: 'FTTH', details: `${moving ? 'Moved' : 'Connected'} FAT ${fat.code}: ${fromLabel || 'no parent'} → ${toLabel}${reason ? ` (${String(reason).trim()})` : ''} by ${by}` })
  return getFat(fat.id)
}

// Free S1 outputs of a project (for Connect / Move pickers).
export function getFreeS1Outputs(projectId) {
  const out = []
  _splitters.filter(s => s.projectId === projectId && s.level === 'S1').forEach(s1 => {
    s1.outputs.filter(o => !o.toSplitterId).forEach(o => out.push({ s1Id: s1.id, outputNo: o.no, label: `${s1.code} out ${pad2(o.no)} · ${describePonPort(s1.inputPonPortId)}` }))
  })
  return out.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true }))
}

export function getFatFeed(fatId) {
  const fat = getFat(fatId)
  const s2 = fat ? getSplitter(fat.s2SplitterId) : null
  const s1 = s2?.parentSplitterId ? getSplitter(s2.parentSplitterId) : null
  if (!s1) return null
  return { s1, s2, outputNo: s2.parentOutput, ponPortId: s1.inputPonPortId, ponLabel: describePonPort(s1.inputPonPortId), text: `${describePonPort(s1.inputPonPortId)} · ${s1.code} out ${pad2(s2.parentOutput)}` }
}

// One row per PON port of the project's OLTs.
export function getPonSummaries(projectId) {
  expireReservations()
  const warn = _settings.fatWarnPct
  return getProjectPonPorts(projectId).map(pon => {
    const s1 = _splitters.find(s => s.level === 'S1' && s.inputPonPortId === pon.id) ?? null
    const cap = ponCapFor(pon.id)
    const load = ponLoad(pon.id)
    const attached = _fats.filter(f => f.linkedPonPortId === pon.id)
    const s2Max = attached.reduce((m, f) => Math.max(m, ratioOutputs(f.splitterRatio)), 0)
    const s1Out = s1 ? ratioOutputs(s1.ratio) : 0
    const theoretical = s1Out * s2Max
    const outputsUsed = s1 ? s1.outputs.filter(o => o.toSplitterId).length : 0
    // Effective capacity = S1 ratio × S2 ratio, capped by the PON cap.
    const effective = s1 && theoretical ? Math.min(cap, theoretical) : cap
    const pct = effective ? Math.round((load.used / effective) * 100) : 0
    const status = !s1 && load.used === 0 ? 'Free' : load.used >= effective ? 'Full' : pct >= warn ? `≥${warn}%` : 'In use'
    return {
      ponPortId: pon.id, oltId: pon.oltId, oltName: pon.oltName, portNumber: pon.portNumber, label: pon.label, oltType: ponTypeFor(pon.id),
      cap, effective, s1, s1Ratio: s1?.ratio ?? null, s2Ratio: s2Max ? `1:${s2Max}` : null, theoretical, used: load.used, pct, status,
      outputsTotal: s1Out, outputsUsed, outputsFree: s1Out - outputsUsed, fats: attached.length, overCap: theoretical > cap || load.used > cap,
    }
  })
}

// OLT → PON → S1 → outputs → FAT, with issues flagged.
export function getNetworkTree(projectId) {
  const sums = getPonSummaries(projectId)
  const sumBy = new Map(sums.map(s => [s.ponPortId, s]))
  const oltIds = [...new Set(sums.map(s => s.oltId))]
  const olts = oltIds.map(oid => {
    const olt = hierarchyStore.getOLTs().find(o => o.id === oid)
    const pons = sums.filter(s => s.oltId === oid).sort((a, b) => a.portNumber - b.portNumber).map(summary => {
      const s1s = _splitters.filter(s => s.level === 'S1' && s.inputPonPortId === summary.ponPortId).map(s1 => ({
        s1,
        outputs: s1.outputs.map(o => {
          const fats = _fats.filter(f => {
            const s2 = _splitters.find(s => s.id === f.s2SplitterId)
            return s2?.parentSplitterId === s1.id && s2.parentOutput === o.no
          })
          return { no: o.no, fat: fats[0] ?? null, fats, usage: fats[0] ? getFatUsage(fats[0].id) : null, duplicate: fats.length > 1 }
        }),
      }))
      return { summary, s1s }
    })
    return { olt, pons }
  })
  const unparented = _fats.filter(f => f.projectId === projectId && f.status !== 'Retired' && !f.linkedPonPortId)
  return { olts, unparented }
}

// FATs created before the tree existed (and the seed) get an S2; S1s per the plan.
function seedSplitterTree() {
  _fats.forEach(f => { if (!f.s2SplitterId) createS2(f) })
  const project = _projects.find(p => p.code === 'MUM0001')
  if (!project) return
  const olt = hierarchyStore.getOLTs().find(o => o.name === 'OLT-MUM0001-01')
  const pon = n => hierarchyStore.getPONPorts(olt?.id).find(p => p.portNumber === n)?.id ?? null
  const plan = [
    { pon: 1, tag: 'A', ratio: '1:8', odf: 'ODF-A-GF', tower: 'A', floors: ['01', '02', '03', '04', '05', '06', '07', '08'] },
    { pon: 2, tag: 'A', ratio: '1:2', odf: 'ODF-A-GF', tower: 'A', floors: ['09', '10'] },
    { pon: 3, tag: 'H1', ratio: '1:8', odf: 'ODF-H1-GF', tower: 'H1', floors: ['01', '02', '03', '04', '05', '06', '07'] },
    { pon: 4, tag: 'H1', ratio: '1:2', odf: 'ODF-H1-GF', tower: 'H1', floors: ['08', '09'] },
  ]
  plan.forEach(p => {
    const ponId = pon(p.pon)
    if (!ponId) return
    const at = nowIso()
    const s1 = {
      id: newId(), projectId: project.id, code: nextS1Code(project, p.tag), level: 'S1', ratio: p.ratio, type: 'PLC',
      location: { kind: 'ODF', refId: p.odf }, inputPonPortId: ponId, parentSplitterId: null, parentOutput: null,
      outputs: Array.from({ length: ratioOutputs(p.ratio) }, (_, i) => ({ no: i + 1, toSplitterId: null })),
      status: 'Installed', legacyName: '', createdAt: at, history: [{ at, by: 'System', action: 'Create', detail: 'Seeded' }],
    }
    _splitters = [..._splitters, s1]
    const tower = _towers.find(t => t.projectId === project.id && t.code === p.tower)
    p.floors.forEach((fc, i) => {
      const floor = _floors.find(f => f.towerId === tower?.id && f.code === fc)
      const fat = floor && _fats.find(f => f.towerId === tower.id && f.mountFloorId === floor.id)
      if (fat) linkS2(s1.id, fat.s2SplitterId, i + 1, { at, by: 'System', action: 'Connect', detail: `${fat.code} → out ${pad2(i + 1)}` })
    })
  })
  syncFatLinks()
}

// ── Passive plant (P2-2): frames (ODF / FMS), cables, cores, ducts ───────
// ODF → feeder cable → FMS → riser cable (through the shaft) → FAT (S2).

export const FRAME_KINDS = ['ODF', 'FMS']
export const FRAME_KINDS_ALL = ['ODF', 'FMS', 'Entry', 'IFMS']
export const FRAME_PORTS_PER_TRAY = [12, 24]
export const CABLE_TYPES = ['Feeder', 'Riser', 'Drop']
export const CABLE_TYPES_ALL = ['Feeder', 'Riser', 'Drop', 'ILL']
export const CABLE_FIBER_COUNTS = [2, 6, 12, 24, 48, 96]
export const CABLE_STATUSES = ['Planned', 'Laid', 'Spliced', 'Tested', 'Retired']
export const CORE_STATES = ['Free', 'Used', 'Reserved', 'Faulty', 'Dark']
export const TIA_598 = ['Blue', 'Orange', 'Green', 'Brown', 'Slate', 'White', 'Red', 'Black', 'Yellow', 'Violet', 'Rose', 'Aqua']
export const DUCT_ROUTES = ['Building entry', 'Shaft', 'Basement']
export const DUCT_USES_ALL = ['BB', 'ILL', 'Spare']
const CORE_WARN_PCT = 80

let _frames = []
let _cables = []
let _cores = []
let _ducts = []

export function getFrames(projectId) { return _frames.filter(f => f.projectId === projectId).sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true })) }
export function getFrame(id) { return _frames.find(f => f.id === id) ?? null }
export function getCables(projectId) { return _cables.filter(c => c.projectId === projectId).sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true })) }
export function getCable(id) { return _cables.find(c => c.id === id) ?? null }
export function getCores(cableId) { return _cores.filter(c => c.cableId === cableId).sort((a, b) => a.no - b.no) }
export function getCore(id) { return _cores.find(c => c.id === id) ?? null }

export const framePortLabel = (frame, no) => {
  const per = frame.portsPerTray
  return `T${Math.ceil(no / per)}-P${pad2(((no - 1) % per) + 1)}`
}
const makePorts = (trays, per) => Array.from({ length: trays * per }, (_, i) => ({ no: i + 1, tray: Math.floor(i / per) + 1, state: 'Free', coreId: null, patchTo: null }))
const setFrame = next => { _frames = _frames.map(f => (f.id === next.id ? next : f)) }
const setCore = next => { _cores = _cores.map(c => (c.id === next.id ? next : c)) }
const setCable = next => { _cables = _cables.map(c => (c.id === next.id ? next : c)) }
const hist = (by, action, detail) => ({ at: nowIso(), by, action, detail })

export function getCableStats(cableId) {
  const cores = getCores(cableId)
  const n = s => cores.filter(c => c.state === s).length
  const used = n('Used'), faulty = n('Faulty'), dark = n('Dark'), reserved = n('Reserved'), free = n('Free')
  const total = cores.length
  const pct = total ? Math.round((used / total) * 100) : 0
  return { total, used, faulty, dark, reserved, free, pct, warn: pct >= CORE_WARN_PCT }
}

const coreLabel = core => {
  const cable = getCable(core.cableId)
  return `${cable?.code ?? 'cable'} · tube ${core.tube} · core ${pad2(core.no)} (${core.colour})`
}
export function describeCore(core) { return coreLabel(core) }

function buildCores(cableId, fiberCount) {
  return Array.from({ length: fiberCount }, (_, i) => ({
    id: newId(), cableId, tube: Math.floor(i / 12) + 1, no: i + 1, colour: TIA_598[i % 12],
    state: 'Free', aEnd: null, bEnd: null, carries: null,
  }))
}

// Shaft ducts from F2 are linked, never duplicated: one duct record per shaft duct.
function syncShaftDucts() {
  _shafts.forEach(sh => {
    const tower = getTower(sh.towerId)
    if (!tower) return
    sh.ducts.forEach((d, i) => {
      if (_ducts.some(x => x.shaftId === sh.id && x.shaftDuctIndex === i)) return
      _ducts.push({
        id: newId(), projectId: tower.projectId, code: `D-${tower.code}-${sh.code}-${i + 1}`, sizeMm: d.sizeMm, use: d.use, route: 'Shaft',
        shaftId: sh.id, shaftDuctIndex: i, capacityCables: d.sizeMm >= 40 ? 20 : 12, legacyCables: 0, cables: [], status: 'Installed',
      })
    })
  })
}
export function getDucts(projectId) {
  syncShaftDucts()
  return _ducts.filter(d => d.projectId === projectId).sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true }))
}
export function getDuctFill(duct) {
  const used = duct.cables.length + (duct.legacyCables ?? 0)
  const pct = duct.capacityCables ? Math.round((used / duct.capacityCables) * 100) : 0
  return { used, pct, warn: pct > _settings.ductWarnPct, block: pct > _settings.ductBlockPct }
}

// ── Frame ↔ core wiring ─────────────────────────────────────────────────

function endKey(cable, frameId) {
  if (cable.from?.kind === 'Frame' && cable.from.refId === frameId) return 'aEnd'
  if (cable.to?.kind === 'Frame' && cable.to.refId === frameId) return 'bEnd'
  return null
}

function wirePort(frame, portNo, core, { s1Id = null, output = null, riserCoreId = null }, by) {
  const cable = getCable(core.cableId)
  const key = endKey(cable, frame.id)
  const port = frame.ports.find(p => p.no === portNo)
  const state = frame.kind === 'ODF' ? 'Patched' : 'Spliced'
  const patchTo = s1Id ? { kind: 'S1', refId: s1Id, output } : riserCoreId ? { kind: 'Core', refId: riserCoreId } : null
  setFrame({ ...frame, ports: frame.ports.map(p => (p.no === portNo ? { ...p, state, coreId: core.id, patchTo } : p)), history: [...frame.history, hist(by, 'Patch', `${framePortLabel(frame, portNo)} ↔ ${coreLabel(core)}`)] })
  const carries = s1Id ? { splitterId: s1Id, output } : core.carries
  setCore({ ...core, [key]: { kind: 'Frame', refId: frame.id, portNo }, state: 'Used', carries })
  if (riserCoreId) {
    const rc = getCore(riserCoreId)
    setCore({ ...rc, aEnd: { kind: 'Frame', refId: frame.id, portNo }, state: 'Used', carries: getCore(core.id).carries })
  }
  return port
}

// Validated patch / splice of a free core to a free frame port.
function _patchCoreToPort(frameId, portNo, coreId, opts = {}, by = 'System') {
  const frame = getFrame(frameId)
  if (!frame) throw new Error('Frame not found.')
  const no = Number(portNo)
  const port = frame.ports.find(p => p.no === no)
  if (!port) throw new Error(`${frame.code} has no port ${portNo}.`)
  if (port.coreId) throw new Error(`${frame.code} ${framePortLabel(frame, no)} already links a core — a frame port links only one core.`)
  const core = getCore(coreId)
  if (!core) throw new Error('Pick a core.')
  const cable = getCable(core.cableId)
  const key = cable ? endKey(cable, frame.id) : null
  if (!key) throw new Error(`${cable?.code ?? 'That cable'} does not end at ${frame.code}.`)
  if (core[key]) throw new Error(`${coreLabel(core)} is already connected at this end.`)
  if (core.state === 'Faulty') throw new Error('That core is Faulty.')
  if (core.state === 'Dark') throw new Error('That core is a Dark spare — reserve it first.')
  if (core.state === 'Used') throw new Error('That core already carries a signal — a core carries only one signal.')
  let s1Id = null, output = null, riserCoreId = null
  if (opts.s1Id) {
    if (frame.kind !== 'ODF') throw new Error('An S1 output is patched at an ODF.')
    const s1 = getSplitter(opts.s1Id)
    if (!s1 || s1.level !== 'S1' || s1.projectId !== frame.projectId) throw new Error('Pick an S1 output of this project.')
    output = Number(opts.output)
    if (!s1.outputs.some(o => o.no === output)) throw new Error(`${s1.code} has no output ${opts.output}.`)
    const taken = _frames.find(f => f.ports.some(p => p.patchTo?.kind === 'S1' && p.patchTo.refId === s1.id && p.patchTo.output === output))
    if (taken) throw new Error(`${s1.code} out ${pad2(output)} is already patched at ${taken.code}.`)
    s1Id = s1.id
  }
  if (opts.riserCoreId) {
    if (frame.kind !== 'FMS') throw new Error('A riser core is spliced at an FMS.')
    const rc = getCore(opts.riserCoreId)
    const rcable = rc ? getCable(rc.cableId) : null
    if (!rc || rcable?.type !== 'Riser' || endKey(rcable, frame.id) !== 'aEnd') throw new Error(`Pick a core of a riser cable that starts at ${frame.code}.`)
    if (rc.state !== 'Free' || rc.aEnd) throw new Error('That riser core is not free.')
    if (core.carries && rc.carries) throw new Error('A core can carry only one signal.')
    riserCoreId = rc.id
  }
  wirePort(frame, no, core, { s1Id, output, riserCoreId }, by)
  notify()
  audit({ action: 'Edit', module: 'FTTH', details: `${frame.kind === 'ODF' ? 'Patched' : 'Spliced'} ${coreLabel(core)} at ${frame.code} ${framePortLabel(frame, no)} by ${by}` })
}

function _markCoreFaulty(coreId, reason, by = 'System') {
  const core = getCore(coreId)
  if (!core) throw new Error('Core not found.')
  if (!String(reason ?? '').trim()) throw new Error('A reason is required to mark a core faulty.')
  if (core.state === 'Faulty') throw new Error('The core is already Faulty.')
  setCore({ ...core, state: 'Faulty', faultReason: String(reason).trim() })
  const cable = getCable(core.cableId)
  setCable({ ...cable, history: [...cable.history, hist(by, 'Faulty', `core ${core.no}: ${String(reason).trim()}`)] })
  notify()
  audit({ action: 'Edit', module: 'FTTH', details: `Marked core ${core.no} of ${cable.code} faulty (${String(reason).trim()}) by ${by}` })
}

// Moves a core's signal (both ends, frame ports, tap points) to a free core of the same cable.
function _reassignCore(coreId, toCoreId, reason, by = 'System') {
  const from = getCore(coreId), to = getCore(toCoreId)
  if (!from || !to) throw new Error('Core not found.')
  if (from.cableId !== to.cableId) throw new Error('Pick a core of the same cable.')
  if (from.id === to.id) throw new Error('Pick a different core.')
  if (!String(reason ?? '').trim()) throw new Error('A reason is required to re-assign a core.')
  if (to.state !== 'Free') throw new Error(`Core ${to.no} is ${to.state}; pick a Free core.`)
  if (from.state !== 'Used' && from.state !== 'Faulty') throw new Error('Only a core that carries a signal can be re-assigned.')
  if (!from.aEnd && !from.bEnd) throw new Error('That core is not connected anywhere.')
  const cable = getCable(from.cableId)
  setCore({ ...to, aEnd: from.aEnd, bEnd: from.bEnd, carries: from.carries, state: 'Used' })
  setCore({ ...from, aEnd: null, bEnd: null, carries: null, state: from.state === 'Faulty' ? 'Faulty' : 'Free' })
  _frames = _frames.map(f => {
    if (!f.ports.some(p => p.coreId === from.id || (p.patchTo?.kind === 'Core' && p.patchTo.refId === from.id))) return f
    return { ...f, ports: f.ports.map(p => {
      let n = p
      if (p.coreId === from.id) n = { ...n, coreId: to.id, state: f.kind === 'ODF' ? 'Patched' : 'Spliced' }
      if (p.patchTo?.kind === 'Core' && p.patchTo.refId === from.id) n = { ...n, patchTo: { kind: 'Core', refId: to.id } }
      return n
    }), history: [...f.history, hist(by, 'Re-assign', `core ${from.no} → ${to.no} of ${cable.code}`)] }
  })
  if (cable.tapPoints?.length) setCable({ ...getCable(cable.id), tapPoints: cable.tapPoints.map(t => ({ ...t, coreIds: t.coreIds.map(id => (id === from.id ? to.id : id)) })), history: [...cable.history, hist(by, 'Re-assign', `core ${from.no} → ${to.no}: ${String(reason).trim()}`)] })
  else setCable({ ...getCable(cable.id), history: [...cable.history, hist(by, 'Re-assign', `core ${from.no} → ${to.no}: ${String(reason).trim()}`)] })
  notify()
  audit({ action: 'Edit', module: 'FTTH', details: `Re-assigned ${cable.code} core ${from.no} → ${to.no} (${String(reason).trim()}) by ${by}` })
}

// ── Cables ──────────────────────────────────────────────────────────────

function shaftCovers(shaft, floorId) {
  const f = getFloor(floorId), a = getFloor(shaft.floorFromId), b = getFloor(shaft.floorToId)
  if (!f) return false
  if (!a || !b) return true
  return f.seq >= a.seq && f.seq <= b.seq
}

function nextCableCode(project, type, tag) {
  const prefix = type === 'Feeder' ? `FDR-${tag}-` : type === 'Riser' ? `RSR-${tag}-` : `DRP-${tag}-`
  const seqs = _cables.filter(c => c.code.startsWith(prefix)).map(c => Number(c.code.slice(prefix.length)) || 0)
  return `${prefix}${pad2((seqs.length ? Math.max(...seqs) : 0) + 1)}`
}

// input: { projectId, type, fiberCount, lengthM, status, ductId, legacyName,
//   Feeder: fromFrameId (ODF), toFrameId (FMS)
//   Riser:  fromFrameId (FMS), shaftId, fatIds[] }
function _saveCable(input, by = 'System') {
  const project = getFtthProject(input.projectId)
  if (!project) throw new Error('Project not found.')
  const errors = {}
  const type = input.type
  const fiberCount = Number(input.fiberCount)
  const lengthM = input.lengthM === '' || input.lengthM == null ? null : Number(input.lengthM)
  if (!['Feeder', 'Riser'].includes(type)) errors.type = 'Pick Feeder or Riser.'
  if (!CABLE_FIBER_COUNTS.includes(fiberCount)) errors.fiberCount = `Fibre count must be one of ${CABLE_FIBER_COUNTS.join(', ')}.`
  if (lengthM != null && (Number.isNaN(lengthM) || lengthM < 0)) errors.lengthM = 'Length must be a positive number of metres.'
  const status = CABLE_STATUSES.includes(input.status) ? input.status : 'Planned'
  const from = getFrame(input.fromFrameId)
  let to = null, tag = '', shaft = null, taps = []
  if (type === 'Feeder') {
    const dst = getFrame(input.toFrameId)
    if (!from || from.kind !== 'ODF') errors.fromFrameId = 'A feeder starts at an ODF.'
    if (!dst || dst.kind !== 'FMS') errors.toFrameId = 'A feeder ends at an FMS.'
    if (from && dst && from.projectId !== dst.projectId) errors.toFrameId = 'Frames belong to different projects.'
    if (dst) { to = { kind: 'Frame', refId: dst.id, portNo: null }; tag = getTower(dst.location.refId)?.code ?? dst.code }
  } else if (type === 'Riser') {
    if (!from || from.kind !== 'FMS') errors.fromFrameId = 'A riser starts at an FMS.'
    const tower = from ? getTower(from.location.refId) : null
    shaft = _shafts.find(s => s.id === input.shaftId) ?? null
    if (!shaft || (tower && shaft.towerId !== tower.id)) errors.shaftId = 'A riser must run in a shaft of the FMS tower.'
    const fatIds = [...new Set(input.fatIds ?? [])]
    if (!fatIds.length) errors.fatIds = 'Pick at least one FAT to tap.'
    fatIds.forEach(id => {
      const fat = getFat(id)
      if (!fat || (tower && fat.towerId !== tower.id)) errors.fatIds = 'Every FAT must be in the same tower as the FMS.'
      else if (shaft && !shaftCovers(shaft, fat.mountFloorId)) errors.fatIds = `${fat.shortLabel} is on a floor that shaft ${shaft.code} does not cover.`
    })
    if (!errors.fatIds && fatIds.length > fiberCount) errors.fiberCount = `Fibre count ${fiberCount} is below the ${fatIds.length} cores needed.`
    taps = fatIds
    if (tower && shaft) tag = `${tower.code}-${shaft.code}`
    if (fatIds.length) to = { kind: 'FAT', refId: fatIds[fatIds.length - 1], portNo: null }
  }
  const duct = input.ductId ? _ducts.find(d => d.id === input.ductId) : null
  if (input.ductId && !duct) errors.ductId = 'Duct not found.'
  if (duct) {
    if (type === 'Riser' && shaft && duct.shaftId !== shaft.id) errors.ductId = 'The duct must be in the riser’s shaft.'
    if (type === 'Feeder' && duct.route === 'Shaft') errors.ductId = 'A feeder runs in a building-entry or basement duct.'
    if (getDuctFill(duct).used >= duct.capacityCables) errors.ductId = `${duct.code} is full.`
    else if (ductFillAfterAdd(duct) > _settings.ductBlockPct) errors.ductId = `V11: ${duct.code} would be ${ductFillAfterAdd(duct)}% full — the limit is ${_settings.ductBlockPct}%.`
  }
  if (Object.keys(errors).length) fail(errors)
  const at = nowIso()
  const cable = {
    id: newId(), projectId: project.id, code: nextCableCode(project, type, tag), type, fiberCount, tubes: Math.ceil(fiberCount / 12),
    from: { kind: 'Frame', refId: from.id, portNo: null }, to, lengthM, ductId: duct?.id ?? null, shaftId: shaft?.id ?? null,
    status, service: input.service === 'ILL' ? 'ILL' : 'BB', legacyName: String(input.legacyName ?? '').trim(), tapPoints: [], history: [hist(by, 'Create', `${fiberCount}F ${type}`)], createdAt: at,
  }
  _cables = [..._cables, cable]
  _cores = [..._cores, ...buildCores(cable.id, fiberCount)]
  if (duct) _ducts = _ducts.map(d => (d.id === duct.id ? { ...d, cables: [...d.cables, cable.id] } : d))
  taps.forEach(fatId => assignTapCore(cable.id, fatId))
  notify()
  audit({ action: 'Create', module: 'FTTH', details: `Added ${type.toLowerCase()} cable ${cable.code} (${fiberCount}F) in ${project.code} by ${by}` })
  return getCable(cable.id)
}

// Gives a riser's tap FAT the first free core.
function assignTapCore(cableId, fatId, coreNo = null) {
  const cable = getCable(cableId)
  const core = getCores(cableId).find(c => (coreNo ? c.no === coreNo : c.state === 'Free'))
  if (!core) throw new Error(`${cable.code} has no free core.`)
  setCore({ ...core, bEnd: { kind: 'FAT', refId: fatId, portNo: null }, state: 'Used' })
  const c2 = getCable(cableId)
  const tp = c2.tapPoints.find(t => t.fatId === fatId)
  setCable({ ...c2, tapPoints: tp ? c2.tapPoints.map(t => (t.fatId === fatId ? { ...t, coreIds: [...t.coreIds, core.id] } : t)) : [...c2.tapPoints, { fatId, coreIds: [core.id] }] })
  return core
}

function _addCableToDuct(ductId, cableId, by = 'System') {
  syncShaftDucts()
  const duct = _ducts.find(d => d.id === ductId)
  const cable = getCable(cableId)
  if (!duct) throw new Error('Duct not found.')
  if (!cable) throw new Error('Pick a cable.')
  if (cable.projectId !== duct.projectId) throw new Error('The cable belongs to another project.')
  if (duct.cables.includes(cable.id)) throw new Error(`${cable.code} is already in ${duct.code}.`)
  if (cable.ductId) throw new Error(`${cable.code} is already in another duct. Remove it there first.`)
  if (cable.type === 'Riser' && duct.shaftId !== cable.shaftId) throw new Error('A riser can only use a duct of its own shaft.')
  if (cable.type === 'Feeder' && duct.route === 'Shaft') throw new Error('A feeder runs in a building-entry or basement duct.')
  if (getDuctFill(duct).used >= duct.capacityCables) throw new Error(`${duct.code} is full (${duct.capacityCables} cables).`)
  if (ductFillAfterAdd(duct) > _settings.ductBlockPct) throw new Error(`V11: adding ${cable.code} would make ${duct.code} ${ductFillAfterAdd(duct)}% full — the limit is ${_settings.ductBlockPct}%.`)
  _ducts = _ducts.map(d => (d.id === duct.id ? { ...d, cables: [...d.cables, cable.id] } : d))
  setCable({ ...cable, ductId: duct.id, history: [...cable.history, hist(by, 'Duct', `into ${duct.code}`)] })
  notify()
  audit({ action: 'Edit', module: 'FTTH', details: `Added cable ${cable.code} to duct ${duct.code} by ${by}` })
  return getDuctFill(_ducts.find(d => d.id === duct.id))
}

// ── Tracing ─────────────────────────────────────────────────────────────

const frameEndText = (frame, no) => `${frame.code} ${framePortLabel(frame, no)}`

// FAT → riser core → FMS port → feeder core → ODF port → S1 output, as linkable parts.
export function getFatFiberFeed(fatId) {
  const fat = getFat(fatId)
  if (!fat) return null
  const base = `/ftth/projects/${fat.projectId}/network`
  const parts = []
  const riser = _cables.find(c => c.type === 'Riser' && c.tapPoints.some(t => t.fatId === fatId))
  const tap = riser?.tapPoints.find(t => t.fatId === fatId)
  const rcore = tap ? getCore(tap.coreIds[0]) : null
  let faulty = false
  if (!riser || !rcore) return { parts: [], text: '', complete: false, faulty: false }
  faulty = rcore.state === 'Faulty'
  parts.push({ label: `${riser.code} · tube ${rcore.tube} · core ${pad2(rcore.no)} (${rcore.colour})`, link: `${base}?sub=passive&panel=cables&cable=${riser.id}` })
  const fms = rcore.aEnd?.kind === 'Frame' ? getFrame(rcore.aEnd.refId) : null
  if (!fms) return { parts, text: parts.map(p => p.label).join(' ← '), complete: false, faulty }
  parts.push({ label: frameEndText(fms, rcore.aEnd.portNo), link: `${base}?sub=passive&panel=frames&frame=${fms.id}&port=${rcore.aEnd.portNo}` })
  const fport = fms.ports.find(p => p.no === rcore.aEnd.portNo)
  const fcore = fport?.coreId ? getCore(fport.coreId) : null
  if (!fcore) return { parts, text: parts.map(p => p.label).join(' ← '), complete: false, faulty }
  const fcable = getCable(fcore.cableId)
  faulty = faulty || fcore.state === 'Faulty'
  parts.push({ label: `${fcable.code} core ${pad2(fcore.no)}`, link: `${base}?sub=passive&panel=cables&cable=${fcable.id}` })
  const odf = fcore.aEnd?.kind === 'Frame' ? getFrame(fcore.aEnd.refId) : null
  if (!odf) return { parts, text: parts.map(p => p.label).join(' ← '), complete: false, faulty }
  parts.push({ label: frameEndText(odf, fcore.aEnd.portNo), link: `${base}?sub=passive&panel=frames&frame=${odf.id}&port=${fcore.aEnd.portNo}` })
  const oport = odf.ports.find(p => p.no === fcore.aEnd.portNo)
  const s1 = oport?.patchTo?.kind === 'S1' ? getSplitter(oport.patchTo.refId) : null
  if (s1) parts.push({ label: `${s1.code} out ${pad2(oport.patchTo.output)}`, link: `${base}` })
  return { parts, text: parts.map(p => p.label).join(' ← '), complete: !!s1, faulty }
}

// Which FAT a frame port ultimately feeds (forward trace through feeder → FMS → riser).
export function getPortFatTrace(frameId, portNo) {
  const frame = getFrame(frameId)
  const port = frame?.ports.find(p => p.no === Number(portNo))
  if (!port?.coreId) return null
  let core = getCore(port.coreId)
  if (frame.kind === 'ODF') {
    const fms = core.bEnd?.kind === 'Frame' ? getFrame(core.bEnd.refId) : null
    const fp = fms?.ports.find(p => p.no === core.bEnd.portNo)
    core = fp?.patchTo?.kind === 'Core' ? getCore(fp.patchTo.refId) : null
  } else {
    const rc = port.patchTo?.kind === 'Core' ? getCore(port.patchTo.refId) : null
    core = rc
  }
  const fatId = core?.bEnd?.kind === 'FAT' ? core.bEnd.refId : null
  return fatId ? getFat(fatId) : null
}

export function describeCoreEnd(end) {
  if (!end) return 'open'
  if (end.kind === 'Frame') { const f = getFrame(end.refId); return f ? frameEndText(f, end.portNo) : 'frame' }
  if (end.kind === 'FAT') return getFat(end.refId)?.shortLabel ?? 'FAT'
  return end.kind
}
export function describeCarries(core) {
  if (!core.carries) return ''
  if (core.carries.illCircuitId) return `${_circuits.find(c => c.id === core.carries.illCircuitId)?.code ?? 'ILL'}${core.carries.spare ? ' (spare)' : ''}`
  const s1 = getSplitter(core.carries.splitterId)
  const s2Id = s1?.outputs.find(o => o.no === core.carries.output)?.toSplitterId
  const fat = s2Id ? _fats.find(f => f.s2SplitterId === s2Id) : null
  return `${s1?.code ?? 'S1'} out ${pad2(core.carries.output)}${fat ? ` → FAT ${fat.shortLabel}` : ''}`
}

// Passive-plant issues: FATs with no incoming core, hot cables, faulty cores.
export function getPassiveIssues(projectId) {
  const issues = []
  _fats.filter(f => f.projectId === projectId && f.status !== 'Retired').forEach(f => {
    if (!_cables.some(c => c.type === 'Riser' && c.tapPoints.some(t => t.fatId === f.id && t.coreIds.length))) issues.push({ kind: 'fat', text: `${f.shortLabel} has no incoming core.` })
  })
  getCables(projectId).forEach(c => {
    const st = getCableStats(c.id)
    if (st.warn) issues.push({ kind: 'cable', text: `${c.code} core usage is ${st.pct}% (${st.used}/${st.total}).` })
    if (st.faulty) issues.push({ kind: 'cable', text: `${c.code} has ${st.faulty} faulty core(s).` })
  })
  getDucts(projectId).forEach(d => { if (getDuctFill(d).warn) issues.push({ kind: 'duct', text: `${d.code} is ${getDuctFill(d).pct}% full.` }) })
  return issues
}

export function getPassiveSummary(projectId) {
  const cables = getCables(projectId)
  const cores = _cores.filter(c => cables.some(x => x.id === c.cableId))
  const used = cores.filter(c => c.state === 'Used').length
  return {
    frames: getFrames(projectId).length, cables: cables.length, cores: cores.length, used,
    usedPct: cores.length ? Math.round((used / cores.length) * 100) : 0, faulty: cores.filter(c => c.state === 'Faulty').length,
  }
}

// Customer-path hops: riser → FMS → feeder → ODF (customer side first).
function passiveHops(fat, base) {
  const feed = getFatFiberFeed(fat.id)
  const riser = _cables.find(c => c.type === 'Riser' && c.tapPoints.some(t => t.fatId === fat.id))
  if (!feed || !riser) return []
  const tap = riser.tapPoints.find(t => t.fatId === fat.id)
  const rcore = getCore(tap.coreIds[0])
  const fms = rcore.aEnd?.kind === 'Frame' ? getFrame(rcore.aEnd.refId) : null
  const fport = fms?.ports.find(p => p.no === rcore.aEnd.portNo)
  const fcore = fport?.coreId ? getCore(fport.coreId) : null
  const fcable = fcore ? getCable(fcore.cableId) : null
  const odf = fcore?.aEnd?.kind === 'Frame' ? getFrame(fcore.aEnd.refId) : null
  const st = c => (c?.state === 'Faulty' ? 'fault' : 'ok')
  const link = (panel, id) => `${base}/network?sub=passive&panel=${panel}&${panel === 'cables' ? 'cable' : 'frame'}=${id}`
  const hops = [{
    type: 'riser', title: `Riser ${riser.code}`, status: st(rcore), link: link('cables', riser.id),
    sub: `${riser.fiberCount}F · tube ${rcore.tube} · core ${pad2(rcore.no)} (${rcore.colour})${rcore.state === 'Faulty' ? ' — FAULTY' : ''}`,
  }]
  if (fms) hops.push({ type: 'fms', title: `FMS ${fms.code}`, sub: `${framePortLabel(fms, rcore.aEnd.portNo)} · ${fms.name}`, status: fport?.state === 'Faulty' ? 'fault' : 'ok', link: link('frames', fms.id) })
  if (fcable) hops.push({ type: 'feeder', title: `Feeder ${fcable.code}`, status: st(fcore), link: link('cables', fcable.id), sub: `${fcable.fiberCount}F · ${fcable.lengthM != null ? `${fcable.lengthM} m · ` : ''}core ${pad2(fcore.no)} (${fcore.colour})${fcore.state === 'Faulty' ? ' — FAULTY' : ''}` })
  if (odf) {
    const oport = odf.ports.find(p => p.no === fcore.aEnd.portNo)
    hops.push({ type: 'odf', title: `ODF ${odf.code}`, sub: `${framePortLabel(odf, fcore.aEnd.portNo)} · ${odf.name}`, status: oport?.state === 'Faulty' ? 'fault' : 'ok', link: link('frames', odf.id) })
  }
  return hops
}

function seedPassivePlant() {
  const project = _projects.find(p => p.code === 'MUM0001')
  if (!project) return
  const by = 'System'
  const tower = c => _towers.find(t => t.projectId === project.id && t.code === c)
  const floor = (t, c) => _floors.find(f => f.towerId === t.id && f.code === c)
  const mkFrame = (kind, code, name, t, fc, trays, per, locKind) => {
    const fr = {
      id: newId(), projectId: project.id, kind, code, name, location: { kind: locKind, refId: locKind === 'Tower' ? t.id : 'Andheri POP', floorId: floor(t, fc)?.id ?? null },
      trays, portsPerTray: per, ports: makePorts(trays, per), status: 'Installed', legacyName: '', history: [hist(by, 'Create', 'Seeded')],
    }
    _frames = [..._frames, fr]
    return fr
  }
  const mkCable = (code, type, fiber, from, to, lengthM, shaftId) => {
    const c = {
      id: newId(), projectId: project.id, code, type, fiberCount: fiber, tubes: Math.ceil(fiber / 12), from, to, lengthM, ductId: null, shaftId: shaftId ?? null,
      status: 'Tested', service: 'BB', legacyName: '', tapPoints: [], history: [hist(by, 'Create', 'Seeded')], createdAt: nowIso(),
    }
    _cables = [..._cables, c]
    _cores = [..._cores, ...buildCores(c.id, fiber)]
    return c
  }
  const A = tower('A'), H1 = tower('H1')
  syncShaftDucts()
  const entry = (t, code) => { const d = { id: newId(), projectId: project.id, code, sizeMm: 40, use: 'BB', route: 'Building entry', shaftId: null, shaftDuctIndex: null, capacityCables: 10, legacyCables: 0, cables: [], status: 'Installed' }; _ducts = [..._ducts, d]; return d }
  const inDuct = (cable, duct) => { _ducts = _ducts.map(d => (d.id === duct.id ? { ...d, cables: [...d.cables, cable.id] } : d)); _cables = _cables.map(c => (c.id === cable.id ? { ...c, ductId: duct.id } : c)) }
  const shaftDuct = (t, sc) => { const sh = _shafts.find(s => s.towerId === t.id && s.code === sc); return { shaft: sh, duct: _ducts.find(d => d.shaftId === sh.id && d.use === 'BB') } }

  const build = (t, towerCode, odfCode, fmsCode, fmsFloor, fdrCode, fdrFiber, fdrLen, fdrTrays, risers) => {
    const odf = mkFrame('ODF', odfCode, `ODF ${odfCode.slice(4)} (POP side)`, t, 'GF', fdrTrays, 12, 'POP')
    const fms = mkFrame('FMS', fmsCode, `FMS ${fmsCode.slice(4)} (tower base)`, t, fmsFloor, fdrTrays, 12, 'Tower')
    const fdr = mkCable(fdrCode, 'Feeder', fdrFiber, { kind: 'Frame', refId: odf.id, portNo: null }, { kind: 'Frame', refId: fms.id, portNo: null }, fdrLen)
    inDuct(fdr, entry(t, `D-${towerCode}-ENTRY-1`))
    const fcores = getCores(fdr.id)
    let n = 0
    const s1s = _splitters.filter(s => s.level === 'S1' && s.location.refId === odfCode).sort((a, b) => a.code.localeCompare(b.code))
    const rcables = risers.map(r => {
      const { shaft, duct } = shaftDuct(t, r.shaft)
      const rc = mkCable(r.code, 'Riser', r.fiber, { kind: 'Frame', refId: fms.id, portNo: null }, null, r.len, shaft.id)
      inDuct(rc, duct)
      return { ...r, cable: rc, next: 1 }
    })
    // Every FAT of the tower, in S1-output order, then the unparented ones.
    const fats = _fats.filter(f => f.towerId === t.id).sort((a, b) => a.code.localeCompare(b.code))
    const ordered = []
    s1s.forEach(s1 => s1.outputs.forEach(o => { const f = o.toSplitterId && fats.find(x => x.s2SplitterId === o.toSplitterId); if (f) ordered.push({ fat: f, s1, output: o.no }) }))
    fats.filter(f => !ordered.some(o => o.fat.id === f.id)).forEach(f => ordered.push({ fat: f, s1: null, output: null }))
    ordered.forEach(({ fat, s1, output }) => {
      n += 1
      const fcore = fcores[n - 1]
      const mountCode = _floors.find(f => f.id === fat.mountFloorId)?.code
      const rr = rcables.find(r => r.floors.includes(mountCode))
      const rcore = getCores(rr.cable.id)[rr.next - 1]
      rr.next += 1
      if (!s1) { n -= 1; rr.next -= 1; return } // unparented FAT: no feeder / riser core reaches it (chain broken)
      wirePort(getFrame(odf.id), n, getCore(fcore.id), { s1Id: s1.id, output }, by)
      wirePort(getFrame(fms.id), n, getCore(fcore.id), { riserCoreId: rcore.id }, by)
      setCore({ ...getCore(rcore.id), bEnd: { kind: 'FAT', refId: fat.id, portNo: null }, state: 'Used' })
      _cables = _cables.map(c => {
        if (c.id !== rr.cable.id) return c
        return { ...c, tapPoints: [...c.tapPoints, { fatId: fat.id, coreIds: [rcore.id] }], to: { kind: 'FAT', refId: fat.id, portNo: null } }
      })
    })
    return { odf, fms, fdr, rcables }
  }
  const aFloors = ['01', '02', '03', '04', '05', '06', '07', '08', '09', '10']
  const a = build(A, 'A', 'ODF-A-GF', 'FMS-A-B1', 'B1', 'FDR-A-01', 24, 120, 2, [{ code: 'RSR-A-S1-01', shaft: 'S1', fiber: 24, len: 48, floors: aFloors }])
  const h = build(H1, 'H1', 'ODF-H1-GF', 'FMS-H1-GF', 'GF', 'FDR-H1-01', 12, 85, 1, [
    { code: 'RSR-H1-S1-01', shaft: 'S1', fiber: 12, len: 42, floors: ['01', '02', '03', '04', '05'] },
    { code: 'RSR-H1-S2-01', shaft: 'S2', fiber: 12, len: 42, floors: ['06', '07', '08', '09', '10'] },
  ])
  // Warnings to show: 1 faulty SPARE riser core (no live signal), 2 dark riser spares, a 45%-full duct (V11 warn).
  const spare = getCores(a.rcables[0].cable.id)[11]
  setCore({ ...getCore(spare.id), state: 'Faulty', faultReason: 'Cracked fibre found at splice tray (spare)' })
  // Fail demo: H1-F10 has no S1 parent and no riser tap, and is still Planned.
  _fats = _fats.map(f => (f.shortLabel === 'H1-F10-S2-01' ? { ...f, status: 'Planned' } : f))
  const oltSeed = hierarchyStore.getOLTs().find(o => o.name === 'OLT-MUM0001-01')
  if (oltSeed) _oltOptics = { ..._oltOptics, [oltSeed.id]: { opticsClass: 'C+', txDbm: 3.0 } }
  // Marginal demo: an extra patch panel + 4 joints on the H1-F05 riser run.
  const h5 = _fats.find(f => f.shortLabel === 'H1-F05-S1-01')
  if (h5) _fats = _fats.map(f => (f.id === h5.id ? { ...f, extraJoints: { connectors: 6, splices: 4 } } : f))
  getCores(a.rcables[0].cable.id).slice(-2).forEach(c => setCore({ ...c, state: 'Dark' }))
  const busy = shaftDuct(A, 'S1').duct
  _ducts = _ducts.map(d => (d.id === busy.id ? { ...d, legacyCables: 8, capacityCables: 20 } : d))
  _cables = _cables.map(c => (c.code === 'RSR-A-S1-01' ? { ...c, ductId: busy.id } : c))
}

// ── End-to-end trace + optical power budget (P2-3) ───────────────────────
// Pure functions over the tree (P2-1) and passive plant (P2-2).

let _oltOptics = {}
const oltFamily = t => (/xgs/i.test(t ?? '') ? 'XGS' : 'GPON')
const OPTICS_CLASSES = { GPON: ['B+', 'C+'], XGS: ['N1', 'N2'] }

export function getOltOptics(oltId) {
  const olt = hierarchyStore.getOLTs().find(o => o.id === oltId)
  const family = oltFamily(olt?.type)
  const o = _oltOptics[oltId] ?? {}
  return { opticsClass: o.opticsClass ?? (family === 'XGS' ? 'N1' : 'B+'), txDbm: o.txDbm ?? _settings.power.defaultTxDbm, family, classes: OPTICS_CLASSES[family] }
}

export function saveOltOptics(oltId, { opticsClass, txDbm }, by = 'System') {
  const olt = hierarchyStore.getOLTs().find(o => o.id === oltId)
  if (!olt) throw new Error('OLT not found.')
  const cur = getOltOptics(oltId)
  const cls = opticsClass ?? cur.opticsClass
  if (!cur.classes.includes(cls)) throw new Error(`${olt.type} OLTs use ${cur.classes.join(' or ')} optics.`)
  const tx = txDbm === '' || txDbm == null ? cur.txDbm : Number(txDbm)
  if (Number.isNaN(tx) || tx < -5 || tx > 10) throw new Error('Tx power must be between −5 and +10 dBm.')
  _oltOptics = { ..._oltOptics, [oltId]: { opticsClass: cls, txDbm: Math.round(tx * 10) / 10 } }
  notify()
  audit({ action: 'Edit', module: 'FTTH', details: `OLT ${olt.name} optics class ${cls}, Tx ${tx} dBm by ${by}` })
  return getOltOptics(oltId)
}

const r2 = v => Math.round(v * 100) / 100

export function traceFat(fatId, { port = null } = {}) {
  expireReservations()
  const fat = getFat(fatId)
  if (!fat) return null
  const P = _settings.power
  const base = `/ftth/projects/${fat.projectId}`
  const perKm = Math.max(P.fibreDbPerKm1310, P.fibreDbPerKm1490)
  const missing = []
  const hop = (type, code, detail, o = {}) => ({ type, code, detail, counts: { connectors: 0, splices: 0 }, fibreKm: 0, splitDb: 0, status: 'ok', link: null, ...o })
  const extra = (h, j) => { if (j) { h.counts.connectors += j.connectors ?? 0; h.counts.splices += j.splices ?? 0 } return h }
  const s2 = getSplitter(fat.s2SplitterId)
  const s1 = s2?.parentSplitterId ? getSplitter(s2.parentSplitterId) : null
  const ponPort = s1 ? hierarchyStore.getPONPorts().find(p => p.id === s1.inputPonPortId) : null
  const olt = ponPort ? hierarchyStore.getOLTs().find(o => o.id === ponPort.oltId) : null
  const optics = olt ? getOltOptics(olt.id) : { opticsClass: 'B+', txDbm: P.defaultTxDbm }
  const H = {}

  if (!s1) missing.push(`${fat.shortLabel} is not connected to an S1 splitter.`)
  else {
    const load = ponLoad(s1.inputPonPortId)
    H.OLT = hop('OLT', olt?.name ?? 'OLT', `${olt?.type ?? ''} · class ${optics.opticsClass} · Tx ${optics.txDbm >= 0 ? '+' : '−'}${Math.abs(optics.txDbm).toFixed(1)} dBm`)
    H.PON = hop('PON', `PON ${pad2(ponPort?.portNumber ?? 0)}`, load ? `${load.used}/${load.cap} used (${load.pct}%)` : '', { status: load && load.used >= load.cap ? 'fault' : load && load.pct >= _settings.fatWarnPct ? 'warn' : 'ok' })
    H.S1 = hop('S1', s1.code, `${s1.ratio} · out ${pad2(s2.parentOutput)}`, { splitDb: P.splitterLossDb[s1.ratio] ?? 0, counts: { connectors: 0, splices: 1 }, link: `${base}/network` })
  }

  const riser = _cables.find(c => c.type === 'Riser' && c.tapPoints.some(t => t.fatId === fatId && t.coreIds.length))
  const rcore = riser ? getCore(riser.tapPoints.find(t => t.fatId === fatId).coreIds[0]) : null
  let fms = null, fport = null, fcore = null, fcable = null, odf = null, oport = null
  if (!riser) missing.push(`No riser core reaches FAT ${fat.shortLabel}.`)
  else {
    fms = rcore.aEnd?.kind === 'Frame' ? getFrame(rcore.aEnd.refId) : null
    if (!fms) missing.push(`Riser core ${pad2(rcore.no)} of ${riser.code} is not connected to an FMS port.`)
    else {
      fport = fms.ports.find(p => p.no === rcore.aEnd.portNo)
      fcore = fport?.coreId ? getCore(fport.coreId) : null
      if (!fcore) missing.push(`${fms.code} ${framePortLabel(fms, rcore.aEnd.portNo)} has no feeder core.`)
      else {
        fcable = getCable(fcore.cableId)
        odf = fcore.aEnd?.kind === 'Frame' ? getFrame(fcore.aEnd.refId) : null
        if (!odf) missing.push(`Feeder core ${pad2(fcore.no)} of ${fcable.code} is not connected to an ODF port.`)
        else {
          oport = odf.ports.find(p => p.no === fcore.aEnd.portNo)
          if (oport?.patchTo?.kind !== 'S1') missing.push(`${odf.code} ${framePortLabel(odf, fcore.aEnd.portNo)} is not patched to an S1 output.`)
          else if (s1 && (oport.patchTo.refId !== s1.id || oport.patchTo.output !== s2.parentOutput)) missing.push(`${odf.code} ${framePortLabel(odf, fcore.aEnd.portNo)} is patched to a different S1 output than the one feeding ${fat.shortLabel}.`)
        }
      }
    }
  }
  const coreStatus = c => (c?.state === 'Faulty' ? 'fault' : 'ok')
  const link = (panel, id) => `${base}/network?sub=passive&panel=${panel}&${panel === 'cables' ? 'cable' : 'frame'}=${id}`
  if (odf) H.ODF = hop('ODF', odf.code, `${framePortLabel(odf, fcore.aEnd.portNo)} · patch`, { counts: { connectors: 1, splices: 0 }, status: oport?.state === 'Faulty' ? 'fault' : 'ok', link: link('frames', odf.id) })
  if (fcable) H.Feeder = extra(hop('Feeder', fcable.code, `${fcable.fiberCount}F · core ${pad2(fcore.no)} (${fcore.colour}) · ${fcable.lengthM ?? 0} m${fcore.state === 'Faulty' ? ' · FAULTY CORE' : ''}`, { fibreKm: (fcable.lengthM ?? 0) / 1000, status: coreStatus(fcore), link: link('cables', fcable.id) }), fcable.extraJoints)
  if (fms) H.FMS = hop('FMS', fms.code, `${framePortLabel(fms, rcore.aEnd.portNo)} · splice`, { counts: { connectors: 1, splices: 1 }, status: fport?.state === 'Faulty' ? 'fault' : 'ok', link: link('frames', fms.id) })
  if (riser) H.Riser = extra(hop('Riser', riser.code, `${riser.fiberCount}F · tube ${rcore.tube} · core ${pad2(rcore.no)} (${rcore.colour}) · ${riser.lengthM ?? 0} m${rcore.state === 'Faulty' ? ' · FAULTY CORE' : ''}`, { fibreKm: (riser.lengthM ?? 0) / 1000, status: coreStatus(rcore), link: link('cables', riser.id) }), riser.extraJoints)
  H.FAT = extra(hop('FAT', fat.shortLabel, `${fat.code} · input connector · ${fat.status}`, { counts: { connectors: 1, splices: 0 }, status: fat.status === 'Faulty' ? 'fault' : fat.status === 'Planned' ? 'warn' : 'ok', link: `${base}/fats-ports?fat=${fat.id}` }), fat.extraJoints)
  if (s2) H.S2 = hop('S2', s2.code, `inside FAT ${fat.shortLabel} · ${s2.ratio} · port ${port ? pad2(port.portNo) : '—'}`, { splitDb: P.splitterLossDb[s2.ratio] ?? 0, counts: { connectors: 0, splices: 1 } })
  else missing.push(`${fat.shortLabel} has no S2 splitter.`)
  const unit = getUnit(port?.unitId)
  const dropM = port?.dropLengthM ?? unit?.estDropLengthM ?? _settings.maxDropLengthM
  const dropKnown = port?.dropLengthM != null || unit?.estDropLengthM != null
  H.Drop = hop('Drop', 'Drop cable', `${dropM} m${dropKnown ? '' : ' (design worst case)'}`, { fibreKm: dropM / 1000, status: dropM > _settings.maxDropLengthM ? 'warn' : 'ok' })
  const measured = port ? (port.lastRxDbm != null ? { dbm: port.lastRxDbm, at: 'ONT' } : null)
    : fat.powerReadings.length ? { dbm: fat.powerReadings[fat.powerReadings.length - 1].dbm, at: 'FAT' } : null
  const rxS = measured?.at === 'ONT' ? (measured.dbm < P.rxFaultDbm ? 'fault' : measured.dbm < P.rxWarnDbm ? 'warn' : 'ok') : 'ok'
  H.ONT = hop('ONT', port?.ontSerial || 'ONT', port ? `Rx ${measured ? `${measured.dbm.toFixed(1)} dBm` : 'no reading'}` : 'design', { counts: { connectors: 1, splices: 0 }, status: rxS })

  const order = ['OLT', 'PON', 'S1', 'ODF', 'Feeder', 'FMS', 'Riser', 'FAT', 'S2', 'Drop', 'ONT']
  const hops = order.filter(t => H[t]).map((t, i) => {
    const h = H[t]
    const lossDb = r2(h.fibreKm * perKm + h.splitDb + h.counts.connectors * P.connectorLossDb + h.counts.splices * P.spliceLossDb)
    const { fibreKm, splitDb, ...rest } = h
    return { seq: i + 1, ...rest, lossDb, fibreKm }
  })
  const sum = f => hops.reduce((s, h) => s + f(h), 0)
  const fibreKm = sum(h => h.fibreKm)
  const totals = {
    fibreKm: r2(fibreKm), fibreLossDb: r2(fibreKm * perKm), splitterLossDb: r2(sum(h => (h.type === 'S1' ? P.splitterLossDb[s1?.ratio] ?? 0 : h.type === 'S2' ? P.splitterLossDb[s2?.ratio] ?? 0 : 0))),
    connectorLossDb: r2(sum(h => h.counts.connectors) * P.connectorLossDb), spliceLossDb: r2(sum(h => h.counts.splices) * P.spliceLossDb),
  }
  totals.totalLossDb = r2(totals.fibreLossDb + totals.splitterLossDb + totals.connectorLossDb + totals.spliceLossDb)
  const budgetDb = P.classBudgetDb[optics.opticsClass] ?? 0
  const marginDb = r2(budgetDb - totals.totalLossDb)
  const required = P.marginDb
  const result = missing.length || marginDb < 0 ? 'Fail' : marginDb < required ? 'Marginal' : 'Pass'
  const expectedRxDbm = r2(optics.txDbm - totals.totalLossDb)
  const toFat = sum(h => (h.seq <= (hops.find(x => x.type === 'S2')?.seq ?? hops.find(x => x.type === 'FAT').seq) ? h.lossDb : 0))
  const expectedAtFatDbm = r2(optics.txDbm - toFat)
  const expectedAt = measured?.at === 'FAT' ? expectedAtFatDbm : expectedRxDbm
  const deltaDb = measured ? r2(measured.dbm - expectedAt) : null
  const reasons = []
  if (missing.length) reasons.push('The chain is broken — a core, port or splitter link is missing.')
  if (marginDb < 0) reasons.push(`Loss ${totals.totalLossDb.toFixed(1)} dB exceeds the ${optics.opticsClass} budget of ${budgetDb} dB.`)
  else if (!missing.length && marginDb < required) reasons.push(`Margin ${marginDb.toFixed(1)} dB is below the required ${required} dB.`)
  if (deltaDb != null && deltaDb < -3) reasons.push(`Measured Rx is ${Math.abs(deltaDb).toFixed(1)} dB worse than design — check connectors / bends.`)
  return {
    ok: missing.length === 0, fatId, hops, missing, reasons, totals,
    budget: { class: optics.opticsClass, budgetDb, marginDb, requiredMarginDb: required, result },
    txDbm: optics.txDbm, expectedRxDbm, expectedAtFatDbm, measuredRxDbm: measured?.dbm ?? null, measuredAt: measured?.at ?? null, deltaDb,
  }
}

export function traceCustomer(customerFtth) {
  const port = customerFtth?.portId ? _fatPorts.find(p => p.id === customerFtth.portId) : null
  return port ? traceFat(port.fatId, { port }) : null
}

export function getFatBudget(fatId) {
  const t = traceFat(fatId)
  return t ? { totalLossDb: t.totals.totalLossDb, marginDb: t.budget.marginDb, result: t.budget.result, expectedRxDbm: t.expectedAtFatDbm, measuredRxDbm: t.measuredRxDbm, missing: t.missing } : null
}

export function traceAllFats(projectId) {
  return getFats(projectId).filter(f => f.status !== 'Retired').map(fat => ({ fat, trace: traceFat(fat.id) }))
}

export function getBudgetSummary(projectId) {
  const rows = traceAllFats(projectId)
  const counts = { Pass: 0, Marginal: 0, Fail: 0 }
  rows.forEach(r => { counts[r.trace.budget.result] += 1 })
  const worst = [...rows].sort((a, b) => (a.trace.missing.length ? -1e9 : a.trace.budget.marginDb) - (b.trace.missing.length ? -1e9 : b.trace.budget.marginDb)).slice(0, 3)
  return { total: rows.length, counts, worst }
}


// ── Design-edit hooks (P2-4): every successful design edit may open / reset a version ──
const designTouch = (projectId, by) => { if (projectId) touchDesign(projectId, by) }
export function saveFat(fat, by = 'System') { const r = _saveFat(fat, by); designTouch(r?.projectId, by); return r }
export function deleteFat(fatId, by = 'System') { const pid = getFat(fatId)?.projectId; _deleteFat(fatId, by); designTouch(pid, by) }
export function saveS1(input, by = 'System') { const r = _saveS1(input, by); designTouch(r?.projectId ?? input?.projectId, by); return r }
export function changeS1Ratio(s1Id, ratio, by = 'System') { const r = _changeS1Ratio(s1Id, ratio, by); designTouch(getSplitter(s1Id)?.projectId, by); return r }
export function connectFat(fatId, s1Id, outputNo, reason = '', by = 'System') { const r = _connectFat(fatId, s1Id, outputNo, reason, by); designTouch(getFat(fatId)?.projectId, by); return r }
export function saveCable(input, by = 'System') { const r = _saveCable(input, by); designTouch(r?.projectId ?? input?.projectId, by); return r }
export function addCableToDuct(ductId, cableId, by = 'System') { const r = _addCableToDuct(ductId, cableId, by); designTouch(getCable(cableId)?.projectId, by); return r }
export function patchCoreToPort(frameId, portNo, coreId, opts = {}, by = 'System') { const r = _patchCoreToPort(frameId, portNo, coreId, opts, by); designTouch(getFrame(frameId)?.projectId, by); return r }
export function markCoreFaulty(coreId, reason, by = 'System') { const r = _markCoreFaulty(coreId, reason, by); designTouch(getCable(getCore(coreId)?.cableId)?.projectId, by); return r }
export function reassignCore(coreId, toCoreId, reason, by = 'System') { const r = _reassignCore(coreId, toCoreId, reason, by); designTouch(getCable(getCore(coreId)?.cableId)?.projectId, by); return r }

// ── Validation engine V1–V15 (P2-4) ──────────────────────────────────────
// One rule function per spec §8.1 rule; validateProject() runs them all and the
// per-action guards (duct fill, retire, activation) reuse the same helpers.

const LIVE_PORT_STATES = ['Reserved', 'Active', 'Suspended']
const liveCountOfFat = fatId => _fatPorts.filter(p => p.fatId === fatId && isUsed(p)).length

export const VALIDATION_RULES = [
  { id: 'V1', title: 'Used ports on a FAT (Reserved + Active + Suspended + Vacant with drop) never exceed its port count', action: 'Block' },
  { id: 'V2', title: 'Planned subscribers on a PON never exceed its cap (128 GPON, 256 XGS-PON)', action: 'Block' },
  { id: 'V3', title: 'Planned loss + 3 dB margin within the PON optic class budget', action: 'Block approval (project head can override with a reason)' },
  { id: 'V4', title: 'One customer service on one FAT port; one port holds one service', action: 'Block' },
  { id: 'V5', title: 'A unit can only be served by a FAT in the same tower (or a FAT whose served range includes it)', action: 'Block' },
  { id: 'V6', title: 'Every Active FAT has an Active input core and a Spare core on its riser', action: 'Warn' },
  { id: 'V7', title: 'Every splitter output, ODF port and core has at most one connection on each side', action: 'Block' },
  { id: 'V8', title: 'ILL and broadband never share a core, FMS, duct or cable', action: 'Block' },
  { id: 'V9', title: 'Core switch Path A and Path B share no chamber, duct, cable or FMS', action: 'Warn (red flag on POP)' },
  { id: 'V10', title: 'IDs follow section 3 and are unique; tower, floor and shaft come from master data', action: 'Block' },
  { id: 'V11', title: 'Duct fill over 40% warn, over 60% block', action: 'Warn / Block' },
  { id: 'V12', title: 'FAT cannot go Active without GIS point, photo and one power reading', action: 'Block' },
  { id: 'V13', title: 'A FAT, splitter, cable or PON with live services cannot be deleted; only retired after migration', action: 'Block' },
  { id: 'V14', title: 'Reservation expires after 7 days without a booked installation', action: 'Auto-release' },
  { id: 'V15', title: 'Drop cable length over 35 m, planned or installed', action: 'Flag for review; reason required to close the work order' },
]

const svcOfCable = c => c.service ?? 'BB'
const svcOfCore = c => c.service ?? svcOfCable(getCable(c.cableId) ?? {})

// V11 guard: would adding one more cable push the duct over the block threshold?
export function ductFillAfterAdd(duct) {
  const used = duct.cables.length + (duct.legacyCables ?? 0) + 1
  return duct.capacityCables ? Math.round((used / duct.capacityCables) * 100) : 0
}

function validationContext(projectId) {
  expireReservations()
  syncShaftDucts()
  const project = getFtthProject(projectId)
  const fats = _fats.filter(f => f.projectId === projectId && f.status !== 'Retired')
  const allFats = _fats.filter(f => f.projectId === projectId)
  const towers = _towers.filter(t => t.projectId === projectId)
  return {
    project, base: `/ftth/projects/${projectId}`, fats, allFats, towers,
    ports: _fatPorts.filter(p => allFats.some(f => f.id === p.fatId)),
    splitters: _splitters.filter(s => s.projectId === projectId),
    frames: _frames.filter(f => f.projectId === projectId),
    cables: _cables.filter(c => c.projectId === projectId),
    ducts: _ducts.filter(d => d.projectId === projectId),
  }
}

const linkFat = (x, id) => `${x.base}/fats-ports?fat=${id}`
const linkCable = (x, id) => `${x.base}/network?sub=passive&panel=cables&cable=${id}`
const linkDuct = x => `${x.base}/network?sub=passive&panel=ducts`

const RULE_FNS = {
  V1(x) {
    const issues = []
    x.fats.forEach(f => {
      const used = x.ports.filter(p => p.fatId === f.id && isUsed(p)).length
      if (used > f.portCapacity) issues.push({ severity: 'block', objectType: 'FAT', objectId: f.id, code: f.shortLabel, message: `${used} used ports exceed the ${f.portCapacity}-port capacity.`, link: linkFat(x, f.id) })
    })
    return { issues, checked: x.fats.length }
  },
  V2(x) {
    const issues = []
    const sums = getPonSummaries(x.project.id).filter(s => s.s1)
    sums.forEach(s => {
      if (s.overCap || s.used > s.cap) issues.push({ severity: 'block', objectType: 'PON', objectId: s.ponPortId, code: s.label, message: `${s.used} subscribers / theoretical ${s.theoretical} against a cap of ${s.cap}.`, link: `${x.base}/network?sub=olt` })
    })
    return { issues, checked: sums.length }
  },
  V3(x) {
    const issues = []
    x.fats.forEach(f => {
      const t = traceFat(f.id)
      if (!t || t.budget.result === 'Pass') return
      const ov = (x.project.overrides ?? []).find(o => o.ruleId === 'V3' && o.objectId === f.id)
      const message = t.missing[0] ?? `Loss ${t.totals.totalLossDb.toFixed(1)} dB + ${t.budget.requiredMarginDb} dB margin vs ${t.budget.class} budget ${t.budget.budgetDb} dB (margin ${t.budget.marginDb.toFixed(1)} dB).`
      issues.push({
        severity: ov ? 'info' : 'block', objectType: 'FAT', objectId: f.id, code: f.shortLabel,
        message: ov ? `Overridden by ${ov.by}: ${ov.reason} — ${message}` : message, link: `${x.base}/network?sub=trace&fat=${f.id}`, overridable: !ov, overridden: !!ov,
      })
    })
    return { issues, checked: x.fats.length }
  },
  V4(x) {
    const issues = []
    const live = x.ports.filter(p => LIVE_PORT_STATES.includes(p.state))
    const dup = (key, label) => {
      const by = {}
      live.forEach(p => { if (p[key]) (by[p[key]] ??= []).push(p) })
      Object.values(by).filter(l => l.length > 1).forEach(l => {
        const f = _fats.find(z => z.id === l[0].fatId)
        issues.push({ severity: 'block', objectType: 'Port', objectId: l[0].id, code: `${f?.shortLabel ?? ''} P${pad2(l[0].portNo)}`, message: `${label} is on ${l.length} ports (${l.map(p => `${_fats.find(z => z.id === p.fatId)?.shortLabel} P${pad2(p.portNo)}`).join(', ')}).`, link: linkFat(x, l[0].fatId) })
      })
    }
    dup('customerId', 'The same customer service')
    dup('unitId', 'The same unit')
    return { issues, checked: live.length }
  },
  V5(x) {
    const issues = []
    const live = x.ports.filter(p => isUsed(p) && p.unitId)
    live.forEach(p => {
      const f = _fats.find(z => z.id === p.fatId), u = _units.find(z => z.id === p.unitId)
      if (!f || !u) return
      if (u.towerId !== f.towerId && !f.servedFloorIds.includes(u.floorId)) issues.push({ severity: 'block', objectType: 'Port', objectId: p.id, code: `${f.shortLabel} P${pad2(p.portNo)}`, message: `Unit ${u.code} is in another tower and outside the FAT's served range.`, link: linkFat(x, f.id) })
    })
    return { issues, checked: live.length }
  },
  V6(x) {
    const issues = []
    const active = x.fats.filter(f => f.status === 'Active')
    active.forEach(f => {
      const riser = _cables.find(c => c.type === 'Riser' && c.tapPoints.some(t => t.fatId === f.id))
      const tap = riser?.tapPoints.find(t => t.fatId === f.id)
      const input = tap ? getCore(tap.coreIds[0]) : null
      if (!input || input.state !== 'Used') { issues.push({ severity: 'warn', objectType: 'FAT', objectId: f.id, code: f.shortLabel, message: 'No Active input core on the riser.', link: linkFat(x, f.id) }); return }
      if (!getCores(riser.id).some(c => c.state === 'Free')) issues.push({ severity: 'warn', objectType: 'Cable', objectId: riser.id, code: riser.code, message: `${riser.code} has no spare core left for ${f.shortLabel}.`, link: linkCable(x, riser.id) })
    })
    const live = _circuits.filter(c => c.projectId === x.project.id && c.status === 'Active')
    live.forEach(c => { if (!c.spareCoreId) issues.push({ severity: 'warn', objectType: 'ILL circuit', objectId: c.id, code: c.code, message: 'No spare core allocated to this circuit.', link: `${x.base}/network?sub=ill` }) })
    return { issues, checked: active.length + live.length }
  },
  V7(x) {
    const issues = []
    const s2Count = {}
    x.splitters.filter(s => s.level === 'S1').forEach(s1 => s1.outputs.forEach(o => {
      if (!o.toSplitterId) return
      s2Count[o.toSplitterId] = (s2Count[o.toSplitterId] ?? 0) + 1
      const s2 = getSplitter(o.toSplitterId)
      if (!s2) issues.push({ severity: 'block', objectType: 'Splitter', objectId: s1.id, code: s1.code, message: `Output ${pad2(o.no)} points to a missing S2 splitter.`, link: `${x.base}/network` })
      else if (s2.parentSplitterId !== s1.id || s2.parentOutput !== o.no) issues.push({ severity: 'block', objectType: 'Splitter', objectId: s1.id, code: s1.code, message: `Output ${pad2(o.no)} and ${s2.code} disagree about their connection.`, link: `${x.base}/network` })
    }))
    Object.entries(s2Count).filter(([, n]) => n > 1).forEach(([id, n]) => { const s2 = getSplitter(id); issues.push({ severity: 'block', objectType: 'Splitter', objectId: id, code: s2?.code ?? id, message: `Fed from ${n} S1 outputs.`, link: `${x.base}/network` }) })
    const patch = {}
    x.frames.filter(f => f.kind === 'ODF').forEach(f => f.ports.forEach(p => { if (p.patchTo?.kind === 'S1') (patch[`${p.patchTo.refId}:${p.patchTo.output}`] ??= []).push(`${f.code} ${framePortLabel(f, p.no)}`) }))
    Object.entries(patch).filter(([, l]) => l.length > 1).forEach(([k, l]) => { const s1 = getSplitter(k.split(':')[0]); issues.push({ severity: 'block', objectType: 'Frame', objectId: s1?.id ?? k, code: s1?.code ?? k, message: `S1 output ${k.split(':')[1]} is patched on ${l.length} ODF ports (${l.join(', ')}).`, link: `${x.base}/network?sub=passive&panel=frames` }) })
    const coreUse = {}
    x.frames.forEach(f => f.ports.forEach(p => { if (p.coreId) (coreUse[`${f.id}:${p.coreId}`] ??= []).push(`${f.code} ${framePortLabel(f, p.no)}`) }))
    Object.entries(coreUse).filter(([, l]) => l.length > 1).forEach(([k, l]) => { const c = getCore(k.split(':')[1]); issues.push({ severity: 'block', objectType: 'Core', objectId: c?.id ?? k, code: c ? describeCore(c) : k, message: `Core sits on ${l.length} ports of one frame (${l.join(', ')}).`, link: `${x.base}/network?sub=passive&panel=frames` }) })
    const taps = {}
    x.cables.forEach(c => c.tapPoints.forEach(t => t.coreIds.forEach(id => (taps[id] ??= []).push(t.fatId))))
    Object.entries(taps).filter(([, l]) => new Set(l).size > 1).forEach(([id]) => { const c = getCore(id); const cab = c && getCable(c.cableId); issues.push({ severity: 'block', objectType: 'Cable', objectId: cab?.id ?? id, code: cab?.code ?? id, message: `Core ${c?.no} is tapped by more than one FAT.`, link: cab ? linkCable(x, cab.id) : x.base }) })
    return { issues, checked: x.splitters.length + x.frames.length + x.cables.length }
  },
  V8(x) {
    const circuits = _circuits.filter(c => c.projectId === x.project.id)
    const ifmsFrames = x.frames.filter(f => f.kind === 'IFMS')
    const ill = x.cables.filter(c => svcOfCable(c) === 'ILL')
    if (!ill.length && !circuits.length && !ifmsFrames.length) return { na: 'Not applicable – no ILL paths yet', issues: [] }
    const issues = []
    const push = (objectType, objectId, code, message, link) => issues.push({ severity: 'block', objectType, objectId, code, message, link })
    const netLink = `${x.base}/network?sub=ill`
    x.cables.forEach(c => {
      const cores = getCores(c.id)
      const duct = _ducts.find(d => d.id === c.ductId)
      if (svcOfCable(c) === 'ILL') {
        if (c.tapPoints?.length) push('Cable', c.id, c.code, 'A broadband FAT is tapped on this ILL cable.', linkCable(x, c.id))
        if (cores.some(k => k.carries?.splitterId)) push('Cable', c.id, c.code, 'A broadband splitter output rides on an ILL core.', linkCable(x, c.id))
        if (cores.some(k => svcOfCore(k) !== 'ILL')) push('Cable', c.id, c.code, 'Broadband and ILL cores share this cable.', linkCable(x, c.id))
        if (duct && duct.use === 'BB') push('Duct', duct.id, duct.code, `ILL cable ${c.code} runs in a broadband duct.`, linkDuct(x))
      } else {
        if (cores.some(k => k.carries?.illCircuitId)) push('Cable', c.id, c.code, 'An ILL circuit uses a core of this broadband cable.', linkCable(x, c.id))
        if (duct && duct.use === 'ILL') push('Duct', duct.id, duct.code, `Broadband cable ${c.code} runs in an ILL duct.`, linkDuct(x))
      }
    })
    x.ducts.forEach(d => { if (new Set(d.cables.map(id => svcOfCable(getCable(id) ?? {}))).size > 1) push('Duct', d.id, d.code, 'ILL and broadband cables share this duct.', linkDuct(x)) })
    x.frames.forEach(f => {
      const svcs = new Set(f.ports.filter(p => p.coreId).map(p => svcOfCore(getCore(p.coreId) ?? {})))
      if (f.kind === 'IFMS' && svcs.has('BB')) push('Frame', f.id, f.code, 'A broadband core is patched on the ILL FMS.', `${x.base}/network?sub=passive&panel=frames`)
      else if (f.kind !== 'IFMS' && f.kind !== 'Entry' && svcs.has('ILL')) push('Frame', f.id, f.code, 'An ILL core is patched on a broadband frame.', `${x.base}/network?sub=passive&panel=frames`)
      else if (svcs.size > 1) push('Frame', f.id, f.code, 'ILL and broadband cores share this frame.', `${x.base}/network?sub=passive&panel=frames`)
    })
    circuits.forEach(c => {
      if (c.coreIds.length < 1 || c.coreIds.length > 2) push('ILL circuit', c.id, c.code, `${c.coreIds.length} cores allocated — use 1 (BiDi) or 2 (Tx/Rx).`, netLink)
      if (c.coreIds.some(id => { const k = getCore(id); return !k || svcOfCore(k) !== 'ILL' || getCable(k.cableId)?.type !== 'ILL' })) push('ILL circuit', c.id, c.code, 'A circuit core is not on an ILL-only cable.', netLink)
      if (getFrame(c.ifmsPortRef.frameId)?.kind !== 'IFMS') push('ILL circuit', c.id, c.code, 'The circuit is not terminated on an ILL FMS.', netLink)
    })
    const taken = {}
    circuits.filter(c => c.status !== 'Ceased').forEach(c => [...c.coreIds, c.spareCoreId].filter(Boolean).forEach(id => { (taken[id] ??= []).push(c.code) }))
    Object.entries(taken).filter(([, l]) => l.length > 1).forEach(([id, l]) => push('Core', id, l.join(' / '), 'One core is allocated to two circuits.', netLink))
    getSwitches(x.project.id).forEach(sw => sw.ports.forEach(p => {
      if (p.circuitId && p.role !== 'ILL-customer') push('Switch port', sw.id, `${sw.code} P${pad2(p.no)}`, `A ${p.role} port carries an ILL circuit — ILL customer ports are never shared with OLT uplinks.`, netLink)
      if (p.role === 'ILL-customer' && p.circuitId && !circuits.some(c => c.id === p.circuitId)) push('Switch port', sw.id, `${sw.code} P${pad2(p.no)}`, 'Port points to a missing circuit.', netLink)
    }))
    return { issues, checked: ill.length + circuits.length + ifmsFrames.length + x.ducts.length }
  },
  V9(x) {
    const ups = getUplinkDiversity(x.project.id)
    const circuits = _circuits.filter(c => c.projectId === x.project.id)
    if (!ups.length) return { na: 'Not applicable – no core-switch paths yet', issues: [] }
    const issues = []
    ups.forEach(u => {
      if (!u.complete) issues.push({ severity: 'warn', objectType: 'POP', objectId: u.id, code: u.switchCode, message: 'Only one uplink path is defined — path B is missing.', link: `${x.base}/network?sub=ill` })
      if (u.shared.length) issues.push({ severity: 'warn', objectType: 'POP', objectId: u.id, code: u.switchCode, message: `Red flag: path A and path B share ${u.shared.map(z => `${z.element} ${z.value}`).join(', ')}.`, link: `${x.base}/network?sub=ill` })
    })
    circuits.filter(c => c.protectionPairId).forEach(c => {
      const o = circuits.find(z => z.id === c.protectionPairId)
      if (!o || o.protectionPairId !== c.id) issues.push({ severity: 'warn', objectType: 'ILL circuit', objectId: c.id, code: c.code, message: 'Protection pair is not linked both ways.', link: `${x.base}/network?sub=ill` })
      else if (c.id < o.id && c.switchPortRef.switchId === o.switchPortRef.switchId && c.riserCableId === o.riserCableId) issues.push({ severity: 'warn', objectType: 'ILL circuit', objectId: c.id, code: c.code, message: `${c.code} and ${o.code} share a switch and a riser — no real protection.`, link: `${x.base}/network?sub=ill` })
    })
    return { issues, checked: ups.length + circuits.filter(c => c.protectionPairId).length }
  },
  V10(x) {
    const issues = []
    const dupCheck = (items, type, link) => {
      const seen = {}
      items.forEach(i => { (seen[i.code] ??= []).push(i) })
      Object.entries(seen).filter(([, l]) => l.length > 1).forEach(([code, l]) => issues.push({ severity: 'block', objectType: type, objectId: l[0].id, code, message: `${type} code is used ${l.length} times.`, link: link(l[0]) }))
    }
    dupCheck(x.allFats, 'FAT', f => linkFat(x, f.id))
    dupCheck(x.cables, 'Cable', c => linkCable(x, c.id))
    dupCheck(x.frames, 'Frame', () => `${x.base}/network?sub=passive&panel=frames`)
    dupCheck(x.splitters, 'Splitter', () => `${x.base}/network`)
    dupCheck(x.ducts, 'Duct', () => linkDuct(x))
    x.towers.forEach(t => { if (!TOWER_CODE_RE.test(t.code ?? '')) issues.push({ severity: 'block', objectType: 'Tower', objectId: t.id, code: t.code ?? '—', message: 'Tower code must be 1–4 letters or digits.', link: `${x.base}/towers-units` }) })
    x.allFats.forEach(f => {
      const tower = _towers.find(t => t.id === f.towerId), floor = _floors.find(t => t.id === f.mountFloorId), shaft = _shafts.find(t => t.id === f.shaftId)
      if (!tower || !floor || !shaft) { issues.push({ severity: 'block', objectType: 'FAT', objectId: f.id, code: f.shortLabel, message: 'Tower, floor or shaft is missing from master data.', link: linkFat(x, f.id) }); return }
      if (f.source !== 'Import' && fatLabels(x.project, tower, floor, shaft, f.seq).code !== f.code) issues.push({ severity: 'block', objectType: 'FAT', objectId: f.id, code: f.code, message: `Code does not follow ${x.project.code}-<tower>-<floor>-<shaft>-<nn>.`, link: linkFat(x, f.id) })
    })
    return { issues, checked: x.allFats.length + x.cables.length + x.frames.length + x.splitters.length + x.ducts.length + x.towers.length }
  },
  V11(x) {
    const issues = []
    x.ducts.forEach(d => {
      const { pct, block, warn } = getDuctFill(d)
      if (block) issues.push({ severity: 'block', objectType: 'Duct', objectId: d.id, code: d.code, message: `${pct}% full — over the ${_settings.ductBlockPct}% limit.`, link: linkDuct(x) })
      else if (warn) issues.push({ severity: 'warn', objectType: 'Duct', objectId: d.id, code: d.code, message: `${pct}% full — over the ${_settings.ductWarnPct}% warning level.`, link: linkDuct(x) })
    })
    return { issues, checked: x.ducts.length }
  },
  V12(x) {
    const issues = []
    const active = x.fats.filter(f => f.status === 'Active')
    active.forEach(f => { const miss = fatActiveBlockers(f); if (miss.length) issues.push({ severity: 'block', objectType: 'FAT', objectId: f.id, code: f.shortLabel, message: `Active without: ${miss.join(', ')}.`, link: linkFat(x, f.id) }) })
    return { issues, checked: active.length }
  },
  V13(x) {
    const issues = []
    const liveOf = fatIds => fatIds.reduce((n, id) => n + liveCountOfFat(id), 0)
    x.allFats.filter(f => f.status === 'Retired').forEach(f => { const n = liveCountOfFat(f.id); if (n) issues.push({ severity: 'block', objectType: 'FAT', objectId: f.id, code: f.shortLabel, message: `Retired but still holds ${n} live service(s). Migrate first.`, link: linkFat(x, f.id) }) })
    x.splitters.filter(s => s.status === 'Retired').forEach(s => { const n = liveOf(fatsBelow(s).map(f => f.id)); if (n) issues.push({ severity: 'block', objectType: 'Splitter', objectId: s.id, code: s.code, message: `Retired but ${n} live service(s) depend on it. Migrate first.`, link: `${x.base}/network` }) })
    x.cables.filter(c => c.status === 'Retired').forEach(c => { const n = liveOf(fatsDependingOnCable(c).map(f => f.id)); if (n) issues.push({ severity: 'block', objectType: 'Cable', objectId: c.id, code: c.code, message: `Retired but ${n} live service(s) depend on it. Migrate first.`, link: linkCable(x, c.id) }) })
    return { issues, checked: x.allFats.length + x.splitters.length + x.cables.length }
  },
  V14(x) {
    const now = nowIso()
    const stale = x.ports.filter(p => p.state === 'Reserved' && p.reservedUntil && p.reservedUntil < now)
    return {
      issues: stale.map(p => ({ severity: 'warn', objectType: 'Port', objectId: p.id, code: `${_fats.find(f => f.id === p.fatId)?.shortLabel} P${pad2(p.portNo)}`, message: 'Reservation is past its expiry and has not been released.', link: linkFat(x, p.fatId) })),
      checked: x.ports.filter(p => p.state === 'Reserved').length,
    }
  },
  V15(x) {
    const issues = []
    x.ports.filter(p => isUsed(p)).forEach(p => {
      const f = _fats.find(z => z.id === p.fatId), u = _units.find(z => z.id === p.unitId)
      const len = p.dropLengthM ?? u?.estDropLengthM
      if (len != null && Number(len) > _settings.maxDropLengthM) issues.push({ severity: 'warn', objectType: 'Port', objectId: p.id, code: `${f?.shortLabel} P${pad2(p.portNo)}`, message: `Drop ${len} m is over ${_settings.maxDropLengthM} m — flagged for review; a reason is required to close the work order.`, link: linkFat(x, p.fatId) })
    })
    return { issues, checked: x.ports.filter(p => isUsed(p)).length }
  },
}

// FATs fed through a splitter (S1 → its S2s, S2 → its own FAT).
function fatsBelow(s) {
  if (s.level === 'S2') return _fats.filter(f => f.s2SplitterId === s.id)
  const s2s = s.outputs.map(o => o.toSplitterId).filter(Boolean)
  return _fats.filter(f => s2s.includes(f.s2SplitterId))
}
function fatsDependingOnCable(c) {
  if (c.tapPoints?.length) return c.tapPoints.map(t => _fats.find(f => f.id === t.fatId)).filter(Boolean)
  const s1Ids = new Set(getCores(c.id).map(k => k.carries?.splitterId).filter(Boolean))
  return [...s1Ids].flatMap(id => { const s = getSplitter(id); return s ? fatsBelow(s) : [] })
}

// Returns { issues, rules, counts }. issues: [{ ruleId, severity, objectType, objectId, code, message, link }].
export function validateProject(projectId) {
  const x = validationContext(projectId)
  if (!x.project) return { issues: [], rules: [], counts: { block: 0, warn: 0, passed: 0, na: 0 } }
  const issues = []
  const rules = VALIDATION_RULES.map(r => {
    const out = RULE_FNS[r.id](x)
    const mine = out.issues.map(i => ({ ruleId: r.id, ...i }))
    issues.push(...mine)
    const failing = new Set(mine.filter(i => i.severity !== 'info').map(i => i.objectId)).size
    const status = out.na ? 'na' : mine.some(i => i.severity === 'block') ? 'block' : mine.some(i => i.severity === 'warn') ? 'warn' : 'pass'
    return { ...r, status, na: out.na ?? null, issues: mine, failCount: failing, passCount: out.na ? 0 : Math.max(0, (out.checked ?? 0) - failing), checked: out.checked ?? 0 }
  })
  return {
    issues, rules,
    counts: {
      block: issues.filter(i => i.severity === 'block').length, warn: issues.filter(i => i.severity === 'warn').length,
      passed: rules.filter(r => r.status === 'pass').length, na: rules.filter(r => r.status === 'na').length,
    },
  }
}

// V3 override by the project head (permission is checked by the caller).
export function overrideValidation(projectId, ruleId, objectId, reason, by = 'System') {
  const project = getFtthProject(projectId)
  if (!project) throw new Error('Project not found.')
  if (ruleId !== 'V3') throw new Error('Only V3 (power budget) can be overridden.')
  if (!String(reason ?? '').trim()) throw new Error('A reason is required for an override.')
  const issue = validateProject(projectId).issues.find(i => i.ruleId === ruleId && i.objectId === objectId && i.severity === 'block')
  if (!issue) throw new Error('That issue is not blocking (any more).')
  const entry = { ruleId, objectId, code: issue.code, reason: String(reason).trim(), by, at: nowIso() }
  patchProject(projectId, p => ({ ...p, overrides: [...(p.overrides ?? []), entry] }))
  notify()
  audit({ action: 'Edit', module: 'FTTH', details: `Override ${ruleId} on ${issue.code} in ${project.code}: ${entry.reason} (by ${by})` })
  return entry
}

function patchProject(id, fn) { _projects = _projects.map(p => (p.id === id ? { ...fn(p), updatedAt: nowIso() } : p)) }

// ── Retire instead of delete (V13) ───────────────────────────────────────

function migrateHint(n, what) { return `${what} still carries ${n} live service(s) (V13). Migrate first — use Move FAT / Re-assign core — then retire.` }

export function retireFat(fatId, reason, by = 'System') {
  const fat = getFat(fatId)
  if (!fat) throw new Error('FAT not found.')
  if (!String(reason ?? '').trim()) throw new Error('A reason is required to retire a FAT.')
  const n = liveCountOfFat(fatId)
  if (n) throw new Error(migrateHint(n, fat.code))
  const saved = setFatStatus(fatId, 'Retired', by)
  audit({ action: 'Edit', module: 'FTTH', details: `Retired FAT ${fat.code}: ${String(reason).trim()} by ${by}` })
  designTouch(fat.projectId, by)
  return saved
}

export function retireSplitter(splitterId, reason, by = 'System') {
  const s = getSplitter(splitterId)
  if (!s) throw new Error('Splitter not found.')
  if (!String(reason ?? '').trim()) throw new Error('A reason is required to retire a splitter.')
  if (s.status === 'Retired') throw new Error(`${s.code} is already retired.`)
  const n = fatsBelow(s).reduce((t, f) => t + liveCountOfFat(f.id), 0)
  if (n) throw new Error(migrateHint(n, s.code))
  _splitters = _splitters.map(x => (x.id === s.id ? { ...x, status: 'Retired', history: [...x.history, { at: nowIso(), by, action: 'Retire', detail: String(reason).trim() }] } : x))
  notify()
  audit({ action: 'Edit', module: 'FTTH', details: `Retired splitter ${s.code}: ${String(reason).trim()} by ${by}` })
  designTouch(s.projectId, by)
  return getSplitter(s.id)
}

// A PON link is retired by retiring the S1 splitter hanging off that PON port.
export function retirePonLink(ponPortId, reason, by = 'System') {
  const s1s = _splitters.filter(s => s.level === 'S1' && s.inputPonPortId === ponPortId && s.status !== 'Retired')
  if (!s1s.length) throw new Error('No active S1 link on this PON.')
  const n = s1s.reduce((t, s) => t + fatsBelow(s).reduce((m, f) => m + liveCountOfFat(f.id), 0), 0)
  if (n) throw new Error(migrateHint(n, describePonPort(ponPortId)))
  s1s.forEach(s => retireSplitter(s.id, reason, by))
}

export function retireCable(cableId, reason, by = 'System') {
  const c = getCable(cableId)
  if (!c) throw new Error('Cable not found.')
  if (!String(reason ?? '').trim()) throw new Error('A reason is required to retire a cable.')
  if (c.status === 'Retired') throw new Error(`${c.code} is already retired.`)
  const n = fatsDependingOnCable(c).reduce((t, f) => t + liveCountOfFat(f.id), 0)
  if (n) throw new Error(migrateHint(n, c.code))
  setCable({ ...c, status: 'Retired', history: [...c.history, hist(by, 'Retire', String(reason).trim())] })
  notify()
  audit({ action: 'Edit', module: 'FTTH', details: `Retired cable ${c.code}: ${String(reason).trim()} by ${by}` })
  designTouch(c.projectId, by)
  return getCable(c.id)
}

// ── Design versions (P2-4) ───────────────────────────────────────────────

export const DESIGN_STATUSES = ['Draft', 'In review', 'Approved', 'Superseded']
const clone = v => JSON.parse(JSON.stringify(v))
const flat = (o, pre = '') => Object.entries(o ?? {}).reduce((acc, [k, v]) => (v && typeof v === 'object' ? { ...acc, ...flat(v, `${pre}${k}.`) } : { ...acc, [`${pre}${k}`]: v }), {})

// Design data only (no customers / port states / readings). Items are keyed by code so
// two snapshots can be compared even when ids are re-issued.
export function captureDesign(projectId) {
  const towers = _towers.filter(t => t.projectId === projectId)
  const tCode = id => _towers.find(t => t.id === id)?.code ?? '?'
  const fCode = id => _floors.find(f => f.id === id)?.code ?? '?'
  const fatLbl = id => _fats.find(f => f.id === id)?.shortLabel ?? '?'
  const fats = _fats.filter(f => f.projectId === projectId)
  const splitters = _splitters.filter(s => s.projectId === projectId)
  const cables = _cables.filter(c => c.projectId === projectId)
  const item = (key, label, data) => ({ key, label, data })
  const ductCode = id => _ducts.find(d => d.id === id)?.code ?? ''
  return clone({
    capturedAt: nowIso(),
    towers: towers.map(t => item(t.code, `Tower ${t.code}`, { name: t.name, type: t.type, status: t.status })),
    floors: _floors.filter(f => towers.some(t => t.id === f.towerId)).map(f => item(`${tCode(f.towerId)}/${f.code}`, `Floor ${tCode(f.towerId)}-${f.code}`, {})),
    shafts: _shafts.filter(s => towers.some(t => t.id === s.towerId)).map(s => item(`${tCode(s.towerId)}/${s.code}`, `Shaft ${tCode(s.towerId)}-${s.code}`, { type: s.type })),
    units: _units.filter(u => u.projectId === projectId).map(u => item(`${tCode(u.towerId)}/${u.code}`, `Unit ${tCode(u.towerId)}-${u.code}`, { type: u.type, coveredBy: u.coveringFatId ? fatLbl(u.coveringFatId) : '', drop: u.status !== 'Passed' ? (u.estDropLengthM ?? null) : null })),
    fats: fats.map(f => item(f.shortLabel, `FAT ${f.shortLabel}`, {
      ratio: f.splitterRatio, ports: f.portCapacity, physical: f.physicalPorts, served: f.servedFloorIds.map(fCode).sort().join(','), fedBy: f.linkedS1Label || '—',
      geo: f.geo?.lat != null ? `${Number(f.geo.lat).toFixed(5)},${Number(f.geo.lng).toFixed(5)}` : '', retired: f.status === 'Retired',
    })),
    splitters: splitters.map(s => item(s.code, `Splitter ${s.code}`, {
      level: s.level, ratio: s.ratio, status: s.status,
      ...(s.level === 'S1' ? { pon: describePonPort(s.inputPonPortId), outputs: s.outputs.filter(o => o.toSplitterId).map(o => `${pad2(o.no)}=${fatLbl(_fats.find(f => f.s2SplitterId === o.toSplitterId)?.id)}`).join(' ') } : { parent: s.parentSplitterId ? `${getSplitter(s.parentSplitterId)?.code} out ${pad2(s.parentOutput)}` : '—' }),
    })),
    frames: _frames.filter(f => f.projectId === projectId).map(f => item(f.code, `${f.kind} ${f.code}`, { kind: f.kind, trays: f.trays, per: f.portsPerTray, ports: f.ports.length, patched: f.ports.filter(p => p.coreId).length })),
    cables: cables.map(c => item(c.code, `Cable ${c.code}`, {
      type: c.type, fibres: c.fiberCount, lengthM: c.lengthM, status: c.status, service: c.service ?? 'BB', duct: ductCode(c.ductId),
      taps: (c.tapPoints ?? []).map(t => fatLbl(t.fatId)).sort().join(','),
    })),
    cores: cables.flatMap(c => getCores(c.id).map(k => item(`${c.code}#${k.no}`, `${c.code} core ${pad2(k.no)}`, {
      state: k.state, feeds: k.bEnd?.kind === 'FAT' ? fatLbl(k.bEnd.refId) : k.carries ? `${getSplitter(k.carries.splitterId)?.code} out ${pad2(k.carries.output)}` : '',
    }))),
    ducts: _ducts.filter(d => d.projectId === projectId).map(d => item(d.code, `Duct ${d.code}`, { sizeMm: d.sizeMm, use: d.use, capacity: d.capacityCables, legacy: d.legacyCables, lengthM: ductLengthM(d), cables: d.cables.map(ductCableCode).sort().join(',') })),
    settings: [item('power', 'Power settings', flat(_settings.power))],
    optics: [...new Set(getProjectPonPorts(projectId).map(p => p.oltId))].map(id => { const o = hierarchyStore.getOLTs().find(z => z.id === id); const op = getOltOptics(id); return item(o?.name ?? id, `OLT ${o?.name ?? id}`, { class: op.opticsClass, txDbm: op.txDbm }) }),
  })
}
const ductCableCode = id => _cables.find(c => c.id === id)?.code ?? '?'

export const DIFF_GROUPS = [
  ['fats', 'FATs'], ['splitters', 'Splitters'], ['cables', 'Cables'], ['cores', 'Cores'], ['ducts', 'Ducts'], ['frames', 'Frames (ODF / FMS)'],
  ['settings', 'Power settings'], ['optics', 'OLT optics'], ['units', 'Units'], ['towers', 'Towers'], ['floors', 'Floors'], ['shafts', 'Shafts'],
]
const FIELD_LABEL = { lengthM: 'length (m)', fedBy: 'fed by', txDbm: 'Tx dBm', sizeMm: 'size (mm)' }

export function diffSnapshots(a, b) {
  const out = []
  DIFF_GROUPS.forEach(([key, title]) => {
    const A = new Map((a?.[key] ?? []).map(i => [i.key, i])), B = new Map((b?.[key] ?? []).map(i => [i.key, i]))
    B.forEach((i, k) => { if (!A.has(k)) out.push({ group: title, kind: 'added', label: i.label, text: `${i.label} added` }) })
    A.forEach((i, k) => { if (!B.has(k)) out.push({ group: title, kind: 'removed', label: i.label, text: `${i.label} removed` }) })
    B.forEach((n, k) => {
      const o = A.get(k)
      if (!o || JSON.stringify(o.data) === JSON.stringify(n.data)) return
      const fields = Object.keys({ ...o.data, ...n.data }).filter(f => JSON.stringify(o.data[f]) !== JSON.stringify(n.data[f]))
      let text
      if (key === 'cores' && fields.includes('state')) text = `${n.label}: ${o.data.state} → ${n.data.state}${n.data.feeds ? ` (${n.data.feeds})` : ''}`
      else text = `${n.label}: ${fields.map(f => `${FIELD_LABEL[f] ?? f} ${o.data[f] === '' || o.data[f] == null ? '—' : o.data[f]} → ${n.data[f] === '' || n.data[f] == null ? '—' : n.data[f]}`).join('; ')}`
      out.push({ group: title, kind: 'changed', label: n.label, text })
    })
  })
  return out
}

const mkVersion = (no, status, by, note = '') => ({ no, status, createdAt: nowIso(), createdBy: by, submittedAt: null, submittedBy: null, approvedAt: null, approvedBy: null, rejectedReason: '', note, snapshot: null, diffFromPrev: [] })
const frozen = v => v.status === 'Approved' || v.status === 'Superseded'

function setVersions(projectId, fn) { patchProject(projectId, p => ({ ...p, designVersions: fn(p.designVersions ?? []) })) }
const prevFrozen = (versions, no) => [...versions].filter(v => v.no < no && frozen(v)).sort((a, b) => b.no - a.no)[0] ?? null

// Versions with snapshot + diff resolved (open versions are measured live against the last frozen one).
export function getDesignVersions(projectId) {
  const p = getFtthProject(projectId)
  const list = p?.designVersions ?? []
  let live = null
  return [...list].sort((a, b) => b.no - a.no).map(v => {
    if (frozen(v)) return v
    live ??= captureDesign(projectId)
    const prev = prevFrozen(list, v.no)
    return { ...v, snapshot: live, diffFromPrev: prev ? diffSnapshots(prev.snapshot, live) : [] }
  })
}
export function getDesignStatus(projectId) {
  const list = getFtthProject(projectId)?.designVersions ?? []
  const latest = list[list.length - 1] ?? null
  const approved = [...list].reverse().find(v => v.status === 'Approved') ?? null
  return { latest, approved, hasApproved: !!approved, unapproved: !!latest && !frozen(latest), versions: list.length }
}
export function diffDesignVersions(projectId, noA, noB) {
  const vs = getDesignVersions(projectId)
  const a = vs.find(v => v.no === Number(noA)), b = vs.find(v => v.no === Number(noB))
  if (!a || !b) return []
  return diffSnapshots(a.snapshot, b.snapshot)
}

// Toast channel: store → UI (a design edit opened or reset a version).
const _noticeListeners = new Set()
export function subscribeDesignNotice(fn) { _noticeListeners.add(fn); return () => _noticeListeners.delete(fn) }
const emitNotice = (projectId, text) => _noticeListeners.forEach(fn => fn({ projectId, text, at: Date.now() }))

// Called after every successful design edit (FAT, splitter, cable, ratio, relink, core…).
function touchDesign(projectId, by = 'System') {
  const project = getFtthProject(projectId)
  const list = project?.designVersions
  if (!list?.length) return
  const last = list[list.length - 1]
  if (last.status === 'Approved') {
    const no = last.no + 1
    setVersions(projectId, vs => [...vs, mkVersion(no, 'Draft', by, 'Opened automatically by a design change')])
    notify()
    audit({ action: 'Create', module: 'FTTH', details: `Design v${no} (Draft) opened in ${project.code} by ${by}` })
    emitNotice(projectId, `Change opened design v${no} (Draft)`)
  } else if (last.status === 'In review') {
    setVersions(projectId, vs => vs.map(v => (v.no === last.no ? { ...v, status: 'Draft', submittedAt: null, submittedBy: null, rejectedReason: 'Design changed during review' } : v)))
    notify()
    emitNotice(projectId, `Design v${last.no} returned to Draft — it changed during review`)
  }
}

export function submitDesignVersion(projectId, by = 'System', note = '') {
  const project = getFtthProject(projectId)
  const last = project?.designVersions?.[project.designVersions.length - 1]
  if (!last) throw new Error('This project has no design version.')
  if (last.status !== 'Draft') throw new Error(`Design v${last.no} is ${last.status}; only a Draft can be submitted.`)
  const blocks = validateProject(projectId).issues.filter(i => i.severity === 'block')
  if (blocks.length) throw new Error(`${blocks.length} blocking validation issue(s) must be fixed or overridden first (${[...new Set(blocks.map(b => b.ruleId))].join(', ')}).`)
  setVersions(projectId, vs => vs.map(v => (v.no === last.no ? { ...v, status: 'In review', submittedAt: nowIso(), submittedBy: by, rejectedReason: '', note: note.trim() || v.note } : v)))
  notify()
  audit({ action: 'Edit', module: 'FTTH', details: `Design v${last.no} of ${project.code} submitted for review by ${by}` })
}

export function approveDesignVersion(projectId, by = 'System', note = '') {
  const project = getFtthProject(projectId)
  const list = project?.designVersions ?? []
  const last = list[list.length - 1]
  if (!last || last.status !== 'In review') throw new Error('Only a version that is In review can be approved.')
  const blocks = validateProject(projectId).issues.filter(i => i.severity === 'block')
  if (blocks.length) throw new Error(`${blocks.length} blocking validation issue(s) remain.`)
  const snap = captureDesign(projectId)
  const prev = prevFrozen(list, last.no)
  const diff = prev ? diffSnapshots(prev.snapshot, snap) : []
  const at = nowIso()
  setVersions(projectId, vs => vs.map(v => {
    if (v.no === last.no) return { ...v, status: 'Approved', approvedAt: at, approvedBy: by, snapshot: snap, diffFromPrev: diff, note: note.trim() || v.note }
    if (v.status === 'Approved') return { ...v, status: 'Superseded' }
    return v
  }))
  notify()
  audit({ action: 'Edit', module: 'FTTH', details: `Design v${last.no} of ${project.code} approved and frozen by ${by}` })
  generateBom(projectId, last.no, by)
}

export function rejectDesignVersion(projectId, reason, by = 'System') {
  const project = getFtthProject(projectId)
  const last = project?.designVersions?.[project.designVersions.length - 1]
  if (!last || last.status !== 'In review') throw new Error('Only a version that is In review can be rejected.')
  if (!String(reason ?? '').trim()) throw new Error('A reason is required to reject a design.')
  setVersions(projectId, vs => vs.map(v => (v.no === last.no ? { ...v, status: 'Draft', rejectedReason: String(reason).trim(), rejectedBy: by, submittedAt: null } : v)))
  notify()
  audit({ action: 'Edit', module: 'FTTH', details: `Design v${last.no} of ${project.code} rejected (${String(reason).trim()}) by ${by}` })
}

// Stage gate used by setLifecycleStage (forward moves only).
function checkStageGate(project, stage) {
  const list = project.designVersions
  if (!list?.length) return
  const from = LIFECYCLE_STAGES.indexOf(project.lifecycleStage), to = LIFECYCLE_STAGES.indexOf(stage)
  const iApproval = LIFECYCLE_STAGES.indexOf('Approval'), iBuild = LIFECYCLE_STAGES.indexOf('Build')
  if (to <= from) return
  if (from < iBuild && to >= iBuild && !list.some(v => v.status === 'Approved')) throw new Error('A design version must be Approved before the project can move to Build.')
  if (from < iApproval && to >= iApproval && !list.some(v => v.status === 'Approved' || v.status === 'In review')) throw new Error('Submit a design version for review before moving to Approval.')
}

function seedDesignVersions() {
  const by = 'System'
  _projects = _projects.map(p => (p.designVersions ? p : { ...p, designVersions: [mkVersion(1, 'Draft', by, 'Initial design')], overrides: p.overrides ?? [] }))
  const m1 = _projects.find(p => p.code === 'MUM0001')
  if (!m1) return
  const at = new Date(Date.now() - 20 * 864e5).toISOString()
  const v1 = { ...mkVersion(1, 'Approved', by, 'As-built baseline'), createdAt: at, submittedAt: at, submittedBy: by, approvedAt: at, approvedBy: 'Project Head', snapshot: captureDesign(m1.id) }
  // Open v2 Draft: a spare riser core re-lit and one riser re-measured.
  const spare = _cables.find(c => c.code === 'RSR-A-S1-01')
  const k = spare && getCores(spare.id).find(c => c.state === 'Dark')
  if (k) setCore({ ...k, state: 'Free' })
  _cables = _cables.map(c => (c.code === 'RSR-H1-S2-01' ? { ...c, lengthM: 45 } : c))
  patchProject(m1.id, p => ({ ...p, overrides: p.overrides ?? [], designVersions: [v1, mkVersion(2, 'Draft', by, 'Riser re-measured; spare core re-lit')] }))
}

// ── Bill of Materials + reconciliation (P2-5 A) ──────────────────────────

const BOM_STATUSES = ['Draft', 'Issued', 'Closed']
let _isrSeq = 0
const r1 = v => Math.round(v * 10) / 10
const pad4 = n => String(n).padStart(4, '0')

// Reads the existing product catalogue; "Unmapped" when nothing matches.
function inventoryItem(...patterns) {
  const prods = getProducts()
  for (const re of patterns) {
    const p = prods.find(x => re.test(x.name ?? ''))
    if (p) return { itemCode: p.id, itemName: p.name }
  }
  return { itemCode: 'Unmapped', itemName: '' }
}

// Round up to drum sizes (e.g. 1000 / 2000 m): whole big drums, then the smallest drum that covers the rest.
export function drumPlan(metres, sizes = _settings.drumSizesM) {
  const s = [...sizes].sort((a, b) => a - b)
  if (!s.length || metres <= 0) return { total: metres, text: '' }
  let left = metres, big = 0
  const max = s[s.length - 1]
  while (left > max) { left -= max; big += 1 }
  const last = s.find(x => x >= left) ?? max
  const parts = []
  if (big) parts.push(`${big} × ${max} m`)
  parts.push(`1 × ${last} m`)
  return { total: big * max + last, text: parts.join(' + ') }
}

export function ductLengthM(d) {
  if (d.shaftId) {
    const sh = _shafts.find(s => s.id === d.shaftId)
    const a = _floors.find(f => f.id === sh?.floorFromId), b = _floors.find(f => f.id === sh?.floorToId)
    const n = a && b ? Math.abs((b.seq ?? 0) - (a.seq ?? 0)) + 1 : 1
    return r1(n * _settings.floorHeightM)
  }
  return Math.max(10, ...d.cables.map(id => _cables.find(c => c.id === id)?.lengthM ?? 0))
}

export function generateBom(projectId, versionNo, by = 'System') {
  const project = getFtthProject(projectId)
  const version = project?.designVersions?.find(v => v.no === Number(versionNo))
  if (!version) throw new Error('Design version not found.')
  if (!frozen(version) || !version.snapshot) throw new Error('A BoM is generated from approved versions only.')
  const snap = version.snapshot
  const pct = _settings.cableAllowancePct
  const lines = []
  const buckets = new Map()
  const add = (group, key, description, unit, qty, source, { item = inventoryItem(), cable = false, noWastage = false } = {}) => {
    let b = buckets.get(key)
    if (!b) { b = { group, key, description, unit, designQty: 0, source: [], ...item, cable, noWastage }; buckets.set(key, b); lines.push(b) }
    b.designQty += qty
    if (source) b.source.push(source)
  }
  snap.fats.filter(f => !f.data.retired).forEach(f => add('FAT boxes', `FAT|${f.data.physical}|${f.data.ratio}`, `FAT ${f.data.physical}-port with ${f.data.ratio} PLC`, 'pcs', 1, f.label.replace('FAT ', ''), { item: inventoryItem(new RegExp(`${f.data.physical}-port FAT`, 'i')) }))
  snap.splitters.filter(s => s.data.level === 'S1' && s.data.status !== 'Retired').forEach(s => add('Splitters', `SPL|S1|${s.data.ratio}`, `S1 ${s.data.ratio} PLC splitter`, 'pcs', 1, s.key, { item: inventoryItem(new RegExp(`${s.data.ratio} PLC`, 'i')) }))
  snap.frames.forEach(f => {
    const d = f.data
    const name = d.kind === 'IFMS' ? 'ILL FMS' : d.kind === 'Entry' ? 'Entry FMS' : d.kind
    add('Frames', `FRM|${d.kind}|${d.trays}x${d.per}`, `${name} ${d.trays} tray × ${d.per} ports`, 'pcs', 1, f.key, { item: inventoryItem(new RegExp(d.kind === 'ODF' ? 'ODF' : 'FMS|Splice Enclosure', 'i')) })
  })
  snap.cables.filter(c => c.data.status !== 'Retired').forEach(c => add('Cable (metres)', `CAB|${c.data.type}|${c.data.fibres}`, `${c.data.type} cable ${c.data.fibres}F`, 'm', c.data.lengthM ?? 0, c.key, { cable: true, item: inventoryItem(new RegExp(`${c.data.fibres} Core Fiber`, 'i')) }))
  snap.units.filter(u => u.data.drop != null).forEach(u => add('Cable (metres)', 'CAB|Drop|2', 'Drop cable 2F (planned drops)', 'm', u.data.drop, u.key, { cable: true, noWastage: true, item: inventoryItem(/Drop Wire/i) }))
  snap.ducts.filter(d => d.data.use !== 'Spare').forEach(d => add('Ducts / PVC', `DUCT|${d.data.sizeMm}|${d.data.use}`, `${d.data.sizeMm} mm HDPE duct (${d.data.use})`, 'm', d.data.lengthM ?? 0, d.key, { item: inventoryItem(new RegExp(`${d.data.sizeMm}mm`, 'i')) }))
  const patched = snap.frames.filter(f => f.data.kind !== 'FMS' && f.data.kind !== 'Entry').reduce((n, f) => n + f.data.patched, 0)
  const splices = snap.frames.filter(f => f.data.kind === 'FMS').reduce((n, f) => n + f.data.patched, 0) + snap.cables.reduce((n, c) => n + (c.data.taps ? c.data.taps.split(',').length : 0), 0)
  const fatCount = snap.fats.filter(f => !f.data.retired).length
  const con = (key, desc, qty, re) => qty > 0 && add('Consumables', key, desc, 'pcs', qty, `${qty} from design`, { item: inventoryItem(re) })
  con('CON|PATCH', 'Patch cords (1 per patched frame port)', patched, /patch cord/i)
  con('CON|PIGTAIL', 'Pigtails (1 per splice)', splices, /pigtail/i)
  con('CON|SLEEVE', 'Splice protection sleeves (1 per splice)', splices, /sleeve/i)
  con('CON|LABEL', 'FAT labels / QR stickers (1 per FAT)', fatCount, /label|qr/i)

  lines.forEach(l => {
    l.designQty = r1(l.designQty)
    l.allowanceQty = l.cable ? Math.ceil((l.designQty * pct) / 100) : 0
    l.totalQty = r1(l.designQty + l.allowanceQty)
    l.drum = l.cable && !l.noWastage ? drumPlan(l.totalQty).text : ''
    l.source = l.source.length > 6 ? [...l.source.slice(0, 6), `+${l.source.length - 6} more`] : l.source
    delete l.cable
  })
  const bom = { id: newId(), versionNo: version.no, generatedAt: nowIso(), generatedBy: by, status: 'Draft', lines, issuedAt: null, issuedBy: null, isrRef: null, issues: [], returns: [] }
  patchProject(projectId, p => ({ ...p, boms: [...(p.boms ?? []).filter(b => !(b.versionNo === version.no && b.status === 'Draft')), bom] }))
  notify()
  audit({ action: 'Create', module: 'FTTH', details: `BoM generated for ${project.code} design v${version.no} (${lines.length} lines) by ${by}` })
  return bom
}

export function getBoms(projectId) { return [...(getFtthProject(projectId)?.boms ?? [])].sort((a, b) => b.generatedAt.localeCompare(a.generatedAt)) }
const findBom = (projectId, bomId) => {
  const bom = (getFtthProject(projectId)?.boms ?? []).find(b => b.id === bomId)
  if (!bom) throw new Error('BoM not found.')
  return bom
}
const patchBom = (projectId, bomId, fn) => patchProject(projectId, p => ({ ...p, boms: p.boms.map(b => (b.id === bomId ? fn(b) : b)) }))

// Stores issue request: a stub reference (no stores module takes project BoMs yet).
export function issueBom(projectId, bomId, by = 'System', storeId = '') {
  const bom = findBom(projectId, bomId)
  if (bom.status !== 'Draft') throw new Error(`This BoM is already ${bom.status}.`)
  _isrSeq += 1
  const isrRef = `ISR-${pad4(_isrSeq)}`
  patchBom(projectId, bomId, b => ({ ...b, status: 'Issued', issuedAt: nowIso(), issuedBy: by, isrRef, storeId }))
  notify()
  audit({ action: 'Edit', module: 'FTTH', details: `BoM v${bom.versionNo} issued to stores as ${isrRef} by ${by}` })
  return isrRef
}

export function closeBom(projectId, bomId, by = 'System') {
  const bom = findBom(projectId, bomId)
  if (bom.status !== 'Issued') throw new Error('Only an Issued BoM can be closed.')
  patchBom(projectId, bomId, b => ({ ...b, status: 'Closed', closedAt: nowIso() }))
  notify()
  audit({ action: 'Edit', module: 'FTTH', details: `BoM v${bom.versionNo} closed by ${by}` })
}

function recordEntry(kind, projectId, bomId, { lineKey, qty, date, drumNo = '', storeId = '' }, by) {
  const bom = findBom(projectId, bomId)
  if (bom.status !== 'Issued') throw new Error('Issue the BoM to stores before recording movements.')
  const line = bom.lines.find(l => l.key === lineKey)
  if (!line) throw new Error('Pick a BoM line.')
  const q = Number(qty)
  if (!q || q <= 0 || Number.isNaN(q)) throw new Error('Enter a quantity above zero.')
  if (!date) throw new Error('Enter a date.')
  if (kind === 'return') {
    const issued = bom.issues.filter(e => e.lineKey === lineKey).reduce((n, e) => n + e.qty, 0)
    const back = bom.returns.filter(e => e.lineKey === lineKey).reduce((n, e) => n + e.qty, 0)
    if (q > issued - back + 1e-9) throw new Error(`Only ${r1(issued - back)} ${line.unit} can still be returned for this line.`)
  }
  const entry = { id: newId(), lineKey, qty: q, date, drumNo: String(drumNo ?? '').trim(), storeId, by, at: nowIso() }
  patchBom(projectId, bomId, b => (kind === 'issue' ? { ...b, issues: [...b.issues, entry] } : { ...b, returns: [...b.returns, entry] }))
  notify()
  audit({ action: 'Edit', module: 'FTTH', details: `BoM v${bom.versionNo}: ${kind} ${q} ${line.unit} of ${line.description} by ${by}` })
  return entry
}
export const recordMaterialIssue = (projectId, bomId, input, by = 'System') => recordEntry('issue', projectId, bomId, input, by)
export const recordMaterialReturn = (projectId, bomId, input, by = 'System') => recordEntry('return', projectId, bomId, input, by)

export function setCableActualLength(cableId, metres, by = 'System') {
  const c = getCable(cableId)
  if (!c) throw new Error('Cable not found.')
  const v = metres === '' || metres == null ? null : Number(metres)
  if (v != null && (Number.isNaN(v) || v < 0)) throw new Error('Enter a valid length in metres.')
  setCable({ ...c, actualLengthM: v, history: [...c.history, hist(by, 'Actual length', v == null ? 'reset to planned' : `${v} m`)] })
  notify()
  audit({ action: 'Edit', module: 'FTTH', details: `Cable ${c.code} actual length ${v ?? 'reset'} m by ${by}` })
}

const BUILT_CABLE = ['Laid', 'Spliced', 'Tested']
// What is physically built right now, keyed like the BoM lines.
function liveInstalled(projectId) {
  const inst = {}
  const addI = (k, q) => { inst[k] = (inst[k] ?? 0) + q }
  _fats.filter(f => f.projectId === projectId && (f.status === 'Installed' || f.status === 'Active')).forEach(f => { addI(`FAT|${f.physicalPorts}|${f.splitterRatio}`, 1); addI('CON|LABEL', 1) })
  _splitters.filter(s => s.projectId === projectId && s.level === 'S1' && s.status === 'Installed').forEach(s => addI(`SPL|S1|${s.ratio}`, 1))
  _frames.filter(f => f.projectId === projectId).forEach(f => {
    if (f.status === 'Installed') addI(`FRM|${f.kind}|${f.trays}x${f.portsPerTray}`, 1)
    const n = f.ports.filter(p => p.coreId).length
    if (f.kind === 'FMS') { addI('CON|PIGTAIL', n); addI('CON|SLEEVE', n) } else if (f.kind !== 'Entry') addI('CON|PATCH', n)
  })
  _cables.filter(c => c.projectId === projectId && BUILT_CABLE.includes(c.status)).forEach(c => {
    addI(`CAB|${c.type}|${c.fiberCount}`, c.actualLengthM ?? c.lengthM ?? 0)
    ;(c.tapPoints ?? []).forEach(() => { addI('CON|PIGTAIL', 1); addI('CON|SLEEVE', 1) })
  })
  const fatIds = _fats.filter(f => f.projectId === projectId).map(f => f.id)
  _fatPorts.filter(p => fatIds.includes(p.fatId) && (p.state === 'Active' || p.state === 'Suspended')).forEach(p => addI('CAB|Drop|2', p.dropLengthM ?? _units.find(u => u.id === p.unitId)?.estDropLengthM ?? 0))
  _ducts.filter(d => d.projectId === projectId && d.status === 'Installed').forEach(d => addI(`DUCT|${d.sizeMm}|${d.use}`, ductLengthM(d)))
  return inst
}

export function getBomReconciliation(projectId, bomId) {
  const bom = findBom(projectId, bomId)
  const inst = liveInstalled(projectId)
  const sum = (list, k) => r1(list.filter(e => e.lineKey === k).reduce((n, e) => n + e.qty, 0))
  const rows = bom.lines.map(l => {
    const issued = sum(bom.issues, l.key), returned = sum(bom.returns, l.key)
    const installed = r1(inst[l.key] ?? 0)
    const wastage = r1(issued - installed - returned)
    const wastagePct = issued > 0 ? r1((wastage / issued) * 100) : 0
    const status = installed <= 0 ? 'Pending' : Math.abs(installed - l.designQty) < 0.05 ? 'Installed' : 'Deviated'
    return { line: l, issued, installed, returned, wastage, wastagePct, flagged: !l.noWastage && issued > 0 && wastagePct > _settings.wastageFlagPct, status }
  })
  return { bom, rows, flagged: rows.filter(r => r.flagged).length }
}

// ── ILL: dedicated path (P2-5 B) ─────────────────────────────────────────
// Core switches, uplinks (path A / B), ILL FMS (kind 'IFMS') and ILL circuits.
// Nothing here shares a core, cable, duct or frame with broadband.

export const SWITCH_PORT_ROLES = ['OLT-uplink', 'ILL-customer', 'Uplink', 'Spare']
export const ILL_STATUSES = ['Planned', 'Active', 'Suspended', 'Ceased']
export const ILL_SLAS = ['99.5%', '99.9%', '99.95%']

let _switches = []
let _circuits = []
let _uplinks = []

export function getSwitches(projectId) { return _switches.filter(s => s.projectId === projectId) }
export function getSwitch(id) { return _switches.find(s => s.id === id) ?? null }
export function getIllCircuits(projectId) { return _circuits.filter(c => c.projectId === projectId).sort((a, b) => a.code.localeCompare(b.code)) }
export function getIllCircuit(id) { return _circuits.find(c => c.id === id) ?? null }
export function getUplinks(projectId) { return _uplinks.filter(u => u.projectId === projectId) }


// ── GIS (P3-3) ───────────────────────────────────────────────────────────
// FAT.geo = { lat, lng, capturedAt, by } is the FAT's GIS point (V12 reads it).
export function getFatGis(fat) {
  const g = fat?.geo
  if (g?.lat == null || g?.lng == null || g.lat === '' || g.lng === '' || Number.isNaN(Number(g.lat)) || Number.isNaN(Number(g.lng))) return null
  return { lat: Number(g.lat), lng: Number(g.lng), capturedAt: g.capturedAt ?? null, by: g.by ?? null }
}

export function setFatGis(fatId, { lat, lng }, by = 'System') {
  const fat = getFat(fatId)
  if (!fat) throw new Error('FAT not found.')
  const la = Number(lat), lo = Number(lng)
  if (lat === '' || lng === '' || lat == null || lng == null || Number.isNaN(la) || Number.isNaN(lo)) throw new Error('Enter a latitude and a longitude.')
  if (la < -90 || la > 90 || lo < -180 || lo > 180) throw new Error('Latitude must be −90…90 and longitude −180…180.')
  const at = nowIso()
  const geo = { lat: Math.round(la * 1e6) / 1e6, lng: Math.round(lo * 1e6) / 1e6, capturedAt: at, by }
  _fats = _fats.map(f => (f.id === fat.id ? { ...f, geo, updatedAt: at } : f))
  notify()
  audit({ action: 'Edit', module: 'FTTH', details: `Set GIS point of FAT ${fat.code} to ${geo.lat}, ${geo.lng} by ${by}` })
  return geo
}

// POP / site point: hierarchy site first, then the project's own POP point, then the project geo.
export function getPopGeo(projectId) {
  const project = getFtthProject(projectId)
  const site = project?.hierarchySiteId ? hierarchyStore.getSites().find(s => s.id === project.hierarchySiteId) : null
  const ok = g => g && g.lat != null && g.lng != null && g.lat !== '' && g.lng !== ''
  if (ok(site?.geo)) return { lat: Number(site.geo.lat), lng: Number(site.geo.lng), name: site.name, source: 'site' }
  if (ok(project?.popGeo)) return { lat: Number(project.popGeo.lat), lng: Number(project.popGeo.lng), name: getSwitches(projectId)[0]?.location || `${project.code} POP`, source: 'project' }
  if (ok(project?.geo)) return { lat: Number(project.geo.lat), lng: Number(project.geo.lng), name: `${project.code} POP`, source: 'fallback' }
  return null
}

// Street chambers (ILL uplink paths): code → point.
let _chambers = {}
export function getChambers(projectId) {
  return Object.entries(_chambers).filter(([, c]) => c.projectId === projectId).map(([code, c]) => ({ code, lat: c.lat, lng: c.lng, name: c.name }))
}
export function setChamberGeo(projectId, code, { lat, lng, name = '' }) {
  _chambers = { ..._chambers, [code]: { projectId, lat: Number(lat), lng: Number(lng), name } }
  notify()
}
// Path A / B polylines: POP → chamber → building entry. shared = both paths use the same chamber.
export function getUplinkRoutes(projectId) {
  const pop = getPopGeo(projectId)
  const ch = getChambers(projectId)
  const project = getFtthProject(projectId)
  const t1 = _towers.find(t => t.projectId === projectId)
  const entry = t1?.entryGeo?.lat != null ? { lat: Number(t1.entryGeo.lat), lng: Number(t1.entryGeo.lng) } : project?.geo?.lat != null ? { lat: Number(project.geo.lat), lng: Number(project.geo.lng) } : null
  return getUplinkDiversity(projectId).flatMap(d => ['a', 'b'].map(k => {
    const code = d[k].chamber
    const c = ch.find(x => x.code === code) ?? null
    const points = [pop, c, entry].filter(Boolean).map(p => [p.lat, p.lng])
    return { switchCode: d.switchCode, path: k.toUpperCase(), chamber: code === '—' ? null : code, points, shared: d.shared.some(x => x.element === 'Chamber'), sharedElements: d.shared.map(x => x.element) }
  })).filter(r => r.points.length >= 2)
}

// ── POP rack placement (P3-2) ────────────────────────────────────────────
// Keys: 'frame:<id>' | 'switch:<id>' | 'olt:<id>' | 'shelf:<projectId>'. rackU is the
// bottom U of the device, rackHeightU how many U it fills. Missing keys are auto-placed
// by the drawing; the seed below writes sensible positions for the demo projects.
let _rack = {}
export function getRackPlacement(key) { return _rack[key] ?? null }
export function getRackPlacements() { return { ..._rack } }
export function setRackPlacement(key, { rackU, rackHeightU }, by = 'System') {
  const u = Number(rackU), h = Number(rackHeightU)
  if (!(u >= 1) || !(h >= 1) || u + h - 1 > (_settings.rackUnits ?? 42)) throw new Error(`Rack position must fit inside ${_settings.rackUnits ?? 42}U.`)
  _rack = { ..._rack, [key]: { rackU: u, rackHeightU: h } }
  notify()
  audit({ action: 'Edit', module: 'FTTH', details: `Rack position ${key} set to U${u} (${h}U) by ${by}` })
}


// Chamber points for MUM0002 and today's field jobs for one engineer (relative dates).
function seedMapAndFieldJobs() {
  const mum2 = _projects.find(p => p.code === 'MUM0002')
  if (mum2) {
    _chambers = {
      'CH-12': { projectId: mum2.id, lat: 19.1344, lng: 72.8258, name: 'Street chamber CH-12 (shared by path A and B)' },
      'CH-09': { projectId: mum2.id, lat: 19.1331, lng: 72.8241, name: 'Street chamber CH-09' },
      'CH-15': { projectId: mum2.id, lat: 19.1356, lng: 72.8271, name: 'Street chamber CH-15' },
    }
  }
  const mum1 = _projects.find(p => p.code === 'MUM0001')
  if (!mum1 || getInstallations().some(i => i.id.startsWith('INS-FTTH-'))) return
  const today = new Date().toISOString().slice(0, 10)
  const A = _towers.find(t => t.projectId === mum1.id && t.code === 'A')
  const picks = ['02', '05'].map(fc => {
    const fat = _fats.find(f => f.towerId === A.id && f.shortLabel.startsWith(`A-F${fc}-`))
    const unit = fat && _units.find(u => u.coveringFatId === fat.id && u.status === 'Passed' && !_fatPorts.some(p => p.unitId === u.id && isUsed(p)))
    const port = fat && _fatPorts.find(p => p.fatId === fat.id && p.state === 'Free')
    return { fat, unit, port }
  }).filter(x => x.fat && x.unit && x.port)
  const people = [['Neha Kulkarni', '9820011101', '10:00', 'Morning'], ['Imran Qureshi', '9820011102', '13:30', 'Afternoon']]
  picks.forEach((x, i) => {
    const [name, phone, slotTime, slot] = people[i]
    saveInstallation({
      id: `INS-FTTH-00${i + 1}`, leadId: null, customerName: name, customerPhone: phone, mobile: phone,
      address: `Unit ${x.unit.code}, Tower A, Andheri Heights`, area: 'Andheri East', locality: 'Andheri Heights', city: 'Mumbai', pincode: '400069',
      plan: 'FTTH 100Mbps', slotDate: today, slotTime, slot, assignedTeam: 'Team Alpha', engineerId: 'eng-001', engineerName: 'Arjun Kumar',
      branch: 'CNPL-001', createdBy: 'System', priority: i === 0 ? 'High' : 'Medium', status: 'Assigned', hardwareRequired: true,
      hardware: [{ name: 'ONT Device', qty: 1 }, { name: 'Drop Wire (m)', qty: 30 }], wireRequired: false, wires: [], notes: 'FTTH new connection.',
      createdAt: today, timeline: [{ status: 'Assigned', date: today, by: 'System', note: 'FTTH installation assigned' }],
      ftth: { projectId: mum1.id, unitId: x.unit.id, fatId: x.fat.id, portId: x.port.id },
    })
  })
}

function seedRack() {
  const total = _settings.rackUnits ?? 42
  _projects.forEach(project => {
    let cursor = total
    const put = (key, h) => { const u = cursor - h + 1; if (u >= 1) { _rack[key] = { rackU: u, rackHeightU: h }; cursor = u - 1 } }
    _frames.filter(f => f.projectId === project.id && f.kind === 'ODF' && f.location?.kind === 'POP').forEach(f => put(`frame:${f.id}`, Math.max(1, f.trays)))
    if (_splitters.some(x => x.projectId === project.id && x.level === 'S1')) put(`shelf:${project.id}`, 1)
    _frames.filter(f => f.projectId === project.id && (f.kind === 'IFMS' || f.kind === 'Entry')).forEach(f => put(`frame:${f.id}`, 1))
    _switches.filter(sw => sw.projectId === project.id).forEach(sw => put(`switch:${sw.id}`, 1))
    cursor = Math.min(cursor - 2, Math.round(total / 2))
    const site = project.hierarchySiteId
    if (site) {
      const locIds = hierarchyStore.getLocations(site).map(l => l.id)
      hierarchyStore.getOLTs().filter(o => locIds.includes(o.locationId)).forEach(o => put(`olt:${o.id}`, 2))
    }
  })
}

const illRiserOf = projectId => _cables.filter(c => c.projectId === projectId && c.type === 'ILL' && c.service === 'ILL' && c.shaftId && c.status !== 'Retired')
const portLabel = (sw, no) => `${sw?.code ?? '?'} P${pad2(no)}`
export const describeSwitchPort = ref => portLabel(getSwitch(ref?.switchId), ref?.no)
export const describeIfmsPort = ref => { const f = getFrame(ref?.frameId); return f ? `${f.code} ${framePortLabel(f, ref.portNo)}` : '—' }

export function getIllCapacity(projectId) {
  const sw = getSwitches(projectId).flatMap(s => s.ports.filter(p => p.role === 'ILL-customer'))
  const ifmsPorts = _frames.filter(f => f.projectId === projectId && f.kind === 'IFMS').flatMap(f => f.ports)
  const cores = illRiserOf(projectId).flatMap(c => getCores(c.id)).filter(k => k.state !== 'Faulty' && k.state !== 'Dark')
  const ducts = _ducts.filter(d => d.projectId === projectId && d.use === 'ILL')
  const fill = ducts.length ? Math.max(...ducts.map(d => getDuctFill(d).pct)) : 0
  return {
    switchPorts: { used: sw.filter(p => p.state !== 'Free').length, free: sw.filter(p => p.state === 'Free').length },
    ifmsPorts: { used: ifmsPorts.filter(p => p.state !== 'Free').length, free: ifmsPorts.filter(p => p.state === 'Free').length },
    cores: { used: cores.filter(k => k.state !== 'Free').length, free: cores.filter(k => k.state === 'Free').length },
    ductFillPct: fill, ductCount: ducts.length,
  }
}

// Path A vs path B, element by element. shared[] drives the red flag on the POP.
export function getUplinkDiversity(projectId) {
  return getUplinks(projectId).map(u => {
    const sw = getSwitch(u.switchId)
    const shared = []
    const same = (a, b) => a != null && a !== '' && a === b
    if (same(u.pathA?.chamber, u.pathB?.chamber)) shared.push({ element: 'Chamber', value: u.pathA.chamber })
    if (same(u.pathA?.ductId, u.pathB?.ductId)) shared.push({ element: 'Duct', value: _ducts.find(d => d.id === u.pathA.ductId)?.code ?? u.pathA.ductId })
    if (same(u.pathA?.cableId, u.pathB?.cableId)) shared.push({ element: 'Cable', value: getCable(u.pathA.cableId)?.code ?? '' })
    if (same(u.pathA?.entryFmsPortRef?.frameId, u.pathB?.entryFmsPortRef?.frameId)) shared.push({ element: 'FMS', value: getFrame(u.pathA.entryFmsPortRef.frameId)?.code ?? '' })
    const describe = p => ({
      chamber: p?.chamber || '—', duct: _ducts.find(d => d.id === p?.ductId)?.code ?? '—', cable: getCable(p?.cableId)?.code ?? '—',
      fms: p?.entryFmsPortRef ? describeIfmsPort({ frameId: p.entryFmsPortRef.frameId, portNo: p.entryFmsPortRef.portNo }) : '—',
    })
    return { id: u.id, switchId: u.switchId, switchCode: sw?.code ?? '?', a: describe(u.pathA), b: describe(u.pathB), shared, complete: !!u.pathA && !!u.pathB }
  })
}

// A free ILL-customer switch port, IFMS port and core pair (+ spare) for a unit's tower.
export function suggestIllAllocation(unitId, coreCount = 2) {
  const unit = getUnit(unitId)
  const tower = unit ? getTower(unit.towerId) : null
  const out = { unit, tower, switchPort: null, ifmsPort: null, riser: null, coreIds: [], spareCoreId: null, duct: null, issues: [], warnings: [] }
  if (!unit || !tower) { out.issues.push('Unit not found.'); return out }
  const pid = unit.projectId
  const shaftIds = getShafts(tower.id).map(s => s.id)
  const ducts = _ducts.filter(d => d.projectId === pid && d.use === 'ILL' && shaftIds.includes(d.shaftId))
  syncShaftDucts()
  const duct = _ducts.filter(d => d.projectId === pid && d.use === 'ILL' && shaftIds.includes(d.shaftId)).sort((a, b) => getDuctFill(a).pct - getDuctFill(b).pct)[0] ?? ducts[0]
  out.duct = duct ?? null
  if (!duct) out.issues.push(`No ILL duct in tower ${tower.code}.`)
  else {
    const f = getDuctFill(duct)
    if (f.block) out.issues.push(`ILL duct ${duct.code} is ${f.pct}% full (limit ${_settings.ductBlockPct}%).`)
    else if (f.warn) out.warnings.push(`ILL duct ${duct.code} is ${f.pct}% full.`)
  }
  const risers = illRiserOf(pid).filter(c => shaftIds.includes(c.shaftId))
  const riser = risers.find(c => getCores(c.id).filter(k => k.state === 'Free').length >= coreCount) ?? risers[0]
  out.riser = riser ?? null
  if (!riser) out.issues.push(`No ILL riser cable in tower ${tower.code}.`)
  else {
    const free = getCores(riser.id).filter(k => k.state === 'Free')
    if (free.length < coreCount) out.issues.push(`${riser.code} has ${free.length} free core(s); ${coreCount} needed.`)
    else {
      out.coreIds = free.slice(0, coreCount).map(k => k.id)
      const spare = free[coreCount]
      out.spareCoreId = spare?.id ?? null
      if (!spare) out.warnings.push('No spare core left on the ILL riser.')
    }
  }
  const frame = _frames.find(f => f.projectId === pid && f.kind === 'IFMS' && f.ports.some(p => p.state === 'Free'))
  if (!frame) out.issues.push('No free port on an ILL FMS (IFMS).')
  else out.ifmsPort = { frameId: frame.id, portNo: frame.ports.find(p => p.state === 'Free').no }
  const sw = getSwitches(pid).find(s => s.ports.some(p => p.role === 'ILL-customer' && p.state === 'Free'))
  if (!sw) out.issues.push('No free ILL-customer port on a core switch.')
  else out.switchPort = { switchId: sw.id, no: sw.ports.find(p => p.role === 'ILL-customer' && p.state === 'Free').no }
  return out
}

// Used by checkUnitFeasibility(unit, 'ILL').
function illFeasibility(unit, base) {
  const alloc = suggestIllAllocation(unit.id)
  const result = alloc.issues.length ? 'Not feasible' : alloc.warnings.length ? 'Feasible with warning' : 'Feasible'
  return { ...base, result, reasons: [...alloc.issues, ...alloc.warnings], unit, tower: alloc.tower, floor: getFloor(unit.floorId), project: getFtthProject(unit.projectId), ill: alloc }
}

function nextCircuitCode(project) {
  const prefix = `${project.code}-ILL-`
  const seqs = _circuits.filter(c => c.code.startsWith(prefix)).map(c => Number(c.code.slice(prefix.length)) || 0)
  return `${prefix}${pad4((seqs.length ? Math.max(...seqs) : 0) + 1)}`
}

function setSwitchPort(switchId, no, patch) {
  _switches = _switches.map(s => (s.id === switchId ? { ...s, ports: s.ports.map(p => (p.no === no ? { ...p, ...patch } : p)) } : s))
}
function setFramePort(frameId, no, patch, entry) {
  const f = getFrame(frameId)
  setFrame({ ...f, ports: f.ports.map(p => (p.no === no ? { ...p, ...patch } : p)), history: entry ? [...f.history, entry] : f.history })
}

// input: { projectId, customerId|leadId, unitId, bandwidthMbps, vlan, ipBlock, sla, rfsDate,
//   switchPortRef:{switchId,no}, ifmsPortRef:{frameId,portNo}, coreIds[1..2], spareCoreId }
export function createIllCircuit(input, by = 'System') {
  const project = getFtthProject(input.projectId)
  if (!project) throw new Error('Project not found.')
  const errors = {}
  const unit = getUnit(input.unitId)
  if (!input.customerId && !input.leadId) errors.customerId = 'Pick a customer or a lead.'
  if (!unit || unit.projectId !== project.id) errors.unitId = 'Pick a unit of this project.'
  const bw = Number(input.bandwidthMbps)
  if (!bw || bw <= 0) errors.bandwidthMbps = 'Enter the bandwidth in Mbps.'
  const vlan = Number(input.vlan)
  if (!Number.isInteger(vlan) || vlan < 1 || vlan > 4094) errors.vlan = 'VLAN must be 1–4094.'
  else if (_circuits.some(c => c.projectId === project.id && c.vlan === vlan && c.status !== 'Ceased' && c.protectionPairId !== input.protectionOf && c.id !== input.protectionOf)) errors.vlan = `VLAN ${vlan} is already used by another circuit.`
  const sw = getSwitch(input.switchPortRef?.switchId)
  const swPort = sw?.ports.find(p => p.no === input.switchPortRef?.no)
  if (!swPort) errors.switchPortRef = 'Pick a core-switch port.'
  else if (swPort.role !== 'ILL-customer') errors.switchPortRef = `${portLabel(sw, swPort.no)} is a ${swPort.role} port — only ILL-customer ports can carry a circuit (V8).`
  else if (swPort.state !== 'Free') errors.switchPortRef = `${portLabel(sw, swPort.no)} is not free.`
  const frame = getFrame(input.ifmsPortRef?.frameId)
  const fPort = frame?.ports.find(p => p.no === input.ifmsPortRef?.portNo)
  if (!fPort) errors.ifmsPortRef = 'Pick an IFMS port.'
  else if (frame.kind !== 'IFMS') errors.ifmsPortRef = `${frame.code} is not an ILL FMS (V8).`
  else if (fPort.state !== 'Free') errors.ifmsPortRef = `${describeIfmsPort(input.ifmsPortRef)} is not free.`
  const coreIds = input.coreIds ?? []
  const cores = coreIds.map(getCore)
  if (cores.length < 1 || cores.length > 2 || cores.some(c => !c)) errors.coreIds = 'Use 1 (BiDi) or 2 (Tx/Rx) cores.'
  else if (cores.some(c => c.state !== 'Free')) errors.coreIds = 'Every core must be Free.'
  else if (new Set(cores.map(c => c.cableId)).size > 1) errors.coreIds = 'Cores must be on one cable.'
  const riser = cores[0] ? getCable(cores[0].cableId) : null
  if (riser && (riser.type !== 'ILL' || riser.service !== 'ILL')) errors.coreIds = `${riser.code} is a broadband cable — ILL needs a dedicated ILL riser (V8).`
  const spare = input.spareCoreId ? getCore(input.spareCoreId) : null
  if (input.spareCoreId && (!spare || spare.state !== 'Free' || (riser && spare.cableId !== riser.id))) errors.spareCoreId = 'The spare core must be a Free core of the same riser.'
  if (Object.keys(errors).length) fail(errors)

  const at = nowIso()
  const circuit = {
    id: newId(), projectId: project.id, code: nextCircuitCode(project), customerId: input.customerId || null, leadId: input.leadId || null, unitId: unit.id,
    bandwidthMbps: bw, vlan, ipBlock: String(input.ipBlock ?? '').trim(), switchPortRef: { switchId: sw.id, no: swPort.no },
    ifmsPortRef: { frameId: frame.id, portNo: fPort.no }, coreIds, spareCoreId: spare?.id ?? null, riserCableId: riser.id, ductId: riser.ductId,
    terminationBox: getFloor(unit.floorId)?.code ?? '', protectionPairId: null, rfsDate: input.rfsDate || null, sla: input.sla || ILL_SLAS[0],
    lastMileM: unit.estDropLengthM ?? (input.lastMileM ? Number(input.lastMileM) : null), measuredLossDb: null, status: 'Planned', createdAt: at,
    history: [{ at, by, action: 'Create', detail: `${bw} Mbps, VLAN ${vlan}` }],
  }
  _circuits = [..._circuits, circuit]
  setSwitchPort(sw.id, swPort.no, { state: 'Reserved', circuitId: circuit.id })
  setFramePort(frame.id, fPort.no, { state: 'Patched', coreId: coreIds[0], patchTo: { kind: 'ILL', refId: circuit.id } }, hist(by, 'Patch', `${circuit.code}`))
  cores.forEach(c => setCore({ ...getCore(c.id), state: 'Reserved', aEnd: { kind: 'Frame', refId: frame.id, portNo: fPort.no }, bEnd: { kind: 'Box', refId: circuit.id, portNo: null }, carries: { illCircuitId: circuit.id } }))
  if (spare) setCore({ ...getCore(spare.id), state: 'Reserved', carries: { illCircuitId: circuit.id, spare: true } })
  notify()
  audit({ action: 'Create', module: 'FTTH', details: `ILL circuit ${circuit.code} planned (${bw} Mbps) in ${project.code} by ${by}` })
  return circuit
}

export function activateIllCircuit(circuitId, { measuredLossDb } = {}, by = 'System') {
  const c = getIllCircuit(circuitId)
  if (!c) throw new Error('Circuit not found.')
  if (c.status !== 'Planned' && c.status !== 'Suspended') throw new Error(`${c.code} is ${c.status}.`)
  const loss = measuredLossDb === '' || measuredLossDb == null ? NaN : Number(measuredLossDb)
  if (Number.isNaN(loss) || loss <= 0 || loss > 30) throw new Error('Enter the measured loss in dB (0–30) to activate.')
  _circuits = _circuits.map(x => (x.id === c.id ? { ...x, status: 'Active', measuredLossDb: loss, history: [...x.history, { at: nowIso(), by, action: 'Activate', detail: `measured ${loss} dB` }] } : x))
  setSwitchPort(c.switchPortRef.switchId, c.switchPortRef.no, { state: 'Used' })
  c.coreIds.forEach(id => setCore({ ...getCore(id), state: 'Used' }))
  notify()
  audit({ action: 'Edit', module: 'FTTH', details: `ILL circuit ${c.code} activated (${loss} dB) by ${by}` })
}

export function setIllCircuitStatus(circuitId, status, by = 'System') {
  const c = getIllCircuit(circuitId)
  if (!c) throw new Error('Circuit not found.')
  if (!['Suspended', 'Ceased'].includes(status)) throw new Error('Use Activate for Active.')
  _circuits = _circuits.map(x => (x.id === c.id ? { ...x, status, protectionPairId: status === 'Ceased' ? null : x.protectionPairId, history: [...x.history, { at: nowIso(), by, action: status, detail: '' }] } : x))
  if (status === 'Ceased') {
    setSwitchPort(c.switchPortRef.switchId, c.switchPortRef.no, { state: 'Free', circuitId: null })
    setFramePort(c.ifmsPortRef.frameId, c.ifmsPortRef.portNo, { state: 'Free', coreId: null, patchTo: null }, hist(by, 'Release', c.code))
    ;[...c.coreIds, c.spareCoreId].filter(Boolean).forEach(id => setCore({ ...getCore(id), state: 'Free', aEnd: null, bEnd: null, carries: null }))
    _circuits = _circuits.map(x => (x.protectionPairId === c.id ? { ...x, protectionPairId: null } : x))
  }
  notify()
  audit({ action: 'Edit', module: 'FTTH', details: `ILL circuit ${c.code} ${status} by ${by}` })
}

// A protection pair: a second circuit from a different switch or riser, linked both ways.
export function linkProtectionPair(aId, bId, by = 'System') {
  const a = getIllCircuit(aId), b = getIllCircuit(bId)
  if (!a || !b || a.id === b.id) throw new Error('Pick two different circuits.')
  if (a.projectId !== b.projectId) throw new Error('Circuits belong to different projects.')
  if (a.protectionPairId || b.protectionPairId) throw new Error('One of the circuits already has a protection pair.')
  if (a.switchPortRef.switchId === b.switchPortRef.switchId && a.riserCableId === b.riserCableId) throw new Error('A protection pair needs a different switch or a different riser.')
  _circuits = _circuits.map(x => (x.id === a.id ? { ...x, protectionPairId: b.id } : x.id === b.id ? { ...x, protectionPairId: a.id } : x))
  notify()
  audit({ action: 'Edit', module: 'FTTH', details: `ILL protection pair ${a.code} ↔ ${b.code} by ${by}` })
}

// Guard: an ILL-customer port can't become an OLT uplink while it carries a circuit (V8).
export function setSwitchPortRole(switchId, no, role, by = 'System') {
  const sw = getSwitch(switchId), p = sw?.ports.find(x => x.no === no)
  if (!p) throw new Error('Port not found.')
  if (!SWITCH_PORT_ROLES.includes(role)) throw new Error('Unknown role.')
  if (p.circuitId && role !== 'ILL-customer') throw new Error(`${portLabel(sw, no)} carries an ILL circuit — ILL customer ports are never shared with OLT uplinks (V8).`)
  setSwitchPort(switchId, no, { role })
  notify()
  audit({ action: 'Edit', module: 'FTTH', details: `Switch port ${portLabel(sw, no)} role → ${role} by ${by}` })
}

// Customer Network Map for an ILL customer: premises → termination box → riser core(s) → IFMS → switch port.
export function getCustomerIllPath(customerFtth) {
  const c = customerFtth?.circuitId ? getIllCircuit(customerFtth.circuitId) : null
  if (!c) return null
  const project = getFtthProject(c.projectId)
  const unit = getUnit(c.unitId)
  const tower = unit ? getTower(unit.towerId) : null
  const riser = getCable(c.riserCableId)
  const sw = getSwitch(c.switchPortRef.switchId)
  const ifms = getFrame(c.ifmsPortRef.frameId)
  const base = `/ftth/projects/${c.projectId}`
  const coreStatus = c.coreIds.some(id => getCore(id)?.state === 'Faulty') ? 'fault' : 'ok'
  const planned = c.status === 'Planned' ? 'warn' : c.status === 'Suspended' ? 'warn' : c.status === 'Ceased' ? 'fault' : 'ok'
  const hops = [
    { type: 'premises', title: `Unit ${unit?.code ?? '—'}`, sub: `Tower ${tower?.code ?? '—'} · ${c.bandwidthMbps} Mbps · VLAN ${c.vlan}${c.ipBlock ? ` · ${c.ipBlock}` : ''} · ${c.status}`, status: planned, link: null },
    { type: 'box', title: `Termination box · floor ${c.terminationBox || '—'}`, sub: `Last mile ${c.lastMileM ?? '—'} m · SLA ${c.sla}`, status: 'ok', link: null },
    { type: 'riser', title: `${riser?.code ?? 'ILL riser'}`, sub: `Core ${c.coreIds.map(id => pad2(getCore(id)?.no ?? 0)).join(' + ')}${c.coreIds.length === 1 ? ' (BiDi)' : ' (Tx/Rx)'}${c.spareCoreId ? ` · spare ${pad2(getCore(c.spareCoreId)?.no ?? 0)}` : ' · no spare'}`, status: coreStatus, link: riser ? `${base}/network?sub=passive&panel=cables&cable=${riser.id}` : null },
    { type: 'ifms', title: ifms ? `${ifms.code} ${framePortLabel(ifms, c.ifmsPortRef.portNo)}` : 'IFMS', sub: 'ILL FMS — never shared with broadband', status: 'ok', link: ifms ? `${base}/network?sub=passive&panel=frames&frame=${ifms.id}` : null },
    { type: 'switch', title: `${sw?.code ?? 'Core switch'} P${pad2(c.switchPortRef.no)}`, sub: `${sw?.ports.find(p => p.no === c.switchPortRef.no)?.speed ?? ''} ${sw?.ports.find(p => p.no === c.switchPortRef.no)?.optic ?? ''} · ILL-customer port`, status: 'ok', link: `${base}/network?sub=ill` },
  ]
  return {
    hops, health: hops.reduce((w, h) => (HOP_RANK[h.status] > HOP_RANK[w] ? h.status : w), 'ok'), circuit: c, project, unit, tower,
    summary: { project: project ? `${project.code} · ${project.name}` : '—', unit: unit?.code ?? '—', circuit: c.code, loss: c.measuredLossDb != null ? `${c.measuredLossDb} dB measured` : 'not measured', protection: c.protectionPairId ? getIllCircuit(c.protectionPairId)?.code : 'none' },
  }
}

// ── ILL seed (MUM0002 Lokhandwala Tech Park) ─────────────────────────────

function seedIll() {
  const project = _projects.find(p => p.code === 'MUM0002')
  const t1 = project && _towers.find(t => t.projectId === project.id && t.code === 'T1')
  const shaft = t1 && _shafts.find(s => s.towerId === t1.id && s.code === 'S1')
  if (!shaft) return
  const by = 'System'
  syncShaftDucts()
  const illDuct = _ducts.find(d => d.shaftId === shaft.id && d.use === 'ILL')
  const gf = _floors.find(f => f.towerId === t1.id && f.code === 'GF')
  const mkFrame = (kind, code, name, trays, per) => {
    const fr = { id: newId(), projectId: project.id, kind, code, name, location: { kind: 'Tower', refId: t1.id, floorId: gf?.id ?? null }, trays, portsPerTray: per, ports: makePorts(trays, per), status: 'Installed', legacyName: '', history: [hist(by, 'Create', 'Seeded')] }
    _frames = [..._frames, fr]
    return fr
  }
  const mkCable = (code, fiber, from, to, lengthM, ductId, shaftId) => {
    const c = { id: newId(), projectId: project.id, code, type: 'ILL', fiberCount: fiber, tubes: Math.ceil(fiber / 12), from, to, lengthM, ductId, shaftId, status: 'Tested', service: 'ILL', legacyName: '', tapPoints: [], history: [hist(by, 'Create', 'Seeded')], createdAt: nowIso() }
    _cables = [..._cables, c]
    _cores = [..._cores, ...buildCores(c.id, fiber)]
    if (ductId) _ducts = _ducts.map(d => (d.id === ductId ? { ...d, cables: [...d.cables, c.id] } : d))
    return c
  }
  const entryDuct = code => { const d = { id: newId(), projectId: project.id, code, sizeMm: 40, use: 'ILL', route: 'Building entry', shaftId: null, shaftDuctIndex: null, capacityCables: 10, legacyCables: 0, cables: [], status: 'Installed' }; _ducts = [..._ducts, d]; return d }
  const ifms = mkFrame('IFMS', `${project.code}-IFMS01`, 'ILL FMS 01', 2, 12)
  const efmsA = mkFrame('Entry', `${project.code}-EFMS01`, 'Entry FMS A', 1, 12)
  const efmsB = mkFrame('Entry', `${project.code}-EFMS02`, 'Entry FMS B', 1, 12)
  const dA = entryDuct('D-T1-ENTRY-A'), dB = entryDuct('D-T1-ENTRY-B')
  const riser = mkCable('ILL-RSR-S1-01', 12, { kind: 'Frame', refId: ifms.id, portNo: null }, { kind: 'Box', refId: null, portNo: null }, 36, illDuct?.id ?? null, shaft.id)

  const swPorts = (n, uplinks) => Array.from({ length: n }, (_, i) => {
    const no = i + 1
    const role = no <= uplinks ? 'Uplink' : no <= n - 2 ? 'ILL-customer' : 'Spare'
    return { no, name: `Eth${no}`, speed: no <= uplinks || no % 4 === 0 ? '10G' : '1G', optic: no <= uplinks || no % 4 === 0 ? 'SFP+' : 'SFP', role, state: no <= uplinks ? 'Used' : 'Free', circuitId: null }
  })
  const sw1 = { id: newId(), projectId: project.id, code: `CSW-${project.code}-01`, name: 'Core switch 01', location: 'Lokhandwala POP', ports: swPorts(12, 2) }
  const sw2 = { id: newId(), projectId: project.id, code: `CSW-${project.code}-02`, name: 'Core switch 02', location: 'Lokhandwala POP', ports: swPorts(8, 1) }
  _switches = [..._switches, sw1, sw2]
  const upA = mkCable(`UPL-${project.code}-A`, 12, { kind: 'Frame', refId: efmsA.id, portNo: null }, { kind: 'Switch', refId: sw1.id, portNo: 1 }, 240, dA.id, null)
  const upB = mkCable(`UPL-${project.code}-B`, 12, { kind: 'Frame', refId: efmsB.id, portNo: null }, { kind: 'Switch', refId: sw1.id, portNo: 2 }, 310, dB.id, null)
  ;[[efmsA, upA], [efmsB, upB]].forEach(([fr, cab]) => {
    const k = getCores(cab.id)[0]
    setCore({ ...k, state: 'Used', aEnd: { kind: 'Frame', refId: fr.id, portNo: 1 }, bEnd: { kind: 'Switch', refId: sw1.id, portNo: fr === efmsA ? 1 : 2 } })
    setFramePort(fr.id, 1, { state: 'Patched', coreId: k.id, patchTo: { kind: 'Uplink', refId: cab.id } })
  })
  // Both paths run through the same street chamber — the V9 red flag.
  _uplinks = [..._uplinks, { id: newId(), projectId: project.id, switchId: sw1.id,
    pathA: { entryFmsPortRef: { frameId: efmsA.id, portNo: 1 }, cableId: upA.id, ductId: dA.id, chamber: 'CH-12' },
    pathB: { entryFmsPortRef: { frameId: efmsB.id, portNo: 1 }, cableId: upB.id, ductId: dB.id, chamber: 'CH-12' } }]

  const customers = getAllCustomers().filter(c => !String(c.id).startsWith('RES-'))
  const pool = customers.length >= 2 ? customers : getAllCustomers()
  const unitOf = code => _units.find(u => u.towerId === t1.id && u.code === code)
  const mk = (n, o) => {
    const unit = unitOf(o.unit)
    const rc = getCores(riser.id)
    const at = nowIso()
    const c = {
      id: newId(), projectId: project.id, code: `${project.code}-ILL-${pad4(n)}`, customerId: o.customerId, leadId: null, unitId: unit?.id ?? null,
      bandwidthMbps: o.bw, vlan: o.vlan, ipBlock: o.ip, switchPortRef: { switchId: o.sw.id, no: o.swNo }, ifmsPortRef: { frameId: ifms.id, portNo: o.ifmsNo },
      coreIds: o.cores.map(i => rc[i - 1].id), spareCoreId: rc[o.spare - 1].id, riserCableId: riser.id, ductId: riser.ductId, terminationBox: o.floor,
      protectionPairId: null, rfsDate: null, sla: o.sla, lastMileM: o.lastMile, measuredLossDb: o.loss, status: o.status, createdAt: at,
      history: [{ at, by, action: 'Create', detail: 'Seeded' }],
    }
    _circuits = [..._circuits, c]
    setSwitchPort(o.sw.id, o.swNo, { state: o.status === 'Active' ? 'Used' : 'Reserved', circuitId: c.id })
    setFramePort(ifms.id, o.ifmsNo, { state: 'Patched', coreId: c.coreIds[0], patchTo: { kind: 'ILL', refId: c.id } })
    c.coreIds.forEach(id => setCore({ ...getCore(id), state: o.status === 'Active' ? 'Used' : 'Reserved', aEnd: { kind: 'Frame', refId: ifms.id, portNo: o.ifmsNo }, bEnd: { kind: 'Box', refId: c.id, portNo: null }, carries: { illCircuitId: c.id } }))
    setCore({ ...getCore(c.spareCoreId), state: 'Reserved', carries: { illCircuitId: c.id, spare: true } })
    return c
  }
  const c1 = mk(1, { customerId: pool[0]?.id ?? null, unit: '0301', bw: 100, vlan: 1001, ip: '103.20.4.0/29', sw: sw1, swNo: 3, ifmsNo: 1, cores: [1], spare: 2, floor: '03', sla: '99.5%', lastMile: 25, loss: 2.4, status: 'Active' })
  const c2 = mk(2, { customerId: pool[1]?.id ?? pool[0]?.id ?? null, unit: '0601', bw: 1000, vlan: 1002, ip: '103.20.4.8/29', sw: sw1, swNo: 4, ifmsNo: 2, cores: [3, 4], spare: 5, floor: '06', sla: '99.9%', lastMile: 30, loss: 3.1, status: 'Active' })
  const c3 = mk(3, { customerId: pool[1]?.id ?? pool[0]?.id ?? null, unit: '0601', bw: 1000, vlan: 1002, ip: '103.20.4.8/29', sw: sw2, swNo: 2, ifmsNo: 3, cores: [6], spare: 7, floor: '06', sla: '99.9%', lastMile: 30, loss: null, status: 'Planned' })
  _circuits = _circuits.map(c => (c.id === c2.id ? { ...c, protectionPairId: c3.id } : c.id === c3.id ? { ...c, protectionPairId: c2.id } : c))
  ;[[c1, 'Active'], [c2, 'Active']].forEach(([c]) => {
    if (c.customerId) { try { updateCustomer(c.customerId, { ftth: { projectId: project.id, unitId: c.unitId, circuitId: c.id, service: 'ILL' } }) } catch { /* customer record unavailable */ } }
  })
}

// ── BoM seed (MUM0001 v1) ────────────────────────────────────────────────

function seedBom() {
  const m1 = _projects.find(p => p.code === 'MUM0001')
  if (!m1) return
  const by = 'System'
  const bom = generateBom(m1.id, 1, by)
  issueBom(m1.id, bom.id, 'Project Head')
  const date = new Date(Date.now() - 12 * 864e5).toISOString().slice(0, 10)
  bom.lines.forEach(l => {
    const riser24 = l.key === 'CAB|Riser|24'
    recordMaterialIssue(m1.id, bom.id, { lineKey: l.key, qty: riser24 ? 102 : l.totalQty, date, drumNo: l.key.startsWith('CAB|') && !l.key.includes('Drop') ? `DRM-${l.key.split('|')[1].slice(0, 1)}${l.key.split('|')[2]}${riser24 ? '07' : '01'}` : '' }, by)
  })
  recordMaterialReturn(m1.id, bom.id, { lineKey: 'CAB|Riser|24', qty: 40, date: new Date(Date.now() - 5 * 864e5).toISOString().slice(0, 10), drumNo: 'DRM-R2407' }, by)
}

// ── Excel import (F7) ────────────────────────────────────────────────────
// Every import type has one evaluator (validates a row, never writes) and one
// applier (writes through the normal save functions). The dry run runs only the
// evaluators; the real import runs evaluator + applier per row, so what the dry
// run promised is what the import does.

let _importBatches = []
let _importQueue = []
const _batchCtx = {}

export const IMPORT_TYPE_ORDER = ['towers', 'units', 'shafts', 'fats', 'connections']
export const IMPORT_TYPES = {
  towers: {
    label: 'Towers & floors', hint: 'One row per tower; floors are generated from the lowest and top floor.',
    columns: [
      { key: 'towerCode', label: 'Tower code', required: true, aliases: ['tower', 'towerno', 'towerid', 'block', 'blockcode', 'building'] },
      { key: 'towerName', label: 'Tower name', aliases: ['name', 'blockname', 'buildingname'] },
      { key: 'type', label: 'Type', aliases: ['towertype', 'buildingtype'] },
      { key: 'lowestFloor', label: 'Lowest floor', aliases: ['lowest', 'basement', 'lowestlevel'] },
      { key: 'topFloor', label: 'Top floor number', required: true, aliases: ['topfloor', 'floors', 'nooffloors', 'totalfloors'] },
      { key: 'hasTerrace', label: 'Has terrace', aliases: ['terrace'] },
    ],
  },
  units: {
    label: 'Units', hint: 'One row per flat / shop / office. Tower and floor must already exist.',
    columns: [
      { key: 'towerCode', label: 'Tower code', required: true, aliases: ['tower', 'towerno', 'block', 'blockcode', 'wing'] },
      { key: 'floorCode', label: 'Floor code', required: true, aliases: ['floor', 'floorno', 'floornumber', 'level'] },
      { key: 'unitCode', label: 'Unit code', required: true, aliases: ['unit', 'unitno', 'flatno', 'flat', 'flatnumber', 'shopno', 'unitnumber'] },
      { key: 'unitType', label: 'Unit type', aliases: ['type', 'flattype'] },
      { key: 'shaftCode', label: 'Shaft code', aliases: ['shaft', 'duct'] },
      { key: 'estDropLengthM', label: 'Est. drop length m', aliases: ['estdroplength', 'droplength', 'estdrop', 'estdropm'] },
    ],
  },
  shafts: {
    label: 'Shafts', hint: 'One row per riser shaft with its from/to floors and ducts.',
    columns: [
      { key: 'towerCode', label: 'Tower code', required: true, aliases: ['tower', 'towerno', 'block', 'blockcode'] },
      { key: 'shaftCode', label: 'Shaft code', required: true, aliases: ['shaft', 'shaftno', 'shaftid'] },
      { key: 'type', label: 'Type', aliases: ['shafttype'] },
      { key: 'fromFloor', label: 'From floor', required: true, aliases: ['from', 'fromfloorcode', 'startfloor'] },
      { key: 'toFloor', label: 'To floor', required: true, aliases: ['to', 'tofloorcode', 'endfloor'] },
      { key: 'ducts', label: 'Duct sizes', aliases: ['ductsize', 'ductsizes', 'duct'] },
    ],
  },
  fats: {
    label: 'FATs', hint: 'One row per FAT box. FAT IDs are generated from location, never imported.',
    columns: [
      { key: 'towerCode', label: 'Tower code', required: true, aliases: ['tower', 'towerno', 'block', 'blockcode'] },
      { key: 'floorCode', label: 'Floor code', required: true, aliases: ['floor', 'floorno', 'mountfloor', 'level'] },
      { key: 'shaftCode', label: 'Shaft code', required: true, aliases: ['shaft', 'shaftno'] },
      { key: 'ratio', label: 'Ratio', aliases: ['splitterratio', 'splitter'] },
      { key: 'ports', label: 'Ports', required: true, aliases: ['noofports', 'portcount', 'physicalports', 'portcapacity'] },
      { key: 'status', label: 'Status', aliases: ['fatstatus'] },
      { key: 'covers', label: 'Covers floors', aliases: ['coversfloor', 'coverage', 'servedfloors', 'floorscovered'] },
      { key: 'ponLabel', label: 'PON label', aliases: ['pon', 'ponport', 'ponno'] },
      { key: 'splitterLabel', label: 'Splitter label', aliases: ['s1label', 's1', 'splitterid'] },
      { key: 'legacyName', label: 'Legacy name', aliases: ['fatname', 'fat', 'boxname', 'oldname', 'fatno'] },
    ],
  },
  connections: {
    label: 'Existing connections', hint: 'One row per live customer: which FAT port serves which unit.',
    columns: [
      { key: 'towerCode', label: 'Tower', required: true, aliases: ['towercode', 'block', 'blockcode', 'wing'] },
      { key: 'floorCode', label: 'Floor', required: true, aliases: ['floorcode', 'floorno', 'level'] },
      { key: 'unitCode', label: 'Unit', required: true, aliases: ['unitcode', 'unitno', 'flatno', 'flat'] },
      { key: 'fatRef', label: 'FAT code or Legacy FAT name', required: true, aliases: ['fatcode', 'legacyfatname', 'fatname', 'fat', 'boxname'] },
      { key: 'portNo', label: 'Port no', required: true, aliases: ['port', 'portnumber', 'fatport'] },
      { key: 'customerRef', label: 'Customer ID or Name', aliases: ['customerid', 'customername', 'customer', 'name', 'subscriber'] },
      { key: 'ontSerial', label: 'ONT serial', aliases: ['ont', 'ontsn', 'serial', 'ontserialno'] },
      { key: 'dropLengthM', label: 'Drop length m', aliases: ['droplength', 'drop', 'dropm'] },
      { key: 'rxDbm', label: 'Rx dBm', aliases: ['rx', 'rxpower', 'rxlevel', 'dbm'] },
      { key: 'connectedOn', label: 'Connected on', aliases: ['connectiondate', 'activationdate', 'activatedon', 'date'] },
    ],
  },
}

export const normHeader = v => String(v ?? '').toLowerCase().replace(/[^a-z0-9]/g, '')

const S = v => (v == null ? '' : String(v).trim())
const norm = normHeader
const num = v => { const t = S(v); if (t === '') return null; const n = Number(t); return Number.isFinite(n) ? n : NaN }
const yes = v => ['y', 'yes', 'true', '1', 't'].includes(S(v).toLowerCase())

export const isUnverified = r => r?.verification === 'Unverified'

function normFloorCode(v) {
  const t = S(v).toUpperCase()
  if (/^\d+$/.test(t)) return t.length === 1 ? `0${t}` : t
  if (t === 'G' || t === 'GROUND') return 'GF'
  if (t === 'B') return 'B1'
  if (t === 'T' || t === 'TERRACE') return 'TR'
  return t
}
function findTower(projectId, code) {
  const c = S(code).toLowerCase()
  return c ? _towers.find(t => t.projectId === projectId && t.code.toLowerCase() === c) ?? null : null
}
function findFloor(tower, raw) {
  const c = normFloorCode(raw)
  if (!c) return null
  const floors = _floors.filter(f => f.towerId === tower.id)
  const hit = floors.find(f => f.code.toUpperCase() === c) ?? floors.find(f => f.code.toUpperCase() === S(raw).toUpperCase())
  if (hit) return hit
  return c === 'GF' ? floors.find(f => f.code === 'FGF') ?? null : null
}
const findUnit = (tower, code) => _units.find(u => u.towerId === tower.id && u.code.toLowerCase() === S(code).toLowerCase()) ?? null

const newCtx = () => ({ seen: new Set(), cover: new Map(), ponAdd: new Map(), fatAdd: new Map(), units: new Set(), customers: new Set(), ports: new Set() })
const out = (status, reasons = [], warnings = [], extra = {}) => ({ status, reasons, warnings, changed: [], plan: null, ...extra })
const diff = (changed, label, a, b) => { if (JSON.stringify(a) !== JSON.stringify(b)) changed.push(label) }

// ── Records: generic access used by tagging, snapshots and undo ─────────

function getRec(kind, id) {
  switch (kind) {
    case 'tower': return _towers.find(r => r.id === id) ?? null
    case 'floor': return _floors.find(r => r.id === id) ?? null
    case 'shaft': return _shafts.find(r => r.id === id) ?? null
    case 'unit': return _units.find(r => r.id === id) ?? null
    case 'fat': return _fats.find(r => r.id === id) ?? null
    case 'port': return _fatPorts.find(r => r.id === id) ?? null
    default: return null
  }
}
function putRec(kind, id, rec) {
  const f = r => (r.id === id ? rec : r)
  const keep = r => r.id !== id
  const m = rec ? f : null
  if (kind === 'tower') _towers = m ? _towers.map(m) : _towers.filter(keep)
  else if (kind === 'floor') _floors = m ? _floors.map(m) : _floors.filter(keep)
  else if (kind === 'shaft') _shafts = m ? _shafts.map(m) : _shafts.filter(keep)
  else if (kind === 'unit') _units = m ? _units.map(m) : _units.filter(keep)
  else if (kind === 'fat') _fats = m ? _fats.map(m) : _fats.filter(keep)
  else if (kind === 'port') _fatPorts = m ? _fatPorts.map(m) : _fatPorts.filter(keep)
}
function patchRec(kind, id, patch) {
  const r = getRec(kind, id)
  if (r) putRec(kind, id, { ...r, ...patch })
}
function snapOf(kind, id) {
  if (kind === 'customer') return JSON.stringify(getCustomerFtth(id))
  const r = getRec(kind, id)
  if (!r) return null
  if (kind === 'floor') { const { unitsCount, ...rest } = r; return JSON.stringify(rest) }
  return JSON.stringify(r)
}
const getCustomerFtth = id => getAllCustomers().find(c => c.id === id)?.ftth ?? null
const tagCreated = (kind, id, batchId) => patchRec(kind, id, { source: 'Import', importBatchId: batchId, verification: 'Unverified' })

// bx = { batch, by, touch(kind,id,created) } — records first-touch snapshots.
function makeBx(batch, by) {
  return {
    batch, by,
    touch(kind, id, created = false) {
      if (batch.changes.some(c => c.kind === kind && c.id === id)) return
      batch.changes.push({ kind, id, before: created ? null : snapOf(kind, id), after: undefined })
    },
  }
}
function finalizeAfter(batch) {
  batch.changes.forEach(c => { if (c.after === undefined) c.after = snapOf(c.kind, c.id) })
}

// ── Evaluators + appliers ───────────────────────────────────────────────

function evalTower(pid, v, ctx) {
  const reasons = [], warnings = [], changed = []
  const code = S(v.towerCode).toUpperCase()
  if (!TOWER_CODE_RE.test(code)) reasons.push('Tower code must be 1–4 letters or digits.')
  let type = null
  if (S(v.type)) {
    const k = norm(v.type)
    type = ['residential', 'commercial', 'mixed', 'tower'].includes(k) ? 'Tower' : ['villarow', 'villa'].includes(k) ? 'Villa-Row' : null
    if (!type) reasons.push(`Unknown type "${S(v.type)}" (use Residential, Commercial, Mixed or Villa-Row).`)
  }
  let below = null
  if (S(v.lowestFloor)) {
    const k = norm(v.lowestFloor)
    below = k === 'b2' ? 2 : k === 'b1' ? 1 : ['gf', 'g', 'fgf'].includes(k) ? 0 : NaN
    if (Number.isNaN(below)) reasons.push(`Lowest floor "${S(v.lowestFloor)}" must be B2, B1 or GF.`)
  }
  const top = num(v.topFloor)
  if (top == null) reasons.push('Top floor number is required.')
  else if (!Number.isInteger(top) || top < 0 || top > 99) reasons.push('Top floor number must be a whole number 0–99.')
  const terrace = S(v.hasTerrace) ? yes(v.hasTerrace) : null
  if (reasons.length) return out('Error', reasons)
  const key = `T|${code.toLowerCase()}`
  if (ctx.seen.has(key)) return out('Duplicate', [`Tower ${code} appears earlier in the file.`])
  ctx.seen.add(key)

  const ex = findTower(pid, code)
  const next = {
    name: S(v.towerName) || ex?.name || `Tower ${code}`, type: type ?? ex?.type ?? 'Tower',
    floorsBelow: below ?? ex?.floorsBelow ?? 0, floorsAbove: top, hasTerrace: terrace ?? ex?.hasTerrace ?? false,
  }
  if (!ex) return out('New', [], warnings, { plan: { tower: { projectId: pid, code, ...next } } })
  diff(changed, 'Name', ex.name, next.name); diff(changed, 'Type', ex.type, next.type)
  diff(changed, 'Floors below', ex.floorsBelow, next.floorsBelow); diff(changed, 'Top floor', ex.floorsAbove, next.floorsAbove)
  diff(changed, 'Terrace', !!ex.hasTerrace, next.hasTerrace)
  const missing = planFloors({ ...ex, type: next.type }, next).toCreate.length
  if (missing) changed.push(`+${missing} floor(s)`)
  if (next.floorsAbove < ex.floorsAbove) warnings.push('Existing higher floors are kept (never deleted by import).')
  return changed.length ? out('Update', [], warnings, { changed, plan: { ex, next } }) : out('Unchanged', ['No differences from the current tower.'], warnings)
}
function applyTower(plan, bx) {
  let tower
  if (plan.tower) {
    tower = saveTower({ ...plan.tower, status: 'Planned' })
    bx.touch('tower', tower.id, true); tagCreated('tower', tower.id, bx.batch.id)
  } else {
    bx.touch('tower', plan.ex.id)
    tower = saveTower({ ...plan.ex, ...plan.next })
  }
  const gen = generateFloors(tower.id, { floorsBelow: tower.floorsBelow, floorsAbove: tower.floorsAbove, hasTerrace: tower.hasTerrace })
  gen.created.forEach(f => { bx.touch('floor', f.id, true); tagCreated('floor', f.id, bx.batch.id) })
  return !plan.tower
}

function evalUnit(pid, v, ctx) {
  const reasons = [], warnings = [], changed = []
  const tower = findTower(pid, v.towerCode)
  if (!S(v.towerCode)) reasons.push('Tower code is required.')
  else if (!tower) reasons.push(`Tower "${S(v.towerCode)}" does not exist in this project (V10) — import it first.`)
  const floor = tower ? findFloor(tower, v.floorCode) : null
  if (tower && !S(v.floorCode)) reasons.push('Floor code is required.')
  else if (tower && !floor) reasons.push(`Floor "${S(v.floorCode)}" does not exist in tower ${tower.code} (V10).`)
  const code = S(v.unitCode)
  if (!code) reasons.push('Unit code is required.')
  let type = 'Flat'
  if (S(v.unitType)) {
    const k = norm(v.unitType)
    type = k === 'villa' ? 'Flat' : UNIT_TYPES.find(t => norm(t) === k) ?? null
    if (!type) reasons.push(`Unknown unit type "${S(v.unitType)}".`)
  }
  const drop = num(v.estDropLengthM)
  if (Number.isNaN(drop) || (drop != null && drop < 0)) reasons.push('Est. drop length must be a positive number of metres.')
  if (reasons.length) return out('Error', reasons)
  if (S(v.shaftCode) && !_shafts.some(s => s.towerId === tower.id && s.code.toLowerCase() === S(v.shaftCode).toLowerCase())) warnings.push(`Shaft ${S(v.shaftCode)} not found in tower ${tower.code}; ignored.`)
  if (drop != null && drop > _settings.maxDropLengthM) warnings.push(`Est. drop ${drop} m is above the ${_settings.maxDropLengthM} m limit.`)
  const key = `U|${tower.id}|${code.toLowerCase()}`
  if (ctx.seen.has(key)) return out('Duplicate', [`Unit ${code} appears earlier in the file.`], warnings)
  ctx.seen.add(key)

  const ex = findUnit(tower, code)
  if (ex && ex.floorId !== floor.id) return out('Error', [`Unit ${ex.code} already exists on floor ${getFloor(ex.floorId)?.code} of tower ${tower.code}.`], warnings)
  if (!ex) return out('New', [], warnings, { plan: { floor, code, type, drop } })
  diff(changed, 'Type', ex.type, type)
  if (drop != null) diff(changed, 'Est. drop', ex.estDropLengthM, drop)
  return changed.length ? out('Update', [], warnings, { changed, plan: { ex, type, drop } }) : out('Unchanged', ['No differences from the current unit.'], warnings)
}
function applyUnit(plan, bx) {
  if (plan.ex) {
    bx.touch('unit', plan.ex.id)
    saveUnit({ ...plan.ex, type: plan.type, ...(plan.drop != null ? { estDropLengthM: plan.drop } : {}) })
    return true
  }
  const cover = _fats.find(f => f.towerId === plan.floor.towerId && f.status !== 'Retired' && f.servedFloorIds.includes(plan.floor.id))
  const unit = saveUnit({
    floorId: plan.floor.id, code: plan.code, type: plan.type, status: 'Passed',
    ...(cover ? { coveringFatId: cover.id } : {}),
    ...(plan.drop != null ? { estDropLengthM: plan.drop } : cover ? { estDropLengthM: estDropFor(plan.code) } : {}),
  })
  bx.touch('unit', unit.id, true); tagCreated('unit', unit.id, bx.batch.id)
  return false
}

function parseDucts(raw, reasons) {
  const t = S(raw)
  if (!t) return null
  return t.split(/[;,]/).map(p => p.trim()).filter(Boolean).map(p => {
    const [size, use] = p.split(':').map(x => x.trim())
    const sizeMm = Number(size), u = String(use ?? '').toUpperCase()
    if (!DUCT_SIZES_MM.includes(sizeMm) || !DUCT_USES.includes(u)) reasons.push(`Duct "${p}" must be size:use with size ${DUCT_SIZES_MM.join('/')} and use ${DUCT_USES.join('/')}.`)
    return { sizeMm, use: u }
  })
}
function evalShaft(pid, v, ctx) {
  const reasons = [], changed = []
  const tower = findTower(pid, v.towerCode)
  if (!tower) reasons.push(`Tower "${S(v.towerCode)}" does not exist in this project (V10).`)
  const code = S(v.shaftCode).toUpperCase()
  if (!/^[A-Z][A-Z0-9]{0,3}$/.test(code)) reasons.push('Shaft code is required (e.g. S1, H1).')
  let type = null
  if (S(v.type)) {
    const k = norm(v.type)
    type = SHAFT_TYPES.find(t => norm(t) === k) ?? (['vertical', 'lv', 'lvvertical'].includes(k) ? 'LV vertical' : ['ill', 'illdedicated'].includes(k) ? 'ILL-dedicated' : null)
    if (!type) reasons.push(`Unknown shaft type "${S(v.type)}".`)
  }
  const from = tower ? findFloor(tower, v.fromFloor) : null
  const to = tower ? findFloor(tower, v.toFloor) : null
  if (tower && !from) reasons.push(`From floor "${S(v.fromFloor)}" does not exist in tower ${tower.code}.`)
  if (tower && !to) reasons.push(`To floor "${S(v.toFloor)}" does not exist in tower ${tower.code}.`)
  if (from && to && from.seq > to.seq) reasons.push('"To" floor must be at or above the "From" floor.')
  const ducts = parseDucts(v.ducts, reasons)
  if (reasons.length) return out('Error', reasons)
  const key = `S|${tower.id}|${code}`
  if (ctx.seen.has(key)) return out('Duplicate', [`Shaft ${code} appears earlier in the file.`])
  ctx.seen.add(key)
  const ex = _shafts.find(s => s.towerId === tower.id && s.code.toLowerCase() === code.toLowerCase())
  const next = { type: type ?? ex?.type ?? 'LV vertical', floorFromId: from.id, floorToId: to.id, ducts: ducts ?? ex?.ducts ?? [] }
  if (!ex) return out('New', [], [], { plan: { tower, code, next } })
  diff(changed, 'Type', ex.type, next.type); diff(changed, 'From floor', ex.floorFromId, next.floorFromId)
  diff(changed, 'To floor', ex.floorToId, next.floorToId); diff(changed, 'Ducts', ex.ducts, next.ducts)
  return changed.length ? out('Update', [], [], { changed, plan: { ex, tower, code, next } }) : out('Unchanged', ['No differences from the current shaft.'])
}
function applyShaft(plan, bx) {
  if (plan.ex) {
    bx.touch('shaft', plan.ex.id)
    saveShaft({ ...plan.ex, ...plan.next })
    return true
  }
  const s = saveShaft({ towerId: plan.tower.id, code: plan.code, ...plan.next, photoName: null })
  bx.touch('shaft', s.id, true); tagCreated('shaft', s.id, bx.batch.id)
  return false
}

function parseCovers(tower, raw, mount, reasons) {
  const ids = new Set([mount.id])
  S(raw).split(',').map(p => p.trim()).filter(Boolean).forEach(part => {
    const range = part.match(/^([A-Za-z0-9]+)\s*[-–]\s*([A-Za-z0-9]+)$/)
    if (range) {
      const a = findFloor(tower, range[1]), b = findFloor(tower, range[2])
      if (!a || !b) { reasons.push(`Covers floors "${part}": floor not found in tower ${tower.code}.`); return }
      _floors.filter(f => f.towerId === tower.id && f.seq >= Math.min(a.seq, b.seq) && f.seq <= Math.max(a.seq, b.seq)).forEach(f => ids.add(f.id))
    } else {
      const f = findFloor(tower, part)
      if (!f) reasons.push(`Covers floors: floor "${part}" not found in tower ${tower.code}.`)
      else ids.add(f.id)
    }
  })
  return [...ids]
}
function resolvePon(pid, label) {
  const k = norm(label)
  if (!k) return null
  const all = getProjectPonPorts(pid)
  const exact = all.filter(p => norm(p.label) === k)
  if (exact.length === 1) return exact[0]
  const part = all.filter(p => norm(p.label).includes(k))
  return part.length === 1 ? part[0] : null
}
function evalFat(pid, v, ctx, rowNo = 0) {
  const reasons = [], warnings = [], changed = []
  const tower = findTower(pid, v.towerCode)
  if (!tower) reasons.push(`Tower "${S(v.towerCode)}" does not exist in this project (V10).`)
  const mount = tower ? findFloor(tower, v.floorCode) : null
  if (tower && !mount) reasons.push(`Floor "${S(v.floorCode)}" does not exist in tower ${tower.code} (V10).`)
  const shaft = tower ? _shafts.find(s => s.towerId === tower.id && s.code.toLowerCase() === S(v.shaftCode).toLowerCase()) : null
  if (tower && !shaft) reasons.push(`Shaft "${S(v.shaftCode)}" does not exist in tower ${tower.code}.`)
  const ratio = S(v.ratio) || '1:16'
  if (!FAT_RATIOS.includes(ratio)) reasons.push(`Ratio "${ratio}" must be one of ${FAT_RATIOS.join(', ')}.`)
  const ports = num(v.ports)
  if (ports == null) reasons.push('Ports is required.')
  else if (!FAT_PHYSICAL_PORTS.includes(ports)) reasons.push('Ports must be 8, 16 or 32.')
  let status = 'Planned'
  if (S(v.status)) {
    status = FAT_STATUSES.find(s => norm(s) === norm(v.status)) ?? null
    if (!status || !['Planned', 'Installed', 'Active'].includes(status)) reasons.push(`Status "${S(v.status)}" must be Planned, Installed or Active.`)
  }
  if (reasons.length) return out('Error', reasons)
  if (status === 'Active') { status = 'Installed'; warnings.push('Active needs geo, photo and a power reading — imported as Installed.') }
  const served = parseCovers(tower, v.covers, mount, reasons)
  if (reasons.length) return out('Error', reasons, warnings)

  const legacy = S(v.legacyName)
  const atLoc = _fats.filter(f => f.towerId === tower.id && f.shaftId === shaft.id && f.mountFloorId === mount.id && f.status !== 'Retired')
  const ex = legacy ? atLoc.find(f => norm(f.legacyName) === norm(legacy)) ?? null : atLoc.length === 1 ? atLoc[0] : null
  const key = `F|${tower.id}|${shaft.id}|${mount.id}|${legacy ? norm(legacy) : ''}`
  if (legacy && ctx.seen.has(key)) return out('Duplicate', [`FAT "${legacy}" appears earlier in the file.`], warnings)
  if (!legacy && ex && ctx.seen.has(key)) return out('Duplicate', ['This FAT location appears earlier in the file.'], warnings)
  const capacity = Math.min(ratioOutputs(ratio), ports)
  if (ex) {
    const used = _fatPorts.filter(p => p.fatId === ex.id && isUsed(p)).length
    if (capacity < used) return out('Error', [`Capacity ${capacity} is below the ${used} used port(s) on ${ex.code} (V1).`], warnings)
  }
  let pon = null
  if (S(v.ponLabel)) {
    pon = resolvePon(pid, v.ponLabel)
    if (!pon) warnings.push(`PON "${S(v.ponLabel)}" not found — FAT left unlinked.`)
    else {
      const load = ponLoad(pon.id)
      if (load && load.used + (ctx.ponAdd.get(pon.id) ?? 0) >= load.cap) return out('Error', [`${pon.label} is at its ${load.cap}-port capacity.`], warnings)
    }
  }
  try { applyCoverage({ id: ex?.id ?? '__new', towerId: tower.id, servedFloorIds: served }, { dry: true }) } catch (e) { return out('Error', [e.message], warnings) }
  const clash = served.find(id => ctx.cover.has(id) && ctx.cover.get(id) !== rowNo)
  if (clash) return out('Error', [`Floor ${getFloor(clash)?.code} is already covered by an earlier row in this file.`], warnings)
  served.forEach(id => ctx.cover.set(id, rowNo))
  ctx.seen.add(key)

  const next = {
    splitterRatio: ratio, physicalPorts: ports, status, servedFloorIds: served,
    linkedPonPortId: ex ? ex.linkedPonPortId : (pon?.id ?? null), linkedS1Label: ex?.linkedS1Label ?? '', legacyName: legacy || ex?.legacyName || '',
  }
  if (!ex) return out('New', [], warnings, { plan: { tower, shaft, mount, next } })
  diff(changed, 'Ratio', ex.splitterRatio, next.splitterRatio); diff(changed, 'Ports', ex.physicalPorts, next.physicalPorts)
  if (S(v.status)) diff(changed, 'Status', ex.status, next.status)
  diff(changed, 'Covers floors', [...ex.servedFloorIds].sort(), [...next.servedFloorIds].sort())
  diff(changed, 'Legacy name', ex.legacyName, next.legacyName)
  return changed.length ? out('Update', [], warnings, { changed, plan: { ex, tower, shaft, mount, next } }) : out('Unchanged', [`No differences from ${ex.code}.`], warnings)
}
function applyFat(plan, bx) {
  const served = new Set(plan.next.servedFloorIds)
  _units.filter(u => u.towerId === plan.tower.id && (served.has(u.floorId) || (plan.ex && u.coveringFatId === plan.ex.id))).forEach(u => bx.touch('unit', u.id))
  if (plan.ex) {
    bx.touch('fat', plan.ex.id)
    saveFat({ ...plan.ex, ...plan.next }, bx.by)
    return true
  }
  const fat = saveFat({
    towerId: plan.tower.id, shaftId: plan.shaft.id, mountFloorId: plan.mount.id, splitterStage: 'S2',
    geo: { lat: null, lng: null }, photoName: null, ...plan.next,
  }, bx.by)
  bx.touch('fat', fat.id, true); tagCreated('fat', fat.id, bx.batch.id)
  return false
}

function resolveFatRef(pid, tower, ref) {
  const k = norm(ref)
  const fats = _fats.filter(f => f.towerId === tower.id && f.status !== 'Retired')
  const byCode = fats.filter(f => norm(f.code) === k || norm(f.shortLabel) === k)
  if (byCode.length === 1) return { fat: byCode[0] }
  const byLegacy = fats.filter(f => f.legacyName && norm(f.legacyName) === k)
  if (byLegacy.length === 1) return { fat: byLegacy[0] }
  if (byLegacy.length > 1) return { reason: `Legacy FAT name "${ref}" matches ${byLegacy.length} FATs in tower ${tower.code}.` }
  return { reason: `FAT "${ref}" not found in tower ${tower.code}.` }
}
function resolveCustomer(ref) {
  const t = S(ref)
  if (!t) return { error: 'Customer ID or name is required.' }
  const all = getAllCustomers()
  const byId = all.find(c => String(c.id).toLowerCase() === t.toLowerCase())
  if (byId) return { customer: byId }
  const exact = all.filter(c => norm(c.name) === norm(t))
  if (exact.length === 1) return { customer: exact[0] }
  if (exact.length > 1) return { reason: `Customer name "${t}" matches ${exact.length} customers.` }
  const part = all.filter(c => norm(c.name).includes(norm(t)))
  if (part.length) return { reason: `Customer name "${t}" is not unique — ${part.length} customer(s) partially match.` }
  return { legacy: t }
}
function evalConnection(pid, v, ctx) {
  const warnings = []
  const E = (...r) => out('Error', r, warnings)
  const tower = findTower(pid, v.towerCode)
  if (!tower) return E(`Tower "${S(v.towerCode)}" does not exist in this project (V10).`)
  const floor = findFloor(tower, v.floorCode)
  if (!floor) return E(`Floor "${S(v.floorCode)}" does not exist in tower ${tower.code} (V10).`)
  const unit = findUnit(tower, v.unitCode)
  if (!unit) return out('Unmatched', [`Unit ${S(v.unitCode)} not found in tower ${tower.code}.`], warnings, { kind: 'unit' })
  if (unit.floorId !== floor.id) return E(`Unit ${unit.code} is on floor ${getFloor(unit.floorId)?.code}, not ${floor.code}.`)
  if (!S(v.fatRef)) return E('FAT code or legacy FAT name is required.')
  const fr = resolveFatRef(pid, tower, S(v.fatRef))
  if (!fr.fat) return out('Unmatched', [fr.reason], warnings, { kind: 'fat' })
  const fat = fr.fat
  const portNo = num(v.portNo)
  if (portNo == null || !Number.isInteger(portNo) || portNo < 1) return E('Port no is required (a whole number).')
  if (portNo > fat.portCapacity) return E(`Port ${portNo} is outside ${fat.code}'s ${fat.portCapacity} ports.`)
  const port = _fatPorts.find(p => p.fatId === fat.id && p.portNo === portNo)
  if (!port) return E(`Port ${portNo} not found on ${fat.code}.`)
  const cr = resolveCustomer(v.customerRef)
  if (cr.error) return E(cr.error)
  if (cr.reason) return out('Unmatched', [cr.reason], warnings, { kind: 'customer' })
  if (cr.legacy) warnings.push(`"${cr.legacy}" is not in the customer list — kept as a legacy name on the port.`)
  const customerId = cr.customer?.id ?? null
  const drop = num(v.dropLengthM), rx = num(v.rxDbm)
  if (Number.isNaN(drop) || (drop != null && drop < 0)) return E('Drop length must be a positive number of metres.')
  if (Number.isNaN(rx)) return E('Rx dBm must be a number (e.g. -19.5).')
  if (drop != null && drop > _settings.maxDropLengthM) warnings.push(`Drop ${drop} m is over ${_settings.maxDropLengthM} m — imported with reason "Imported".`)

  const pkey = `${fat.id}|${portNo}`
  if (ctx.ports.has(pkey)) return out('Duplicate', [`Port ${portNo} of ${fat.code} appears earlier in the file.`], warnings)
  if (isUsed(port)) {
    if (port.unitId === unit.id && (!customerId || port.customerId === customerId || (!port.customerId && !!cr.legacy))) {
      return out('Unchanged', [`Already connected: ${fat.code} port ${portNo} serves ${unit.code}.`], warnings)
    }
    return E(`${fat.code} port ${portNo} is already ${port.state} (V3).`)
  }
  if (port.state === 'Faulty') return E(`${fat.code} port ${portNo} is Faulty.`)
  if (port.state === 'Reserved' && port.unitId && port.unitId !== unit.id) return E(`${fat.code} port ${portNo} is reserved for another unit.`)
  if (ctx.units.has(unit.id)) return out('Duplicate', [`Unit ${unit.code} appears earlier in the file.`], warnings)
  if (customerId && ctx.customers.has(customerId)) return out('Duplicate', [`Customer ${cr.customer.name} appears earlier in the file.`], warnings)
  try { checkUnitServed(fat, unit.id) } catch (e) { return E(e.message) }
  try { checkNotAlreadyHeld(port.id, { unitId: unit.id, customerId }) } catch (e) { return E(e.message) }
  if (port.state === 'Free' && getFatUsage(fat.id).used + (ctx.fatAdd.get(fat.id) ?? 0) >= fat.portCapacity) return E(`${fat.code} is full (V1).`)
  const load = ponLoad(fat.linkedPonPortId)
  if (load && load.used + (ctx.ponAdd.get(fat.linkedPonPortId) ?? 0) >= load.cap) return E(`${load.label} is at its ${load.cap}-port capacity.`)

  ctx.ports.add(pkey); ctx.units.add(unit.id)
  if (customerId) ctx.customers.add(customerId)
  ctx.fatAdd.set(fat.id, (ctx.fatAdd.get(fat.id) ?? 0) + 1)
  if (fat.linkedPonPortId) ctx.ponAdd.set(fat.linkedPonPortId, (ctx.ponAdd.get(fat.linkedPonPortId) ?? 0) + 1)
  return out('New', [], warnings, { plan: { fat, port, unit, customer: cr.customer ?? null, legacy: cr.legacy ?? '', drop, rx, ont: S(v.ontSerial), connectedOn: S(v.connectedOn) } })
}
function applyConnection(plan, bx) {
  const { fat, port, unit, customer } = plan
  bx.touch('port', port.id); bx.touch('unit', unit.id)
  if (customer) bx.touch('customer', customer.id)
  const reason = `Imported${plan.connectedOn ? ` (connected on ${plan.connectedOn})` : ''}`
  activatePort(port.id, {
    customerId: customer?.id ?? null, customerName: plan.legacy, unitId: unit.id,
    dropLengthM: plan.drop, ontSerial: plan.ont, rxDbm: plan.rx, reason,
  }, bx.by)
  patchRec('port', port.id, { source: 'Import', importBatchId: bx.batch.id, verification: 'Unverified' })
  if (customer) updateCustomer(customer.id, { ftth: { projectId: fat.projectId, unitId: unit.id, fatId: fat.id, portId: port.id } })
  return false
}

const EVAL = { towers: evalTower, units: evalUnit, shafts: evalShaft, fats: evalFat, connections: evalConnection }
const APPLY = { towers: applyTower, units: applyUnit, shafts: applyShaft, fats: applyFat, connections: applyConnection }

// ── Dry run / batch / commit ────────────────────────────────────────────

const STATUS_KEYS = ['New', 'Update', 'Unchanged', 'Duplicate', 'Error', 'Unmatched']
const countStatuses = results => Object.fromEntries(STATUS_KEYS.map(k => [k, results.filter(r => r.status === k).length]))

// rows: [{ rowNo, values }]. Never writes.
export function dryRunImport(projectId, type, rows) {
  if (!EVAL[type]) throw new Error('Unknown import type.')
  const ctx = newCtx()
  const results = rows.map(r => {
    let ev
    try { ev = EVAL[type](projectId, r.values, ctx, r.rowNo) } catch (e) { ev = out('Error', [e.message]) }
    return { rowNo: r.rowNo, values: r.values, ...ev }
  })
  return { results, counts: countStatuses(results) }
}

export function startImportBatch(projectId, type, fileName, by = 'System') {
  if (!EVAL[type]) throw new Error('Unknown import type.')
  if (!getFtthProject(projectId)) throw new Error('Project not found.')
  const batch = {
    id: `IB-${String(_importBatches.length + 1).padStart(3, '0')}`, projectId, type, fileName: fileName || 'import.xlsx',
    by, at: nowIso(), status: 'In progress', counts: { created: 0, updated: 0, skipped: 0, unmatched: 0 }, changes: [],
  }
  _importBatches = [..._importBatches, batch]
  _batchCtx[batch.id] = newCtx()
  notify()
  return batch
}

// Writes one chunk of rows. Each row is evaluated again against the live store.
export function importChunk(batchId, items, by = 'System') {
  const batch = _importBatches.find(b => b.id === batchId)
  if (!batch || batch.status !== 'In progress') throw new Error('Import batch is not open.')
  const ctx = _batchCtx[batchId]
  const bx = makeBx(batch, by)
  const done = []
  _muteAudit = true
  try {
    items.forEach(({ rowNo, values }) => {
      let ev
      try { ev = EVAL[batch.type](batch.projectId, values, ctx, rowNo) } catch (e) { ev = out('Error', [e.message]) }
      if (ev.status === 'New' || ev.status === 'Update') {
        try {
          const updated = APPLY[batch.type](ev.plan, bx)
          batch.counts[updated ? 'updated' : 'created'] += 1
          ev = { ...ev, plan: null, applied: true }
        } catch (e) { ev = out('Error', [e.message]) }
      }
      if (ev.status === 'Unmatched') {
        batch.counts.unmatched += 1
        _importQueue = [..._importQueue, { id: newId(), projectId: batch.projectId, batchId, rowNo, type: batch.type, values, reason: ev.reasons[0], kind: ev.kind, createdAt: nowIso() }]
      } else if (!ev.applied) batch.counts.skipped += 1
      done.push({ rowNo, status: ev.applied ? 'Imported' : ev.status, reasons: ev.reasons })
    })
  } finally { _muteAudit = false }
  flushAudit({ action: 'Edit', module: 'FTTH', source: 'Import', details: `Import ${batch.type} (batch ${batchId}): rows applied`, user: by }, { onlyIfChanges: true })
  _importBatches = _importBatches.map(b => (b.id === batchId ? { ...batch, counts: { ...batch.counts } } : b))
  notify()
  return done
}

export function finishImportBatch(batchId, by = 'System') {
  const batch = _importBatches.find(b => b.id === batchId)
  if (!batch) throw new Error('Import batch not found.')
  finalizeAfter(batch)
  const done = { ...batch, status: 'Completed', finishedAt: nowIso() }
  _importBatches = _importBatches.map(b => (b.id === batchId ? done : b))
  delete _batchCtx[batchId]
  notify()
  const c = done.counts
  logAudit({ action: 'Create', module: 'FTTH', details: `Imported ${IMPORT_TYPES[done.type].label} from ${done.fileName} into ${getFtthProject(done.projectId)?.code} (batch ${done.id}): ${c.created} created, ${c.updated} updated, ${c.skipped} skipped, ${c.unmatched} unmatched — by ${by}` })
  return done
}

export function getImportBatches(projectId) {
  return _importBatches.filter(b => b.projectId === projectId).sort((a, b) => b.at.localeCompare(a.at))
}
export function getImportBatch(id) { return _importBatches.find(b => b.id === id) ?? null }
export function getImportQueue(projectId) { return _importQueue.filter(q => q.projectId === projectId) }

const KIND_LABEL = { tower: 'Tower', floor: 'Floor', shaft: 'Shaft', unit: 'Unit', fat: 'FAT', port: 'Port', customer: 'Customer' }
function describeRec(kind, id) {
  const r = getRec(kind, id)
  if (!r) return KIND_LABEL[kind]
  if (kind === 'port') return `${getFat(r.fatId)?.code ?? 'FAT'} port ${r.portNo}`
  return `${KIND_LABEL[kind]} ${r.code ?? ''}`.trim()
}

// An undo is only offered when nothing the batch wrote has changed since.
export function canUndoImportBatch(batchId) {
  const b = getImportBatch(batchId)
  if (!b) return { ok: false, reason: 'Batch not found.' }
  if (b.status === 'Undone') return { ok: false, reason: 'Already undone.' }
  if (b.status !== 'Completed') return { ok: false, reason: 'Batch is not finished.' }
  if (!b.changes.length) return { ok: false, reason: 'This batch changed nothing.' }
  const ids = new Set(b.changes.map(c => `${c.kind}:${c.id}`))
  for (const c of b.changes) {
    if (snapOf(c.kind, c.id) !== c.after) return { ok: false, reason: `${describeRec(c.kind, c.id)} changed after the import.` }
    if (c.before !== null) continue
    if (c.kind === 'fat' && _fatPorts.some(p => p.fatId === c.id && isUsed(p))) return { ok: false, reason: `${describeRec('fat', c.id)} already has used ports.` }
    if (c.kind === 'unit' && _fatPorts.some(p => p.unitId === c.id && isUsed(p))) return { ok: false, reason: `${describeRec('unit', c.id)} already has a port.` }
    if (c.kind === 'tower' && (_units.some(u => u.towerId === c.id && !ids.has(`unit:${u.id}`)) || _shafts.some(s => s.towerId === c.id && !ids.has(`shaft:${s.id}`)) || _fats.some(f => f.towerId === c.id && !ids.has(`fat:${f.id}`)))) return { ok: false, reason: `${describeRec('tower', c.id)} has records that were not part of this batch.` }
    if (c.kind === 'floor' && _units.some(u => u.floorId === c.id && !ids.has(`unit:${u.id}`))) return { ok: false, reason: `${describeRec('floor', c.id)} has units that were not part of this batch.` }
    if (c.kind === 'shaft' && _fats.some(f => f.shaftId === c.id && !ids.has(`fat:${f.id}`))) return { ok: false, reason: `${describeRec('shaft', c.id)} has FATs that were not part of this batch.` }
  }
  return { ok: true, reason: '' }
}

export function undoImportBatch(batchId, by = 'System') {
  const chk = canUndoImportBatch(batchId)
  if (!chk.ok) throw new Error(chk.reason)
  const b = getImportBatch(batchId)
  ;[...b.changes].reverse().forEach(c => {
    if (c.kind === 'customer') { updateCustomer(c.id, { ftth: c.before ? JSON.parse(c.before) : null }); return }
    const cur = getRec(c.kind, c.id)
    if (c.before === null) {
      if (c.kind === 'fat') {
        dropS2OfFat(c.id)
        _fatPorts = _fatPorts.filter(p => p.fatId !== c.id)
        _units = _units.map(u => (u.coveringFatId === c.id ? { ...u, coveringFatId: null, estDropLengthM: null } : u))
      }
      if (c.kind === 'tower') { _floors = _floors.filter(f => f.towerId !== c.id); _shafts = _shafts.filter(s => s.towerId !== c.id) }
      putRec(c.kind, c.id, null)
      return
    }
    const before = JSON.parse(c.before)
    if (c.kind === 'floor') before.unitsCount = cur?.unitsCount ?? 0
    putRec(c.kind, c.id, before)
    if (c.kind === 'fat') {
      const have = _fatPorts.filter(p => p.fatId === c.id)
      _fatPorts = _fatPorts.filter(p => p.fatId !== c.id || p.portNo <= before.portCapacity)
      const add = []
      for (let n = have.length + 1; n <= before.portCapacity; n++) add.push(mkPort(c.id, n))
      if (add.length) _fatPorts = [..._fatPorts, ...add]
    }
  })
  _towers.forEach(t => syncFloorCounts(t.id))
  syncFatLinks()
  _importBatches = _importBatches.map(x => (x.id === batchId ? { ...x, status: 'Undone', undoneAt: nowIso(), undoneBy: by } : x))
  notify()
  logAudit({ action: 'Delete', module: 'FTTH', details: `Undid import batch ${batchId} (${IMPORT_TYPES[b.type].label}, ${b.fileName}): reverted ${b.changes.length} record(s) — by ${by}` })
}

// ── Unmatched queue ─────────────────────────────────────────────────────

export function getQueueRowContext(queueId) {
  const row = _importQueue.find(q => q.id === queueId)
  if (!row) return null
  const tower = findTower(row.projectId, row.values.towerCode)
  const floor = tower ? findFloor(tower, row.values.floorCode) : null
  const fats = floor ? _fats.filter(f => f.towerId === tower.id && f.status !== 'Retired' && f.servedFloorIds.includes(floor.id)) : []
  return { row, tower, floor, fats }
}

function runQueueRow(row, patch, by, what) {
  const v = { ...row.values, ...patch }
  const ev = evalConnection(row.projectId, v, newCtx())
  if (ev.status === 'Unmatched' || ev.status === 'Error') throw new Error(ev.reasons[0])
  const batch = _importBatches.find(b => b.id === row.batchId) ?? { id: row.batchId, changes: [] }
  const bx = makeBx(batch, by)
  _muteAudit = true
  try {
    if (ev.status === 'New') APPLY.connections(ev.plan, bx)
  } finally { _muteAudit = false }
  flushAudit({ action: 'Edit', module: 'FTTH', source: 'Import', details: `Unmatched import row ${row.rowNo} resolved — ${what}`, user: by }, { onlyIfChanges: true })
  finalizeAfter(batch)
  _importQueue = _importQueue.filter(q => q.id !== row.id)
  if (batch.counts) batch.counts = { ...batch.counts }
  _importBatches = _importBatches.map(b => (b.id === batch.id ? { ...batch } : b))
  notify()
  logAudit({ action: 'Edit', module: 'FTTH', details: `Unmatched import row ${row.rowNo} (${row.values.unitCode}) resolved — ${what} — by ${by}` })
  return ev.status
}

export function matchQueueFat(queueId, fatId, by = 'System') {
  const row = _importQueue.find(q => q.id === queueId)
  const fat = getFat(fatId)
  if (!row || !fat) throw new Error('Row or FAT not found.')
  return runQueueRow(row, { fatRef: fat.code }, by, `matched to FAT ${fat.code}`)
}
export function matchQueueCustomer(queueId, customerId, by = 'System') {
  const row = _importQueue.find(q => q.id === queueId)
  const c = getAllCustomers().find(x => x.id === customerId)
  if (!row || !c) throw new Error('Row or customer not found.')
  return runQueueRow(row, { customerRef: c.id }, by, `matched to customer ${c.name}`)
}
export function createQueueUnit(queueId, by = 'System') {
  const row = _importQueue.find(q => q.id === queueId)
  if (!row) throw new Error('Row not found.')
  const ctx = getQueueRowContext(queueId)
  if (!ctx.tower || !ctx.floor) throw new Error('Tower or floor of this row does not exist.')
  const batch = _importBatches.find(b => b.id === row.batchId)
  const bx = makeBx(batch ?? { id: row.batchId, changes: [] }, by)
  _muteAudit = true
  try { applyUnit(evalUnit(row.projectId, { towerCode: row.values.towerCode, floorCode: row.values.floorCode, unitCode: row.values.unitCode }, newCtx()).plan, bx) } finally { _muteAudit = false }
  flushAudit({ action: 'Create', module: 'FTTH', source: 'Import', details: `Created unit ${row.values.unitCode} from unmatched import row ${row.rowNo}`, user: by }, { onlyIfChanges: true })
  finalizeAfter(bx.batch)
  _importBatches = _importBatches.map(b => (b.id === bx.batch.id ? { ...bx.batch } : b))
  logAudit({ action: 'Create', module: 'FTTH', details: `Created unit ${row.values.unitCode} from unmatched import row ${row.rowNo} — by ${by}` })
  try {
    runQueueRow(row, {}, by, 'unit created, then connected')
    return { connected: true, message: 'Unit created and the connection imported.' }
  } catch (e) {
    const ev = evalConnection(row.projectId, row.values, newCtx())
    _importQueue = _importQueue.map(q => (q.id === row.id ? { ...q, reason: e.message, kind: ev.kind ?? 'fat' } : q))
    notify()
    return { connected: false, message: `Unit created. ${e.message}` }
  }
}
export function discardQueueRow(queueId, by = 'System') {
  const row = _importQueue.find(q => q.id === queueId)
  if (!row) return
  _importQueue = _importQueue.filter(q => q.id !== queueId)
  notify()
  logAudit({ action: 'Delete', module: 'FTTH', details: `Discarded unmatched import row ${row.rowNo} (${row.values.unitCode}) of batch ${row.batchId} — by ${by}` })
}

// ── Verified / Unverified ───────────────────────────────────────────────

export function markVerified(kind, id, by = 'System') {
  const rec = getRec(kind, id)
  if (!rec) throw new Error('Record not found.')
  if (!['fat', 'unit', 'port'].includes(kind)) throw new Error('Only FATs, ports and units can be marked verified.')
  const at = nowIso()
  patchRec(kind, id, { verification: 'Verified', verifiedAt: at, verifiedBy: by })
  if (kind === 'fat') _fatPorts = _fatPorts.map(p => (p.fatId === id && p.verification === 'Unverified' ? { ...p, verification: 'Verified' } : p))
  notify()
  logAudit({ action: 'Edit', module: 'FTTH', details: `Marked ${kind === 'fat' ? `FAT ${rec.code}` : kind === 'unit' ? `unit ${rec.code}` : `port ${rec.portNo}`} as verified by ${by}` })
}

export function getDataQuality(projectId) {
  const fats = _fats.filter(f => f.projectId === projectId && f.status !== 'Retired')
  const fatIds = new Set(fats.map(f => f.id))
  const usedPorts = _fatPorts.filter(p => fatIds.has(p.fatId) && isUsed(p))
  const fatVerified = fats.filter(f => !isUnverified(f)).length
  const portVerified = usedPorts.filter(p => !isUnverified(p) && !isUnverified(getFat(p.fatId))).length
  const pct = (a, b) => (b ? Math.round((a / b) * 100) : 100)
  return {
    fatTotal: fats.length, fatVerified, fatPct: pct(fatVerified, fats.length),
    portTotal: usedPorts.length, portVerified, portPct: pct(portVerified, usedPorts.length),
    unmatched: _importQueue.filter(q => q.projectId === projectId).length,
  }
}

// Seed: a past FAT-list batch (Tower A verified, Tower H1 not yet) and a legacy
// connections batch whose three rows could not be matched.
function seedImportData() {
  const project = _projects.find(p => p.code === 'MUM0001')
  if (!project || _importBatches.length) return
  const at = new Date(Date.now() - 9 * 864e5).toISOString()
  const fats = _fats.filter(f => f.projectId === project.id)
  const towerCode = f => _towers.find(t => t.id === f.towerId)?.code
  fats.forEach(f => {
    const verified = towerCode(f) === 'A'
    _fats = _fats.map(x => (x.id === f.id ? { ...x, source: 'Import', importBatchId: 'IB-001', verification: verified ? 'Verified' : 'Unverified' } : x))
  })
  const batch1 = {
    id: 'IB-001', projectId: project.id, type: 'fats', fileName: 'Andheri_Heights_FAT_list.xlsx', by: 'Operations Admin', at, finishedAt: at,
    status: 'Completed', counts: { created: fats.length, updated: 0, skipped: 0, unmatched: 0 },
    changes: fats.map(f => ({ kind: 'fat', id: f.id, before: null, after: undefined })),
  }
  finalizeAfter(batch1)

  const H1 = _towers.find(t => t.projectId === project.id && t.code === 'H1')
  if (!H1) { _importBatches = [batch1]; return }
  const pick = (floorCode, fatShort) => {
    const floor = _floors.find(f => f.towerId === H1.id && f.code === floorCode)
    const fat = _fats.find(f => f.towerId === H1.id && f.shortLabel === fatShort)
    const unit = floor && _units.find(u => u.floorId === floor.id && !_fatPorts.some(p => p.unitId === u.id && isUsed(p)))
    const port = fat && _fatPorts.find(p => p.fatId === fat.id && p.state === 'Free')
    return { fat, unit, port }
  }
  const q = []
  const mk = (rowNo, floorCode, unitCode, fatRef, portNo, customerRef, kind, reason, extra = {}) => q.push({
    id: newId(), projectId: project.id, batchId: 'IB-002', rowNo, type: 'connections', kind, reason, createdAt: at,
    values: { towerCode: 'H1', floorCode, unitCode, fatRef, portNo, customerRef, ontSerial: '', dropLengthM: '', rxDbm: '', connectedOn: '', ...extra },
  })
  const r1 = pick('07', 'H1-F07-S2-01'), r2 = pick('03', 'H1-F03-S1-01'), r3 = pick('10', 'H1-F10-S2-01')
  if (r1.unit && r1.port) mk(2, '07', r1.unit.code, 'AH-H1-7th-BOX2', r1.port.portNo, 'Meena Iyer', 'fat', 'FAT "AH-H1-7th-BOX2" not found in tower H1.')
  if (r2.unit && r2.fat && r2.port) mk(3, '03', r2.unit.code, r2.fat.code, r2.port.portNo, 'Sharma', 'customer', 'Customer name "Sharma" is not unique — several customers partially match.')
  if (r3.fat && r3.port) mk(4, '10', 'H1-1105', r3.fat.code, r3.port.portNo, 'Anil Rao', 'unit', 'Unit H1-1105 not found in tower H1.')
  const at2 = new Date(Date.now() - 8 * 864e5).toISOString()
  _importBatches = [batch1, {
    id: 'IB-002', projectId: project.id, type: 'connections', fileName: 'Andheri_Heights_legacy_connections.xlsx', by: 'Operations Admin', at: at2, finishedAt: at2,
    status: 'Completed', counts: { created: 0, updated: 0, skipped: 0, unmatched: q.length }, changes: [],
  }]
  _importQueue = q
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
      geo: { lat: 19.1368, lng: 72.8280 }, popGeo: { lat: 19.1322, lng: 72.8236 }, totalHP: 180, services: 'Both',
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
  seedSplitterTree()
  seedPassivePlant()
  seedFtthLeads()
  seedImportData()
  seedIll()
  seedRack()
  seedMapAndFieldJobs()
  seedDesignVersions()
  seedBom()
  seedProjectTeams()
  _seeding = false
  syncShadow()
  seedAuditTrail()
}

// Project team (spec §7.4 scoping): planners / installation engineers listed
// here see the project even without `viewAllProjects`. userId is the userStore
// id (u17 Kavya Iyer planner, u3 Arjun Kumar installation eng., u4 Preethi
// Nair support eng.).
function seedProjectTeams() {
  const teams = {
    MUM0001: [
      { userId: 'u17', name: 'Kavya Iyer', role: 'Planner' },
      { userId: 'u3', name: 'Arjun Kumar', role: 'Installation engineer' },
      { userId: 'u4', name: 'Preethi Nair', role: 'Support engineer' },
    ],
    MUM0002: [{ userId: 'u17', name: 'Kavya Iyer', role: 'Planner' }],
  }
  _projects = _projects.map(p => ({ ...p, team: teams[p.code] ?? p.team ?? [] }))
}

// ~15 back-dated audit rows with old/new values from every source, so the
// Audit Log and project Audit tab are populated on first load. Written with
// logAudit directly (the live path diffs state; seed state has no "before").
function seedAuditTrail() {
  const m1 = _projects.find(p => p.code === 'MUM0001'), m2 = _projects.find(p => p.code === 'MUM0002')
  if (!m1) return
  const fats = _fats.filter(f => f.projectId === m1.id)
  const fat = fats[0], fat2 = fats[1] ?? fats[0]
  const port = fat && _fatPorts.find(x => x.fatId === fat.id && x.state === 'Free') ? _fatPorts.find(x => x.fatId === fat.id && x.state === 'Free') : _fatPorts.find(x => x.fatId === fat?.id)
  const cable = _cables.find(c => c.projectId === m1.id)
  const core = cable ? _cores.find(c => c.cableId === cable.id) : null
  const circuit = _circuits.find(c => c.projectId === m1.id)
  const tower = _towers.find(t => t.projectId === m1.id)
  const duct = _ducts.find(d => d.projectId === m1.id)
  const spl = _splitters.find(x => x.fatId === fat?.id) ?? _splitters[0]
  const day = (n, hm) => { const d = new Date(); d.setDate(d.getDate() - n); return `${d.toISOString().slice(0, 10)} ${hm}` }
  const row = (n, hm, user, source, action, o) => logAudit({ module: 'FTTH', action, user, source, timestamp: day(n, hm), projectId: o.projectId ?? m1.id, ...o })
  const ch = (field, old, nw) => ({ field, old, new: nw })
  if (port) row(14, '10:12:05', 'kavya@cityline.in', 'Screen', 'Edit', { objectType: 'Port', objectId: port.id, objectCode: `${fat.code} P${port.portNo}`, details: `Port ${fat.code} P${port.portNo} reserved for lead`, changes: [ch('state', 'Free', 'Reserved'), ch('reservedUntil', '—', daysFromNow(-9))] })
  if (fat) row(40, '15:40:11', 'kavya@cityline.in', 'Import', 'Create', { objectType: 'FAT', objectId: fat.id, objectCode: fat.code, details: `FAT ${fat.code} created from Excel import`, changes: [ch('code', '—', fat.code), ch('splitterRatio', '—', fat.splitterRatio ?? '1:8'), ch('status', '—', fat.status ?? 'Installed')] })
  if (fat2) row(33, '11:05:42', 'kavya@cityline.in', 'Screen', 'Edit', { objectType: 'FAT', objectId: fat2.id, objectCode: fat2.code, details: `FAT ${fat2.code} edited`, changes: [ch('status', 'Planned', fat2.status ?? 'Installed'), ch('verified', 'false', 'true')] })
  if (port) row(9, '03:00:00', 'System', 'System', 'Edit', { objectType: 'Port', objectId: port.id, objectCode: `${fat.code} P${port.portNo}`, details: `Reservation expired: FAT ${fat.code} port ${port.portNo} auto-released`, changes: [ch('state', 'Reserved', 'Free'), ch('reservedUntil', daysFromNow(-9), '—')] })
  row(60, '09:30:00', 'anil@cityline.in', 'Screen', 'Edit', { objectType: 'Project', objectId: m1.id, objectCode: m1.code, details: `FTTH project ${m1.code} stage Design → Approval`, changes: [ch('lifecycleStage', 'Design', 'Approval')] })
  row(30, '17:20:00', 'anil@cityline.in', 'Screen', 'Edit', { objectType: 'DesignVersion', objectId: m1.id, objectCode: `${m1.code} v1`, details: `Design v1 approved for ${m1.code}`, changes: [ch('designVersions[1].status', 'In review', 'Approved')] })
  row(5, '12:45:00', 'kavya@cityline.in', 'Screen', 'Edit', { objectType: 'Project', objectId: m1.id, objectCode: m1.code, details: `FTTH project ${m1.code} edited`, changes: [ch('rfsDate', '—', daysFromNow(-5)), ch('notes', '', 'Network built and tested; ready for service.')] })
  if (tower) row(70, '14:10:00', 'kavya@cityline.in', 'Screen', 'Edit', { objectType: 'Tower', objectId: tower.id, objectCode: tower.code, details: `Tower ${tower.code} edited`, changes: [ch('floors', '15', '16'), ch('riserCount', '1', '2')] })
  if (cable) row(22, '10:00:30', 'kavya@cityline.in', 'Import', 'Create', { objectType: 'Cable', objectId: cable.id, objectCode: cable.code, details: `Cable ${cable.code} created from Excel import`, changes: [ch('code', '—', cable.code), ch('fiberCount', '—', String(cable.fiberCount ?? 24))] })
  if (core && cable) row(3, '16:35:12', 'preethi@cityline.in', 'Screen', 'Edit', { objectType: 'Core', objectId: core.id, objectCode: `${cable.code} #${core.no}`, details: `Core ${cable.code} #${core.no} swapped to spare`, changes: [ch('state', 'Used', 'Faulty'), ch('carries', 'Circuit', '—')] })
  if (circuit) row(18, '13:00:00', 'kavya@cityline.in', 'Screen', 'Edit', { objectType: 'Circuit', objectId: circuit.id, objectCode: circuit.code, details: `Circuit ${circuit.code} edited`, changes: [ch('bandwidthMbps', '500', String(circuit.bandwidthMbps ?? 1000)), ch('status', 'Planned', circuit.status ?? 'Active')] })
  if (spl) row(26, '11:40:00', 'kavya@cityline.in', 'Screen', 'Edit', { objectType: 'Splitter', objectId: spl.id, objectCode: spl.code ?? spl.id, details: `Splitter ${spl.code ?? ''} edited`, changes: [ch('ratio', '1:4', spl.ratio ?? '1:8')] })
  if (duct) row(45, '09:15:00', 'kavya@cityline.in', 'API', 'Edit', { objectType: 'Duct', objectId: duct.id, objectCode: duct.code, details: `Duct ${duct.code} capacity updated via API`, changes: [ch('capacityCables', '8', String(duct.capacityCables ?? 10))] })
  row(80, '10:00:00', 'admin@cityline.in', 'Screen', 'Edit', { objectType: 'Settings', objectId: 'ftth-settings', objectCode: 'FTTH settings', projectId: null, details: 'FTTH settings updated', changes: [ch('vacantDropDays', '30', String(_settings.vacantDropDays)), ch('wastageFlagPct', '5', String(_settings.wastageFlagPct ?? 10))] })
  if (m2) row(12, '15:25:00', 'kavya@cityline.in', 'Screen', 'Create', { projectId: m2.id, objectType: 'Project', objectId: m2.id, objectCode: m2.code, details: `FTTH project ${m2.code} created`, changes: [ch('name', '—', m2.name), ch('category', '—', m2.category)] })
}

initSeed()
