import { forwardRef, useMemo } from 'react'
import { layoutRack, RACK_X, RACK_W, U_H, TOP, ROLE_COLOUR, FRAME_PORT_COLOUR, PON_COLOUR } from './rackLayout'

const FONT = 'Inter, system-ui, sans-serif'

// Read-only rack elevation. onSelect(type, payload): 'pon' | 'odfPort' | 'switchPort' | 's1' | 'frame'.
const RackDrawing = forwardRef(function RackDrawing({ data, highlight = null, zoom = 1, interactive = true, onSelect, maxWidth = null }, ref) {
  const L = useMemo(() => layoutRack(data, { highlight }), [data, highlight])
  const cur = interactive ? { cursor: 'pointer' } : undefined
  const pick = (type, payload) => (interactive && onSelect ? () => onSelect(type, payload) : undefined)
  const w = maxWidth ?? L.width * zoom
  const h = maxWidth ? (L.height * maxWidth) / L.width : L.height * zoom

  return (
    <svg ref={ref} xmlns="http://www.w3.org/2000/svg" viewBox={`0 0 ${L.width} ${L.height}`} width={w} height={h}
      fontFamily={FONT} style={interactive ? undefined : { pointerEvents: 'none' }}>
      <rect x={0} y={0} width={L.width} height={L.height} fill="#ffffff" />
      <text x={8} y={16} fontSize={12} fontWeight={700} fill="#111827">{data.projectCode} · POP rack · {L.totalU}U · {data.versionLabel}</text>

      <rect x={RACK_X - 6} y={TOP - 4} width={RACK_W + 12} height={L.totalU * U_H + 8} rx={4} fill="#f9fafb" stroke="#374151" strokeWidth={1.6} />
      {L.slots.map(s => (
        <g key={s.u}>
          <line x1={RACK_X} x2={RACK_X + RACK_W} y1={s.y} y2={s.y} stroke="#e5e7eb" strokeWidth={0.6} />
          <text x={RACK_X - 10} y={s.y + U_H / 2 + 3} fontSize={8.5} fill="#9ca3af" textAnchor="end">{s.u}</text>
        </g>
      ))}

      {L.devices.map(d => (
        <g key={d.key}>
          <title>{`${d.label} · U${d.rackU}${d.rackHeightU > 1 ? `–${d.rackU + d.rackHeightU - 1}` : ''}${L.conflicts.has(d.key) ? ' · overlaps another device' : ''}`}</title>
          <rect x={d.x + 1} y={d.y + 1} width={d.w - 2} height={d.h - 2} rx={3} fill={d.fill} stroke={L.conflicts.has(d.key) ? '#dc2626' : d.stroke} strokeWidth={L.conflicts.has(d.key) ? 2 : 1.2} />
          <text x={d.labelX} y={d.y + (d.h > U_H ? 18 : 15)} fontSize={10.5} fontWeight={700} fill="#111827" style={cur} onClick={d.kind === 'ODF' || d.kind === 'IFMS' || d.kind === 'Entry' ? pick('frame', { frameId: d.id }) : undefined}>{d.label}</text>
          <text x={d.labelX} y={d.y + (d.h > U_H ? 32 : 26)} fontSize={8.5} fill="#6b7280">{d.sub}</text>

          {d.chips?.map((c, i) => (
            <g key={i} style={cur} onClick={d.kind === 'OLT' ? pick('pon', { id: c.id, no: c.no }) : c.role === 'ILL-customer' ? pick('switchPort', { switchId: d.id, no: c.no, circuitId: c.circuitId }) : undefined}>
              <title>{c.tip}</title>
              {c.hl && <rect x={c.x - 3} y={c.y - 3} width={c.s + 6} height={c.s + 6} rx={4} fill="none" stroke="#2563eb" strokeWidth={2.4} />}
              <rect x={c.x} y={c.y} width={c.s} height={c.s} rx={2} fill={c.colour} opacity={c.state === 'Free' && d.kind === 'Switch' ? 0.55 : 1} />
              {d.kind === 'OLT' && <text x={c.x + c.s / 2} y={c.y + c.s + 8} fontSize={6.5} textAnchor="middle" fill="#6b7280">{c.no}</text>}
            </g>
          ))}

          {d.rows?.map((r, ri) => r.map(c => (
            <g key={`${ri}-${c.no}`} style={cur} onClick={pick('odfPort', { frameId: d.id, no: c.no })}>
              <title>{c.tip}</title>
              {c.hl && <rect x={c.x - 2} y={c.y - 2} width={c.s + 4} height={c.s + 4} rx={3} fill="none" stroke="#2563eb" strokeWidth={2.2} />}
              <rect x={c.x} y={c.y} width={c.s} height={c.s} rx={2} fill={c.colour} />
            </g>
          )))}

          {d.tiles?.map(t => (
            <g key={t.id} style={cur} onClick={pick('s1', { id: t.id })}>
              <title>{t.tip}</title>
              {t.hl && <rect x={t.x - 2} y={t.y - 2} width={t.w + 4} height={t.h + 4} rx={5} fill="none" stroke="#2563eb" strokeWidth={2.4} />}
              <rect x={t.x} y={t.y} width={t.w} height={t.h} rx={3} fill="#fef9c3" stroke="#a16207" strokeWidth={1} />
              <text x={t.x + 4} y={t.y + t.h / 2 + 3} fontSize={8} fill="#713f12">{t.code.replace(/^S1-/, '')} · {t.ratio} · {t.used}/{t.total}</text>
            </g>
          ))}
        </g>
      ))}

      <g transform={`translate(${RACK_X},${L.legendY})`} fontSize={8.5} fill="#4b5563">
        {[['PON free', PON_COLOUR.free], ['<80%', PON_COLOUR.ok], ['≥80%', PON_COLOUR.warn], ['full', PON_COLOUR.full]].map(([t, c], i) => <g key={t}><rect x={i * 62} y={0} width={9} height={9} rx={2} fill={c} /><text x={i * 62 + 13} y={8}>{t}</text></g>)}
        {Object.entries(ROLE_COLOUR).map(([t, c], i) => <g key={t}><rect x={i * 84} y={14} width={9} height={9} rx={2} fill={c} /><text x={i * 84 + 13} y={22}>{t}</text></g>)}
        {Object.entries(FRAME_PORT_COLOUR).map(([t, c], i) => <g key={t}><rect x={i * 62} y={28} width={9} height={9} rx={2} fill={c} /><text x={i * 62 + 13} y={36}>{t}</text></g>)}
      </g>
      {data.snapshotNote && <text x={8} y={L.height - 4} fontSize={8.5} fill="#b45309">{data.snapshotNote}</text>}
    </svg>
  )
})

export default RackDrawing
