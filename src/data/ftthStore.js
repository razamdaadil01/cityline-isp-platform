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
}

initSeed()
