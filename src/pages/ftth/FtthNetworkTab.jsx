import { useState, useEffect } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import PassivePlantPanel from './FtthPassiveTab'
import FtthPowerSettingsCard from './FtthPowerSettingsCard'
import FtthTraceTab from './FtthTraceTab'
import FtthIllTab from './FtthIllTab'
import RiserView from '../../components/ftth/drawings/RiserView'
import PopView from '../../components/ftth/drawings/PopView'
import { ChevronRight, ChevronDown, Plus, Search, AlertTriangle, Server } from 'lucide-react'
import Button from '../../components/ui/Button'
import Badge from '../../components/ui/Badge'
import Modal from '../../components/ui/Modal'
import { FormField, Input, Select, Textarea } from '../../components/ui/FormInputs'
import {
  subscribeFtth, getTowers, getTower, getNetworkTree, getPonSummaries, getFats, getFat, getFreeS1Outputs, describePonPort,
  getOltOptics, saveOltOptics, retireSplitter, saveS1, changeS1Ratio, connectFat, S1_RATIOS, SPLITTER_TYPES, S1_LOCATION_KINDS,
} from '../../data/ftthStore'
import { getCurrentUser } from '../../data/sessionStore'
import { useMicroPermission } from '../../data/rolesStore'
import hierarchyStore from '../../data/hierarchyStore'

const by = () => getCurrentUser()?.name ?? 'System'
const pad2 = v => String(v).padStart(2, '0')
const DOT = { ok: 'bg-emerald-500', warn: 'bg-amber-500', bad: 'bg-red-500', free: 'bg-gray-300' }
const PON_BADGE = { Free: 'gray', 'In use': 'blue', Full: 'red' }

function Dot({ tone }) { return <span className={`inline-block w-2 h-2 rounded-full shrink-0 ${DOT[tone]}`} /> }

function TreeRow({ depth, open, onToggle, tone, children, actions, highlight, issue }) {
  return (
    <div className={`flex items-center gap-2 py-1.5 pr-3 border-b border-surface-border/60 ${highlight ? 'bg-blue-50' : ''}`} style={{ paddingLeft: 12 + depth * 22 }}>
      {onToggle
        ? <button onClick={onToggle} className="text-gray-400 hover:text-gray-700 shrink-0">{open ? <ChevronDown size={14} /> : <ChevronRight size={14} />}</button>
        : <span className="w-3.5 shrink-0" />}
      <Dot tone={tone} />
      <div className="flex-1 min-w-0 text-sm text-gray-800 flex items-center gap-2 flex-wrap">{children}</div>
      {issue && <span className="inline-flex items-center gap-1 text-[11px] text-red-600 whitespace-nowrap"><AlertTriangle size={12} /> {issue}</span>}
      <div className="flex items-center gap-1.5 shrink-0">{actions}</div>
    </div>
  )
}

// ── Modals ───────────────────────────────────────────────────────────────

function AddS1Modal({ project, pon, isOpen, onClose }) {
  const [f, setF] = useState({ ratio: '1:8', type: 'PLC', locationKind: 'ODF', locationRef: '', tag: '' })
  const [errors, setErrors] = useState({})
  useEffect(() => { if (isOpen) { setF({ ratio: '1:8', type: 'PLC', locationKind: 'ODF', locationRef: '', tag: '' }); setErrors({}) } }, [isOpen])
  const set = (k, v) => setF(p => ({ ...p, [k]: v }))
  function submit() {
    try { saveS1({ ...f, projectId: project.id, ponPortId: pon.ponPortId }, by()); onClose() } catch (e) { setErrors(e.errors ?? { _: e.message }) }
  }
  return (
    <Modal isOpen={isOpen} onClose={onClose} title={`Add S1 splitter — ${pon?.label ?? ''}`} size="md"
      footer={<><Button variant="secondary" size="sm" onClick={onClose}>Cancel</Button><Button size="sm" onClick={submit}>Add S1</Button></>}>
      <div className="space-y-4">
        {errors._ && <p className="text-sm text-red-600">{errors._}</p>}
        {errors.ponPortId && <p className="text-sm text-red-600">{errors.ponPortId}</p>}
        <div className="grid grid-cols-2 gap-4">
          <FormField label="Ratio" required error={errors.ratio}>
            <Select value={f.ratio} onChange={e => set('ratio', e.target.value)}>{S1_RATIOS.map(r => <option key={r}>{r}</option>)}</Select>
          </FormField>
          <FormField label="Type" error={errors.type}>
            <Select value={f.type} onChange={e => set('type', e.target.value)}>{SPLITTER_TYPES.map(r => <option key={r}>{r}</option>)}</Select>
          </FormField>
          <FormField label="Located at" error={errors.locationKind}>
            <Select value={f.locationKind} onChange={e => set('locationKind', e.target.value)}>{S1_LOCATION_KINDS.map(r => <option key={r}>{r}</option>)}</Select>
          </FormField>
          <FormField label={`${f.locationKind} name`} required error={errors.locationRef}>
            <Input value={f.locationRef} error={errors.locationRef} onChange={e => set('locationRef', e.target.value)} placeholder="ODF-A-GF" />
          </FormField>
          <FormField label="Code tag" hint="e.g. A → S1-MUM0001-A-01" error={errors.tag}>
            <Input value={f.tag} error={errors.tag} maxLength={6} onChange={e => set('tag', e.target.value.toUpperCase())} />
          </FormField>
        </div>
      </div>
    </Modal>
  )
}

function RatioModal({ s1, isOpen, onClose }) {
  const [ratio, setRatio] = useState('')
  const [error, setError] = useState('')
  useEffect(() => { if (isOpen && s1) { setRatio(s1.ratio); setError('') } }, [isOpen, s1])
  if (!s1) return null
  function submit() { try { changeS1Ratio(s1.id, ratio, by()); onClose() } catch (e) { setError(e.message) } }
  return (
    <Modal isOpen={isOpen} onClose={onClose} title={`Change ratio — ${s1.code}`} size="sm"
      footer={<><Button variant="secondary" size="sm" onClick={onClose}>Cancel</Button><Button size="sm" onClick={submit}>Change ratio</Button></>}>
      <div className="space-y-4">
        {error && <p className="text-sm text-red-600">{error}</p>}
        <p className="text-sm text-gray-600">Currently <b>{s1.ratio}</b> on {describePonPort(s1.inputPonPortId)}. The change is blocked if it breaks the PON cap or strands a connected FAT.</p>
        <FormField label="New ratio" required>
          <Select value={ratio} onChange={e => setRatio(e.target.value)}>{S1_RATIOS.map(r => <option key={r}>{r}</option>)}</Select>
        </FormField>
      </div>
    </Modal>
  )
}

// Connect an unparented FAT to a free output, or move a FAT to another output.
// `fat` preset → pick the output; `target` preset → pick the FAT.
function FeedModal({ project, fat, target, isOpen, onClose }) {
  const [fatId, setFatId] = useState('')
  const [slot, setSlot] = useState('')
  const [reason, setReason] = useState('')
  const [error, setError] = useState('')
  useEffect(() => {
    if (isOpen) { setFatId(fat?.id ?? ''); setSlot(target ? `${target.s1Id}:${target.outputNo}` : ''); setReason(''); setError('') }
  }, [isOpen, fat, target])
  const chosen = fat ?? (fatId ? getFat(fatId) : null)
  const moving = !!getFat(chosen?.id)?.linkedPonPortId
  const fats = getFats(project.id).filter(f => f.status !== 'Retired')
    .sort((a, b) => Number(!!a.linkedPonPortId) - Number(!!b.linkedPonPortId) || a.code.localeCompare(b.code, undefined, { numeric: true }))
  const outputs = getFreeS1Outputs(project.id)
  function submit() {
    try {
      const [s1Id, no] = slot.split(':')
      if (!chosen) throw new Error('Pick a FAT.')
      if (!s1Id) throw new Error('Pick an S1 output.')
      connectFat(chosen.id, s1Id, Number(no), reason, by())
      onClose()
    } catch (e) { setError(e.message) }
  }
  return (
    <Modal isOpen={isOpen} onClose={onClose} title={fat ? `${fat.linkedPonPortId ? 'Move' : 'Connect'} FAT — ${fat.shortLabel}` : 'Connect FAT'} size="md"
      footer={<><Button variant="secondary" size="sm" onClick={onClose}>Cancel</Button><Button size="sm" onClick={submit}>{moving ? 'Move FAT' : 'Connect'}</Button></>}>
      <div className="space-y-4">
        {error && <p className="text-sm text-red-600">{error}</p>}
        {fat
          ? <p className="text-sm text-gray-600">Now fed by <b>{fat.linkedS1Label ? `${fat.linkedS1Label} (${describePonPort(fat.linkedPonPortId)})` : 'nothing'}</b>. The FAT code, ports and customers do not change.</p>
          : (
            <FormField label="FAT" required hint="Unconnected FATs are listed first; picking a connected FAT moves it.">
              <Select value={fatId} onChange={e => setFatId(e.target.value)}>
                <option value="">Select…</option>
                {fats.map(f => <option key={f.id} value={f.id}>{f.shortLabel}{f.linkedPonPortId ? ` — now on ${f.linkedS1Label}` : ' — no parent'}</option>)}
              </Select>
            </FormField>
          )}
        <FormField label="S1 output" required>
          <Select value={slot} onChange={e => setSlot(e.target.value)} disabled={!!target}>
            <option value="">Select a free output…</option>
            {target && !outputs.some(o => `${o.s1Id}:${o.outputNo}` === slot) && <option value={slot}>{slot}</option>}
            {outputs.map(o => <option key={`${o.s1Id}:${o.outputNo}`} value={`${o.s1Id}:${o.outputNo}`}>{o.label}</option>)}
          </Select>
        </FormField>
        {moving && <FormField label="Reason" required><Textarea rows={2} value={reason} onChange={e => setReason(e.target.value)} /></FormField>}
      </div>
    </Modal>
  )
}

// ── Tree ─────────────────────────────────────────────────────────────────

function TreeTab({ project, canDesign }) {
  const [params] = useSearchParams()
  const focusFat = params.get('fat')
  const [tower, setTower] = useState('')
  const [q, setQ] = useState('')
  const [closed, setClosed] = useState(() => new Set())
  const [addS1, setAddS1] = useState({ open: false, pon: null })
  const [ratioS1, setRatioS1] = useState({ open: false, s1: null })
  const [feed, setFeed] = useState({ open: false, fat: null, target: null })
  const towers = getTowers(project.id)
  const tree = getNetworkTree(project.id)
  const warnPct = 80

  const toggle = id => setClosed(prev => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n })
  const filtering = !!tower || !!q.trim()
  const matches = f => {
    if (!f) return false
    if (tower && f.towerId !== tower) return false
    const t = q.trim().toLowerCase()
    return !t || f.code.toLowerCase().includes(t) || f.shortLabel.toLowerCase().includes(t) || (f.legacyName ?? '').toLowerCase().includes(t)
  }
  const unparented = tree.unparented.filter(matches)

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative w-64">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input value={q} onChange={e => setQ(e.target.value)} placeholder="FAT code or legacy name…"
            className="w-full pl-9 pr-3 py-2 text-sm border border-surface-border rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-brand-blue/30" />
        </div>
        <div className="w-40"><Select value={tower} onChange={e => setTower(e.target.value)}><option value="">All towers</option>{towers.map(t => <option key={t.id} value={t.id}>{t.code}</option>)}</Select></div>
        <div className="flex-1" />
        <Button size="sm" variant="ghost" onClick={() => setClosed(new Set())}>Expand all</Button>
        <Button size="sm" variant="ghost" onClick={() => setClosed(new Set([...tree.olts.flatMap(o => o.pons.flatMap(p => p.s1s.map(s => s.s1.id)))]))}>Collapse S1s</Button>
      </div>

      <div className="rounded-xl border border-surface-border bg-white overflow-hidden">
        {tree.olts.length === 0 && <p className="p-6 text-sm text-gray-400">No OLT is linked to this project's hierarchy site yet.</p>}
        {tree.olts.map(({ olt, pons }) => (
          <div key={olt?.id}>
            <TreeRow depth={0} open={!closed.has(olt?.id)} onToggle={() => toggle(olt?.id)} tone="ok">
              <Server size={14} className="text-gray-400" />
              <span className="font-semibold">{olt?.name}</span>
              <span className="text-xs text-gray-400">{olt?.type} · {pons.length} PON ports</span>
            </TreeRow>
            {!closed.has(olt?.id) && pons.map(({ summary: s, s1s }) => {
              const visibleS1 = s1s.filter(n => !filtering || n.outputs.some(o => o.fats.some(matches)))
              if (filtering && visibleS1.length === 0) return null
              const tone = s.overCap || s.status === 'Full' ? 'bad' : s.status === 'Free' ? 'free' : s.pct >= warnPct ? 'warn' : 'ok'
              return (
                <div key={s.ponPortId}>
                  <TreeRow depth={1} open={!closed.has(s.ponPortId)} onToggle={s1s.length ? () => toggle(s.ponPortId) : null} tone={tone}
                    issue={s.overCap ? `Over cap (${s.theoretical} > ${s.cap})` : null}
                    actions={canDesign && s1s.length === 0 && <Button size="xs" variant="secondary" icon={<Plus size={11} />} onClick={() => setAddS1({ open: true, pon: s })}>Add S1</Button>}>
                    <span className="font-medium">PON {pad2(s.portNumber)}</span>
                    {s.s1
                      ? <span className="text-xs text-gray-500">{s.s1Ratio}{s.s2Ratio ? ` × ${s.s2Ratio} = ${s.theoretical}` : ''} · {s.used}/{s.effective} used ({s.pct}%) · cap {s.cap}</span>
                      : <span className="text-xs text-gray-400">Free — no S1 · capacity {s.cap}</span>}
                  </TreeRow>
                  {!closed.has(s.ponPortId) && visibleS1.map(({ s1, outputs }) => {
                    const connected = outputs.filter(o => o.fat).length
                    return (
                      <div key={s1.id}>
                        <TreeRow depth={2} open={!closed.has(s1.id)} onToggle={() => toggle(s1.id)} tone={connected === outputs.length ? 'ok' : 'warn'}
                          actions={canDesign && <><Button size="xs" variant="secondary" onClick={() => setRatioS1({ open: true, s1 })}>Change ratio</Button>{s1.status !== 'Retired' && <Button size="xs" variant="secondary" onClick={() => { const reason = window.prompt(`Retire ${s1.code}? Enter a reason:`); if (reason == null) return; try { retireSplitter(s1.id, reason, getCurrentUser()?.name ?? 'System') } catch (e) { window.alert(e.message) } }}>Retire</Button>}</>}>
                          <span className="font-mono text-xs font-semibold text-brand-blue">{s1.code}</span>
                          <span className="text-xs text-gray-500">{s1.ratio} {s1.type} · {s1.location.kind} {s1.location.refId} · {connected}/{outputs.length} outputs used · {s1.status}</span>
                        </TreeRow>
                        {!closed.has(s1.id) && outputs.map(o => {
                          if (filtering && !o.fats.some(matches)) return null
                          if (!o.fat) {
                            return (
                              <TreeRow key={o.no} depth={3} tone="free"
                                actions={canDesign && <Button size="xs" variant="secondary" onClick={() => setFeed({ open: true, fat: null, target: { s1Id: s1.id, outputNo: o.no } })}>Connect FAT</Button>}>
                                <span className="text-xs text-gray-500">out {pad2(o.no)}</span>
                                <span className="text-xs text-gray-400">free</span>
                              </TreeRow>
                            )
                          }
                          const f = o.fat
                          const u = o.usage
                          const t = getTower(f.towerId)
                          return (
                            <TreeRow key={o.no} depth={3} tone={o.duplicate ? 'bad' : u.pct >= warnPct ? 'warn' : 'ok'} highlight={focusFat === f.id}
                              issue={o.duplicate ? `Output feeds ${o.fats.length} FATs` : null}
                              actions={canDesign && <Button size="xs" variant="secondary" onClick={() => setFeed({ open: true, fat: f, target: null })}>Move FAT</Button>}>
                              <span className="text-xs text-gray-500">out {pad2(o.no)}</span>
                              <Link to={`/ftth/projects/${project.id}/fats-ports?fat=${f.id}`} className="font-mono text-xs font-semibold text-brand-blue hover:underline">{f.shortLabel}</Link>
                              <span className="text-xs text-gray-500">S2 {f.splitterRatio} · Tower {t?.code}{f.legacyName ? ` · ${f.legacyName}` : ''}</span>
                              <span className="text-xs text-gray-700">{u.used}/{u.capacity} ports ({u.pct}%)</span>
                            </TreeRow>
                          )
                        })}
                      </div>
                    )
                  })}
                </div>
              )
            })}
          </div>
        ))}
        {unparented.length > 0 && (
          <div>
            <TreeRow depth={0} tone="bad" issue={`${unparented.length} FAT(s) with no parent`}><span className="font-semibold">Not connected to any S1</span></TreeRow>
            {unparented.map(f => (
              <TreeRow key={f.id} depth={1} tone="bad" highlight={focusFat === f.id}
                actions={canDesign && <Button size="xs" variant="secondary" onClick={() => setFeed({ open: true, fat: f, target: null })}>Connect FAT</Button>}>
                <Link to={`/ftth/projects/${project.id}/fats-ports?fat=${f.id}`} className="font-mono text-xs font-semibold text-brand-blue hover:underline">{f.shortLabel}</Link>
                <span className="text-xs text-gray-500">Tower {getTower(f.towerId)?.code} · S2 {f.splitterRatio}{f.legacyName ? ` · ${f.legacyName}` : ''}</span>
              </TreeRow>
            ))}
          </div>
        )}
      </div>

      <AddS1Modal project={project} pon={addS1.pon} isOpen={addS1.open} onClose={() => setAddS1({ open: false, pon: null })} />
      <RatioModal s1={ratioS1.s1} isOpen={ratioS1.open} onClose={() => setRatioS1({ open: false, s1: null })} />
      <FeedModal project={project} fat={feed.fat} target={feed.target} isOpen={feed.open} onClose={() => setFeed({ open: false, fat: null, target: null })} />
    </div>
  )
}

// ── OLT & PON ────────────────────────────────────────────────────────────

function OltTab({ project, canDesign }) {
  const [err, setErr] = useState('')
  const saveOptics = (id, patch) => { try { setErr(''); saveOltOptics(id, patch, getCurrentUser()?.name ?? 'System') } catch (e) { setErr(e.message) } }
  const sums = getPonSummaries(project.id)
  const oltIds = [...new Set(sums.map(s => s.oltId))]
  const olts = hierarchyStore.getOLTs().filter(o => oltIds.includes(o.id))
  const th = 'px-4 py-2.5 text-left text-xs font-semibold text-gray-500 uppercase tracking-wide whitespace-nowrap'
  return (
    <div className="space-y-6">
      {err && <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{err}</div>}
      <div className="rounded-xl border border-surface-border overflow-hidden bg-white">
        <table className="w-full text-sm">
          <thead><tr className="bg-gray-50/60 border-b border-surface-border">{['OLT', 'Type', 'Optics class', 'Tx dBm', 'Slots', 'PON ports', 'In use', 'Free'].map(h => <th key={h} className={th}>{h}</th>)}</tr></thead>
          <tbody className="divide-y divide-surface-border">
            {olts.length === 0 && <tr><td colSpan={8} className="px-4 py-8 text-center text-sm text-gray-400">No OLT is linked to this project's hierarchy site.</td></tr>}
            {olts.map(o => {
              const mine = sums.filter(s => s.oltId === o.id)
              const inUse = mine.filter(s => s.status !== 'Free').length
              return (
                <tr key={o.id}>
                  <td className="px-4 py-2.5 font-medium text-gray-800">{o.name}</td>
                  <td className="px-4 py-2.5 text-gray-600">{o.type}</td>
                  <td className="px-4 py-2.5">
                    {canDesign
                      ? <select value={getOltOptics(o.id).opticsClass} onChange={e => saveOptics(o.id, { opticsClass: e.target.value })} className="border border-surface-border rounded px-1.5 py-1 text-xs">{getOltOptics(o.id).classes.map(c => <option key={c}>{c}</option>)}</select>
                      : getOltOptics(o.id).opticsClass}
                  </td>
                  <td className="px-4 py-2.5">
                    {canDesign
                      ? <input type="number" step="0.1" defaultValue={getOltOptics(o.id).txDbm} key={getOltOptics(o.id).txDbm} onBlur={e => saveOptics(o.id, { txDbm: e.target.value })} className="border border-surface-border rounded px-1.5 py-1 text-xs w-20" />
                      : getOltOptics(o.id).txDbm}
                  </td>
                  <td className="px-4 py-2.5 text-gray-600">1</td>
                  <td className="px-4 py-2.5 text-gray-600">{mine.length}</td>
                  <td className="px-4 py-2.5 text-gray-600">{inUse}</td>
                  <td className="px-4 py-2.5 text-gray-600">{mine.length - inUse}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      <div className="rounded-xl border border-surface-border overflow-hidden bg-white">
        <table className="w-full text-sm">
          <thead><tr className="bg-gray-50/60 border-b border-surface-border">{['PON', 'S1 attached', 'Theoretical capacity', 'Used', '%', 'Status'].map(h => <th key={h} className={th}>{h}</th>)}</tr></thead>
          <tbody className="divide-y divide-surface-border">
            {sums.map(s => (
              <tr key={s.ponPortId}>
                <td className="px-4 py-2.5 text-gray-800 whitespace-nowrap">{s.label}</td>
                <td className="px-4 py-2.5 text-xs text-gray-600">{s.s1 ? <><span className="font-mono">{s.s1.code}</span> ({s.s1Ratio}, {s.s1.type})</> : <span className="text-gray-400">None — free capacity {s.cap}</span>}</td>
                <td className="px-4 py-2.5 text-xs text-gray-600">{s.s1 ? `${s.s1Ratio}${s.s2Ratio ? ` × ${s.s2Ratio}` : ''} = ${s.theoretical} (cap ${s.cap})` : `0 (cap ${s.cap})`}</td>
                <td className="px-4 py-2.5 text-gray-600">{s.used} / {s.effective}</td>
                <td className="px-4 py-2.5 text-gray-600">{s.pct}%</td>
                <td className="px-4 py-2.5">
                  {s.overCap
                    ? <Badge variant="red" size="sm">Over cap</Badge>
                    : <Badge variant={PON_BADGE[s.status] ?? 'orange'} size="sm">{s.status}</Badge>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

// Collapsible "Optical settings" (loss figures, margins, Rx thresholds) — moved here from the Overview.
function OpticalSettingsPanel({ canDesign, defaultOpen }) {
  const [open, setOpen] = useState(defaultOpen)
  return (
    <div className="mb-4 rounded-lg border border-surface-border bg-white">
      <button type="button" onClick={() => setOpen(o => !o)} className="w-full px-4 py-2.5 flex items-center justify-between text-sm font-semibold text-gray-800">
        <span>Optical settings</span><span className="text-xs text-gray-400">{open ? 'Hide ▲' : 'Show ▼'}</span>
      </button>
      {open && <div className="px-4 pb-4"><FtthPowerSettingsCard canDesign={canDesign} /></div>}
    </div>
  )
}

export default function FtthNetworkTab({ project }) {
  const canDesign = useMicroPermission('FTTH', 'design')
  const [params] = useSearchParams()
  const SUBS = ['tree', 'olt', 'passive', 'trace', 'ill', 'riser', 'pop']
  const [sub, setSub] = useState(SUBS.includes(params.get('sub')) ? params.get('sub') : 'tree')
  // Drawings link into other sub-tabs through ?sub=…; follow the URL when it changes.
  const qs = params.toString()
  useEffect(() => { const q = params.get('sub'); if (SUBS.includes(q)) setSub(q) }, [qs]) // eslint-disable-line react-hooks/exhaustive-deps
  const [, tick] = useState(0)
  useEffect(() => subscribeFtth(() => tick(n => n + 1)), [])
  return (
    <div className="p-6 space-y-5">
      <div className="flex gap-1 border-b border-surface-border">
        {[['tree', 'Shared (PON) tree'], ['olt', 'OLT & PON'], ['passive', 'Passive plant'], ['trace', 'Trace & budget'], ['ill', 'Dedicated (ILL)'], ['riser', 'Riser view'], ['pop', 'POP view']].map(([k, l]) => (
          <button key={k} onClick={() => setSub(k)}
            className={`px-4 py-2 text-sm font-medium -mb-px border-b-2 ${sub === k ? 'border-brand-blue text-brand-blue' : 'border-transparent text-gray-500 hover:text-gray-700'}`}>{l}</button>
        ))}
      </div>
      {sub === 'tree' && <TreeTab project={project} canDesign={canDesign} />}
      {sub === 'olt' && <OltTab project={project} canDesign={canDesign} />}
      {sub === 'trace' && <>
        <OpticalSettingsPanel canDesign={canDesign} defaultOpen={params.get('settings') === '1'} />
        <FtthTraceTab project={project} />
      </>}
      {sub === 'ill' && <FtthIllTab project={project} />}
      {sub === 'riser' && <RiserView project={project} />}
      {sub === 'pop' && <PopView project={project} />}
      {sub === 'passive' && <PassivePlantPanel project={project} canDesign={canDesign} />}
    </div>
  )
}
