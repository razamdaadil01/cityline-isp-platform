import { useState, useEffect, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { ChevronRight, ChevronDown, AlertTriangle } from 'lucide-react'
import Badge from '../../ui/Badge'
import { Select } from '../../ui/FormInputs'
import { subscribeFtth, getFatUsage } from '../../../data/ftthStore'
import { buildRackData, popOptions, versionOptions, ponHighlight } from './drawingData'
import RackDrawing from './RackDrawing'
import DrawingToolbar from './DrawingToolbar'

function Stat({ label, value, tone, children }) {
  return (
    <div className="bg-white rounded-lg border border-surface-border px-3 py-2">
      <p className={`text-lg font-bold ${tone ?? 'text-gray-900'}`}>{value}</p>
      <p className="text-[11px] text-gray-500">{label}</p>
      {children}
    </div>
  )
}

const DOT = { free: 'bg-gray-300', ok: 'bg-emerald-500', warn: 'bg-amber-500', full: 'bg-red-500' }
const ROLES = ['OLT-uplink', 'ILL-customer', 'Uplink', 'Spare']

// Compact PON → S1 → FAT tree for this POP, with cross-highlight.
export function PonFatTree({ data, highlight, onPon, onFat }) {
  const [closed, setClosed] = useState(() => new Set())
  const toggle = id => setClosed(c => { const n = new Set(c); n.has(id) ? n.delete(id) : n.add(id); return n })
  const { olts, unparented } = data.tree
  if (!olts.length) return <p className="text-sm text-gray-400 px-3 py-6">No OLT / PON is linked to this project.</p>
  return (
    <div className="text-sm">
      {olts.map(({ olt, pons }) => (
        <div key={olt?.id}>
          <p className="px-3 py-1.5 bg-gray-50 border-b border-surface-border font-semibold text-gray-700">{olt?.name}</p>
          {pons.map(({ summary, s1s }) => {
            const open = !closed.has(summary.ponPortId)
            const hl = highlight?.ponPortId === summary.ponPortId
            const tone = summary.used === 0 && !s1s.length ? 'free' : summary.used >= summary.effective && summary.effective ? 'full' : summary.pct >= 80 ? 'warn' : 'ok'
            return (
              <div key={summary.ponPortId}>
                <div className={`flex items-center gap-2 px-3 py-1.5 border-b border-surface-border/60 ${hl ? 'bg-blue-50' : ''}`}>
                  <button type="button" onClick={() => toggle(summary.ponPortId)} className="text-gray-400">{open ? <ChevronDown size={14} /> : <ChevronRight size={14} />}</button>
                  <span className={`w-2 h-2 rounded-full ${DOT[tone]}`} />
                  <button type="button" className="font-medium text-gray-800 hover:underline" onClick={() => onPon(summary.ponPortId)}>PON {String(summary.portNumber).padStart(2, '0')}</button>
                  <span className="text-xs text-gray-500">{summary.used}/{summary.effective} · {summary.pct}%</span>
                </div>
                {open && s1s.map(({ s1, outputs }) => (
                  <div key={s1.id}>
                    <div className={`pl-9 pr-3 py-1 border-b border-surface-border/60 text-gray-700 ${highlight?.s1Ids?.has(s1.id) ? 'bg-blue-50 font-semibold' : ''}`}>{s1.code} <span className="text-xs text-gray-400">{s1.ratio}</span></div>
                    {outputs.filter(o => o.fat).map(o => {
                      const u = getFatUsage(o.fat.id)
                      return (
                        <button key={o.no} type="button" onClick={() => onFat(o.fat.id)}
                          className={`w-full text-left pl-14 pr-3 py-1 border-b border-surface-border/40 flex items-center gap-2 hover:bg-gray-50 ${highlight?.fatIds?.has(o.fat.id) ? 'bg-blue-50 font-semibold' : ''}`}>
                          <span className="text-[11px] text-gray-400 font-mono w-5">{String(o.no).padStart(2, '0')}</span>
                          <span className="text-gray-800">{o.fat.shortLabel}</span>
                          <span className="text-xs text-gray-500 ml-auto">{u.used}/{u.capacity}</span>
                        </button>
                      )
                    })}
                  </div>
                ))}
              </div>
            )
          })}
        </div>
      ))}
      {unparented.length > 0 && <p className="px-3 py-2 text-xs text-amber-700 flex items-center gap-1"><AlertTriangle size={12} />{unparented.length} FAT(s) not connected to any PON</p>}
    </div>
  )
}

// Network sub-tab "POP view": rack elevation (left) + PON-to-FAT tree (right).
export default function PopView({ project }) {
  const navigate = useNavigate()
  const pops = popOptions(project.id)
  const [pop, setPop] = useState(pops[0]?.key ?? 'project')
  const [version, setVersion] = useState('live')
  const [zoom, setZoom] = useState(0.9)
  const [ponId, setPonId] = useState(null)
  const [, tick] = useState(0)
  const svgRef = useRef(null)
  useEffect(() => subscribeFtth(() => tick(n => n + 1)), [])

  const versions = versionOptions(project.id)
  const data = buildRackData(project.id, pop, version)
  const hl = data && ponId ? { ...ponHighlight(data, ponId) } : null
  const base = `/ftth/projects/${project.id}`
  const S = data?.summary

  const onSelect = (type, p) => {
    if (type === 'pon') setPonId(id => (id === p.id ? null : p.id))
    else if (type === 's1') { const t = data.devices.find(d => d.kind === 'Shelf')?.tiles.find(x => x.id === p.id); setPonId(t?.ponId ?? null) }
    else if (type === 'odfPort') navigate(`${base}/network?sub=passive&panel=frames&frame=${p.frameId}&port=${p.no}`)
    else if (type === 'frame') navigate(`${base}/network?sub=passive&panel=frames&frame=${p.frameId}`)
    else if (type === 'switchPort') navigate(`${base}/network?sub=ill`)
  }

  if (!data) return null
  const roleText = S.hasSwitch ? ROLES.filter(r => S.roles[r]).map(r => `${r} ${S.roles[r]}`).join(' · ') : 'no core switch at this site'
  const divTone = S.diversity === 'shared' ? 'red' : S.diversity === 'ok' ? 'green' : S.diversity === 'none' ? 'gray' : 'orange'

  return (
    <div className="space-y-4">
      <DrawingToolbar versions={versions} version={version} onVersion={setVersion} zoom={zoom} onZoom={setZoom} onFit={() => setZoom(0.9)} svgRef={svgRef}
        fileBase={`ftth-pop-rack-${project.code}-${version}`} what={`POP rack drawing ${project.code}`}>
        <div className="w-60">
          <label className="block text-xs font-medium text-gray-600 mb-1">POP / site</label>
          <Select value={pop} onChange={e => { setPop(e.target.value); setPonId(null) }}>
            {pops.map(p => <option key={p.key} value={p.key}>{p.label}</option>)}
          </Select>
        </div>
      </DrawingToolbar>

      <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
        <Stat label="OLT PON ports used / free" value={`${S.ponUsed} / ${S.ponFree}`} />
        <Stat label="Switch ports by role" value={S.hasSwitch ? Object.values(S.roles).reduce((a, b) => a + b, 0) : '—'}><p className="text-[10px] text-gray-400 mt-0.5">{roleText}</p></Stat>
        <Stat label={`ODF ports used (${S.odfTotal})`} value={`${S.odfUsedPct}%`} />
        <Stat label="S1 outputs used / free" value={`${S.s1Used} / ${S.s1Free}`} />
        <Stat label="Path diversity (V9)" value={S.diversity === 'shared' ? 'Shared' : S.diversity === 'ok' ? 'Diverse' : S.diversity === 'none' ? 'n/a' : 'Incomplete'} tone={S.diversity === 'shared' ? 'text-red-600' : undefined}>
          {S.diversity === 'shared' && <p className="text-[10px] text-red-600 mt-0.5 flex items-center gap-1"><AlertTriangle size={10} />{S.diversityNote}</p>}
        </Stat>
      </div>
      {data.snapshotNote && <p className="text-xs text-amber-700">{data.snapshotNote}</p>}
      {version !== 'live' && <Badge variant="orange" size="sm">Viewing {data.versionLabel} — not the live design</Badge>}
      {S.diversity === 'shared' && <Badge variant={divTone} size="sm" dot>Uplink paths share an element</Badge>}

      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_22rem] gap-4 items-start">
        <div className="border border-surface-border rounded-xl bg-white overflow-auto" style={{ maxHeight: 760 }}>
          <RackDrawing ref={svgRef} data={data} highlight={hl} zoom={zoom} onSelect={onSelect} />
        </div>
        <div className="border border-surface-border rounded-xl bg-white overflow-hidden">
          <div className="px-3 py-2 border-b border-surface-border flex items-center justify-between">
            <p className="text-sm font-semibold text-gray-800">PON → S1 → FAT</p>
            {hl && <button type="button" className="text-xs text-brand-blue hover:underline" onClick={() => setPonId(null)}>Clear highlight</button>}
          </div>
          {hl && (
            <p className="px-3 py-2 text-xs text-blue-800 bg-blue-50 border-b border-surface-border">
              {hl.s1Codes.join(', ') || 'No S1'} · {hl.ports.size} ODF port(s) · {hl.cableCodes.join(', ') || 'no feeder'} · {hl.fatIds.size} FAT(s)
            </p>
          )}
          <div className="max-h-[680px] overflow-auto">
            <PonFatTree data={data} highlight={hl} onPon={id => setPonId(p => (p === id ? null : id))} onFat={id => navigate(`${base}/fats-ports?fat=${id}`)} />
          </div>
        </div>
      </div>
      <p className="text-xs text-gray-400">Read-only. Click a PON LED to cross-highlight its S1, ODF ports, feeder and FATs; an ODF port opens its frame-port detail; a switch ILL port opens the ILL tab.</p>
    </div>
  )
}
