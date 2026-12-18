import { useState, useEffect, useMemo } from 'react'
import { useSearchParams, Link } from 'react-router-dom'
import { Plus, Pencil, X, AlertTriangle, Printer, MapPin, Search, Link2, Trash2 } from 'lucide-react'
import Button from '../../components/ui/Button'
import Badge from '../../components/ui/Badge'
import Modal from '../../components/ui/Modal'
import { FormField, Input, Select, Textarea } from '../../components/ui/FormInputs'
import {
  subscribeFtth, getFtthSettings, getTowers, getTower, getFloors, getFloor, getShafts, getUnits, getUnit,
  getFats, getFat, getFatPorts, getFatPort, getFatUsage, getProjectFatSummary, getProjectPonPorts, describePonPort,
  previewFatCode, saveFat, deleteFat, setFatStatus, relinkFatPon, addPowerReading, setFatLabelVerified, getFreeS1Outputs, getFatFeed, getFatFiberFeed, getFatBudget, retireFat, fatActiveBlockers, markVerified, isUnverified,
  reservePort, activatePort, suspendPort, resumePort, vacatePort, freePort, markPortFaulty, swapPort, isDropOverLimit,
  FAT_RATIOS, FAT_STAGES, FAT_PHYSICAL_PORTS, FAT_STATUSES, WAVELENGTHS_NM, USED_PORT_STATES,
} from '../../data/ftthStore'
import { CUSTOMERS, getCustomer } from '../../data/customersData'
import { getCurrentUser } from '../../data/sessionStore'
import { useMicroPermission } from '../../data/rolesStore'
import { formatDateTime, fmtDbm } from './ftthShared'
import GisPointModal from '../../components/ftth/map/GisPointModal'
import { AuditHistoryLink } from '../../components/ftth/AuditTrail'
import { canFtth, assertFtthPerm } from '../../utils/ftthAccess'

const FAT_BADGE = { Planned: 'gray', Installed: 'blue', Active: 'green', Faulty: 'red', Retired: 'slate' }
const PORT_TILE = {
  Free: 'bg-gray-50 border-gray-200 text-gray-500',
  Reserved: 'bg-amber-100 border-amber-300 text-amber-800',
  Active: 'bg-emerald-100 border-emerald-300 text-emerald-800',
  Suspended: 'bg-orange-100 border-orange-300 text-orange-800',
  Vacant: 'bg-sky-100 border-sky-300 text-sky-800',
  Faulty: 'bg-red-100 border-red-300 text-red-700',
}
const by = () => getCurrentUser()?.name ?? 'System'
const pad2 = v => String(v).padStart(2, '0')

const custName = port => (port.customerId ? getCustomer(port.customerId)?.name : '') || port.legacyName || ''
const custLabel = port => {
  const id = port.customerId ?? port.lastCustomerId
  const name = (id ? getCustomer(id)?.name : '') || port.legacyName
  return name ? `${port.customerId ? '' : 'Formerly '}${name}${id ? ` (${id})` : ''}` : ''
}

function servesText(fat) {
  const codes = fat.servedFloorIds.map(id => getFloor(id)).filter(Boolean).sort((a, b) => a.seq - b.seq).map(f => f.code)
  if (codes.length <= 1) return codes[0] ?? '—'
  return `${codes[0]}–${codes[codes.length - 1]}`
}

function UsageBar({ usage }) {
  const warn = getFtthSettings().fatWarnPct
  const color = usage.pct >= 100 ? 'bg-red-500' : usage.pct >= warn ? 'bg-amber-500' : 'bg-emerald-500'
  return (
    <div className="flex items-center gap-2 min-w-[7rem]">
      <div className="flex-1 h-1.5 rounded-full bg-gray-100 overflow-hidden"><div className={`h-full ${color}`} style={{ width: `${Math.min(100, usage.pct)}%` }} /></div>
      <span className="text-xs text-gray-600 whitespace-nowrap">{usage.used} / {usage.capacity}</span>
    </div>
  )
}

function Stat({ label, value, warn }) {
  return (
    <div className={`rounded-lg border px-3 py-2.5 ${warn ? 'border-amber-300 bg-amber-50' : 'border-surface-border bg-white'}`}>
      <p className="text-lg font-bold text-gray-900">{value}</p>
      <p className="text-[11px] text-gray-500">{label}</p>
    </div>
  )
}

function Flag({ children, color = 'amber' }) {
  const c = color === 'red' ? 'bg-red-50 text-red-600 border-red-200' : 'bg-amber-50 text-amber-700 border-amber-200'
  return <span className={`inline-block text-[10px] font-medium px-1.5 py-0.5 rounded border whitespace-nowrap ${c}`}>{children}</span>
}

// ── Add / Edit FAT ───────────────────────────────────────────────────────
const blankFat = () => ({
  towerId: '', shaftId: '', mountFloorId: '', servedFloorIds: [], splitterRatio: '1:16', splitterStage: 'S2', physicalPorts: 16,
  linkedPonPortId: '', linkedS1Label: '', geo: { lat: '', lng: '' }, photoName: '', legacyName: '', status: 'Planned',
})

export function FatModal({ project, fat, isOpen, onClose, onSaved }) {
  const [form, setForm] = useState(blankFat())
  const [errors, setErrors] = useState({})
  const towers = getTowers(project.id)
  const ponPorts = getProjectPonPorts(project.id)

  useEffect(() => {
    if (!isOpen) return
    setErrors({})
    setForm(fat ? { ...fat, linkedPonPortId: fat.linkedPonPortId ?? '', geo: { lat: fat.geo?.lat ?? '', lng: fat.geo?.lng ?? '' }, photoName: fat.photoName ?? '' } : blankFat())
  }, [isOpen, fat])

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }))
  const shafts = form.towerId ? getShafts(form.towerId) : []
  const floors = form.towerId ? getFloors(form.towerId) : []
  const preview = !fat && form.towerId && form.shaftId && form.mountFloorId ? previewFatCode(project.id, form.towerId, form.shaftId, form.mountFloorId) : null

  function pickTower(id) { setForm(f => ({ ...f, towerId: id, shaftId: '', mountFloorId: '', servedFloorIds: [] })) }
  function pickMount(id) { setForm(f => ({ ...f, mountFloorId: id, servedFloorIds: f.servedFloorIds.length ? f.servedFloorIds : (id ? [id] : []) })) }
  const toggleServed = id => setForm(f => ({ ...f, servedFloorIds: f.servedFloorIds.includes(id) ? f.servedFloorIds.filter(x => x !== id) : [...f.servedFloorIds, id] }))

  function submit() {
    try {
      const saved = saveFat({ ...form, linkedPonPortId: form.linkedPonPortId || null }, by())
      onSaved(saved)
      onClose()
    } catch (e) { setErrors(e.errors ?? { _: e.message }) }
  }

  return (
    <Modal
      isOpen={isOpen} onClose={onClose} title={fat ? `Edit FAT ${fat.shortLabel}` : 'Add FAT'} size="lg"
      footer={<><Button variant="secondary" size="sm" onClick={onClose}>Cancel</Button><Button size="sm" onClick={submit}>{fat ? 'Save' : 'Add FAT'}</Button></>}
    >
      <div className="space-y-4">
        {errors._ && <p className="text-sm text-red-600">{errors._}</p>}
        {errors.code && <p className="text-sm text-red-600">{errors.code}</p>}
        <div className="grid grid-cols-3 gap-3">
          <FormField label="Tower" required error={errors.towerId}>
            <Select value={form.towerId} disabled={!!fat} onChange={e => pickTower(e.target.value)}>
              <option value="">Select…</option>
              {towers.map(t => <option key={t.id} value={t.id}>{t.code} — {t.name}</option>)}
            </Select>
          </FormField>
          <FormField label="Shaft" required error={errors.shaftId}>
            <Select value={form.shaftId} disabled={!!fat || !form.towerId} onChange={e => set('shaftId', e.target.value)}>
              <option value="">Select…</option>
              {shafts.map(s => <option key={s.id} value={s.id}>{s.code} ({s.type})</option>)}
            </Select>
          </FormField>
          <FormField label="Mount floor" required error={errors.mountFloorId}>
            <Select value={form.mountFloorId} disabled={!!fat || !form.towerId} onChange={e => pickMount(e.target.value)}>
              <option value="">Select…</option>
              {floors.map(f => <option key={f.id} value={f.id}>{f.code}</option>)}
            </Select>
          </FormField>
        </div>
        <div className="rounded-lg bg-gray-50 border border-surface-border px-3 py-2 text-sm">
          <span className="text-xs text-gray-500">FAT code </span>
          <span className="font-mono font-semibold text-gray-800">{fat ? fat.code : preview?.code ?? '—'}</span>
          {(fat ?? preview) && <span className="text-xs text-gray-400 ml-3">sticker {fat ? fat.shortLabel : preview.shortLabel} · seq {pad2(fat ? fat.seq : preview.seq)}</span>}
        </div>
        <FormField label="Served floors (same tower)" required error={errors.servedFloorIds}>
          <div className="flex flex-wrap gap-1.5">
            {floors.length === 0 && <span className="text-xs text-gray-400">Pick a tower first.</span>}
            {floors.map(f => {
              const on = form.servedFloorIds.includes(f.id)
              return <button key={f.id} type="button" onClick={() => toggleServed(f.id)}
                className={`px-2 py-1 rounded border text-xs font-mono ${on ? 'bg-brand-blue text-white border-brand-blue' : 'bg-white text-gray-600 border-surface-border'}`}>{f.code}</button>
            })}
          </div>
        </FormField>
        <div className="grid grid-cols-3 gap-3">
          <FormField label="Splitter ratio" error={errors.splitterRatio}>
            <Select value={form.splitterRatio} onChange={e => set('splitterRatio', e.target.value)}>{FAT_RATIOS.map(r => <option key={r}>{r}</option>)}</Select>
          </FormField>
          <FormField label="Splitter stage" error={errors.splitterStage}>
            <Select value={form.splitterStage} onChange={e => set('splitterStage', e.target.value)}>{FAT_STAGES.map(r => <option key={r}>{r}</option>)}</Select>
          </FormField>
          <FormField label="Physical ports" error={errors.physicalPorts}>
            <Select value={form.physicalPorts} onChange={e => set('physicalPorts', Number(e.target.value))}>{FAT_PHYSICAL_PORTS.map(r => <option key={r}>{r}</option>)}</Select>
          </FormField>
        </div>
        <div className="grid grid-cols-2 gap-3">
          {fat ? (
            <FormField label="Fed by" hint="Managed in Network → Tree">
              <p className="text-sm text-gray-700 py-2">{fat.linkedS1Label ? `${describePonPort(fat.linkedPonPortId)} · ${fat.linkedS1Label}` : 'Not connected to an S1'}</p>
            </FormField>
          ) : (
            <FormField label="Connect to PON port" error={errors.linkedPonPortId} hint="Optional — uses the first free S1 output on that PON; otherwise connect in Network → Tree">
              <Select value={form.linkedPonPortId} onChange={e => set('linkedPonPortId', e.target.value)}>
                <option value="">Not connected</option>
                {ponPorts.map(p => <option key={p.id} value={p.id}>{p.label}</option>)}
              </Select>
            </FormField>
          )}
        </div>
        <div className="grid grid-cols-3 gap-3">
          <FormField label="Latitude"><Input type="number" step="any" value={form.geo.lat} onChange={e => set('geo', { ...form.geo, lat: e.target.value === '' ? '' : Number(e.target.value) })} /></FormField>
          <FormField label="Longitude"><Input type="number" step="any" value={form.geo.lng} onChange={e => set('geo', { ...form.geo, lng: e.target.value === '' ? '' : Number(e.target.value) })} /></FormField>
          <FormField label="Photo">
            <Input type="file" accept="image/*" onChange={e => set('photoName', e.target.files?.[0]?.name ?? form.photoName)} />
            {form.photoName && <p className="text-xs text-gray-500 mt-1">{form.photoName}</p>}
          </FormField>
        </div>
        <FormField label="Legacy name"><Input value={form.legacyName ?? ''} onChange={e => set('legacyName', e.target.value)} /></FormField>
      </div>
    </Modal>
  )
}

// ── Port action modal ────────────────────────────────────────────────────
const ACTION_TITLE = {
  reserve: 'Reserve port', activate: 'Activate port', suspend: 'Suspend port', resume: 'Resume port',
  vacate: 'Vacate port', free: 'Free port', faulty: 'Mark port faulty', swap: 'Swap port',
}

function PortActionModal({ action, port, fat, isOpen, onClose }) {
  const [f, setF] = useState({})
  const [error, setError] = useState('')
  const maxDrop = getFtthSettings().maxDropLengthM

  const units = useMemo(() => {
    if (!isOpen || !fat) return []
    return getUnits({ towerId: fat.towerId }).filter(u => fat.servedFloorIds.includes(u.floorId)).sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true }))
  }, [isOpen, fat])

  useEffect(() => {
    if (!isOpen || !port) return
    setError('')
    setF({ unitId: port.unitId ?? '', leadId: port.leadId ?? '', days: getFtthSettings().reservationDays, customerId: port.customerId ?? '', customerName: port.legacyName ?? '', dropLengthM: port.dropLengthM ?? '', ontSerial: port.ontSerial ?? '', reason: '', target: '' })
  }, [isOpen, port?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!port || !fat) return null
  const set = (k, v) => setF(x => ({ ...x, [k]: v }))
  const freePorts = getFatPorts(fat.id).filter(p => p.state === 'Free' && p.id !== port.id)
  const over = action === 'activate' && f.dropLengthM !== '' && Number(f.dropLengthM) > maxDrop
  const needsReason = ['vacate', 'free', 'faulty', 'swap'].includes(action) || over

  function submit() {
    // manageFat covers every port action; installation / fault roles get their own subset.
    const need = ['activate', 'swap'].includes(action) ? 'install' : action === 'faulty' ? 'faultOps' : 'manageFat'
    if (!canFtth('manageFat') && !assertFtthPerm(need, `${action} a port`)) return
    try {
      const u = by()
      if (action === 'reserve') reservePort(port.id, { unitId: f.unitId, leadId: f.leadId, days: Number(f.days) }, u)
      else if (action === 'activate') activatePort(port.id, { customerId: f.customerId || null, customerName: f.customerName, unitId: f.unitId, dropLengthM: f.dropLengthM, ontSerial: f.ontSerial, reason: f.reason }, u)
      else if (action === 'suspend') suspendPort(port.id, f.reason, u)
      else if (action === 'resume') resumePort(port.id, f.reason, u)
      else if (action === 'vacate') vacatePort(port.id, f.reason, u)
      else if (action === 'free') freePort(port.id, f.reason, u)
      else if (action === 'faulty') markPortFaulty(port.id, f.reason, u)
      else if (action === 'swap') swapPort(port.id, f.target, f.reason, u)
      onClose()
    } catch (e) { setError(e.message) }
  }

  const unitSelect = (
    <FormField label="Unit (flat) served" required>
      <Select value={f.unitId} onChange={e => set('unitId', e.target.value)}>
        <option value="">Select…</option>
        {units.map(u => <option key={u.id} value={u.id}>{u.code} · {u.type} · {u.status}</option>)}
      </Select>
    </FormField>
  )

  return (
    <Modal
      isOpen={isOpen} onClose={onClose} title={`${ACTION_TITLE[action] ?? ''} — ${fat.shortLabel} / port ${port.portNo}`} size="md"
      footer={<><Button variant="secondary" size="sm" onClick={onClose}>Cancel</Button><Button size="sm" variant={action === 'faulty' ? 'danger' : 'primary'} onClick={submit}>{ACTION_TITLE[action]}</Button></>}
    >
      <div className="space-y-4">
        {error && <p className="text-sm text-red-600">{error}</p>}
        {action === 'reserve' && (<>
          {unitSelect}
          <div className="grid grid-cols-2 gap-3">
            <FormField label="Lead ID (optional)"><Input value={f.leadId} onChange={e => set('leadId', e.target.value)} /></FormField>
            <FormField label="Reserve for (days)"><Input type="number" min={1} value={f.days} onChange={e => set('days', e.target.value)} /></FormField>
          </div>
        </>)}
        {action === 'activate' && (<>
          {unitSelect}
          <FormField label="Customer" required>
            <Select value={f.customerId} onChange={e => set('customerId', e.target.value)}>
              <option value="">— Other (type a name) —</option>
              {CUSTOMERS.map(c => <option key={c.id} value={c.id}>{c.name} · {c.id}</option>)}
            </Select>
          </FormField>
          {!f.customerId && <FormField label="Customer name"><Input value={f.customerName} onChange={e => set('customerName', e.target.value)} /></FormField>}
          <div className="grid grid-cols-2 gap-3">
            <FormField label="Drop length (m)" hint={`Over ${maxDrop} m is flagged`}><Input type="number" min={0} value={f.dropLengthM} onChange={e => set('dropLengthM', e.target.value)} /></FormField>
            <FormField label="ONT serial"><Input value={f.ontSerial} onChange={e => set('ontSerial', e.target.value)} /></FormField>
          </div>
          {over && <p className="flex items-center gap-1.5 text-xs text-amber-700"><AlertTriangle size={12} /> Drop &gt;{maxDrop} m — a reason is required.</p>}
        </>)}
        {action === 'swap' && (
          <FormField label="Move to Free port" required>
            <Select value={f.target} onChange={e => set('target', e.target.value)}>
              <option value="">Select…</option>
              {freePorts.map(p => <option key={p.id} value={p.id}>Port {p.portNo}</option>)}
            </Select>
          </FormField>
        )}
        {['suspend', 'resume'].includes(action) && <p className="text-sm text-gray-600">Port {port.portNo} will become {action === 'suspend' ? 'Suspended' : 'Active'}.</p>}
        {(needsReason || ['suspend', 'resume', 'activate'].includes(action)) && (
          <FormField label={needsReason ? 'Reason' : 'Note (optional)'} required={needsReason}>
            <Textarea rows={2} value={f.reason} onChange={e => set('reason', e.target.value)} />
          </FormField>
        )}
      </div>
    </Modal>
  )
}

// ── Other small modals ───────────────────────────────────────────────────
function RelinkModal({ fat, isOpen, onClose }) {
  const [slot, setSlot] = useState('')
  const [reason, setReason] = useState('')
  const [error, setError] = useState('')
  useEffect(() => { if (isOpen) { setSlot(''); setReason(''); setError('') } }, [isOpen])
  if (!fat) return null
  const options = getFreeS1Outputs(fat.projectId)
  function submit() {
    try {
      const [s1Id, no] = slot.split(':')
      relinkFatPon(fat.id, { s1Id, outputNo: Number(no) }, reason, by())
      onClose()
    } catch (e) { setError(e.message) }
  }
  return (
    <Modal isOpen={isOpen} onClose={onClose} title={`Move to another S1 output — ${fat.shortLabel}`} size="md"
      footer={<><Button variant="secondary" size="sm" onClick={onClose}>Cancel</Button><Button size="sm" onClick={submit}>Move</Button></>}>
      <div className="space-y-4">
        {error && <p className="text-sm text-red-600">{error}</p>}
        <p className="text-sm text-gray-600">Currently fed by <b>{fat.linkedS1Label ? `${fat.linkedS1Label} (${describePonPort(fat.linkedPonPortId)})` : 'nothing'}</b>. The FAT code, ports and customers do not change.</p>
        <FormField label="New S1 output" required>
          <Select value={slot} onChange={e => setSlot(e.target.value)}>
            <option value="">Select a free output…</option>
            {options.map(o => <option key={`${o.s1Id}:${o.outputNo}`} value={`${o.s1Id}:${o.outputNo}`}>{o.label}</option>)}
          </Select>
        </FormField>
        <FormField label="Reason" required><Textarea rows={2} value={reason} onChange={e => setReason(e.target.value)} /></FormField>
      </div>
    </Modal>
  )
}

function ReadingModal({ fat, isOpen, onClose }) {
  const [f, setF] = useState({ dbm: '', wavelengthNm: 1490, meter: '', engineer: '' })
  const [error, setError] = useState('')
  useEffect(() => { if (isOpen) { setF({ dbm: '', wavelengthNm: 1490, meter: '', engineer: getCurrentUser()?.name ?? '' }); setError('') } }, [isOpen])
  if (!fat) return null
  const set = (k, v) => setF(x => ({ ...x, [k]: v }))
  function submit() { try { addPowerReading(fat.id, f, by()); onClose() } catch (e) { setError(e.message) } }
  return (
    <Modal isOpen={isOpen} onClose={onClose} title={`Add power reading — ${fat.shortLabel}`} size="sm"
      footer={<><Button variant="secondary" size="sm" onClick={onClose}>Cancel</Button><Button size="sm" onClick={submit}>Add reading</Button></>}>
      <div className="space-y-4">
        {error && <p className="text-sm text-red-600">{error}</p>}
        <div className="grid grid-cols-2 gap-3">
          <FormField label="Power (dBm)" required><Input type="number" step="0.1" value={f.dbm} onChange={e => set('dbm', e.target.value)} placeholder="-17.5" /></FormField>
          <FormField label="Wavelength">
            <Select value={f.wavelengthNm} onChange={e => set('wavelengthNm', Number(e.target.value))}>{WAVELENGTHS_NM.map(w => <option key={w} value={w}>{w} nm</option>)}</Select>
          </FormField>
        </div>
        <FormField label="Meter"><Input value={f.meter} onChange={e => set('meter', e.target.value)} /></FormField>
        <FormField label="Engineer"><Input value={f.engineer} onChange={e => set('engineer', e.target.value)} /></FormField>
      </div>
    </Modal>
  )
}

// Loads a tiny QR generator from the CDN on first use (falls back to text only).
let _qrLoader = null
function loadQr() {
  if (window.qrcode) return Promise.resolve(window.qrcode)
  if (!_qrLoader) {
    _qrLoader = new Promise((resolve, reject) => {
      const s = document.createElement('script')
      s.src = 'https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/qrcode.js'
      s.onload = () => resolve(window.qrcode)
      s.onerror = () => { _qrLoader = null; reject(new Error('QR library unavailable')) }
      document.head.appendChild(s)
    })
  }
  return _qrLoader
}

function LabelModal({ fat, isOpen, onClose }) {
  const [svg, setSvg] = useState('')
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    if (!isOpen || !fat) return
    let live = true
    setSvg(''); setFailed(false)
    loadQr().then(qr => {
      const q = qr(0, 'M'); q.addData(fat.code); q.make()
      if (live) setSvg(q.createSvgTag({ cellSize: 4, margin: 0, scalable: true }))
    }).catch(() => { if (live) setFailed(true) })
    return () => { live = false }
  }, [isOpen, fat?.code]) // eslint-disable-line react-hooks/exhaustive-deps
  if (!fat) return null
  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Print QR label" size="sm"
      footer={<><Button variant="secondary" size="sm" onClick={onClose}>Close</Button><Button size="sm" icon={<Printer size={13} />} onClick={() => window.print()}>Print</Button></>}>
      <style>{`@media print { body * { visibility: hidden !important; } #fat-sticker, #fat-sticker * { visibility: visible !important; } #fat-sticker { position: fixed; left: 0; top: 0; } }`}</style>
      <div id="fat-sticker" className="border-2 border-gray-800 rounded-lg p-4 w-64 mx-auto text-center bg-white">
        <p className="text-3xl font-black font-mono tracking-tight text-gray-900 leading-tight">{fat.shortLabel}</p>
        <div className="w-32 h-32 mx-auto my-3 flex items-center justify-center">
          {svg ? <div className="w-full h-full" dangerouslySetInnerHTML={{ __html: svg }} /> : <span className="text-[10px] text-gray-400">{failed ? 'QR library unavailable' : 'Loading QR…'}</span>}
        </div>
        <p className="text-[10px] font-mono text-gray-600 break-all">{fat.code}</p>
      </div>
    </Modal>
  )
}

// ── FAT detail drawer ────────────────────────────────────────────────────
function Section({ title, right, children }) {
  return (
    <section className="space-y-2">
      <div className="flex items-center justify-between">
        <h4 className="text-xs font-semibold text-gray-500 uppercase tracking-wide">{title}</h4>{right}
      </div>
      {children}
    </section>
  )
}

export function FatDrawer({ fatId, canManage, onClose, onEdit, onDeleted }) {
  const fat = getFat(fatId)
  const canVerify = useMicroPermission('FTTH', 'editProject')
  const canInstall = useMicroPermission('FTTH', 'install')
  const canFault = useMicroPermission('FTTH', 'faultOps')
  const [portId, setPortId] = useState(null)
  const [action, setAction] = useState(null)
  const [modal, setModal] = useState('') // relink | reading | label
  const [error, setError] = useState('')
  const [status, setStatus] = useState('')
  const [gisParams] = useSearchParams()

  useEffect(() => { setPortId(null); setError(''); setStatus(fat?.status ?? ''); if (gisParams.get('gis') === '1' && canVerify) setModal('gis') }, [fatId]) // eslint-disable-line react-hooks/exhaustive-deps
  if (!fat) return null

  const ports = getFatPorts(fat.id)
  const usage = getFatUsage(fat.id)
  const port = portId ? getFatPort(portId) : null
  const units = getUnits({ towerId: fat.towerId }).filter(u => u.coveringFatId === fat.id).sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true }))
  const portOfUnit = id => ports.find(p => p.unitId === id && USED_PORT_STATES.includes(p.state))
  const blockers = fatActiveBlockers(fat)
  const act = a => { setError(''); setAction(a) }
  const run = fn => { if (!canManage && !assertFtthPerm('manageFat', 'change this FAT')) return; try { fn(); setError('') } catch (e) { setError(e.message) } }

  const portActionAllowed = a => canManage || (canInstall && ['activate', 'swap'].includes(a)) || (canFault && ['faulty', 'free'].includes(a))
  const actions = !port ? [] : ({
    Free: ['reserve', 'activate', 'faulty'],
    Reserved: ['activate', 'swap', 'free', 'faulty'],
    Active: ['suspend', 'vacate', 'swap'],
    Suspended: ['resume', 'vacate', 'swap'],
    Vacant: ['free', 'faulty'],
    Faulty: ['free'],
  }[port.state]).filter(portActionAllowed)

  return (
    <aside className="fixed top-0 right-0 bottom-0 w-full max-w-[34rem] z-40 bg-white border-l border-surface-border shadow-2xl flex flex-col">
      <div className="flex items-start justify-between px-5 py-4 border-b border-surface-border gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-mono text-sm font-bold text-gray-900 break-all">{fat.code}</span>
            <Badge variant={FAT_BADGE[fat.status]} size="sm" dot>{fat.status}</Badge>
            <AuditHistoryLink objectType="FAT" objectId={fat.id} label={fat.code} />
          </div>
          <p className="text-xs text-gray-500 mt-1">
            {[describePonPort(fat.linkedPonPortId) || 'No PON linked', fat.linkedS1Label, fat.splitterRatio, `${usage.used} of ${usage.capacity} ports used`, `serves floor ${servesText(fat)}`].filter(Boolean).join(' · ')}
          </p>
        </div>
        <button onClick={onClose} className="w-8 h-8 flex items-center justify-center rounded-lg hover:bg-gray-100 text-gray-400 shrink-0"><X size={16} /></button>
      </div>

      <div className="flex-1 overflow-y-auto p-5 space-y-6">
        {error && <p className="text-sm text-red-600">{error}</p>}

        <Section title={`Ports · ${usage.pct}% used`}>
          <div className="grid grid-cols-4 sm:grid-cols-8 gap-1.5">
            {ports.map(p => {
              const unit = p.unitId ? getUnit(p.unitId) : null
              const label = unit?.code ?? custName(p)
              return (
                <button key={p.id} type="button" onClick={() => setPortId(p.id)} title={`Port ${p.portNo} · ${p.state}${unit ? ` · ${unit.code}` : ''}${custLabel(p) ? ` · ${custLabel(p)}` : ''}${isDropOverLimit(p) ? ' · Drop >35 m' : ''}`}
                  className={`relative rounded border px-1 py-1.5 text-center transition-colors ${PORT_TILE[p.state]} ${portId === p.id ? 'ring-2 ring-brand-blue' : ''}`}>
                  <span className="block text-xs font-bold">{p.portNo}</span>
                  <span className="block text-[9px] leading-tight truncate">{label || '—'}</span>
                  {isDropOverLimit(p) && <span className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-red-500" title="Drop >35 m" />}
                </button>
              )
            })}
          </div>
          <div className="flex flex-wrap gap-2 text-[10px] text-gray-500">
            {Object.keys(PORT_TILE).map(s => <span key={s} className="inline-flex items-center gap-1"><span className={`w-2.5 h-2.5 rounded border ${PORT_TILE[s]}`} />{s} {usage.byState[s]}</span>)}
          </div>
        </Section>

        {port && (
          <Section title={`Port ${port.portNo}`} right={<button onClick={() => setPortId(null)} className="text-xs text-gray-400 hover:text-gray-600">Close</button>}>
            <div className="rounded-lg border border-surface-border p-3 space-y-3">
              <div className="flex items-center gap-2 flex-wrap text-sm">
                <span className={`px-2 py-0.5 rounded border text-xs font-medium ${PORT_TILE[port.state]}`}>{port.state}</span>
                <AuditHistoryLink objectType="Port" objectId={port.id} label={`${fat.code} P${port.portNo}`} />
                {port.unitId && <span className="text-gray-600">Unit <span className="font-mono">{getUnit(port.unitId)?.code}</span></span>}
                {custLabel(port) && <span className="text-gray-600">· {port.customerId ? <Link className="text-brand-blue hover:underline" to={`/customers/${port.customerId}`}>{custLabel(port)}</Link> : custLabel(port)}</span>}
                {port.state === 'Vacant' && port.vacatedAt && <span className="text-xs text-gray-500">· vacant since {formatDateTime(port.vacatedAt)} (auto-released after {getFtthSettings().vacantDropDays} days)</span>}
                {port.dropLengthM != null && <span className="text-gray-500">· drop {port.dropLengthM} m</span>}
                {isDropOverLimit(port) && <Flag color="red">Drop &gt;{getFtthSettings().maxDropLengthM} m</Flag>}
                {port.reservedUntil && <span className="text-xs text-gray-500">until {formatDateTime(port.reservedUntil)}</span>}
                {port.ontSerial && <span className="text-xs font-mono text-gray-500">{port.ontSerial}</span>}
              </div>
              {actions.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {actions.map(a => <Button key={a} size="sm" variant={a === 'faulty' ? 'danger' : 'secondary'} onClick={() => act(a)}>{a === 'free' && port.state === 'Vacant' ? 'Release now' : ACTION_TITLE[a].replace(' port', '')}</Button>)}
                </div>
              )}
              <div>
                <p className="text-[11px] font-semibold text-gray-500 uppercase mb-1">History</p>
                {port.history.length === 0 ? <p className="text-xs text-gray-400">No history yet.</p> : (
                  <ol className="space-y-1.5 max-h-48 overflow-y-auto">
                    {[...port.history].reverse().map((h, i) => (
                      <li key={i} className="text-xs text-gray-600">
                        <span className="font-medium">{h.fromState} → {h.toState}</span> · {formatDateTime(h.at)} · {h.by}
                        {h.reason && <span className="text-gray-400"> — {h.reason}</span>}
                      </li>
                    ))}
                  </ol>
                )}
              </div>
            </div>
          </Section>
        )}

        <Section title="Served units">
          <div className="rounded-lg border border-surface-border overflow-hidden">
            <table className="w-full text-xs">
              <thead><tr className="bg-gray-50 text-gray-500">{['Unit', 'Status', 'Port', 'Est. drop'].map(h => <th key={h} className="px-3 py-1.5 text-left font-semibold">{h}</th>)}</tr></thead>
              <tbody className="divide-y divide-surface-border">
                {units.length === 0 ? <tr><td colSpan={4} className="px-3 py-4 text-center text-gray-400">No units on the served floors.</td></tr> : units.map(u => {
                  const p = portOfUnit(u.id)
                  return (
                    <tr key={u.id}>
                      <td className="px-3 py-1.5 font-mono">{u.code}</td>
                      <td className="px-3 py-1.5">{u.status}</td>
                      <td className="px-3 py-1.5">{p ? <button className="text-brand-blue hover:underline" onClick={() => setPortId(p.id)}>#{p.portNo} {p.state}</button> : '—'}</td>
                      <td className="px-3 py-1.5">{u.estDropLengthM != null ? `${u.estDropLengthM} m` : '—'}{u.estDropLengthM > getFtthSettings().maxDropLengthM && <span className="ml-1 text-red-500">⚠</span>}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </Section>

        <Section title="Power readings" right={canManage && <Button size="sm" variant="secondary" icon={<Plus size={12} />} onClick={() => setModal('reading')}>Add reading</Button>}>
          {fat.powerReadings.length === 0 ? <p className="text-xs text-gray-400">No readings yet.</p> : (
            <ul className="space-y-1">
              {[...fat.powerReadings].reverse().map((r, i) => (
                <li key={i} className="text-xs text-gray-600"><span className="font-semibold text-gray-800">{fmtDbm(r.dbm)}</span> @ {r.wavelengthNm} nm · {r.meter || 'meter n/a'} · {r.engineer} · {formatDateTime(r.at)}</li>
              ))}
            </ul>
          )}
        </Section>

        <Section title="PON link" right={canManage && <Button size="sm" variant="secondary" icon={<Link2 size={12} />} onClick={() => setModal('relink')}>Move to another S1 output</Button>}>
          {(() => {
            const feed = getFatFeed(fat.id)
            return feed
              ? <p className="text-sm text-gray-700">Fed by: <Link to={`/ftth/projects/${fat.projectId}/network?fat=${fat.id}`} className="text-brand-blue hover:underline">{feed.text}</Link></p>
              : <p className="text-sm text-gray-700">Not connected to an S1 — <Link to={`/ftth/projects/${fat.projectId}/network?fat=${fat.id}`} className="text-brand-blue hover:underline">connect it in the Network tab</Link></p>
          })()}
          {fat.repatchLog.length > 0 && (
            <ul className="space-y-1">
              {[...fat.repatchLog].reverse().map((r, i) => (
                <li key={i} className="text-xs text-gray-600">{formatDateTime(r.at)} · {r.by}: {r.fromLabel || describePonPort(r.fromPon) || 'none'} → {r.toLabel || describePonPort(r.toPon)} <span className="text-gray-400">— {r.reason}</span></li>
              ))}
            </ul>
          )}
        </Section>

        <Section title="Fiber feed">
          {(() => {
            const ff = getFatFiberFeed(fat.id)
            if (!ff || !ff.parts.length) return <p className="text-sm text-amber-700">No incoming core — add a riser tap in Network → Passive plant.</p>
            return (
              <p className={`text-sm ${ff.faulty ? 'text-red-600' : 'text-gray-700'}`}>
                {ff.parts.map((p, i) => (
                  <span key={i}>{i > 0 && ' ← '}<Link to={p.link} className="text-brand-blue hover:underline">{p.label}</Link></span>
                ))}
                {!ff.complete && <span className="block text-xs text-amber-700 mt-0.5">Chain is incomplete.</span>}
                {ff.faulty && <span className="block text-xs mt-0.5">A core on this path is faulty.</span>}
              </p>
            )
          })()}
        </Section>

        <Section title="Budget">
          {(() => {
            const b = getFatBudget(fat.id)
            if (!b) return null
            const tone = b.result === 'Pass' ? 'text-green-700' : b.result === 'Marginal' ? 'text-orange-600' : 'text-red-600'
            return (
              <p className="text-sm text-gray-700">
                <Link to={`/ftth/projects/${fat.projectId}/network?sub=trace&fat=${fat.id}`} className="text-brand-blue hover:underline">{b.totalLossDb.toFixed(1)} dB loss · margin {b.marginDb.toFixed(1)} dB · <span className={`font-medium ${tone}`}>{b.result}</span></Link>
                {b.missing[0] && <span className="block text-xs text-red-600 mt-0.5">{b.missing[0]}</span>}
              </p>
            )
          })()}
        </Section>

        <Section title="Site details">
          <div className="text-sm text-gray-700 space-y-1.5">
            <p>Geo: {fat.geo?.lat != null && fat.geo?.lng != null
              ? <>{Number(fat.geo.lat).toFixed(5)}, {Number(fat.geo.lng).toFixed(5)} <a className="text-brand-blue hover:underline ml-2 inline-flex items-center gap-1" target="_blank" rel="noreferrer" href={`https://www.google.com/maps?q=${fat.geo.lat},${fat.geo.lng}`}><MapPin size={12} />Open in Maps</a></>
              : <span className="text-gray-400">not set</span>}
              {canVerify && <button type="button" onClick={() => setModal('gis')} className="ml-3 text-brand-blue hover:underline inline-flex items-center gap-1"><MapPin size={12} />Set GIS point</button>}
              {fat.geo?.capturedAt && <span className="block text-xs text-gray-400">Captured {formatDateTime(fat.geo.capturedAt)}{fat.geo.by ? ` by ${fat.geo.by}` : ''}</span>}</p>
            <p>Photo: {fat.photoName || <span className="text-gray-400">none</span>}</p>
            <p>Splitter: {fat.splitterRatio} ({fat.splitterStage}) · {fat.physicalPorts} physical ports · capacity {fat.portCapacity}</p>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" disabled={!canManage} checked={fat.labelVerified} onChange={e => run(() => setFatLabelVerified(fat.id, e.target.checked, by()))} />
              Label verified{fat.labelVerifiedAt ? ` · ${formatDateTime(fat.labelVerifiedAt)}` : ''}
            </label>
            {fat.source === 'Import' && (
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs text-gray-500">Imported in batch {fat.importBatchId}</span>
                {isUnverified(fat)
                  ? <Badge variant="orange" size="sm">Unverified</Badge>
                  : <Badge variant="green" size="sm">Verified{fat.verifiedBy ? ` by ${fat.verifiedBy}` : ''}</Badge>}
                {isUnverified(fat) && canVerify && (
                  <Button size="sm" variant="secondary" onClick={() => run(() => markVerified('fat', fat.id, by()))}>Mark verified</Button>
                )}
              </div>
            )}
          </div>
        </Section>

        {canManage && (
          <Section title="Status">
            <div className="flex items-center gap-2">
              <div className="w-40"><Select value={status} onChange={e => setStatus(e.target.value)}>{FAT_STATUSES.map(s => <option key={s}>{s}</option>)}</Select></div>
              <Button size="sm" disabled={status === fat.status} onClick={() => run(() => setFatStatus(fat.id, status, by()))}>Change status</Button>
            </div>
            {fat.status !== 'Active' && blockers.length > 0 && <p className="text-xs text-amber-700">To go Active it still needs: {blockers.join(', ')}.</p>}
          </Section>
        )}
      </div>

      <div className="px-5 py-3 border-t border-surface-border flex items-center justify-between gap-2">
        <Button variant="secondary" size="sm" icon={<Printer size={13} />} onClick={() => setModal('label')}>Print QR label</Button>
        {canManage && (
          <div className="flex gap-2">
            <Button variant="secondary" size="sm" icon={<Pencil size={13} />} onClick={() => onEdit(fat)}>Edit</Button>
            {fat.status !== 'Retired' && <Button variant="secondary" size="sm" icon={<Trash2 size={13} />} title="A FAT with live services can't be deleted (V13) — migrate them, then retire" onClick={() => {
              const reason = window.prompt(`Retire FAT ${fat.code}? Enter a reason:`)
              if (reason == null) return
              try { retireFat(fat.id, reason, by()); setError('') } catch (e) { setError(e.message) }
            }}>Retire</Button>}
          </div>
        )}
      </div>

      <PortActionModal action={action} port={port} fat={fat} isOpen={!!action && !!port} onClose={() => setAction(null)} />
      <RelinkModal fat={fat} isOpen={modal === 'relink'} onClose={() => setModal('')} />
      <ReadingModal fat={fat} isOpen={modal === 'reading'} onClose={() => setModal('')} />
      <LabelModal fat={fat} isOpen={modal === 'label'} onClose={() => setModal('')} />
      <GisPointModal fat={fat} isOpen={modal === 'gis'} onClose={() => setModal('')} />
    </aside>
  )
}

// ── Main tab ─────────────────────────────────────────────────────────────
export default function FtthFatsTab({ project }) {
  const canManage = useMicroPermission('FTTH', 'manageFat')
  const [params, setParams] = useSearchParams()
  const [, tick] = useState(0)
  useEffect(() => subscribeFtth(() => tick(n => n + 1)), [])

  const [fTower, setFTower] = useState('')
  const [fShaft, setFShaft] = useState('')
  const [fStatus, setFStatus] = useState('')
  const [fUtil, setFUtil] = useState('')
  const [unverifiedOnly, setUnverifiedOnly] = useState(params.get('unverified') === '1')
  const canImport = useMicroPermission('FTTH', 'importData')
  const [search, setSearch] = useState('')
  const [fatModal, setFatModal] = useState({ open: false, fat: null })
  const openId = params.get('fat')

  const settings = getFtthSettings()
  const towers = getTowers(project.id)
  const fats = getFats(project.id)
  const sum = getProjectFatSummary(project.id)
  const allShafts = (fTower ? [fTower] : towers.map(t => t.id)).flatMap(id => getShafts(id))

  const rows = fats.filter(f => {
    if (fTower && f.towerId !== fTower) return false
    if (fShaft && f.shaftId !== fShaft) return false
    if (fStatus && f.status !== fStatus) return false
    if (unverifiedOnly && !isUnverified(f)) return false
    const u = getFatUsage(f.id)
    if (fUtil === 'warn' && u.pct < settings.fatWarnPct) return false
    if (fUtil === 'full' && u.used < u.capacity) return false
    if (fUtil === 'free' && u.free < 1) return false
    const q = search.trim().toLowerCase()
    if (q && !(f.code.toLowerCase().includes(q) || f.shortLabel.toLowerCase().includes(q) || (f.legacyName ?? '').toLowerCase().includes(q))) return false
    return true
  })

  const openFat = id => setParams(id ? { fat: id } : {}, { replace: true })

  return (
    <div className="p-6 space-y-5">
      <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-8 gap-3">
        <Stat label="FATs" value={sum.fats} />
        <Stat label="Total ports" value={sum.totalPorts} />
        <Stat label="Used" value={sum.used} />
        <Stat label="Free" value={sum.free} />
        <Stat label="Faulty" value={sum.faulty} warn={sum.faulty > 0} />
        <Stat label="Utilisation" value={`${sum.utilPct}%`} />
        <Stat label={`FATs ≥${settings.fatWarnPct}%`} value={sum.fatsWarn} warn={sum.fatsWarn > 0} />
        <Stat label={`Drops >${settings.maxDropLengthM} m`} value={sum.dropsOver} warn={sum.dropsOver > 0} />
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative w-64">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Code, label or legacy name…"
            className="w-full pl-9 pr-3 py-2 text-sm border border-surface-border rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-brand-blue/30 focus:border-brand-blue" />
        </div>
        <div className="w-36"><Select value={fTower} onChange={e => { setFTower(e.target.value); setFShaft('') }}><option value="">All towers</option>{towers.map(t => <option key={t.id} value={t.id}>{t.code}</option>)}</Select></div>
        <div className="w-32"><Select value={fShaft} onChange={e => setFShaft(e.target.value)}><option value="">All shafts</option>{allShafts.map(s => <option key={s.id} value={s.id}>{getTower(s.towerId)?.code}-{s.code}</option>)}</Select></div>
        <div className="w-36"><Select value={fStatus} onChange={e => setFStatus(e.target.value)}><option value="">All status</option>{FAT_STATUSES.map(s => <option key={s}>{s}</option>)}</Select></div>
        <div className="w-44"><Select value={fUtil} onChange={e => setFUtil(e.target.value)}>
          <option value="">Any utilisation</option><option value="warn">≥{settings.fatWarnPct}% used</option><option value="full">Full</option><option value="free">Has free ports</option>
        </Select></div>
        <label className="flex items-center gap-2 text-sm text-gray-600 cursor-pointer select-none">
          <input type="checkbox" checked={unverifiedOnly} onChange={e => setUnverifiedOnly(e.target.checked)} />
          Unverified only
        </label>
        <div className="flex-1" />
        {canManage && <Button size="sm" icon={<Plus size={14} />} onClick={() => setFatModal({ open: true, fat: null })}>Add FAT</Button>}
      </div>

      <div className="rounded-xl border border-surface-border overflow-hidden bg-white">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-gray-50/60 border-b border-surface-border">
                {['Code', 'Mount', 'Serves', 'Splitter', 'Linked PON', 'Usage', 'Status', 'Flags'].map(h => <th key={h} className="px-4 py-2.5 text-left text-xs font-semibold text-gray-500 uppercase tracking-wide whitespace-nowrap">{h}</th>)}
              </tr>
            </thead>
            <tbody className="divide-y divide-surface-border">
              {rows.length === 0 ? (
                <tr><td colSpan={8} className="px-4 py-12 text-center text-sm text-gray-400">{fats.length === 0 ? <>No FATs yet.{canImport && <> <Link to={`/ftth/projects/${project.id}/import`} className="text-brand-blue hover:underline">Import FATs from Excel →</Link></>}</> : 'No FATs match these filters.'}</td></tr>
              ) : rows.map(f => {
                const u = getFatUsage(f.id)
                const drops = getFatPorts(f.id).filter(p => USED_PORT_STATES.includes(p.state) && isDropOverLimit(p)).length
                return (
                  <tr key={f.id} onClick={() => openFat(f.id)} className={`cursor-pointer hover:bg-blue-50/40 ${openId === f.id ? 'bg-blue-50/60' : ''}`}>
                    <td className="px-4 py-2.5 font-mono text-xs font-semibold text-brand-blue whitespace-nowrap">{f.code}</td>
                    <td className="px-4 py-2.5 text-gray-600 text-xs">{getFloor(f.mountFloorId)?.code}</td>
                    <td className="px-4 py-2.5 text-gray-600 text-xs">{servesText(f)}</td>
                    <td className="px-4 py-2.5 text-gray-600 text-xs whitespace-nowrap">{f.splitterRatio} · {f.splitterStage}</td>
                    <td className="px-4 py-2.5 text-gray-600 text-xs whitespace-nowrap">{describePonPort(f.linkedPonPortId) || '—'}</td>
                    <td className="px-4 py-2.5"><UsageBar usage={u} /></td>
                    <td className="px-4 py-2.5"><Badge variant={FAT_BADGE[f.status]} size="sm" dot>{f.status}</Badge></td>
                    <td className="px-4 py-2.5">
                      <div className="flex flex-wrap gap-1">
                        {drops > 0 && <Flag color="red">Drop &gt;{settings.maxDropLengthM}</Flag>}
                        {f.powerReadings.length === 0 && <Flag>No power reading</Flag>}
                        {isUnverified(f) && <Flag>Unverified</Flag>}
                        {!f.labelVerified && <Flag>Label not verified</Flag>}
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </div>

      {openId && getFat(openId) && (
        <FatDrawer
          fatId={openId} canManage={canManage} onClose={() => openFat(null)}
          onEdit={fat => setFatModal({ open: true, fat })} onDeleted={() => openFat(null)}
        />
      )}
      <FatModal project={project} fat={fatModal.fat} isOpen={fatModal.open} onClose={() => setFatModal({ open: false, fat: null })} onSaved={f => openFat(f.id)} />
    </div>
  )
}
