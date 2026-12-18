// Data adapters for the FTTH drawings. They read ftthStore (live, or a frozen design-version
// snapshot via getDesignVersions) and return plain objects; all geometry is computed in
// riserLayout.js / rackLayout.js.
import hierarchyStore from '../../../data/hierarchyStore'
import {
  getFtthProject, getFtthSettings, getTower, getFloors, getShafts, getUnits, HP_UNIT_TYPES,
  getFats, getFatUsage, getFatPorts, isDropOverLimit, getCables, getCores, getDucts, getDuctFill,
  getFrames, getFrame, getIllCircuits, getSwitches, getUplinkDiversity, getSplitters, getNetworkTree,
  getRackPlacements, getDesignVersions, traceFat,
} from '../../../data/ftthStore'

export const TIA_HEX = {
  Blue: '#2563eb', Orange: '#f97316', Green: '#16a34a', Brown: '#92400e', Slate: '#64748b', White: '#e5e7eb',
  Red: '#dc2626', Black: '#111827', Yellow: '#eab308', Violet: '#7c3aed', Rose: '#f472b6', Aqua: '#06b6d4',
}
const TIA = Object.keys(TIA_HEX)

export function versionOptions(projectId) {
  const vs = getDesignVersions(projectId)
  const list = [{ key: 'live', label: 'Live' }]
  vs.filter(v => v.status === 'Approved' || v.status === 'Superseded').sort((a, b) => b.no - a.no)
    .forEach(v => list.push({ key: String(v.no), label: `v${v.no} (${v.status.toLowerCase()})` }))
  return list
}

function snapshotOf(projectId, version) {
  if (!version || version === 'live') return null
  return getDesignVersions(projectId).find(v => String(v.no) === String(version))?.snapshot ?? null
}
const snapIdx = (snap, group) => new Map((snap?.[group] ?? []).map(i => [i.key, i.data]))

// ── Tower riser ─────────────────────────────────────────────────────────
export function buildRiserData(projectId, towerId, shaftId, version = 'live') {
  const tower = getTower(towerId)
  const shaft = getShafts(towerId).find(s => s.id === shaftId) ?? getShafts(towerId)[0] ?? null
  if (!tower || !shaft) return null
  const S = getFtthSettings()
  const snap = snapshotOf(projectId, version)
  const sFats = snapIdx(snap, 'fats'), sCables = snapIdx(snap, 'cables'), sCores = snapIdx(snap, 'cores'), sDucts = snapIdx(snap, 'ducts')

  const floorsAll = getFloors(towerId)
  const floorById = new Map(floorsAll.map(f => [f.id, f]))
  const hpUnits = getUnits({ towerId }).filter(u => HP_UNIT_TYPES.includes(u.type))
  const from = floorById.get(shaft.floorFromId), to = floorById.get(shaft.floorToId)
  const floors = floorsAll.map(f => {
    const us = hpUnits.filter(u => u.floorId === f.id)
    return { id: f.id, code: f.code, seq: f.seq, units: us.length, uncovered: us.filter(u => !u.coveringFatId).length, inShaft: (!from || f.seq >= from.seq) && (!to || f.seq <= to.seq) }
  })
  const floorSeq = code => floorsAll.find(f => f.code === code)?.seq

  // Ducts of this shaft
  const labelRe = new RegExp(`^${tower.code}-F\\d+-${shaft.code}-`)
  const ducts = getDucts(projectId).filter(d => d.shaftId === shaft.id).map(d => {
    const sd = sDucts.get(d.code)
    if (snap && !sd) return null
    const fill = sd ? (() => { const used = (sd.cables ? sd.cables.split(',').filter(Boolean).length : 0) + (sd.legacy ?? 0); const pct = sd.capacity ? Math.round((used / sd.capacity) * 100) : 0; return { used, pct, warn: pct > S.ductWarnPct, block: pct > S.ductBlockPct } })() : getDuctFill(d)
    return { id: d.id, code: d.code, sizeMm: sd?.sizeMm ?? d.sizeMm, use: sd?.use ?? d.use, capacity: sd?.capacity ?? d.capacityCables, ...fill }
  }).filter(Boolean)

  // Risers (broadband) and ILL risers on this shaft
  const cablesRaw = getCables(projectId).filter(c => (c.type === 'Riser' || (c.type === 'ILL' && c.service === 'ILL')) && c.shaftId === shaft.id && c.status !== 'Retired')
  const risers = cablesRaw.filter(c => !snap || sCables.has(c.code)).map(c => {
    const live = getCores(c.id)
    const cores = live.map(k => {
      const sc = sCores.get(`${c.code}#${k.no}`)
      return { no: k.no, id: k.id, colour: k.colour ?? TIA[(k.no - 1) % 12], state: sc?.state ?? k.state, feeds: sc?.feeds ?? '' }
    })
    const n = st => cores.filter(k => k.state === st).length
    const frame = c.from?.kind === 'Frame' ? getFrame(c.from.refId) : null
    return {
      id: c.id, code: c.code, fibres: snap ? (sCables.get(c.code)?.fibres ?? c.fiberCount) : c.fiberCount, kind: c.type === 'ILL' ? 'ILL' : 'BB',
      ductId: c.ductId, frame: frame ? { id: frame.id, code: frame.code, ports: frame.ports.length, floorId: frame.location?.floorId ?? null } : null,
      cores, taps: (c.tapPoints ?? []).map(t => ({ fatId: t.fatId, coreIds: t.coreIds })),
      stats: { used: n('Used'), free: n('Free'), spare: n('Dark') + n('Reserved'), faulty: n('Faulty'), total: cores.length },
    }
  })

  // FATs on this shaft
  const usage = f => getFatUsage(f.id)
  const fatsRaw = getFats(projectId).filter(f => f.status !== 'Retired' && f.towerId === towerId && (f.shaftId === shaft.id || (snap && labelRe.test(f.shortLabel))))
  const fats = fatsRaw.filter(f => !snap || (sFats.has(f.shortLabel) && !sFats.get(f.shortLabel).retired)).map(f => {
    const sf = sFats.get(f.shortLabel)
    const servedCodes = sf ? sf.served.split(',').filter(Boolean) : f.servedFloorIds.map(id => floorById.get(id)?.code).filter(Boolean)
    const mount = floorById.get(f.mountFloorId)?.code ?? servedCodes[0] ?? null
    const u = usage(f)
    const total = sf?.ports ?? u.capacity
    const pct = total ? Math.round((u.used / total) * 100) : 0
    const tr = traceFat(f.id)
    const reading = [...(f.powerReadings ?? [])].sort((a, b) => String(b.at).localeCompare(String(a.at)))[0]
    const riser = risers.find(r => r.taps.some(t => t.fatId === f.id))
    const tap = riser?.taps.find(t => t.fatId === f.id)
    const tapCores = tap ? riser.cores.filter(k => tap.coreIds.includes(k.id) || (snap && k.feeds === f.shortLabel)) : []
    return {
      id: f.id, code: f.shortLabel, fullCode: f.code, mount, served: servedCodes.sort((a, b) => (floorSeq(a) ?? 0) - (floorSeq(b) ?? 0)), used: u.used, total, pct,
      level: u.used >= total && total > 0 ? 'full' : pct >= S.fatWarnPct ? 'warn' : 'ok', status: f.status,
      rx: reading ? { dbm: reading.dbm, kind: 'measured' } : tr?.expectedAtFatDbm != null ? { dbm: tr.expectedAtFatDbm, kind: 'expected' } : null,
      longDrops: getFatPorts(f.id).filter(isDropOverLimit).length,
      riserId: riser?.id ?? null, tapCores, noSpare: riser ? riser.stats.free === 0 : true, hasTap: !!tap,
      ratio: f.splitterRatio,
    }
  })

  // ILL circuits ending on this shaft's ILL riser
  const illRiser = risers.find(r => r.kind === 'ILL')
  const circuits = illRiser ? getIllCircuits(projectId).filter(c => c.riserCableId === illRiser.id && c.status !== 'Ceased').map(c => ({ id: c.id, code: c.code, floor: c.terminationBox, status: c.status, coreNos: c.coreIds.map(id => illRiser.cores.find(k => k.id === id)?.no).filter(Boolean) })) : []

  const bb = risers.filter(r => r.kind === 'BB')
  const sum = k => bb.reduce((n, r) => n + r.stats[k], 0)
  const project = getFtthProject(projectId)
  return {
    projectId, projectCode: project?.code ?? '', version, versionLabel: version === 'live' ? 'Live' : `v${version}`, snapshotNote: snap ? 'Cables, cores, ducts and FAT coverage come from the snapshot; port usage and power are live.' : '',
    tower: { id: tower.id, code: tower.code, name: tower.name }, shaft: { id: shaft.id, code: shaft.code, type: shaft.type },
    floors, ducts, risers, fats, circuits,
    summary: { fats: fats.length, used: sum('used'), spare: sum('spare'), free: sum('free'), faulty: sum('faulty'), ductFillPct: ducts.length ? Math.max(...ducts.map(d => d.pct)) : 0 },
    limits: { fatWarnPct: S.fatWarnPct, ductWarnPct: S.ductWarnPct, ductBlockPct: S.ductBlockPct, maxDropLengthM: S.maxDropLengthM },
  }
}

// ── POP rack ────────────────────────────────────────────────────────────
export function popOptions(projectId) {
  const project = getFtthProject(projectId)
  const site = project?.hierarchySiteId ? hierarchyStore.getSites().find(s => s.id === project.hierarchySiteId) : null
  const out = []
  if (site) out.push({ key: `site:${site.id}`, label: site.name })
  const locs = [...new Set(getSwitches(projectId).map(s => s.location).filter(Boolean))]
  locs.forEach(l => out.push({ key: `loc:${l}`, label: l }))
  if (!out.length) out.push({ key: 'project', label: project?.name ?? 'POP' })
  return out
}

export function buildRackData(projectId, popKey, version = 'live') {
  const project = getFtthProject(projectId)
  if (!project) return null
  const S = getFtthSettings()
  const snap = snapshotOf(projectId, version)
  const pos = getRackPlacements()
  const popLoc = popKey?.startsWith('loc:') ? popKey.slice(4) : null
  const place = (key, h) => ({ rackU: pos[key]?.rackU ?? null, rackHeightU: pos[key]?.rackHeightU ?? h })

  const devices = []
  // OLTs (hierarchy site)
  const tree = getNetworkTree(projectId)
  const site = project.hierarchySiteId
  const showOlts = !popLoc && (!!site || popKey === 'project')
  if (showOlts) {
    tree.olts.forEach(({ olt, pons }) => {
      if (!olt) return
      devices.push({
        key: `olt:${olt.id}`, kind: 'OLT', id: olt.id, label: olt.name, sub: olt.model ?? olt.type, ...place(`olt:${olt.id}`, 2),
        ports: pons.map(p => ({ hasS1: p.s1s.length > 0, id: p.summary.ponPortId, no: p.summary.portNumber, label: `PON ${String(p.summary.portNumber).padStart(2, '0')}`, pct: p.summary.pct, used: p.summary.used, level: p.summary.status === 'Free' && p.summary.used === 0 ? 'free' : p.summary.used >= p.summary.effective && p.summary.effective > 0 ? 'full' : p.summary.pct >= S.fatWarnPct ? 'warn' : 'ok' })),
      })
    })
  }
  // Switches
  const diversity = getUplinkDiversity(projectId)
  getSwitches(projectId).filter(sw => !popLoc || sw.location === popLoc).forEach(sw => {
    const circuits = getIllCircuits(projectId)
    devices.push({
      key: `switch:${sw.id}`, kind: 'Switch', id: sw.id, label: sw.code, sub: sw.location, ...place(`switch:${sw.id}`, 1),
      ports: sw.ports.map(p => ({ no: p.no, label: p.name, role: p.role, state: p.state, circuitId: p.circuitId ?? circuits.find(c => c.switchPortRef?.switchId === sw.id && c.switchPortRef.no === p.no)?.id ?? null })),
    })
  })
  // Frames: ODF in POP, entry / IFMS
  const sFrames = snapIdx(snap, 'frames')
  getFrames(projectId).filter(f => (f.kind === 'ODF' && f.location?.kind === 'POP') || f.kind === 'IFMS' || f.kind === 'Entry').forEach(f => {
    if (snap && !sFrames.has(f.code)) return
    const sf = sFrames.get(f.code)
    const patchedSnap = sf?.patched ?? 0
    const ports = f.ports.map((p, i) => ({ no: p.no, tray: p.tray, state: snap && f.ports.length ? (i < patchedSnap ? (f.kind === 'ODF' ? 'Patched' : 'Spliced') : 'Free') : p.state, patchTo: p.patchTo, coreId: p.coreId }))
    devices.push({ key: `frame:${f.id}`, kind: f.kind, id: f.id, label: f.code, sub: `${f.trays} tray${f.trays === 1 ? '' : 's'} × ${f.portsPerTray}`, trays: f.trays, per: f.portsPerTray, ...place(`frame:${f.id}`, f.kind === 'ODF' ? Math.max(1, f.trays) : 1), ports })
  })
  // Splitter shelf (S1s)
  const sSpl = snapIdx(snap, 'splitters')
  const s1s = getSplitters(projectId).filter(s => s.level === 'S1' && (!snap || sSpl.has(s.code)))
  if (s1s.length) {
    devices.push({
      key: `shelf:${projectId}`, kind: 'Shelf', id: projectId, label: 'Splitter shelf', sub: `${s1s.length} S1`, ...place(`shelf:${projectId}`, 1),
      tiles: s1s.map(s => ({ id: s.id, code: s.code, ratio: s.ratio, used: s.outputs.filter(o => o.toSplitterId).length, total: s.outputs.length, ponId: s.inputPonPortId })),
    })
  }
  const s1Total = s1s.reduce((n, s) => n + s.outputs.length, 0), s1Used = s1s.reduce((n, s) => n + s.outputs.filter(o => o.toSplitterId).length, 0)
  const ponPorts = devices.filter(d => d.kind === 'OLT').flatMap(d => d.ports)
  const swPorts = devices.filter(d => d.kind === 'Switch').flatMap(d => d.ports)
  const odfPorts = devices.filter(d => d.kind === 'ODF').flatMap(d => d.ports)
  const roles = {}
  swPorts.forEach(p => { roles[p.role] = (roles[p.role] ?? 0) + 1 })
  const shared = diversity.filter(d => d.shared.length)
  return {
    projectId, projectCode: project.code, popKey, version, versionLabel: version === 'live' ? 'Live' : `v${version}`,
    snapshotNote: snap ? 'ODF / FMS / splitters come from the snapshot (patched counts only); OLTs and the switch are live.' : '',
    totalU: S.rackUnits ?? 42, devices,
    tree,
    summary: {
      ponUsed: ponPorts.filter(p => p.hasS1 || p.used > 0).length, ponFree: ponPorts.filter(p => !p.hasS1 && p.used === 0).length, ponTotal: ponPorts.length,
      roles, hasSwitch: swPorts.length > 0, odfUsedPct: odfPorts.length ? Math.round((odfPorts.filter(p => p.state !== 'Free').length / odfPorts.length) * 100) : 0, odfTotal: odfPorts.length,
      s1Used, s1Free: s1Total - s1Used, diversity: !diversity.length ? 'none' : shared.length ? 'shared' : diversity.every(d => d.complete) ? 'ok' : 'incomplete',
      diversityNote: shared.map(d => `${d.switchCode}: ${d.shared.map(s => `${s.element} ${s.value}`).join(', ')}`).join(' · '),
    },
  }
}

// What a PON port lights up: its S1, the ODF ports patched to that S1, the feeder cables and the FATs.
export function ponHighlight(data, ponPortId) {
  if (!ponPortId) return null
  const s1s = getSplitters(data.projectId).filter(s => s.level === 'S1' && s.inputPonPortId === ponPortId)
  const s1Ids = new Set(s1s.map(s => s.id))
  const ports = new Set(), cables = new Set()
  getFrames(data.projectId).forEach(f => f.ports.forEach(p => {
    if (p.patchTo?.kind === 'S1' && s1Ids.has(p.patchTo.refId)) {
      ports.add(`${f.id}:${p.no}`)
      if (p.coreId) { const c = getCables(data.projectId).find(cb => getCores(cb.id).some(k => k.id === p.coreId)); if (c) cables.add(c.id) }
    }
  }))
  const fatIds = new Set()
  getFats(data.projectId).forEach(f => { if (f.linkedPonPortId === ponPortId) fatIds.add(f.id) })
  return { ponPortId, s1Ids, ports, cables, fatIds, s1Codes: s1s.map(s => s.code), cableCodes: [...cables].map(id => getCables(data.projectId).find(c => c.id === id)?.code).filter(Boolean) }
}
