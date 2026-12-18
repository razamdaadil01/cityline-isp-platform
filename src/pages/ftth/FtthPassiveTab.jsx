import { useState, useEffect, Fragment } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ChevronRight, ChevronDown, Plus, AlertTriangle } from 'lucide-react'
import Button from '../../components/ui/Button'
import Badge from '../../components/ui/Badge'
import Modal from '../../components/ui/Modal'
import { FormField, Input, Select, Textarea } from '../../components/ui/FormInputs'
import {
  subscribeFtth, getFrames, getFrame, getCables, getCable, getCores, getCore, getDucts, getDuctFill, getCableStats, framePortLabel,
  describeCore, describeCoreEnd, describeCarries, getPortFatTrace, getFatFiberFeed, getPassiveIssues, getSplitters, getFats, getTower, getTowers, getShafts, getFloor,
  retireCable, patchCoreToPort, markCoreFaulty, reassignCore, saveCable, addCableToDuct, describePonPort,
  CABLE_FIBER_COUNTS, CABLE_STATUSES,
} from '../../data/ftthStore'
import { getCurrentUser } from '../../data/sessionStore'
import { useMicroPermission } from '../../data/rolesStore'
import { AuditHistoryLink } from '../../components/ftth/AuditTrail'
import { assertFtthPerm, canFtth } from '../../utils/ftthAccess'

const by = () => getCurrentUser()?.name ?? 'System'
const pad2 = v => String(v).padStart(2, '0')
const COLOURS = { Blue: '#2563eb', Orange: '#f97316', Green: '#16a34a', Brown: '#92400e', Slate: '#64748b', White: '#e5e7eb', Red: '#dc2626', Black: '#111827', Yellow: '#eab308', Violet: '#7c3aed', Rose: '#f472b6', Aqua: '#06b6d4' }
const PORT_CHIP = {
  Free: 'bg-gray-50 border-gray-200 text-gray-500',
  Patched: 'bg-blue-100 border-blue-300 text-blue-800',
  Spliced: 'bg-emerald-100 border-emerald-300 text-emerald-800',
  Faulty: 'bg-red-100 border-red-400 text-red-700',
}
const CORE_BADGE = { Free: 'gray', Used: 'green', Reserved: 'yellow', Faulty: 'red', Dark: 'slate' }
const th = 'px-4 py-2.5 text-left text-xs font-semibold text-gray-500 uppercase tracking-wide whitespace-nowrap'

export function ColourDot({ colour }) {
  return <span className="inline-block w-2.5 h-2.5 rounded-full border border-gray-300 shrink-0" style={{ background: COLOURS[colour] ?? '#999' }} title={colour} />
}

// ── Modals ───────────────────────────────────────────────────────────────

function PatchModal({ project, frame, portNo, isOpen, onClose }) {
  const [coreId, setCoreId] = useState('')
  const [target, setTarget] = useState('')
  const [error, setError] = useState('')
  useEffect(() => { if (isOpen) { setCoreId(''); setTarget(''); setError('') } }, [isOpen])
  if (!frame) return null
  const cores = getCables(project.id).flatMap(c => {
    const key = c.from?.kind === 'Frame' && c.from.refId === frame.id ? 'aEnd' : c.to?.kind === 'Frame' && c.to.refId === frame.id ? 'bEnd' : null
    return key ? getCores(c.id).filter(x => x.state === 'Free' && !x[key]) : []
  })
  const patched = new Set(getFrames(project.id).flatMap(f => f.ports.filter(p => p.patchTo?.kind === 'S1').map(p => `${p.patchTo.refId}:${p.patchTo.output}`)))
  const s1Outs = getSplitters(project.id).filter(s => s.level === 'S1').flatMap(s => s.outputs.filter(o => !patched.has(`${s.id}:${o.no}`)).map(o => ({ key: `${s.id}:${o.no}`, label: `${s.code} out ${pad2(o.no)} · ${describePonPort(s.inputPonPortId)}` })))
  const riserCores = frame.kind === 'FMS'
    ? getCables(project.id).filter(c => c.type === 'Riser' && c.from.refId === frame.id).flatMap(c => getCores(c.id).filter(x => x.state === 'Free' && !x.aEnd))
    : []
  function submit() {
    try {
      const opts = {}
      if (frame.kind === 'ODF' && target) { const [s1Id, out] = target.split(':'); opts.s1Id = s1Id; opts.output = Number(out) }
      if (frame.kind === 'FMS' && target) opts.riserCoreId = target
      patchCoreToPort(frame.id, portNo, coreId, opts, by())
      onClose()
    } catch (e) { setError(e.message) }
  }
  return (
    <Modal isOpen={isOpen} onClose={onClose} title={`${frame.kind === 'ODF' ? 'Patch' : 'Splice'} — ${frame.code} ${framePortLabel(frame, portNo)}`} size="md"
      footer={<><Button variant="secondary" size="sm" onClick={onClose}>Cancel</Button><Button size="sm" onClick={submit}>{frame.kind === 'ODF' ? 'Patch' : 'Splice'}</Button></>}>
      <div className="space-y-4">
        {error && <p className="text-sm text-red-600">{error}</p>}
        <FormField label="Free core" required hint="Only cables that end at this frame">
          <Select value={coreId} onChange={e => setCoreId(e.target.value)}>
            <option value="">Select…</option>
            {cores.map(c => <option key={c.id} value={c.id}>{describeCore(c)}</option>)}
          </Select>
        </FormField>
        {frame.kind === 'ODF' && (
          <FormField label="Patch from S1 output (optional)">
            <Select value={target} onChange={e => setTarget(e.target.value)}><option value="">— none —</option>{s1Outs.map(o => <option key={o.key} value={o.key}>{o.label}</option>)}</Select>
          </FormField>
        )}
        {frame.kind === 'FMS' && (
          <FormField label="Splice to riser core (optional)">
            <Select value={target} onChange={e => setTarget(e.target.value)}><option value="">— none —</option>{riserCores.map(c => <option key={c.id} value={c.id}>{describeCore(c)}</option>)}</Select>
          </FormField>
        )}
      </div>
    </Modal>
  )
}

function FaultyModal({ core, isOpen, onClose }) {
  const [reason, setReason] = useState('')
  const [error, setError] = useState('')
  useEffect(() => { if (isOpen) { setReason(''); setError('') } }, [isOpen])
  if (!core) return null
  function submit() { if (!canFtth('design') && !assertFtthPerm('faultOps', 'mark a core faulty')) return; try { markCoreFaulty(core.id, reason, by()); onClose() } catch (e) { setError(e.message) } }
  return (
    <Modal isOpen={isOpen} onClose={onClose} title={`Mark core faulty — ${describeCore(core)}`} size="sm"
      footer={<><Button variant="secondary" size="sm" onClick={onClose}>Cancel</Button><Button variant="danger" size="sm" onClick={submit}>Mark faulty</Button></>}>
      <div className="space-y-3">
        {error && <p className="text-sm text-red-600">{error}</p>}
        <FormField label="Reason" required><Textarea rows={2} value={reason} onChange={e => setReason(e.target.value)} /></FormField>
      </div>
    </Modal>
  )
}

function ReassignModal({ core, isOpen, onClose }) {
  const [toId, setToId] = useState('')
  const [reason, setReason] = useState('')
  const [error, setError] = useState('')
  useEffect(() => { if (isOpen) { setToId(''); setReason(''); setError('') } }, [isOpen])
  if (!core) return null
  const free = getCores(core.cableId).filter(c => c.state === 'Free')
  function submit() { if (!canFtth('design') && !assertFtthPerm('faultOps', 'swap a core to spare')) return; try { reassignCore(core.id, toId, reason, by()); onClose() } catch (e) { setError(e.message) } }
  return (
    <Modal isOpen={isOpen} onClose={onClose} title={`Re-assign core — ${describeCore(core)}`} size="md"
      footer={<><Button variant="secondary" size="sm" onClick={onClose}>Cancel</Button><Button size="sm" onClick={submit}>Re-assign</Button></>}>
      <div className="space-y-4">
        {error && <p className="text-sm text-red-600">{error}</p>}
        <p className="text-sm text-gray-600">Moves the signal ({describeCarries(core) || 'no signal recorded'}) to a free core of the same cable and re-points the frame ports at both ends.</p>
        <FormField label="Move to core" required>
          <Select value={toId} onChange={e => setToId(e.target.value)}>
            <option value="">Select a free core…</option>
            {free.map(c => <option key={c.id} value={c.id}>Tube {c.tube} · core {pad2(c.no)} ({c.colour})</option>)}
          </Select>
        </FormField>
        <FormField label="Reason" required><Textarea rows={2} value={reason} onChange={e => setReason(e.target.value)} /></FormField>
      </div>
    </Modal>
  )
}

function AddCableModal({ project, isOpen, onClose }) {
  const blank = { type: 'Feeder', fiberCount: 12, lengthM: '', status: 'Planned', fromFrameId: '', toFrameId: '', shaftId: '', fatIds: [], ductId: '' }
  const [f, setF] = useState(blank)
  const [errors, setErrors] = useState({})
  useEffect(() => { if (isOpen) { setF(blank); setErrors({}) } }, [isOpen]) // eslint-disable-line react-hooks/exhaustive-deps
  const set = (k, v) => setF(p => ({ ...p, [k]: v }))
  const frames = getFrames(project.id)
  const odfs = frames.filter(x => x.kind === 'ODF'), fmss = frames.filter(x => x.kind === 'FMS')
  const fms = getFrame(f.fromFrameId)
  const tower = f.type === 'Riser' && fms ? getTower(fms.location.refId) : null
  const shafts = tower ? getShafts(tower.id) : []
  const shaft = shafts.find(s => s.id === f.shaftId)
  const covers = fat => {
    if (!shaft) return true
    const fl = getFloor(fat.mountFloorId), a = getFloor(shaft.floorFromId), b = getFloor(shaft.floorToId)
    return !a || !b || (fl.seq >= a.seq && fl.seq <= b.seq)
  }
  const fats = tower ? getFats(project.id).filter(x => x.towerId === tower.id && x.status !== 'Retired' && covers(x)) : []
  const ducts = getDucts(project.id).filter(d => (f.type === 'Riser' ? d.shaftId && d.shaftId === f.shaftId : d.route !== 'Shaft'))
  function submit() {
    try { saveCable({ ...f, projectId: project.id }, by()); onClose() } catch (e) { setErrors(e.errors ?? { _: e.message }) }
  }
  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Add cable" size="lg"
      footer={<><Button variant="secondary" size="sm" onClick={onClose}>Cancel</Button><Button size="sm" onClick={submit}>Add cable</Button></>}>
      <div className="space-y-4">
        {errors._ && <p className="text-sm text-red-600">{errors._}</p>}
        <div className="grid grid-cols-2 gap-4">
          <FormField label="Type" error={errors.type}>
            <Select value={f.type} onChange={e => setF({ ...blank, type: e.target.value, fiberCount: f.fiberCount, lengthM: f.lengthM, status: f.status })}><option>Feeder</option><option>Riser</option></Select>
          </FormField>
          <FormField label="Fibre count" error={errors.fiberCount}>
            <Select value={f.fiberCount} onChange={e => set('fiberCount', Number(e.target.value))}>{CABLE_FIBER_COUNTS.map(n => <option key={n}>{n}</option>)}</Select>
          </FormField>
          <FormField label={f.type === 'Feeder' ? 'From ODF' : 'From FMS'} required error={errors.fromFrameId}>
            <Select value={f.fromFrameId} onChange={e => setF(p => ({ ...p, fromFrameId: e.target.value, shaftId: '', fatIds: [], ductId: '' }))}>
              <option value="">Select…</option>{(f.type === 'Feeder' ? odfs : fmss).map(x => <option key={x.id} value={x.id}>{x.code}</option>)}
            </Select>
          </FormField>
          {f.type === 'Feeder'
            ? (
              <FormField label="To FMS" required error={errors.toFrameId}>
                <Select value={f.toFrameId} onChange={e => set('toFrameId', e.target.value)}><option value="">Select…</option>{fmss.map(x => <option key={x.id} value={x.id}>{x.code}</option>)}</Select>
              </FormField>
            ) : (
              <FormField label="Shaft" required error={errors.shaftId}>
                <Select value={f.shaftId} onChange={e => setF(p => ({ ...p, shaftId: e.target.value, fatIds: [], ductId: '' }))}><option value="">Select…</option>{shafts.map(s => <option key={s.id} value={s.id}>{tower.code}-{s.code}</option>)}</Select>
              </FormField>
            )}
          <FormField label="Length (m)" error={errors.lengthM}><Input type="number" value={f.lengthM} onChange={e => set('lengthM', e.target.value)} /></FormField>
          <FormField label="Status"><Select value={f.status} onChange={e => set('status', e.target.value)}>{CABLE_STATUSES.map(s => <option key={s}>{s}</option>)}</Select></FormField>
          <FormField label="Duct (optional)" error={errors.ductId}>
            <Select value={f.ductId} onChange={e => set('ductId', e.target.value)}><option value="">— none —</option>{ducts.map(d => <option key={d.id} value={d.id}>{d.code} · {d.sizeMm} mm {d.use}</option>)}</Select>
          </FormField>
        </div>
        {f.type === 'Riser' && (
          <FormField label="FATs tapped (1 core each)" required error={errors.fatIds}>
            <div className="border border-surface-border rounded-lg max-h-44 overflow-y-auto divide-y divide-surface-border">
              {fats.length === 0 && <p className="px-3 py-2 text-xs text-gray-400">Pick an FMS and a shaft first.</p>}
              {fats.map(x => (
                <label key={x.id} className="flex items-center gap-2 px-3 py-1.5 text-sm cursor-pointer">
                  <input type="checkbox" checked={f.fatIds.includes(x.id)} onChange={e => set('fatIds', e.target.checked ? [...f.fatIds, x.id] : f.fatIds.filter(i => i !== x.id))} />
                  <span className="font-mono text-xs">{x.shortLabel}</span>
                </label>
              ))}
            </div>
          </FormField>
        )}
      </div>
    </Modal>
  )
}

function DuctModal({ project, duct, isOpen, onClose }) {
  const [cableId, setCableId] = useState('')
  const [error, setError] = useState('')
  useEffect(() => { if (isOpen) { setCableId(''); setError('') } }, [isOpen])
  if (!duct) return null
  const options = getCables(project.id).filter(c => !c.ductId && (c.type === 'Riser' ? c.shaftId === duct.shaftId : duct.route !== 'Shaft'))
  function submit() { try { addCableToDuct(duct.id, cableId, by()); onClose() } catch (e) { setError(e.message) } }
  return (
    <Modal isOpen={isOpen} onClose={onClose} title={`Add cable to duct — ${duct.code}`} size="sm"
      footer={<><Button variant="secondary" size="sm" onClick={onClose}>Cancel</Button><Button size="sm" onClick={submit}>Add to duct</Button></>}>
      <div className="space-y-3">
        {error && <p className="text-sm text-red-600">{error}</p>}
        <FormField label="Cable" required hint="Cables not yet in a duct that suit this duct">
          <Select value={cableId} onChange={e => setCableId(e.target.value)}><option value="">Select…</option>{options.map(c => <option key={c.id} value={c.id}>{c.code} ({c.type}, {c.fiberCount}F)</option>)}</Select>
        </FormField>
      </div>
    </Modal>
  )
}

// ── Frames ───────────────────────────────────────────────────────────────

function FramesPanel({ project, canDesign }) {
  const [params] = useSearchParams()
  const [sel, setSel] = useState(() => (params.get('frame') ? { frameId: params.get('frame'), no: Number(params.get('port')) || null } : { frameId: null, no: null }))
  const [patch, setPatch] = useState({ open: false, frame: null, no: null })
  const frames = getFrames(project.id)
  const frame = sel.frameId ? getFrame(sel.frameId) : null
  const port = frame && sel.no ? frame.ports.find(p => p.no === sel.no) : null
  const core = port?.coreId ? getCore(port.coreId) : null
  const cable = core ? getCable(core.cableId) : null
  const fat = frame && port ? getPortFatTrace(frame.id, port.no) : null
  const feed = fat ? getFatFiberFeed(fat.id) : null
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        {frames.map(fr => {
          const used = fr.ports.filter(p => p.coreId).length
          return (
            <div key={fr.id} className={`rounded-xl border bg-white p-4 space-y-3 ${sel.frameId === fr.id ? 'border-brand-blue' : 'border-surface-border'}`}>
              <div className="flex items-center justify-between gap-2">
                <div><p className="font-mono text-sm font-bold text-gray-900">{fr.code}</p><p className="text-xs text-gray-500">{fr.kind} · {fr.name} · {fr.trays} tray(s) × {fr.portsPerTray}</p></div>
                <Badge variant={used >= fr.ports.length ? 'red' : 'blue'} size="sm">{used}/{fr.ports.length} used</Badge>
              </div>
              {Array.from({ length: fr.trays }, (_, t) => (
                <div key={t} className="flex items-center gap-1.5 flex-wrap">
                  <span className="text-[10px] text-gray-400 w-6">T{t + 1}</span>
                  {fr.ports.filter(p => p.tray === t + 1).map(p => (
                    <button key={p.no} onClick={() => setSel({ frameId: fr.id, no: p.no })} title={`${framePortLabel(fr, p.no)} · ${p.state}`}
                      className={`w-7 h-7 rounded border text-[10px] font-medium ${PORT_CHIP[p.state]} ${sel.frameId === fr.id && sel.no === p.no ? 'ring-2 ring-brand-blue' : ''}`}>
                      {pad2(((p.no - 1) % fr.portsPerTray) + 1)}
                    </button>
                  ))}
                </div>
              ))}
              <div className="flex gap-3 text-[11px] text-gray-500">{Object.keys(PORT_CHIP).map(k => <span key={k} className="flex items-center gap-1"><span className={`w-2.5 h-2.5 rounded border ${PORT_CHIP[k]}`} />{k}</span>)}</div>
            </div>
          )
        })}
      </div>
      {frame && port && (
        <div className="rounded-xl border border-surface-border bg-white p-4 space-y-2">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <p className="text-sm font-semibold text-gray-800">{frame.code} · {framePortLabel(frame, port.no)} <Badge variant={port.state === 'Faulty' ? 'red' : port.state === 'Free' ? 'gray' : 'blue'} size="sm">{port.state}</Badge></p>
            {canDesign && port.state === 'Free' && <Button size="sm" onClick={() => setPatch({ open: true, frame, no: port.no })}>{frame.kind === 'ODF' ? 'Patch' : 'Splice'} / link a core</Button>}
          </div>
          {core ? (
            <dl className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-1.5 text-sm">
              <div><dt className="text-xs text-gray-400">Core</dt><dd className="flex items-center gap-1.5"><ColourDot colour={core.colour} /> {describeCore(core)}</dd></div>
              <div><dt className="text-xs text-gray-400">Cable</dt><dd>{cable.code} ({cable.type}, {cable.fiberCount}F)</dd></div>
              <div><dt className="text-xs text-gray-400">Far end</dt><dd>{describeCoreEnd(core.aEnd?.refId === frame.id ? core.bEnd : core.aEnd)}</dd></div>
              <div><dt className="text-xs text-gray-400">Carries</dt><dd>{describeCarries(core) || '—'}</dd></div>
              {fat && <div className="md:col-span-2"><dt className="text-xs text-gray-400">Feeds FAT</dt><dd><Link className="text-brand-blue hover:underline font-mono text-xs" to={`/ftth/projects/${project.id}/fats-ports?fat=${fat.id}`}>{fat.shortLabel}</Link>{feed?.text ? <span className="block text-xs text-gray-500 mt-0.5">{feed.text}</span> : null}</dd></div>}
            </dl>
          ) : <p className="text-sm text-gray-400">No core is linked to this port.</p>}
        </div>
      )}
      <PatchModal project={project} frame={patch.frame} portNo={patch.no} isOpen={patch.open} onClose={() => setPatch({ open: false, frame: null, no: null })} />
    </div>
  )
}

// ── Cables ───────────────────────────────────────────────────────────────

function CablesPanel({ project, canDesign }) {
  // faultOps: fault closure / core swap to spare without full design rights
  const canFault = useMicroPermission('FTTH', 'faultOps')
  const [params] = useSearchParams()
  const [open, setOpen] = useState(() => new Set(params.get('cable') ? [params.get('cable')] : []))
  const [add, setAdd] = useState(false)
  const [faulty, setFaulty] = useState({ open: false, core: null })
  const [re, setRe] = useState({ open: false, core: null })
  const cables = getCables(project.id)
  const toggle = id => setOpen(p => { const n = new Set(p); if (n.has(id)) n.delete(id); else n.add(id); return n })
  return (
    <div className="space-y-3">
      <div className="flex justify-end">{canDesign && <Button size="sm" icon={<Plus size={13} />} onClick={() => setAdd(true)}>Add cable</Button>}</div>
      <div className="rounded-xl border border-surface-border bg-white overflow-x-auto">
        <table className="w-full text-sm">
          <thead><tr className="bg-gray-50/60 border-b border-surface-border"><th className={th} />{['Code', 'Type', 'Fibres', 'From → To', 'Length', 'Used / Free / Faulty / Dark', '%', 'Status'].map(h => <th key={h} className={th}>{h}</th>)}</tr></thead>
          <tbody className="divide-y divide-surface-border">
            {cables.length === 0 && <tr><td colSpan={9} className="px-4 py-8 text-center text-sm text-gray-400">No cables yet.</td></tr>}
            {cables.map(c => {
              const st = getCableStats(c.id)
              const isOpen = open.has(c.id)
              return (
                <Fragment key={c.id}>
                  <tr className="cursor-pointer hover:bg-blue-50/40" onClick={() => toggle(c.id)}>
                    <td className="px-3 py-2.5 text-gray-400">{isOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}</td>
                    <td className="px-4 py-2.5 font-mono text-xs font-semibold text-brand-blue">{c.code} <AuditHistoryLink objectType="Cable" objectId={c.id} label={c.code} className="ml-1 font-sans font-normal" /></td>
                    <td className="px-4 py-2.5 text-gray-600">{c.type}</td>
                    <td className="px-4 py-2.5 text-gray-600">{c.fiberCount}F</td>
                    <td className="px-4 py-2.5 text-xs text-gray-600">{getFrame(c.from.refId)?.code} → {c.to?.kind === 'Frame' ? getFrame(c.to.refId)?.code : c.tapPoints.length ? `${c.tapPoints.length} FAT(s)` : '—'}</td>
                    <td className="px-4 py-2.5 text-gray-600">{c.lengthM != null ? `${c.lengthM} m` : '—'}</td>
                    <td className="px-4 py-2.5 text-xs text-gray-700">{st.used} / {st.free} / <span className={st.faulty ? 'text-red-600 font-semibold' : ''}>{st.faulty}</span> / {st.dark}</td>
                    <td className="px-4 py-2.5"><span className={`text-xs font-medium ${st.warn ? 'text-amber-600' : 'text-gray-600'}`}>{st.pct}%{st.warn ? ' ⚠' : ''}</span></td>
                    <td className="px-4 py-2.5">
                      <Badge variant={c.status === 'Tested' ? 'green' : c.status === 'Planned' ? 'gray' : c.status === 'Retired' ? 'slate' : 'blue'} size="sm">{c.status}</Badge>
                      {canDesign && c.status !== 'Retired' && <button className="ml-2 text-xs text-gray-500 hover:underline" onClick={e => {
                        e.stopPropagation()
                        const reason = window.prompt(`Retire cable ${c.code}? Enter a reason:`)
                        if (reason == null) return
                        try { retireCable(c.id, reason, by()) } catch (err) { window.alert(err.message) }
                      }}>Retire</button>}
                    </td>
                  </tr>
                  {isOpen && (
                    <tr><td colSpan={9} className="bg-gray-50/50 px-6 py-3">
                      <table className="w-full text-xs">
                        <thead><tr className="text-gray-400 text-left"><th className="py-1">Tube</th><th>Core</th><th>State</th><th>A end</th><th>B end</th><th>Carries</th><th /></tr></thead>
                        <tbody>
                          {getCores(c.id).map(k => (
                            <tr key={k.id} className={k.state === 'Faulty' ? 'bg-red-50' : ''}>
                              <td className="py-1">{k.tube}</td>
                              <td><span className="inline-flex items-center gap-1.5"><ColourDot colour={k.colour} /> {pad2(k.no)} {k.colour}</span></td>
                              <td><Badge variant={CORE_BADGE[k.state]} size="sm">{k.state}</Badge></td>
                              <td className="text-gray-600">{describeCoreEnd(k.aEnd)}</td>
                              <td className="text-gray-600">{describeCoreEnd(k.bEnd)}</td>
                              <td className="text-gray-600">{describeCarries(k) || '—'}{k.state === 'Faulty' && k.faultReason ? <span className="block text-red-600">{k.faultReason}</span> : null}</td>
                              <td className="text-right whitespace-nowrap">
                                {(canDesign || canFault) && k.state !== 'Faulty' && k.state !== 'Dark' && <button className="text-red-600 hover:underline mr-3" onClick={() => setFaulty({ open: true, core: k })}>Mark faulty</button>}
                                {(canDesign || canFault) && (k.state === 'Used' || k.state === 'Faulty') && (k.aEnd || k.bEnd) && <button className="text-brand-blue hover:underline" onClick={() => setRe({ open: true, core: k })}>Re-assign core</button>}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </td></tr>
                  )}
                </Fragment>
              )
            })}
          </tbody>
        </table>
      </div>
      <AddCableModal project={project} isOpen={add} onClose={() => setAdd(false)} />
      <FaultyModal core={faulty.core} isOpen={faulty.open} onClose={() => setFaulty({ open: false, core: null })} />
      <ReassignModal core={re.core} isOpen={re.open} onClose={() => setRe({ open: false, core: null })} />
    </div>
  )
}

// ── Ducts ────────────────────────────────────────────────────────────────

function DuctsPanel({ project, canDesign }) {
  const [modal, setModal] = useState({ open: false, duct: null })
  const ducts = getDucts(project.id)
  const allShafts = getTowers(project.id).flatMap(t => getShafts(t.id))
  return (
    <div className="rounded-xl border border-surface-border bg-white overflow-x-auto">
      <table className="w-full text-sm">
        <thead><tr className="bg-gray-50/60 border-b border-surface-border">{['Code', 'Size', 'Use', 'Route', 'Shaft', 'Cables inside', 'Fill', ''].map(h => <th key={h} className={th}>{h}</th>)}</tr></thead>
        <tbody className="divide-y divide-surface-border">
          {ducts.length === 0 && <tr><td colSpan={8} className="px-4 py-8 text-center text-sm text-gray-400">No ducts yet.</td></tr>}
          {ducts.map(d => {
            const fill = getDuctFill(d)
            const sh = d.shaftId ? allShafts.find(s => s.id === d.shaftId) : null
            return (
              <tr key={d.id} className={fill.warn ? 'bg-amber-50/60' : ''}>
                <td className="px-4 py-2.5 font-mono text-xs font-semibold text-gray-800">{d.code}</td>
                <td className="px-4 py-2.5 text-gray-600">{d.sizeMm} mm</td>
                <td className="px-4 py-2.5 text-gray-600">{d.use}</td>
                <td className="px-4 py-2.5 text-gray-600">{d.route}</td>
                <td className="px-4 py-2.5 text-gray-600">{sh ? `${getTower(sh.towerId)?.code}-${sh.code}` : '—'}</td>
                <td className="px-4 py-2.5 text-xs text-gray-600">{d.cables.map(id => getCable(id)?.code).filter(Boolean).join(', ') || '—'}{d.legacyCables ? ` + ${d.legacyCables} legacy` : ''}</td>
                <td className="px-4 py-2.5">
                  <div className="flex items-center gap-2">
                    <div className="w-20 h-1.5 bg-gray-100 rounded-full overflow-hidden"><div className={`h-full ${fill.warn ? 'bg-amber-500' : 'bg-brand-blue'}`} style={{ width: `${Math.min(100, fill.pct)}%` }} /></div>
                    <span className={`text-xs font-medium ${fill.warn ? 'text-amber-600' : 'text-gray-600'}`}>{fill.pct}% ({fill.used}/{d.capacityCables})</span>
                  </div>
                </td>
                <td className="px-4 py-2.5 text-right">{canDesign && <Button size="xs" variant="secondary" onClick={() => setModal({ open: true, duct: d })}>Add cable to duct</Button>}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
      <DuctModal project={project} duct={modal.duct} isOpen={modal.open} onClose={() => setModal({ open: false, duct: null })} />
    </div>
  )
}
export default function PassivePlantPanel({ project, canDesign }) {
  const [params] = useSearchParams()
  const [panel, setPanel] = useState(params.get('panel') || 'frames')
  const [, tick] = useState(0)
  useEffect(() => subscribeFtth(() => tick(n => n + 1)), [])
  const issues = getPassiveIssues(project.id)
  return (
    <div className="space-y-4">
      {issues.length > 0 && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-2.5 space-y-0.5">
          {issues.slice(0, 5).map((i, n) => <p key={n} className="text-xs text-amber-800 flex items-center gap-1.5"><AlertTriangle size={12} /> {i.text}</p>)}
          {issues.length > 5 && <p className="text-xs text-amber-700">…and {issues.length - 5} more.</p>}
        </div>
      )}
      <div className="flex gap-2">
        {[['frames', 'Frames'], ['cables', 'Cables'], ['ducts', 'Ducts']].map(([k, l]) => (
          <button key={k} onClick={() => setPanel(k)} className={`px-3 py-1.5 text-sm rounded-full border ${panel === k ? 'border-brand-blue text-brand-blue bg-blue-50' : 'border-surface-border text-gray-500 hover:text-gray-700'}`}>{l}</button>
        ))}
      </div>
      {panel === 'frames' && <FramesPanel project={project} canDesign={canDesign} />}
      {panel === 'cables' && <CablesPanel project={project} canDesign={canDesign} />}
      {panel === 'ducts' && <DuctsPanel project={project} canDesign={canDesign} />}
    </div>
  )
}
