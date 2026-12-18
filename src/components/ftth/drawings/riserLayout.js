// Pure layout maths for the tower riser drawing: data (drawingData.buildRiserData) in,
// plain geometry out. Floors run bottom (B1 / GF) to top (TR); one row per floor.
import { TIA_HEX } from './drawingData'

export const ROW_H = 44
export const HEADER_H = 84
export const LABEL_W = 56
const FAT_W = 172
const LADDER_W = 70
const LANE = 26

export const LEVEL_STYLE = {
  ok: { fill: '#dcfce7', stroke: '#16a34a' },
  warn: { fill: '#fef3c7', stroke: '#d97706' },
  full: { fill: '#fee2e2', stroke: '#dc2626' },
}
export const USE_COLOUR = { BB: '#9ca3af', ILL: '#a855f7' }

const fmtDbm = v => `${(Math.round(Number(v) * 10) / 10).toFixed(1).replace('-', '−')}`

export function coreDot(core) {
  const colour = TIA_HEX[core.colour] ?? '#64748b'
  if (core.state === 'Faulty') return { kind: 'faulty', colour: '#dc2626' }
  if (core.state === 'Used') return { kind: 'active', colour }
  return { kind: 'spare', colour }
}

export function layoutRiser(data, { showIssues = true, highlight = {} } = {}) {
  const n = data.floors.length
  const rowIndex = new Map(data.floors.map((f, i) => [f.code, i]))
  const rowY = i => HEADER_H + (n - 1 - i) * ROW_H
  const centreOf = code => { const i = rowIndex.get(code); return i == null ? null : rowY(i) + ROW_H / 2 }
  const bodyTop = HEADER_H, bodyBottom = HEADER_H + n * ROW_H

  // lanes: one per duct, extra lanes for risers that are not in any duct
  const shaftX = LABEL_W + 12
  const lanes = new Map()
  data.ducts.forEach((d, i) => lanes.set(d.id, shaftX + 18 + i * LANE))
  let extra = data.ducts.length
  const laneOfRiser = new Map()
  const inLane = new Map()
  data.risers.forEach(r => {
    let x = r.ductId && lanes.has(r.ductId) ? lanes.get(r.ductId) : null
    if (x == null) { x = shaftX + 18 + extra * LANE; extra += 1 }
    const k = inLane.get(x) ?? 0
    inLane.set(x, k + 1)
    laneOfRiser.set(r.id, x + k * 7)
  })
  const shaftW = Math.max(96, 18 + Math.max(extra, 1) * LANE + 8)
  const shaft = { x: shaftX, y: bodyTop - 4, w: shaftW, h: n * ROW_H + 8, dim: data.floors.filter(f => !f.inShaft).map(f => ({ y: rowY(rowIndex.get(f.code)), h: ROW_H })) }

  const x0 = shaftX + shaftW + 12
  const fatX = x0 + LADDER_W + 8

  // FAT boxes (stack side by side if several share a mount floor)
  const slotOf = new Map(), perMount = new Map()
  data.fats.forEach(f => { const k = perMount.get(f.mount) ?? 0; perMount.set(f.mount, k + 1); slotOf.set(f.id, k) })
  const maxSlots = Math.max(1, ...perMount.values())
  const fats = [], ladders = [], taps = [], brackets = []
  data.fats.forEach(f => {
    const yc = centreOf(f.mount)
    if (yc == null) return
    const slot = slotOf.get(f.id)
    const x = fatX + slot * (FAT_W + 10)
    const st = LEVEL_STYLE[f.level]
    const riser = data.risers.find(r => r.id === f.riserId)
    const pill = f.rx ? { text: `${f.rx.kind === 'expected' ? 'exp ' : ''}${fmtDbm(f.rx.dbm)} dBm`, kind: f.rx.kind } : null
    fats.push({
      id: f.id, x, y: yc - (ROW_H - 10) / 2, w: FAT_W, h: ROW_H - 10, fat: f, fill: st.fill, stroke: st.stroke, pill,
      warnV6: showIssues && (f.noSpare || !f.hasTap), drops: showIssues ? f.longDrops : 0, highlight: highlight.fatId === f.id,
      tip: `${f.code} · ${f.used}/${f.total} ports (${f.pct}%)${f.rx ? ` · ${f.rx.kind === 'measured' ? 'measured' : 'expected'} ${fmtDbm(f.rx.dbm)} dBm` : ''}${f.longDrops ? ` · ${f.longDrops} drop(s) over ${data.limits.maxDropLengthM} m` : ''}${f.hasTap ? '' : ' · no riser tap'}${f.noSpare && f.hasTap ? ' · no spare core on the riser (V6)' : ''}`,
    })
    if (riser) {
      const rx = laneOfRiser.get(riser.id)
      taps.push({ x: rx, y: yc, fatId: f.id })
      const dots = f.tapCores.map((k, i) => {
        const d = coreDot(k)
        return { cx: x0 + 10 + i * 13, cy: yc, ...d, no: k.no, colourName: k.colour, state: k.state, highlight: highlight.coreNo === k.no && highlight.riserId === riser.id, tip: `${riser.code} core ${String(k.no).padStart(2, '0')} · ${k.colour} · ${k.state}${k.state === 'Used' ? ' → S2' : ''}` }
      })
      let spare = null, warn = null
      const nextX = x0 + 10 + dots.length * 13
      if (!f.noSpare) spare = { cx: nextX, cy: yc, colour: '#64748b', tip: `Spare core available on ${riser.code} (${riser.stats.free} free)` }
      else if (showIssues) warn = { x: nextX, y: yc, tip: `V6: no spare core left on ${riser.code} for ${f.code}` }
      ladders.push({ x1: rx, x2: fatX, y: yc, dots, spare, warn, fatId: f.id, riserId: riser.id })
    }
    // coverage bracket
    const idx = f.served.map(c => rowIndex.get(c)).filter(i => i != null)
    if (idx.length) {
      const top = rowY(Math.max(...idx)) + 4, bottom = rowY(Math.min(...idx)) + ROW_H - 4
      brackets.push({ fatId: f.id, y1: top, y2: bottom, yc, slot, label: f.served.length > 1 ? `${f.served[0]}–${f.served[f.served.length - 1]}` : f.served[0] ?? '', tip: `${f.code} serves floors ${f.served.join(', ')}` })
    }
  })
  // lane assignment: overlapping brackets move one lane right
  const laneEnds = []
  brackets.sort((a, b) => a.y1 - b.y1).forEach(b => {
    let l = laneEnds.findIndex(end => end <= b.y1 - 2)
    if (l < 0) { l = laneEnds.length; laneEnds.push(0) }
    laneEnds[l] = b.y2
    b.lane = l
  })
  const bracketBase = fatX + maxSlots * (FAT_W + 10) + 4
  brackets.forEach(b => { b.x = bracketBase + b.lane * 13 })
  const bracketEnd = bracketBase + Math.max(1, laneEnds.length) * 13 + 10

  // bands for floors with units but no covering FAT
  const bands = data.floors.map((f, i) => ({ code: f.code, y: rowY(i), uncovered: f.uncovered, units: f.units }))
    .filter(b => b.uncovered > 0)
    .map(b => ({ ...b, show: showIssues, tip: `${b.code}: ${b.uncovered} of ${b.units} unit(s) not covered by any FAT` }))

  // FMS / IFMS boxes under the shaft (one per distinct frame)
  const frames = []
  data.risers.forEach(r => {
    const code = r.frame?.code ?? (r.kind === 'ILL' ? 'IFMS' : 'FMS')
    if (!frames.some(f => f.code === code)) frames.push({ code, ports: r.frame?.ports ?? 0, kind: r.kind, frameId: r.frame?.id ?? null })
  })
  const fmsY = bodyBottom + 14
  const fmsW = 132
  const fms = frames.map((f, i) => ({ ...f, x: shaftX + i * (fmsW + 8) - 6, y: fmsY, w: fmsW, h: 38, tip: `${f.code} · ${f.ports} ports` }))

  // riser cables
  const risers = data.risers.map(r => {
    const x = laneOfRiser.get(r.id)
    const tapYs = taps.filter(t => data.fats.find(f => f.id === t.fatId)?.riserId === r.id).map(t => t.y)
    const illYs = r.kind === 'ILL' ? data.circuits.map(c => centreOf(c.floor)).filter(v => v != null) : []
    const top = [...tapYs, ...illYs].length ? Math.min(...tapYs, ...illYs) : bodyTop + 6
    return {
      id: r.id, x, y1: fmsY, y2: top, colour: r.kind === 'ILL' ? '#7c3aed' : '#1e3a8a', label: `${r.code} · ${r.fibres}F`,
      tip: `${r.code} · ${r.fibres}F · ${r.stats.used} used / ${r.stats.free} free / ${r.stats.spare} spare / ${r.stats.faulty} faulty`,
      highlight: highlight.riserId === r.id,
    }
  })

  // ILL termination boxes
  const ill = []
  data.circuits.forEach(c => {
    const yc = centreOf(c.floor)
    if (yc == null) return
    const riser = data.risers.find(r => r.kind === 'ILL')
    const rx = riser ? laneOfRiser.get(riser.id) : shaftX + 20
    const k = ill.filter(b => b.floor === c.floor).length
    ill.push({ id: c.id, floor: c.floor, x: x0 + k * 126, y: yc - 13, w: 118, h: 26, rx, yc, label: c.code, tip: `${c.code} · termination box on floor ${c.floor} · cores ${c.coreNos.map(v => String(v).padStart(2, '0')).join('+')} · ${c.status}` })
  })

  // duct labels / fill
  const ducts = data.ducts.map(d => ({
    id: d.id, x: lanes.get(d.id), y1: bodyTop, y2: bodyBottom, colour: USE_COLOUR[d.use] ?? '#9ca3af', label: `${d.sizeMm}mm ${d.use}`, pct: d.pct,
    badge: showIssues && (d.block || d.warn) ? (d.block ? 'block' : 'warn') : null, tip: `${d.code} · ${d.sizeMm} mm ${d.use} · ${d.used}/${d.capacity} cables (${d.pct}%)${d.block ? ` · over ${data.limits.ductBlockPct}% (V11 block)` : d.warn ? ` · over ${data.limits.ductWarnPct}% (V11 warn)` : ''}`,
  }))

  // riser core pool (all cores, header strip)
  const pool = data.risers.map((r, i) => ({
    id: r.id, y: 16 + i * 16, label: `${r.code}`, x: x0,
    dots: r.cores.map((k, j) => ({ cx: x0 + 118 + j * 11, cy: 16 + i * 16, ...coreDot(k), tip: `${r.code} core ${String(k.no).padStart(2, '0')} · ${k.colour} · ${k.state}` })),
  }))
  const poolW = pool.length ? 118 + Math.max(...data.risers.map(r => r.cores.length)) * 11 + 12 : 0

  const rows = data.floors.map((f, i) => ({ code: f.code, y: rowY(i), h: ROW_H, alt: i % 2 === 0 }))
  const fmsEnd = fms.length ? fms[fms.length - 1].x + fmsW + 10 : 0
  const illEnd = ill.length ? Math.max(...ill.map(b => b.x + b.w)) + 10 : 0
  const width = Math.max(bracketEnd, poolW + x0, fmsEnd, illEnd, 420)
  const height = fmsY + 38 + 90 // legend below
  return { width, height, rows, shaft, ducts, fms, risers, taps, ladders, fats, brackets, bands, ill, pool, x0, fatX, bodyTop, bodyBottom, legendY: fmsY + 56 }
}
