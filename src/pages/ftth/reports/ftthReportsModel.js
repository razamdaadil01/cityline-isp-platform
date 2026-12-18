// FTTH Reports (spec §7.2) — pure functions over ftthStore (plus customers, tickets and
// inventory reads). Every report's `compute(ctx)` returns:
//   { kpis, columns, rows, summary, charts?, views?, quick? ... }
// rows may carry `children` (drill-down) and `_link` (a Fix / open link).
import { visibleProjects } from '../../../utils/ftthAccess'
import {
  getFtthProjects, getFtthProject, getTowers, getTower, getFloors, getFloor, getUnits, HP_UNIT_TYPES,
  getFats, getFatPorts, getFatUsage, isDropOverLimit, getPonSummaries, getFtthSettings,
  traceFat, getCables, getCableStats, getDucts, getDuctFill,
  getIllCircuits, getSwitches, getUplinkDiversity,
  getBoms, getBomReconciliation, getImportQueue, isUnverified, fatActiveBlockers, describePonPort,
} from '../../../data/ftthStore'
import { getAllCustomers } from '../../../data/customersData'
import { getTickets, CLOSED_STATUSES } from '../../../data/ticketsStore'
import { getProductAvailability } from '../../../data/inventoryLedger'

// ── Registry ────────────────────────────────────────────────────────────
export const REPORTS = [
  { slug: 'capacity', name: 'Capacity', summary: 'HP, FATs, ports used / reserved / vacant / free and utilisation per project and tower.', users: 'Sales, Planning, Operations', salesAccess: true },
  { slug: 'fat-utilisation', name: 'FAT utilisation', summary: 'Every FAT with used/total ports, reserved, vacant, faulty and long drops.', users: 'Operations, Field engineers' },
  { slug: 'pon-utilisation', name: 'PON utilisation', summary: 'Subscribers per PON against effective capacity, cap and free S1 outputs.', users: 'NOC, Planning' },
  { slug: 'penetration', name: 'Penetration', summary: 'Connected units / HP by project, tower and floor with a heat-map and low take-up floors.', users: 'Sales, Management', salesAccess: true },
  { slug: 'power-exceptions', name: 'Power exceptions', summary: 'FATs and ONTs measured worse than planned by more than 2 dB or below the Rx threshold.', users: 'Field engineers, NOC' },
  { slug: 'core-duct', name: 'Core & duct utilisation', summary: 'Free / spare / used / faulty cores per cable and fill % per duct against the 40 / 60 bands.', users: 'Planning, Operations' },
  { slug: 'ill', name: 'ILL', summary: 'Circuits per site, bandwidth sold, switch port use and path diversity per POP.', users: 'Enterprise sales, NOC' },
  { slug: 'faults', name: 'Faults', summary: 'FTTH tickets by root cause, FAT, PON and tower; repeat faults and MTTR.', users: 'Support, Operations' },
  { slug: 'bom', name: 'BoM & material', summary: 'Planned vs issued vs used vs returned material, wastage flags and store stock.', users: 'Stores, Project managers' },
  { slug: 'data-quality', name: 'Data quality', summary: 'Unverified links, FATs missing GIS / photo / power reading and unmatched import rows.', users: 'Data admins, Project managers' },
]
export const getReport = slug => REPORTS.find(r => r.slug === slug) ?? null

export function canViewReport(slug, { all, sales }) {
  if (all) return true
  const r = getReport(slug)
  return !!(sales && r?.salesAccess)
}

// ── Helpers ─────────────────────────────────────────────────────────────
const r1 = n => Math.round(n * 10) / 10
const pctOf = (a, b) => (b ? Math.round((a / b) * 100) : 0)
const dayMs = 864e5

export function scopeProjects(ctx) {
  const all = visibleProjects(getFtthProjects())
  const ids = ctx.projectIds ?? []
  return ids.length ? all.filter(p => ids.includes(p.id)) : all
}

export function towerOptions(ctx) {
  return scopeProjects(ctx).flatMap(p => getTowers(p.id).map(t => ({ id: t.id, label: `${p.code} · ${t.code}`, projectId: p.id })))
}

const inRange = (iso, ctx) => {
  if (!iso) return true
  const t = new Date(iso).getTime()
  if (ctx.from && t < new Date(ctx.from).getTime()) return false
  if (ctx.to && t > new Date(ctx.to).getTime() + dayMs - 1) return false
  return true
}

// FATs in scope (project + tower filter), excluding Retired.
function fatsInScope(ctx) {
  return scopeProjects(ctx).flatMap(p => getFats(p.id)).filter(f => f.status !== 'Retired' && (!ctx.towerId || f.towerId === ctx.towerId))
}

function portCounts(fatIds) {
  const c = { total: 0, used: 0, reserved: 0, vacant: 0, free: 0, faulty: 0, active: 0 }
  fatIds.forEach(id => {
    const ports = getFatPorts(id)
    const fat = ports.length
    c.total += fat
    ports.forEach(p => {
      if (p.state === 'Active' || p.state === 'Suspended') c.used += 1
      else if (p.state === 'Reserved') c.reserved += 1
      else if (p.state === 'Vacant') c.vacant += 1
      else if (p.state === 'Faulty') c.faulty += 1
      else c.free += 1
    })
  })
  c.utilPct = pctOf(c.used + c.reserved + c.vacant, c.total)
  return c
}

const col = (key, label, extra = {}) => ({ key, label, ...extra })
const fmtDbm = v => (v == null ? '—' : `${(Math.round(Number(v) * 10) / 10).toFixed(1).replace('-', '−')} dBm`)
const fmtDay = iso => (iso ? new Date(iso).toISOString().slice(0, 10) : '—')

function lines(title, kpis, extra = []) {
  return [title, ...kpis.map(k => `${k.label}: ${k.value}`), ...extra].join('\n')
}

// ── 1. Capacity ─────────────────────────────────────────────────────────
function capacity(ctx) {
  const rows = []
  const chart = []
  scopeProjects(ctx).forEach(p => {
    const towers = getTowers(p.id).filter(t => !ctx.towerId || t.id === ctx.towerId)
    const children = towers.map(t => {
      const fats = getFats(p.id).filter(f => f.towerId === t.id && f.status !== 'Retired')
      const pc = portCounts(fats.map(f => f.id))
      const hp = getUnits({ towerId: t.id }).filter(u => HP_UNIT_TYPES.includes(u.type)).length
      chart.push({ name: `${p.code} ${t.code}`, Used: pc.used, Reserved: pc.reserved, Vacant: pc.vacant, Free: pc.free })
      return { id: t.id, name: `Tower ${t.code}`, level: 'Tower', project: p.code, hp, fats: fats.length, total: pc.total, used: pc.used, reserved: pc.reserved, vacant: pc.vacant, free: pc.free, pct: pc.utilPct }
    })
    if (!children.length && ctx.towerId) return
    const sum = k => children.reduce((n, c) => n + c[k], 0)
    const total = sum('total'), occ = sum('used') + sum('reserved') + sum('vacant')
    rows.push({ id: p.id, name: p.code, level: 'Project', project: p.name, hp: sum('hp'), fats: sum('fats'), total, used: sum('used'), reserved: sum('reserved'), vacant: sum('vacant'), free: sum('free'), pct: pctOf(occ, total), children, _link: `/ftth/projects/${p.id}` })
  })
  const tot = k => rows.reduce((n, r) => n + r[k], 0)
  const kpis = [
    { label: 'Homes passed', value: tot('hp') }, { label: 'FATs', value: tot('fats') }, { label: 'Total ports', value: tot('total') },
    { label: 'Free ports', value: tot('free') }, { label: 'Utilisation', value: `${pctOf(tot('used') + tot('reserved') + tot('vacant'), tot('total'))}%` },
  ]
  return {
    kpis, rows, charts: { capacity: chart },
    columns: [col('name', 'Project / tower'), col('level', 'Level'), col('project', 'Project'), col('hp', 'HP', { num: true }), col('fats', 'FATs', { num: true }), col('total', 'Total ports', { num: true }), col('used', 'Used', { num: true }), col('reserved', 'Reserved', { num: true }), col('vacant', 'Vacant', { num: true }), col('free', 'Free', { num: true }), col('pct', '% utilisation', { num: true, suffix: '%' })],
    summary: lines('FTTH capacity', kpis, rows.map(r => `${r.name}: ${r.used + r.reserved + r.vacant}/${r.total} ports (${r.pct}%), HP ${r.hp}`)),
  }
}

// ── 2. FAT utilisation ──────────────────────────────────────────────────
function fatUtilisation(ctx) {
  const S = getFtthSettings()
  const rows = fatsInScope(ctx).map(f => {
    const u = getFatUsage(f.id)
    const ports = getFatPorts(f.id)
    const tower = getTower(f.towerId)
    const floor = getFloor(f.mountFloorId)
    const proj = getFtthProject(f.projectId)
    return {
      id: f.id, fat: f.code, tower: `${tower?.code ?? '—'}${floor ? ` / ${floor.code}` : ''}`, project: proj?.code ?? '', pon: f.linkedPonPortId ? describePonPort(f.linkedPonPortId) : '—',
      ratio: f.splitterRatio ?? '—', usedTotal: `${u.used}/${u.capacity}`, used: u.used, pct: u.pct, reserved: u.byState.Reserved, vacant: u.byState.Vacant, faulty: u.faulty,
      longDrops: ports.filter(isDropOverLimit).length, _link: `/ftth/projects/${f.projectId}/fats-ports`,
    }
  })
  const kpis = [
    { label: 'FATs', value: rows.length }, { label: `Over ${S.fatWarnPct}%`, value: rows.filter(r => r.pct >= S.fatWarnPct).length },
    { label: 'Full', value: rows.filter(r => r.pct >= 100).length }, { label: `Drops over ${S.maxDropLengthM} m`, value: rows.reduce((n, r) => n + r.longDrops, 0) },
    { label: 'Faulty ports', value: rows.reduce((n, r) => n + r.faulty, 0) },
  ]
  return {
    kpis, rows,
    quick: [
      { key: 'over80', label: `Over ${S.fatWarnPct}%`, test: r => r.pct >= S.fatWarnPct },
      { key: 'full', label: 'Full', test: r => r.pct >= 100 },
      { key: 'drops', label: `Drops over ${S.maxDropLengthM} m`, test: r => r.longDrops > 0 },
    ],
    columns: [col('fat', 'FAT'), col('project', 'Project'), col('tower', 'Tower / floor'), col('pon', 'PON'), col('ratio', 'Ratio'), col('usedTotal', 'Used / total', { sortKey: 'used' }), col('pct', '%', { num: true, suffix: '%' }), col('reserved', 'Reserved', { num: true }), col('vacant', 'Vacant', { num: true }), col('faulty', 'Faulty', { num: true }), col('longDrops', 'Long drops', { num: true })],
    summary: lines('FAT utilisation', kpis),
  }
}

// ── 3. PON utilisation ──────────────────────────────────────────────────
function ponUtilisation(ctx) {
  const S = getFtthSettings()
  const rows = scopeProjects(ctx).flatMap(p => getPonSummaries(p.id).map(s => ({
    id: s.ponPortId, project: p.code, olt: s.oltName, pon: `PON ${String(s.portNumber).padStart(2, '0')}`, label: `${p.code} ${s.oltName} P${s.portNumber}`, subscribers: s.used, effective: s.effective, cap: s.cap,
    pct: s.pct, s1: s.s1Ratio ?? '—', s2: s.s2Ratio ?? '—', outputsFree: s.outputsFree, outputsTotal: s.outputsTotal, status: s.status, _link: `/ftth/projects/${p.id}/network`,
  })))
  const kpis = [
    { label: 'PON ports', value: rows.length }, { label: 'Subscribers', value: rows.reduce((n, r) => n + r.subscribers, 0) },
    { label: `PONs over ${S.fatWarnPct}%`, value: rows.filter(r => r.pct >= S.fatWarnPct).length }, { label: 'Free S1 outputs', value: rows.reduce((n, r) => n + r.outputsFree, 0) },
  ]
  return {
    kpis, rows, charts: { pon: rows.map(r => ({ name: r.label, Utilisation: r.pct })), warnPct: S.fatWarnPct },
    quick: [{ key: 'over80', label: `PONs over ${S.fatWarnPct}%`, test: r => r.pct >= S.fatWarnPct }],
    columns: [col('project', 'Project'), col('olt', 'OLT'), col('pon', 'PON'), col('subscribers', 'Subscribers', { num: true }), col('effective', 'Effective capacity', { num: true }), col('cap', 'PON cap', { num: true }), col('pct', '%', { num: true, suffix: '%' }), col('s1', 'S1'), col('s2', 'S2'), col('outputsFree', 'Free S1 outputs', { num: true }), col('status', 'Status')],
    summary: lines('PON utilisation', kpis),
  }
}

// ── 4. Penetration ──────────────────────────────────────────────────────
function penetration(ctx) {
  const rows = []
  const heat = []
  const low = []
  scopeProjects(ctx).forEach(p => {
    const towers = getTowers(p.id).filter(t => !ctx.towerId || t.id === ctx.towerId)
    const floorKeys = []
    const cells = {}
    const towerRows = towers.map(t => {
      const floors = getFloors(t.id)
      const units = getUnits({ towerId: t.id }).filter(u => HP_UNIT_TYPES.includes(u.type))
      const floorRows = floors.map(f => {
        const fu = units.filter(u => u.floorId === f.id)
        const conn = fu.filter(u => u.status === 'Connected').length
        const pct = pctOf(conn, fu.length)
        if (!floorKeys.includes(f.code)) floorKeys.push(f.code)
        cells[`${f.code}|${t.code}`] = fu.length ? { pct: r1((conn / fu.length) * 100), hp: fu.length, connected: conn } : null
        if (fu.length && (conn / fu.length) * 100 < 10) low.push({ id: f.id, project: p.code, tower: t.code, floor: f.code, hp: fu.length, connected: conn, pct: r1((conn / fu.length) * 100) })
        return { id: f.id, name: `Floor ${f.code}`, level: 'Floor', project: p.code, hp: fu.length, connected: conn, leads: fu.filter(u => u.status === 'Lead').length, pct: fu.length ? r1((conn / fu.length) * 100) : 0 }
      })
      const conn = units.filter(u => u.status === 'Connected').length
      return { id: t.id, name: `Tower ${t.code}`, level: 'Tower', project: p.code, hp: units.length, connected: conn, leads: units.filter(u => u.status === 'Lead').length, pct: units.length ? r1((conn / units.length) * 100) : 0, children: floorRows }
    })
    const hp = towerRows.reduce((n, r) => n + r.hp, 0), conn = towerRows.reduce((n, r) => n + r.connected, 0)
    rows.push({ id: p.id, name: p.code, level: 'Project', project: p.name, hp, connected: conn, leads: towerRows.reduce((n, r) => n + r.leads, 0), pct: hp ? r1((conn / hp) * 100) : 0, children: towerRows, _link: `/ftth/projects/${p.id}/tower-grid` })
    heat.push({ projectId: p.id, project: p.code, towers: towers.map(t => t.code), floors: [...floorKeys].reverse(), cells })
  })
  const hp = rows.reduce((n, r) => n + r.hp, 0), conn = rows.reduce((n, r) => n + r.connected, 0)
  const kpis = [
    { label: 'Homes passed', value: hp }, { label: 'Connected', value: conn }, { label: 'Penetration', value: `${hp ? r1((conn / hp) * 100) : 0}%` },
    { label: 'Leads in pipeline', value: rows.reduce((n, r) => n + r.leads, 0) }, { label: 'Low take-up floors', value: low.length },
  ]
  return {
    kpis, rows, heat, low,
    columns: [col('name', 'Project / tower / floor'), col('level', 'Level'), col('project', 'Project'), col('hp', 'HP', { num: true }), col('connected', 'Connected', { num: true }), col('leads', 'Leads', { num: true }), col('pct', '% connected', { num: true, suffix: '%' })],
    summary: lines('FTTH penetration', kpis, rows.map(r => `${r.name}: ${r.connected}/${r.hp} (${r.pct}%)`)),
  }
}

// ── 5. Power exceptions ─────────────────────────────────────────────────
function powerExceptions(ctx) {
  const P = getFtthSettings().power
  const THRESH_DB = 2
  const rows = []
  const points = []
  fatsInScope(ctx).forEach(fat => {
    const lastReading = [...(fat.powerReadings ?? [])].sort((a, b) => String(b.at).localeCompare(String(a.at)))[0] ?? null
    const proj = getFtthProject(fat.projectId)
    const t = traceFat(fat.id)
    if (t && t.measuredRxDbm != null && t.expectedAtFatDbm != null) {
      points.push({ name: fat.code, expected: t.expectedAtFatDbm, measured: t.measuredRxDbm, bad: t.deltaDb < -THRESH_DB })
      if (t.deltaDb < -THRESH_DB || t.measuredRxDbm < P.rxWarnDbm) {
        rows.push({ id: `fat-${fat.id}`, object: `FAT ${fat.code}`, type: 'FAT', project: proj?.code ?? '', expected: t.expectedAtFatDbm, measured: t.measuredRxDbm, delta: t.deltaDb, threshold: `${THRESH_DB} dB / ${fmtDbm(P.rxWarnDbm)}`, lastReading: fmtDay(lastReading?.at), engineer: lastReading?.engineer ?? '—', _link: `/ftth/projects/${fat.projectId}/fats-ports` })
      }
    }
    getFatPorts(fat.id).filter(p => p.lastRxDbm != null && ['Active', 'Suspended', 'Reserved', 'Vacant'].includes(p.state)).forEach(port => {
      const tr = traceFat(fat.id, { port })
      if (!tr || tr.expectedRxDbm == null) return
      const delta = Math.round((port.lastRxDbm - tr.expectedRxDbm) * 100) / 100
      points.push({ name: `${fat.code} P${port.portNo}`, expected: tr.expectedRxDbm, measured: port.lastRxDbm, bad: delta < -THRESH_DB || port.lastRxDbm < P.rxWarnDbm })
      if (delta < -THRESH_DB || port.lastRxDbm < P.rxWarnDbm) {
        rows.push({ id: `ont-${port.id}`, object: `ONT ${fat.code} · port ${port.portNo}${port.ontSerial ? ` (${port.ontSerial})` : ''}`, type: 'ONT', project: proj?.code ?? '', expected: tr.expectedRxDbm, measured: port.lastRxDbm, delta, threshold: `${THRESH_DB} dB / ${fmtDbm(P.rxWarnDbm)}`, lastReading: fmtDay(port.activatedAt ?? lastReading?.at), engineer: lastReading?.engineer ?? '—', _link: `/ftth/projects/${fat.projectId}/fats-ports` })
      }
    })
  })
  rows.forEach(r => { r.expectedTxt = fmtDbm(r.expected); r.measuredTxt = fmtDbm(r.measured); r.deltaTxt = `${r.delta >= 0 ? '+' : '−'}${Math.abs(r.delta).toFixed(1)} dB` })
  rows.sort((a, b) => a.delta - b.delta)
  const kpis = [
    { label: 'Exceptions', value: rows.length }, { label: 'FATs', value: rows.filter(r => r.type === 'FAT').length }, { label: 'ONTs', value: rows.filter(r => r.type === 'ONT').length },
    { label: 'Worst delta', value: rows.length ? `${rows[0].delta.toFixed(1).replace('-', '−')} dB` : '—' },
  ]
  return {
    kpis, rows, charts: { scatter: points },
    columns: [col('object', 'Object'), col('project', 'Project'), col('expectedTxt', 'Expected', { sortKey: 'expected' }), col('measuredTxt', 'Measured', { sortKey: 'measured' }), col('deltaTxt', 'Delta', { sortKey: 'delta' }), col('threshold', 'Threshold'), col('lastReading', 'Last reading'), col('engineer', 'Engineer')],
    exportMap: { Expected: 'expected', Measured: 'measured', Delta: 'delta' },
    summary: lines('Power exceptions', kpis, rows.slice(0, 10).map(r => `${r.object}: measured ${fmtDbm(r.measured)} vs expected ${fmtDbm(r.expected)}`)),
  }
}

// ── 6. Core & duct utilisation ──────────────────────────────────────────
function coreDuct(ctx) {
  const S = getFtthSettings()
  const rows = []
  scopeProjects(ctx).forEach(p => {
    getCables(p.id).forEach(c => {
      const s = getCableStats(c.id)
      rows.push({ id: `c-${c.id}`, item: c.code, kind: 'Cable', project: p.code, total: s.total, used: s.used, free: s.free, spare: s.dark, faulty: s.faulty, pct: s.pct, status: s.warn ? 'Warn' : 'OK', _link: `/ftth/projects/${p.id}/network` })
    })
    getDucts(p.id).forEach(d => {
      const f = getDuctFill(d)
      rows.push({ id: `d-${d.id}`, item: d.code, kind: 'Duct', project: p.code, total: d.capacityCables, used: f.used, free: Math.max(0, d.capacityCables - f.used), spare: 0, faulty: 0, pct: f.pct, status: f.block ? `Block > ${S.ductBlockPct}%` : f.warn ? `Warn > ${S.ductWarnPct}%` : 'OK', _link: `/ftth/projects/${p.id}/network` })
    })
  })
  const cab = rows.filter(r => r.kind === 'Cable'), duc = rows.filter(r => r.kind === 'Duct')
  const kpis = [
    { label: 'Cables', value: cab.length }, { label: 'Free cores', value: cab.reduce((n, r) => n + r.free, 0) }, { label: 'Faulty cores', value: cab.reduce((n, r) => n + r.faulty, 0) },
    { label: `Ducts over ${S.ductWarnPct}%`, value: duc.filter(r => r.status !== 'OK').length }, { label: 'Ducts', value: duc.length },
  ]
  return {
    kpis, rows,
    quick: [
      { key: 'cables', label: 'Cables', test: r => r.kind === 'Cable' }, { key: 'ducts', label: 'Ducts', test: r => r.kind === 'Duct' },
      { key: 'flag', label: 'Warn / block', test: r => r.status !== 'OK' },
    ],
    columns: [col('item', 'Cable / duct'), col('kind', 'Kind'), col('project', 'Project'), col('total', 'Cores / capacity', { num: true }), col('used', 'Used', { num: true }), col('free', 'Free', { num: true }), col('spare', 'Spare (dark)', { num: true }), col('faulty', 'Faulty', { num: true }), col('pct', '%', { num: true, suffix: '%' }), col('status', 'Status')],
    summary: lines('Core & duct utilisation', kpis),
  }
}

// ── 7. ILL ──────────────────────────────────────────────────────────────
function illReport(ctx) {
  const rows = []
  scopeProjects(ctx).forEach(p => {
    const switches = getSwitches(p.id)
    if (!switches.length) return
    const circuits = getIllCircuits(p.id)
    const div = getUplinkDiversity(p.id)
    switches.forEach(sw => {
      const mine = circuits.filter(c => c.switchPortRef?.switchId === sw.id)
      const live = mine.filter(c => c.status === 'Active')
      const ill = sw.ports.filter(x => x.role === 'ILL-customer')
      const d = div.find(x => x.switchId === sw.id)
      const diversity = !d ? 'No uplink paths' : !d.complete ? 'Incomplete' : d.shared.length ? `Shared: ${d.shared.map(s => s.element).join(', ')}` : 'Diverse'
      rows.push({
        id: sw.id, site: p.name, project: p.code, pop: sw.location || sw.code, sw: sw.code, circuits: mine.length, active: live.length,
        bandwidth: live.reduce((n, c) => n + (Number(c.bandwidthMbps) || 0), 0), portsUsed: ill.filter(x => x.state !== 'Free').length, portsTotal: ill.length,
        portsText: `${ill.filter(x => x.state !== 'Free').length}/${ill.length}`, diversity, _link: `/ftth/projects/${p.id}/network`,
      })
    })
  })
  const kpis = [
    { label: 'Sites / POPs', value: rows.length }, { label: 'Circuits', value: rows.reduce((n, r) => n + r.circuits, 0) },
    { label: 'Bandwidth sold (Mbps)', value: rows.reduce((n, r) => n + r.bandwidth, 0) }, { label: 'Diversity warnings', value: rows.filter(r => r.diversity !== 'Diverse').length },
  ]
  return {
    kpis, rows,
    columns: [col('site', 'Site'), col('project', 'Project'), col('pop', 'POP'), col('sw', 'Switch'), col('circuits', 'Circuits', { num: true }), col('active', 'Active', { num: true }), col('bandwidth', 'Bandwidth sold (Mbps)', { num: true }), col('portsText', 'ILL ports used / total', { sortKey: 'portsUsed' }), col('diversity', 'Path diversity (V9)')],
    summary: lines('ILL', kpis, rows.map(r => `${r.site} / ${r.sw}: ${r.circuits} circuits, ${r.bandwidth} Mbps, ports ${r.portsText}, ${r.diversity}`)),
  }
}

// ── 8. Faults ───────────────────────────────────────────────────────────
export const FAULT_VIEWS = [
  { key: 'tickets', label: 'Tickets' }, { key: 'cause', label: 'Root cause' }, { key: 'fat', label: 'By FAT' },
  { key: 'pon', label: 'By PON' }, { key: 'tower', label: 'By tower' }, { key: 'repeat', label: 'Repeat faults' },
]

function faultTickets(ctx) {
  const scope = new Set(scopeProjects(ctx).map(p => p.id))
  // customer → port → FAT chain, via the FTTH link on the customer or the port's own customerId.
  const portByCustomer = new Map()
  scopeProjects(ctx).forEach(p => getFats(p.id).forEach(f => getFatPorts(f.id).forEach(port => { if (port.customerId) portByCustomer.set(port.customerId, { port, fat: f }) })))
  const cust = new Map(getAllCustomers().map(c => [c.id, c]))
  const out = []
  getTickets().forEach(t => {
    const cid = t.customerId ?? t.accountNumber
    const c = cust.get(cid)
    const hit = portByCustomer.get(cid) ?? null
    const ftthProject = c?.ftth?.projectId
    if (!hit && !(ftthProject && scope.has(ftthProject))) return
    if (!inRange(t.createdAt, ctx)) return
    const fat = hit?.fat ?? null
    if (ctx.towerId && fat?.towerId !== ctx.towerId) return
    const closed = CLOSED_STATUSES.includes(t.status)
    const resolvedAt = t.resolution?.resolvedAt ?? (closed ? t.updatedAt : null)
    const hours = closed && resolvedAt ? Math.max(0, (new Date(resolvedAt) - new Date(t.createdAt)) / 36e5) : null
    out.push({
      id: t.id, ticket: t.id, customer: t.customerName, customerId: cid, status: t.status, closed, category: t.category, priority: t.priority,
      cause: t.resolution?.rootCause || t.category || 'Unknown', fatId: fat?.id ?? null, fat: fat?.code ?? '—', ponId: fat?.linkedPonPortId ?? null,
      pon: fat?.linkedPonPortId ? describePonPort(fat.linkedPonPortId) : '—', tower: fat ? (getTower(fat.towerId)?.code ?? '—') : '—',
      created: fmtDay(t.createdAt), createdAt: t.createdAt, resolved: fmtDay(resolvedAt), hours: hours == null ? null : r1(hours), project: getFtthProject(fat?.projectId ?? ftthProject)?.code ?? '',
      _link: `/support/tickets/${t.id}`,
    })
  })
  return out
}

function groupRows(list, keyFn, labelKey) {
  const m = new Map()
  list.forEach(t => { const k = keyFn(t); if (!m.has(k)) m.set(k, []); m.get(k).push(t) })
  return [...m.entries()].map(([k, g]) => {
    const closed = g.filter(t => t.hours != null)
    return { id: `${labelKey}-${k}`, key: k, count: g.length, open: g.filter(t => !t.closed).length, closedCount: closed.length, mttr: closed.length ? r1(closed.reduce((n, t) => n + t.hours, 0) / closed.length) : null }
  }).sort((a, b) => b.count - a.count)
}

export function repeatFaults(tickets) {
  const out = []
  const scan = (type, keyFn) => {
    const m = new Map()
    tickets.forEach(t => { const k = keyFn(t); if (k && k !== '—') { if (!m.has(k)) m.set(k, []); m.get(k).push(t) } })
    m.forEach((g, k) => {
      const s = [...g].sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt))
      let best = []
      for (let i = 0; i < s.length; i++) {
        const win = s.filter(t => { const d = new Date(t.createdAt) - new Date(s[i].createdAt); return d >= 0 && d <= 30 * dayMs })
        if (win.length > best.length) best = win
      }
      if (best.length >= 2) out.push({ id: `${type}-${k}`, type, key: k, count: best.length, first: fmtDay(best[0].createdAt), last: fmtDay(best[best.length - 1].createdAt), tickets: best.map(t => t.ticket).join(', ') })
    })
  }
  scan('FAT', t => t.fat)
  scan('Customer', t => t.customerId)
  return out.sort((a, b) => b.count - a.count)
}

function faults(ctx) {
  const tickets = faultTickets(ctx)
  const closed = tickets.filter(t => t.hours != null)
  const mttr = closed.length ? r1(closed.reduce((n, t) => n + t.hours, 0) / closed.length) : null
  const repeat = repeatFaults(tickets)
  const causeRows = groupRows(tickets, t => t.cause, 'cause')
  const kpis = [
    { label: 'FTTH tickets', value: tickets.length }, { label: 'Open', value: tickets.filter(t => !t.closed).length },
    { label: 'MTTR (hours)', value: mttr ?? '—' }, { label: 'Repeat faults', value: repeat.length },
  ]
  const grp = (keyFn, label) => ({
    columns: [col('key', label), col('count', 'Tickets', { num: true }), col('open', 'Open', { num: true }), col('closedCount', 'Closed', { num: true }), col('mttr', 'MTTR (h)', { num: true })],
    rows: groupRows(tickets, keyFn, label).map(r => ({ ...r, mttr: r.mttr ?? '—' })),
  })
  const views = {
    tickets: { columns: [col('ticket', 'Ticket'), col('customer', 'Customer'), col('project', 'Project'), col('category', 'Category'), col('cause', 'Root cause'), col('fat', 'FAT'), col('pon', 'PON'), col('tower', 'Tower'), col('status', 'Status'), col('created', 'Opened'), col('resolved', 'Closed'), col('hours', 'Hours', { num: true })], rows: tickets },
    cause: grp(t => t.cause, 'Root cause'), fat: grp(t => t.fat, 'FAT'), pon: grp(t => t.pon, 'PON'), tower: grp(t => t.tower, 'Tower'),
    repeat: { columns: [col('type', 'Type'), col('key', 'FAT / customer'), col('count', 'Tickets in 30 days', { num: true }), col('first', 'First'), col('last', 'Last'), col('tickets', 'Tickets')], rows: repeat },
  }
  const v = views[ctx.view] ? ctx.view : 'tickets'
  return {
    kpis, views: FAULT_VIEWS, view: v, columns: views[v].columns, rows: views[v].rows,
    charts: { causes: causeRows.map(r => ({ name: r.key, Tickets: r.count })) },
    summary: lines('FTTH faults', kpis, causeRows.slice(0, 8).map(r => `${r.key}: ${r.count}`)),
    emptyMessage: 'No FTTH-linked tickets in this scope.',
  }
}

// ── 9. BoM & material ───────────────────────────────────────────────────
function bomReport(ctx) {
  const wasteFlag = getFtthSettings().wastageFlagPct
  const rows = []
  scopeProjects(ctx).forEach(p => {
    const boms = getBoms(p.id)
    const bom = boms.find(b => b.status === 'Issued') ?? boms[0]
    if (!bom) return
    getBomReconciliation(p.id, bom.id).rows.forEach(r => {
      const code = r.line.itemCode
      const stock = code && code !== 'Unmapped' ? getProductAvailability(code) : null
      rows.push({
        id: `${bom.id}-${r.line.key}`, project: p.code, item: r.line.description, group: r.line.group, unit: r.line.unit, bomStatus: bom.status, planned: r.line.designQty, issued: r.issued, used: r.installed, returned: r.returned,
        wastage: r.wastage, wastagePct: r.wastagePct, flag: r.flagged ? `Over ${wasteFlag}%` : '', stock: stock == null ? '—' : stock, _link: `/ftth/projects/${p.id}/bom`,
      })
    })
  })
  const kpis = [
    { label: 'BoM lines', value: rows.length }, { label: 'Issued lines', value: rows.filter(r => r.issued > 0).length },
    { label: `Wastage over ${wasteFlag}%`, value: rows.filter(r => r.flag).length }, { label: 'Unmapped items', value: rows.filter(r => r.stock === '—').length },
  ]
  return {
    kpis, rows,
    quick: [{ key: 'flag', label: `Wastage over ${wasteFlag}%`, test: r => !!r.flag }],
    columns: [col('project', 'Project'), col('item', 'Item'), col('group', 'Group'), col('unit', 'Unit'), col('planned', 'Planned', { num: true }), col('issued', 'Issued', { num: true }), col('used', 'Used', { num: true }), col('returned', 'Returned', { num: true }), col('wastage', 'Wastage', { num: true }), col('wastagePct', 'Wastage %', { num: true, suffix: '%' }), col('flag', 'Flag'), col('stock', 'Store stock', { num: true })],
    summary: lines('BoM & material', kpis),
  }
}

// ── 10. Data quality ────────────────────────────────────────────────────
export const DQ_TYPES = ['Unverified customer link', 'Unverified FAT', 'FAT without GIS point', 'FAT without photo', 'FAT without power reading', 'Unmatched import row']

function dataQuality(ctx) {
  const rows = []
  scopeProjects(ctx).forEach(p => {
    const fix = tab => `/ftth/projects/${p.id}/${tab}`
    getFats(p.id).filter(f => f.status !== 'Retired' && (!ctx.towerId || f.towerId === ctx.towerId)).forEach(f => {
      const tw = getTower(f.towerId)?.code ?? '—'
      const add = (type, detail, link) => rows.push({ id: `${type}-${f.id}${detail}`, type, project: p.code, object: `FAT ${f.code}`, tower: tw, detail, _link: link ?? fix('fats-ports') })
      if (isUnverified(f)) add('Unverified FAT', 'Imported FAT not yet field-verified')
      const miss = fatActiveBlockers(f)
      if (miss.includes('geo location')) add('FAT without GIS point', 'No latitude / longitude', `${fix('fats-ports')}?fat=${f.id}&gis=1`)
      if (miss.includes('photo')) add('FAT without photo', 'No FAT photo uploaded')
      if (!(f.powerReadings ?? []).length) add('FAT without power reading', 'No optical power reading recorded')
      getFatPorts(f.id).filter(x => x.customerId && isUnverified(x)).forEach(x => rows.push({ id: `link-${x.id}`, type: 'Unverified customer link', project: p.code, object: `${f.code} · port ${x.portNo}`, tower: tw, detail: `Customer ${x.customerId} linked from import`, _link: fix('fats-ports') }))
    })
    getImportQueue(p.id).forEach(q => rows.push({ id: `q-${q.id}`, type: 'Unmatched import row', project: p.code, object: q.id ?? 'Queue item', tower: '—', detail: q.reason ?? q.note ?? 'Waiting for a manual match', _link: fix('import') }))
  })
  const n = t => rows.filter(r => r.type === t).length
  const kpis = [
    { label: 'Open issues', value: rows.length }, { label: 'Unverified links', value: n('Unverified customer link') }, { label: 'Unverified FATs', value: n('Unverified FAT') },
    { label: 'Missing GIS / photo', value: n('FAT without GIS point') + n('FAT without photo') }, { label: 'Unmatched imports', value: n('Unmatched import row') },
  ]
  return {
    kpis, rows,
    quick: DQ_TYPES.map(t => ({ key: t, label: t, test: r => r.type === t })),
    columns: [col('type', 'Issue'), col('project', 'Project'), col('object', 'Object'), col('tower', 'Tower'), col('detail', 'Detail'), col('fix', 'Fix', { link: true })],
    summary: lines('FTTH data quality', kpis),
  }
}

const COMPUTE = {
  capacity, 'fat-utilisation': fatUtilisation, 'pon-utilisation': ponUtilisation, penetration, 'power-exceptions': powerExceptions,
  'core-duct': coreDuct, ill: illReport, faults, bom: bomReport, 'data-quality': dataQuality,
}

export function computeReport(slug, ctx = {}) {
  const fn = COMPUTE[slug]
  if (!fn) return null
  return { ...fn(ctx), computedAt: new Date().toISOString() }
}

// Flatten (drill-down children included) into export rows keyed by column label.
export function toExportRows(result) {
  const flat = []
  const walk = (list, depth) => list.forEach(r => { flat.push({ r, depth }); if (r.children) walk(r.children, depth + 1) })
  walk(result.rows, 0)
  return flat.map(({ r }) => {
    const o = {}
    result.columns.forEach(c => {
      if (c.link) { o[c.label] = r._link ?? ''; return }
      const raw = c.sortKey && typeof r[c.sortKey] === 'number' && ['Expected', 'Measured', 'Delta'].includes(c.label) ? r[c.sortKey] : r[c.key]
      o[c.label] = raw ?? ''
    })
    return o
  })
}
