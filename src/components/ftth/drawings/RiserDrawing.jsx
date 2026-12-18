import { forwardRef, useMemo } from 'react'
import { layoutRiser, ROW_H, HEADER_H, USE_COLOUR } from './riserLayout'

const FONT = 'Inter, system-ui, sans-serif'

function CoreDot({ d, onClick, interactive }) {
  return (
    <g style={interactive ? { cursor: 'pointer' } : undefined} onClick={onClick}>
      <title>{d.tip}</title>
      {d.highlight && <circle cx={d.cx} cy={d.cy} r={8} fill="none" stroke="#2563eb" strokeWidth={2} />}
      {d.kind === 'active' && <circle cx={d.cx} cy={d.cy} r={5} fill={d.colour} stroke="#111827" strokeWidth={0.8} />}
      {d.kind === 'spare' && <circle cx={d.cx} cy={d.cy} r={4.5} fill="#fff" stroke={d.colour} strokeWidth={2} />}
      {d.kind === 'faulty' && (
        <>
          <circle cx={d.cx} cy={d.cy} r={5} fill="#fff" stroke="#dc2626" strokeWidth={1} />
          <path d={`M${d.cx - 3},${d.cy - 3} L${d.cx + 3},${d.cy + 3} M${d.cx + 3},${d.cy - 3} L${d.cx - 3},${d.cy + 3}`} stroke="#dc2626" strokeWidth={2} />
        </>
      )}
    </g>
  )
}

// Read-only riser drawing. onSelect(type, id) is called for clicks: 'fat' | 'riser' | 'fms' | 'circuit' | 'duct'.
const RiserDrawing = forwardRef(function RiserDrawing({ data, showIssues = true, highlight, zoom = 1, interactive = true, onSelect, maxWidth = null }, ref) {
  const hl = highlight ?? {}
  const L = useMemo(() => layoutRiser(data, { showIssues, highlight: hl }), [data, showIssues, highlight]) // eslint-disable-line react-hooks/exhaustive-deps
  const pick = (type, id) => (interactive && onSelect ? () => onSelect(type, id) : undefined)
  const cur = interactive ? { cursor: 'pointer' } : undefined
  const w = maxWidth ?? L.width * zoom
  const h = maxWidth ? (L.height * maxWidth) / L.width : L.height * zoom

  return (
    <svg ref={ref} xmlns="http://www.w3.org/2000/svg" viewBox={`0 0 ${L.width} ${L.height}`} width={w} height={h}
      fontFamily={FONT} style={interactive ? undefined : { pointerEvents: 'none' }}>
      <rect x={0} y={0} width={L.width} height={L.height} fill="#ffffff" />
      <text x={8} y={14} fontSize={12} fontWeight={700} fill="#111827">{data.projectCode} · Tower {data.tower.code} · shaft {data.shaft.code} · {data.versionLabel}</text>

      {L.rows.map(r => (
        <g key={r.code}>
          <rect x={0} y={r.y} width={L.width} height={r.h} fill={r.alt ? '#f9fafb' : '#ffffff'} />
          <line x1={0} x2={L.width} y1={r.y + r.h} y2={r.y + r.h} stroke="#e5e7eb" strokeWidth={0.7} />
          <text x={46} y={r.y + r.h / 2 + 4} fontSize={11} fontWeight={600} fill="#4b5563" textAnchor="end">{r.code}</text>
        </g>
      ))}

      {L.bands.filter(b => b.show).map(b => (
        <g key={b.code}>
          <title>{b.tip}</title>
          <rect x={0} y={b.y} width={L.width} height={ROW_H} fill="#dc2626" opacity={0.14} />
          <rect x={0} y={b.y} width={4} height={ROW_H} fill="#dc2626" />
          {!L.fats.some(f => f.fat.mount === b.code) && <text x={L.fatX} y={b.y + ROW_H / 2 + 4} fontSize={10} fill="#b91c1c" fontWeight={600}>No FAT covers {b.uncovered} unit(s)</text>}
        </g>
      ))}

      <rect x={L.shaft.x} y={L.shaft.y} width={L.shaft.w} height={L.shaft.h} rx={4} fill="#f3f4f6" stroke="#6b7280" strokeWidth={1.2} />
      {L.shaft.dim.map((d, i) => <rect key={i} x={L.shaft.x + 1} y={d.y} width={L.shaft.w - 2} height={d.h} fill="#ffffff" opacity={0.65} />)}
      <text x={L.shaft.x + L.shaft.w / 2} y={L.shaft.y - 4} fontSize={9} fill="#6b7280" textAnchor="middle">Shaft {data.shaft.code}</text>

      {L.ducts.map(d => (
        <g key={d.id} style={cur} onClick={pick('duct', d.id)}>
          <title>{d.tip}</title>
          <line x1={d.x} x2={d.x} y1={d.y1} y2={d.y2} stroke={d.colour} strokeWidth={2} />
          <text transform={`translate(${d.x + 3},${HEADER_H - 10}) rotate(-55)`} fontSize={9} fill={d.colour === USE_COLOUR.ILL ? '#7e22ce' : '#4b5563'}>{d.label}</text>
          {d.badge && <circle cx={d.x} cy={HEADER_H - 2} r={4} fill={d.badge === 'block' ? '#dc2626' : '#f59e0b'} />}
        </g>
      ))}

      {L.risers.map(r => (
        <g key={r.id} style={cur} onClick={pick('riser', r.id)}>
          <title>{r.tip}</title>
          {r.highlight && <line x1={r.x} x2={r.x} y1={r.y1} y2={r.y2} stroke="#60a5fa" strokeWidth={11} opacity={0.5} />}
          <line x1={r.x} x2={r.x} y1={r.y1} y2={r.y2} stroke={r.colour} strokeWidth={5} strokeLinecap="round" />
          <text transform={`translate(${r.x - 8},${r.y1 - 8}) rotate(-90)`} fontSize={9} fontWeight={600} fill={r.colour}>{r.label}</text>
        </g>
      ))}

      {L.fms.map(f => (
        <g key={f.code} style={cur} onClick={pick('fms', f.frameId)}>
          <title>{f.tip}</title>
          <rect x={f.x} y={f.y} width={f.w} height={f.h} rx={4} fill={f.kind === 'ILL' ? '#f3e8ff' : '#e0e7ff'} stroke={f.kind === 'ILL' ? '#7c3aed' : '#1e3a8a'} strokeWidth={1.4} />
          <text x={f.x + 8} y={f.y + 16} fontSize={11} fontWeight={700} fill="#111827">{f.code}</text>
          <text x={f.x + 8} y={f.y + 30} fontSize={9} fill="#4b5563">{f.ports} ports</text>
        </g>
      ))}

      {L.ladders.map(l => (
        <g key={l.fatId}>
          <line x1={l.x1} x2={l.x2} y1={l.y} y2={l.y} stroke="#9ca3af" strokeWidth={1.2} strokeDasharray="3 2" />
          {l.dots.map(d => <CoreDot key={d.no} d={d} interactive={interactive} onClick={pick('riser', l.riserId)} />)}
          {l.spare && (
            <g>
              <title>{l.spare.tip}</title>
              <circle cx={l.spare.cx} cy={l.spare.cy} r={4.5} fill="#fff" stroke="#64748b" strokeWidth={1.6} strokeDasharray="2 1.5" />
              <text x={l.spare.cx + 8} y={l.spare.cy + 3} fontSize={8} fill="#64748b">Spare</text>
            </g>
          )}
          {l.warn && (
            <g>
              <title>{l.warn.tip}</title>
              <path d={`M${l.warn.x},${l.warn.y - 7} l7,13 h-14 z`} fill="#f59e0b" stroke="#b45309" strokeWidth={0.8} />
              <text x={l.warn.x} y={l.warn.y + 4} fontSize={8} fontWeight={700} textAnchor="middle" fill="#7c2d12">!</text>
            </g>
          )}
        </g>
      ))}
      {L.taps.map(t => <circle key={t.fatId} cx={t.x} cy={t.y} r={4.5} fill="#ffffff" stroke="#111827" strokeWidth={2} />)}

      {L.ill.map(b => (
        <g key={b.id} style={cur} onClick={pick('circuit', b.id)}>
          <title>{b.tip}</title>
          <line x1={b.rx} x2={b.x} y1={b.yc} y2={b.yc} stroke="#7c3aed" strokeWidth={2} />
          <rect x={b.x} y={b.y} width={b.w} height={b.h} rx={4} fill="#f3e8ff" stroke="#7c3aed" strokeWidth={1.4} />
          <text x={b.x + 8} y={b.y + 17} fontSize={10} fontWeight={600} fill="#581c87">{b.label}</text>
        </g>
      ))}

      {L.fats.map(f => (
        <g key={f.id} style={cur} onClick={pick('fat', f.id)}>
          <title>{f.tip}</title>
          {f.highlight && <rect x={f.x - 4} y={f.y - 4} width={f.w + 8} height={f.h + 8} rx={8} fill="none" stroke="#2563eb" strokeWidth={3} />}
          <rect x={f.x} y={f.y} width={f.w} height={f.h} rx={5} fill={f.fill} stroke={f.stroke} strokeWidth={1.6} strokeDasharray={f.fat.status === 'Planned' ? '4 3' : undefined} />
          <text x={f.x + 8} y={f.y + 14} fontSize={11} fontWeight={700} fill="#111827">{f.fat.code}</text>
          <text x={f.x + 8} y={f.y + 28} fontSize={9.5} fill="#374151">{f.fat.used}/{f.fat.total} ports · {f.fat.pct}%</text>
          {f.pill && (
            <g>
              <rect x={f.x + f.w - 78} y={f.y + 18} width={72} height={15} rx={7.5} fill={f.pill.kind === 'measured' ? '#1e3a8a' : '#e5e7eb'} />
              <text x={f.x + f.w - 42} y={f.y + 29} fontSize={8.5} textAnchor="middle" fill={f.pill.kind === 'measured' ? '#ffffff' : '#374151'}>{f.pill.text}</text>
            </g>
          )}
          {f.drops > 0 && <text x={f.x + f.w - 6} y={f.y + 12} fontSize={8.5} fontWeight={700} textAnchor="end" fill="#b91c1c">▼ {f.drops} drop{f.drops > 1 ? 's' : ''} &gt; {data.limits.maxDropLengthM} m</text>}
        </g>
      ))}

      {L.brackets.map(b => (
        <g key={b.fatId}>
          <title>{b.tip}</title>
          <path d={`M${b.x},${b.y1} h7 v${b.y2 - b.y1} h-7`} fill="none" stroke="#6b7280" strokeWidth={1.4} />
          <text transform={`translate(${b.x + 16},${(b.y1 + b.y2) / 2}) rotate(-90)`} fontSize={8} fill="#6b7280" textAnchor="middle">{b.label}</text>
        </g>
      ))}

      {L.pool.map(p => (
        <g key={p.id}>
          <text x={p.x} y={p.y + 3} fontSize={9} fill="#4b5563">{p.label}</text>
          {p.dots.map((d, i) => (
            <g key={i}>
              <title>{d.tip}</title>
              {d.kind === 'active' && <circle cx={d.cx} cy={d.cy} r={3.6} fill={d.colour} />}
              {d.kind === 'faulty' && <path d={`M${d.cx - 3},${d.cy - 3} L${d.cx + 3},${d.cy + 3} M${d.cx + 3},${d.cy - 3} L${d.cx - 3},${d.cy + 3}`} stroke="#dc2626" strokeWidth={1.6} />}
              {d.kind === 'spare' && <circle cx={d.cx} cy={d.cy} r={3.2} fill="#fff" stroke={d.colour} strokeWidth={1.4} />}
            </g>
          ))}
        </g>
      ))}

      <g transform={`translate(8,${L.legendY})`} fontSize={9} fill="#4b5563">
        <rect x={0} y={0} width={10} height={10} rx={2} fill="#dcfce7" stroke="#16a34a" /><text x={14} y={9}>&lt;80%</text>
        <rect x={52} y={0} width={10} height={10} rx={2} fill="#fef3c7" stroke="#d97706" /><text x={66} y={9}>≥80%</text>
        <rect x={104} y={0} width={10} height={10} rx={2} fill="#fee2e2" stroke="#dc2626" /><text x={118} y={9}>full</text>
        <circle cx={158} cy={5} r={4.5} fill="#2563eb" stroke="#111827" strokeWidth={0.8} /><text x={168} y={9}>active core</text>
        <circle cx={232} cy={5} r={4} fill="#fff" stroke="#2563eb" strokeWidth={2} /><text x={242} y={9}>spare</text>
        <path d="M280,1 l8,8 M288,1 l-8,8" stroke="#dc2626" strokeWidth={2} /><text x={294} y={9}>faulty</text>
        <line x1={330} x2={350} y1={5} y2={5} stroke="#9ca3af" strokeWidth={2} /><text x={354} y={9}>BB duct</text>
        <line x1={398} x2={418} y1={5} y2={5} stroke="#a855f7" strokeWidth={2} /><text x={422} y={9}>ILL duct</text>
        <rect x={0} y={16} width={10} height={10} fill="#dc2626" opacity={0.2} /><text x={14} y={25}>floor not covered by a FAT</text>
        <text x={160} y={25}>Core dots use TIA-598 colours</text>
      </g>
      {data.snapshotNote && <text x={8} y={L.height - 6} fontSize={9} fill="#b45309">{data.snapshotNote}</text>}
    </svg>
  )
})

export default RiserDrawing
