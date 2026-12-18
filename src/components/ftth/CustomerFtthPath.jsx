import { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import { Home, Cable, Box, Layers, Split, Server, MapPin, ChevronDown } from 'lucide-react'
import Card, { CardHeader } from '../ui/Card'
import Modal from '../ui/Modal'
import Button from '../ui/Button'
import Badge from '../ui/Badge'
import { FormField, Input, Select, Textarea } from '../ui/FormInputs'
import {
  subscribeFtth, getCustomerNetworkPath, getCustomerIllPath, getFatPorts, getMoveTargetFats, addPowerReading,
} from '../../data/ftthStore'
import { changeCustomerPort, moveCustomerToFat, reportCustomerFault } from '../../utils/ftthFlow'
import { getCurrentUser } from '../../data/sessionStore'
import { useMicroPermission } from '../../data/rolesStore'

const ICON = { premises: Home, drop: Cable, fat: Box, riser: Cable, feeder: Cable, fms: Layers, odf: Layers, shaft: Layers, pon: Split, s1: Split, s2: Split, box: Box, ifms: Layers, switch: Server, olt: Server, site: MapPin }
const TONE = {
  ok: { ring: 'bg-emerald-50 text-emerald-600 border-emerald-200', chip: 'green', label: 'Healthy' },
  warn: { ring: 'bg-amber-50 text-amber-600 border-amber-300', chip: 'yellow', label: 'Warning' },
  fault: { ring: 'bg-red-50 text-red-600 border-red-300', chip: 'red', label: 'Fault' },
}
const by = () => getCurrentUser()?.name ?? 'System'

// Small reusable modal shell: title, error line, one confirm button.
function ActionModal({ isOpen, onClose, title, onSubmit, confirmLabel, error, children, danger = false }) {
  return (
    <Modal isOpen={isOpen} onClose={onClose} title={title} size="sm"
      footer={<><Button variant="secondary" size="sm" onClick={onClose}>Cancel</Button><Button size="sm" variant={danger ? 'danger' : 'primary'} onClick={onSubmit}>{confirmLabel}</Button></>}>
      <div className="space-y-4">
        {error && <p className="text-sm text-red-600">{error}</p>}
        {children}
      </div>
    </Modal>
  )
}

// ILL customers: the dedicated path, never the PON tree.
function IllPath({ customer }) {
  const [, tick] = useState(0)
  useEffect(() => subscribeFtth(() => tick(n => n + 1)), [])
  const path = getCustomerIllPath(customer.ftth)
  if (!path) return null
  const { hops, health, summary, project } = path
  return (
    <Card>
      <CardHeader title="Network Path" subtitle="Dedicated ILL path: Customer → Core switch" />
      <div className="flex flex-wrap gap-2 mb-5">
        <Badge variant="slate" size="sm">Project {summary.project}</Badge>
        <Badge variant="gray" size="sm">Unit {summary.unit}</Badge>
        <Badge variant="blue" size="sm">{summary.circuit}</Badge>
        <Badge variant="cyan" size="sm">{summary.loss}</Badge>
        <Badge variant="purple" size="sm">Protection: {summary.protection}</Badge>
        <Badge variant={TONE[health].chip} size="sm" dot>{TONE[health].label}</Badge>
      </div>
      <div className="space-y-0">
        {hops.map((h, i) => {
          const Icon = ICON[h.type] ?? Cable
          const body = (
            <div className="flex items-start gap-3 py-2">
              <div className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${TONE[h.status].ring}`}><Icon size={18} /></div>
              <div className="min-w-0 flex-1"><p className="text-sm font-semibold text-gray-800">{h.title}</p><p className="text-xs text-gray-500 break-words">{h.sub}</p></div>
              {h.status !== 'ok' && <Badge variant={TONE[h.status].chip} size="sm">{TONE[h.status].label}</Badge>}
            </div>
          )
          return (
            <div key={h.type}>
              {h.link ? <Link to={h.link} className="block rounded-lg hover:bg-gray-50 px-1 -mx-1">{body}</Link> : body}
              {i < hops.length - 1 && <div className="ml-5 text-gray-300"><ChevronDown size={14} /></div>}
            </div>
          )
        })}
      </div>
      {project && <p className="text-xs text-gray-400 mt-3">Managed in FTTH project <Link className="text-brand-blue hover:underline" to={`/ftth/projects/${project.id}`}>{project.code}</Link></p>}
    </Card>
  )
}

export default function CustomerFtthPath(props) {
  return props.customer.ftth?.circuitId ? <IllPath {...props} /> : <PonPath {...props} />
}

function PonPath({ customer }) {
  const canAct = useMicroPermission('FTTH', 'manageFat')
  const [, tick] = useState(0)
  useEffect(() => subscribeFtth(() => tick(n => n + 1)), [])
  const [modal, setModal] = useState('')
  const [f, setF] = useState({})
  const [error, setError] = useState('')

  const path = getCustomerNetworkPath(customer.ftth)
  if (!path) return null
  const { hops, health, summary, port, fat, unit, project, trace } = path
  const BUDGET_CHIP = { Pass: 'green', Marginal: 'orange', Fail: 'red' }
  const open = name => { setF({}); setError(''); setModal(name) }
  const close = () => setModal('')
  const set = (k, v) => setF(x => ({ ...x, [k]: v }))
  const run = fn => { try { fn(); close() } catch (e) { setError(e.message) } }

  const freeSame = getFatPorts(fat.id).filter(p => p.state === 'Free')
  const targets = unit ? getMoveTargetFats(unit.id, fat.id) : []
  const live = port.state === 'Active' || port.state === 'Suspended'
  const targetPorts = targets.find(t => t.fat.id === f.fatId)?.free ?? []

  return (
    <Card>
      <CardHeader title="Network Path" subtitle="Real FTTH path: Customer → Core" />
      <div className="flex flex-wrap gap-2 mb-5">
        <Badge variant="slate" size="sm">Project {summary.project}</Badge>
        <Badge variant="gray" size="sm">Unit {summary.unit}</Badge>
        <Badge variant="blue" size="sm">{summary.fatPort} · {port.state}</Badge>
        <Badge variant="purple" size="sm">{summary.pon}</Badge>
        {trace && <Badge variant={BUDGET_CHIP[trace.budget.result]} size="sm">Budget {trace.budget.result} · margin {trace.budget.marginDb.toFixed(1)} dB</Badge>}
        {trace && <Badge variant="cyan" size="sm">Rx expected {trace.expectedRxDbm.toFixed(1)} / measured {trace.measuredRxDbm != null ? trace.measuredRxDbm.toFixed(1) : '—'} dBm</Badge>}
        <Badge variant={TONE[health].chip} size="sm" dot>{TONE[health].label}</Badge>
      </div>

      <div className="space-y-0">
        {hops.map((h, i) => {
          const Icon = ICON[h.type]
          const body = (
            <div className="flex items-start gap-3 py-2">
              <div className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${TONE[h.status].ring}`}><Icon size={18} /></div>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-gray-800">{h.title}</p>
                <p className="text-xs text-gray-500 break-words">{h.sub}</p>
              </div>
              {h.lossDb != null && <span className="text-[11px] font-mono text-gray-500 shrink-0 mt-1">{h.lossDb.toFixed(2)} dB</span>}
              {h.status !== 'ok' && <Badge variant={TONE[h.status].chip} size="sm">{TONE[h.status].label}</Badge>}
            </div>
          )
          return (
            <div key={h.type}>
              {h.link ? <Link to={h.link} className="block rounded-lg hover:bg-gray-50 px-1 -mx-1">{body}</Link> : body}
              {i < hops.length - 1 && <div className="ml-5 flex flex-col items-start text-gray-300"><ChevronDown size={14} /></div>}
            </div>
          )
        })}
      </div>

      {canAct && (
        <div className="mt-5 flex flex-wrap gap-2 border-t border-surface-border pt-4">
          <Button size="sm" variant="secondary" disabled={!live || freeSame.length === 0} onClick={() => open('port')}>Change port</Button>
          <Button size="sm" variant="secondary" disabled={!live || targets.length === 0} onClick={() => open('move')}>Move to another FAT</Button>
          <Button size="sm" variant="secondary" onClick={() => open('reading')}>Add power reading</Button>
          <Button size="sm" variant="danger" disabled={!live} onClick={() => open('fault')}>Report fault</Button>
        </div>
      )}
      {project && <p className="text-xs text-gray-400 mt-3">Managed in FTTH project <Link className="text-brand-blue hover:underline" to={`/ftth/projects/${project.id}`}>{project.code}</Link>
        {' · '}<Link className="text-brand-blue hover:underline" to={`/ftth/projects/${project.id}/network?sub=riser&fat=${fat.id}`}>Show on riser</Link></p>}

      <ActionModal isOpen={modal === 'port'} onClose={close} title="Change port (same FAT)" confirmLabel="Change port" error={error}
        onSubmit={() => run(() => changeCustomerPort(customer, f.portId, f.reason, by()))}>
        <FormField label="Free port" required>
          <Select value={f.portId ?? ''} onChange={e => set('portId', e.target.value)}>
            <option value="">Select…</option>{freeSame.map(p => <option key={p.id} value={p.id}>Port {p.portNo}</option>)}
          </Select>
        </FormField>
        <FormField label="Reason" required><Textarea rows={2} value={f.reason ?? ''} onChange={e => set('reason', e.target.value)} /></FormField>
      </ActionModal>

      <ActionModal isOpen={modal === 'move'} onClose={close} title="Move to another FAT" confirmLabel="Move" error={error}
        onSubmit={() => run(() => moveCustomerToFat(customer, f.portId, f.reason, by()))}>
        <FormField label="FAT (same tower, free ports)" required>
          <Select value={f.fatId ?? ''} onChange={e => setF({ ...f, fatId: e.target.value, portId: '' })}>
            <option value="">Select…</option>{targets.map(t => <option key={t.fat.id} value={t.fat.id}>{t.fat.shortLabel} · {t.free.length} free</option>)}
          </Select>
        </FormField>
        <FormField label="Port" required>
          <Select value={f.portId ?? ''} disabled={!f.fatId} onChange={e => set('portId', e.target.value)}>
            <option value="">Select…</option>{targetPorts.map(p => <option key={p.id} value={p.id}>Port {p.portNo}</option>)}
          </Select>
        </FormField>
        <FormField label="Reason" required><Textarea rows={2} value={f.reason ?? ''} onChange={e => set('reason', e.target.value)} /></FormField>
      </ActionModal>

      <ActionModal isOpen={modal === 'reading'} onClose={close} title={`Add power reading — ${fat.shortLabel}`} confirmLabel="Add reading" error={error}
        onSubmit={() => run(() => addPowerReading(fat.id, { dbm: f.dbm, wavelengthNm: 1490, meter: 'Field meter', engineer: f.engineer }, by()))}>
        <FormField label="Power (dBm)" required><Input type="number" step="0.1" value={f.dbm ?? ''} onChange={e => set('dbm', e.target.value)} placeholder="-18.5" /></FormField>
        <FormField label="Engineer"><Input value={f.engineer ?? ''} onChange={e => set('engineer', e.target.value)} placeholder={by()} /></FormField>
      </ActionModal>

      <ActionModal isOpen={modal === 'fault'} onClose={close} title="Report fault" danger confirmLabel="Mark port faulty" error={error}
        onSubmit={() => run(() => reportCustomerFault(customer, f.reason, f.moveTo || null, by()))}>
        <FormField label="Fault description" required><Textarea rows={2} value={f.reason ?? ''} onChange={e => set('reason', e.target.value)} /></FormField>
        <FormField label="Move the service to a free port (optional)">
          <Select value={f.moveTo ?? ''} onChange={e => set('moveTo', e.target.value)}>
            <option value="">Don't move — leave on the faulty port</option>{freeSame.map(p => <option key={p.id} value={p.id}>Port {p.portNo}</option>)}
          </Select>
        </FormField>
      </ActionModal>
    </Card>
  )
}
