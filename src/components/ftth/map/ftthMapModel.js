// Pure helpers for the FTTH network map and the field-engineer view. They read ftthStore
// (plus tickets / installations / customers) and return plain objects for the map components.
import { visibleProjects } from '../../../utils/ftthAccess'
import {
  getFtthProjects, getFtthProject, getProjectCapacity, getProjectFatSummary, getPonSummaries, getFats, getFatPorts, getFatUsage,
  getFatGis, getPopGeo, getChambers, getUplinkRoutes, getUplinkDiversity, getSwitches, getIllCircuits, getTowers, getTower, getFloor,
  getShafts, getUnit, getFatPort, traceFat, getNetworkTree, getFtthSettings, getProjectPonPorts,
} from '../../../data/ftthStore'
import { getAllCustomers } from '../../../data/customersData'
import { getTickets, CLOSED_STATUSES } from '../../../data/ticketsStore'
import { getInstallations, FIELD_ENGINEERS } from '../../../data/installationsStore'

export const BAND_COLOUR = { green: '#16a34a', amber: '#f59e0b', red: '#dc2626', gray: '#9ca3af' }
export const BUDGET_COLOUR = { Pass: '#16a34a', Marginal: '#f59e0b', Fail: '#dc2626' }
export const MAP_CENTER = [19.12, 72.85]

// Project band: <50 green, 50–80 amber, >80 red.
export const projectBand = pct => (pct > 80 ? 'red' : pct >= 50 ? 'amber' : 'green')
// FAT band: <80 green, ≥80 amber, full red.
export const fatBand = (pct, full) => (full ? 'red' : pct >= getFtthSettings().fatWarnPct ? 'amber' : 'green')

export const navigateUrl = (lat, lng) => `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`

const dayOf = iso => (iso ? String(iso).slice(0, 10) : '')

// customerId → { fat, port } for every FAT port that has a customer.
function portIndex(projectIds) {
  const m = new Map()
  projectIds.forEach(pid => getFats(pid).forEach(f => getFatPorts(f.id).forEach(p => { if (p.customerId) m.set(p.customerId, { fat: f, port: p }) })))
  return m
}

export function ftthTickets(projectIds = visibleProjects(getFtthProjects()).map(p => p.id)) {
  const idx = portIndex(projectIds)
  const cust = new Map(getAllCustomers().map(c => [c.id, c]))
  return getTickets().map(t => {
    const cid = t.customerId ?? t.accountNumber
    const hit = idx.get(cid)
    const projectId = hit?.fat.projectId ?? cust.get(cid)?.ftth?.projectId ?? null
    if (!hit && !projectId) return null
    if (projectId && !projectIds.includes(projectId)) return null
    return { ticket: t, fat: hit?.fat ?? null, port: hit?.port ?? null, projectId, open: !CLOSED_STATUSES.includes(t.status), customerId: cid }
  }).filter(Boolean)
}

export function buildMapModel({ stage = '', band = '', onlyFaults = false, projectId = '' } = {}) {
  const S = getFtthSettings()
  const allProjects = visibleProjects(getFtthProjects())
  const scoped = projectId ? allProjects.filter(p => p.id === projectId) : allProjects
  const tix = ftthTickets(allProjects.map(p => p.id)).filter(x => x.open)
  const faultsByFat = new Map(), faultsByProject = new Map()
  tix.forEach(x => {
    if (x.fat) faultsByFat.set(x.fat.id, (faultsByFat.get(x.fat.id) ?? 0) + 1)
    if (x.projectId) faultsByProject.set(x.projectId, (faultsByProject.get(x.projectId) ?? 0) + 1)
  })

  const projects = [], pops = [], fats = [], noGis = []
  scoped.forEach(p => {
    const cap = getProjectCapacity(p.id)
    const sum = getProjectFatSummary(p.id)
    const ponMax = Math.max(0, ...getPonSummaries(p.id).map(s => s.pct))
    const openFaults = faultsByProject.get(p.id) ?? 0
    const b = projectBand(sum.utilPct)
    const hasGeo = p.geo?.lat != null && p.geo?.lng != null && p.geo.lat !== ''
    const row = {
      id: p.id, code: p.code, name: p.name, stage: p.lifecycleStage, lat: hasGeo ? Number(p.geo.lat) : null, lng: hasGeo ? Number(p.geo.lng) : null,
      hp: cap.hp || Number(p.totalHP) || 0, connectedPct: cap.penetrationPct, utilPct: sum.utilPct, ponPct: ponMax, openFaults, band: b,
    }
    const keep = (!stage || row.stage === stage) && (!band || row.band === band) && (!onlyFaults || openFaults > 0)
    if (keep && hasGeo) projects.push(row)

    // POP
    const popGeo = getPopGeo(p.id)
    const tree = getNetworkTree(p.id)
    const ponPorts = getProjectPonPorts(p.id)
    const olts = tree.olts.map(({ olt, pons }) => ({ name: olt?.name ?? '?', used: pons.filter(x => x.s1s.length || x.summary.used > 0).length, free: pons.filter(x => !x.s1s.length && x.summary.used === 0).length }))
    const div = getUplinkDiversity(p.id)
    const hasEquipment = ponPorts.length > 0 || getSwitches(p.id).length > 0
    if (popGeo && hasEquipment && keep) {
      pops.push({ projectId: p.id, code: p.code, name: popGeo.name, lat: popGeo.lat, lng: popGeo.lng, olts, switches: getSwitches(p.id).map(s => s.code), shared: div.some(d => d.shared.length), sharedNote: div.filter(d => d.shared.length).map(d => `${d.switchCode}: ${d.shared.map(s => `${s.element} ${s.value}`).join(', ')}`).join(' · '), diversity: !div.length ? 'none' : div.some(d => d.shared.length) ? 'shared' : 'ok' })
    }

    // FATs
    getFats(p.id).filter(f => f.status !== 'Retired').forEach(f => {
      const u = getFatUsage(f.id)
      const g = getFatGis(f)
      const tr = traceFat(f.id)
      const reading = [...(f.powerReadings ?? [])].sort((a, b2) => String(b2.at).localeCompare(String(a.at)))[0] ?? null
      const full = u.capacity > 0 && u.used >= u.capacity
      const fRow = {
        id: f.id, code: f.shortLabel, fullCode: f.code, projectId: p.id, projectCode: p.code, tower: getTower(f.towerId)?.code ?? '', lat: g?.lat ?? null, lng: g?.lng ?? null,
        used: u.used, total: u.capacity, pct: u.pct, level: fatBand(u.pct, full), budget: tr?.budget?.result ?? null, reading: reading ? { dbm: reading.dbm, at: reading.at } : null, openFaults: faultsByFat.get(f.id) ?? 0,
      }
      if (!g) noGis.push({ id: f.id, code: f.shortLabel, projectId: p.id, projectCode: p.code, tower: fRow.tower })
      else if (!onlyFaults || fRow.openFaults > 0) fats.push(fRow)
    })
  })

  // open-fault badges: on the FAT when it has a point, else on the project
  const faultBadges = []
  fats.filter(f => f.openFaults > 0).forEach(f => faultBadges.push({ key: `f-${f.id}`, lat: f.lat, lng: f.lng, count: f.openFaults, label: f.code, projectId: f.projectId }))
  projects.filter(pr => pr.openFaults > 0 && !fats.some(f => f.projectId === pr.id && f.openFaults > 0)).forEach(pr => faultBadges.push({ key: `p-${pr.id}`, lat: pr.lat, lng: pr.lng, count: pr.openFaults, label: pr.code, projectId: pr.id }))

  // ILL layer
  const routes = scoped.flatMap(p => getUplinkRoutes(p.id).map(r => ({ ...r, projectId: p.id })))
  const chambers = scoped.flatMap(p => {
    const used = new Map()
    getUplinkRoutes(p.id).forEach(r => { if (r.chamber) used.set(r.chamber, (used.get(r.chamber) ?? 0) + 1) })
    return getChambers(p.id).map(c => ({ ...c, projectId: p.id, shared: (used.get(c.code) ?? 0) > 1, inUse: used.has(c.code) }))
  })
  const terminations = scoped.flatMap(p => {
    const t = getTowers(p.id)[0]
    const base = t?.entryGeo?.lat != null ? { lat: Number(t.entryGeo.lat), lng: Number(t.entryGeo.lng) } : null
    return base ? getIllCircuits(p.id).filter(c => c.status !== 'Ceased').map((c, i) => ({ id: c.id, code: c.code, projectId: p.id, floor: c.terminationBox, lat: base.lat + 0.00008 * (i + 1), lng: base.lng + 0.00006 * (i + 1) })) : []
  })

  const allFats = scoped.flatMap(p => getFats(p.id).filter(f => f.status !== 'Retired'))
  return {
    projects, pops, fats, noGis, faultBadges, routes, chambers, terminations,
    summary: { projects: projects.length, pops: pops.length, fatsMapped: allFats.length - noGis.length, fatsTotal: allFats.length, openFaults: scoped.reduce((n, p) => n + (faultsByProject.get(p.id) ?? 0), 0) },
    stages: [...new Set(allProjects.map(p => p.lifecycleStage))], limits: S,
  }
}

// Fly-to target for the search box: project code / name, FAT code, customer id.
export function searchMap(model, q) {
  const s = String(q ?? '').trim().toLowerCase()
  if (!s) return null
  const pr = model.projects.find(p => p.code.toLowerCase() === s || p.name.toLowerCase().includes(s) || p.code.toLowerCase().includes(s))
  const fat = model.fats.find(f => f.code.toLowerCase() === s || f.fullCode?.toLowerCase() === s) ?? model.fats.find(f => f.code.toLowerCase().includes(s))
  if (fat) return { lat: fat.lat, lng: fat.lng, zoom: 19, label: `FAT ${fat.code}`, fatId: fat.id }
  const cust = getAllCustomers().find(c => String(c.id).toLowerCase() === s)
  if (cust) {
    const hit = [...portIndex(visibleProjects(getFtthProjects()).map(p => p.id)).entries()].find(([id]) => String(id).toLowerCase() === s)?.[1]
    const g = hit ? getFatGis(hit.fat) : null
    if (g) return { lat: g.lat, lng: g.lng, zoom: 19, label: `${cust.name} · FAT ${hit.fat.shortLabel}`, fatId: hit.fat.id }
  }
  if (pr) return { lat: pr.lat, lng: pr.lng, zoom: 17, label: pr.code, projectId: pr.id }
  return { notFound: true }
}

// ── Field engineer ──────────────────────────────────────────────────────
export function engineerForUser(user) {
  return FIELD_ENGINEERS.find(e => e.userId === user?.id) ?? null
}

const timeOf = v => (/^\d{1,2}:\d{2}/.test(String(v ?? '')) ? String(v).padStart(5, '0').slice(0, 5) : '23:59')
const PRIO = { High: 'red', Medium: 'amber', Low: 'green', P1: 'red', P2: 'red', P3: 'amber', P4: 'green' }

export function buildFieldJobs(engineer, date) {
  if (!engineer) return { jobs: [], start: null }
  const projectIds = visibleProjects(getFtthProjects()).map(p => p.id)
  const jobs = []
  const place = fat => {
    const g = getFatGis(fat)
    if (g) return { lat: g.lat, lng: g.lng, fromEntry: false }
    const t = getTower(fat.towerId)
    return t?.entryGeo?.lat != null ? { lat: Number(t.entryGeo.lat), lng: Number(t.entryGeo.lng), fromEntry: true } : { lat: null, lng: null, fromEntry: false }
  }
  getInstallations().filter(i => i.ftth?.fatId && i.slotDate === date && i.status !== 'Cancelled'
    && (i.engineerId === engineer.id || String(i.engineerName ?? '').includes(engineer.name))).forEach(i => {
    const fat = getFats(i.ftth.projectId).find(f => f.id === i.ftth.fatId)
    if (!fat) return
    const port = getFatPort(i.ftth.portId)
    const unit = getUnit(i.ftth.unitId)
    jobs.push({
      id: `inst-${i.id}`, kind: 'Installation', title: `New connection · ${i.customerName}`, customer: i.customerName, customerId: null, unit: unit?.code ?? '—', fatId: fat.id, fatCode: fat.shortLabel, portNo: port?.portNo ?? null,
      time: timeOf(i.slotTime), slot: i.slot, status: i.status, priority: PRIO[i.priority] ?? 'amber', priorityLabel: i.priority, openTo: `/installations/${i.id}`, ...place(fat), projectId: fat.projectId,
    })
  })
  ftthTickets(projectIds).filter(x => x.open && x.fat && (x.ticket.assignedTechnician === engineer.name || x.ticket.technicianVisit?.technicians?.includes(engineer.name))).forEach(x => {
    const t = x.ticket
    const visit = t.technicianVisit
    const visitDay = visit?.visitDate ?? dayOf(t.createdAt)
    if (visitDay !== date) return
    const power = /power|optical|signal/i.test(`${t.subject} ${t.subcategory}`)
    jobs.push({
      id: `tkt-${t.id}`, kind: power ? 'Power check' : 'Fault', title: `${power ? 'Power check' : 'Fault'} · ${t.customerName}`, customer: t.customerName, customerId: x.customerId, unit: getUnit(x.port?.unitId)?.code ?? '—', fatId: x.fat.id, fatCode: x.fat.shortLabel,
      portNo: x.port?.portNo ?? null, time: timeOf(visit?.visitTime), slot: '', status: t.status, priority: PRIO[t.priority] ?? 'amber', priorityLabel: t.priority, openTo: `/support/tickets/${t.id}`, ...place(x.fat), projectId: x.fat.projectId, ticketId: t.id,
    })
  })
  jobs.sort((a, b) => a.time.localeCompare(b.time))
  const pid = jobs[0]?.projectId
  const start = pid ? getPopGeo(pid) : null
  return { jobs, start }
}

const dist = (a, b) => Math.hypot(a.lat - b.lat, (a.lng - b.lng) * Math.cos((a.lat * Math.PI) / 180))

// Simple nearest-neighbour order from the start point; jobs without a point go last (by time).
export function optimiseOrder(jobs, start) {
  const withPt = jobs.filter(j => j.lat != null), without = jobs.filter(j => j.lat == null)
  const out = []
  let cur = start ? { lat: start.lat, lng: start.lng } : withPt[0] ?? null
  const left = [...withPt]
  while (left.length) {
    let bi = 0
    if (cur) left.forEach((j, i) => { if (dist(cur, j) < dist(cur, left[bi])) bi = i })
    const [j] = left.splice(bi, 1)
    out.push(j)
    cur = j
  }
  return [...out, ...without]
}

// FAT detail for the field drawer.
export function fatDrawerInfo(fatId, projectId) {
  const fat = getFats(projectId).find(f => f.id === fatId)
  if (!fat) return null
  const u = getFatUsage(fat.id)
  const tr = traceFat(fat.id)
  const g = getFatGis(fat)
  const riserHop = tr?.hops?.find(h => h.type === 'Riser')
  return {
    fat, code: fat.code, shortLabel: fat.shortLabel, floor: getFloor(fat.mountFloorId)?.code ?? '—', shaft: getShafts(fat.towerId).find(s => s.id === fat.shaftId)?.code ?? '—',
    photo: fat.photoName || '—', free: u.free, total: u.capacity, expected: tr?.expectedAtFatDbm ?? null, riserCore: riserHop ? `${riserHop.code}${riserHop.detail ? ` · ${riserHop.detail}` : ''}` : '—', gis: g,
  }
}
