import { useState, useEffect } from 'react'
import { assertFtthPerm } from '../../utils/ftthAccess'
import { AuditHistoryLink } from '../../components/ftth/AuditTrail'
import { Link } from 'react-router-dom'
import { Plus } from 'lucide-react'
import Button from '../../components/ui/Button'
import Badge from '../../components/ui/Badge'
import Modal from '../../components/ui/Modal'
import { FormField, Input, Select } from '../../components/ui/FormInputs'
import {
  subscribeFtth, getIllCircuits, getIllCapacity, getUplinkDiversity, getSwitches, getUnits, getTowers, getFrames, getCores, getCable, getCore,
  suggestIllAllocation, checkUnitFeasibility, createIllCircuit, activateIllCircuit, setIllCircuitStatus, linkProtectionPair,
  describeSwitchPort, describeIfmsPort, getUnit, ILL_SLAS,
} from '../../data/ftthStore'
import { getAllCustomers } from '../../data/customersData'
import { getLeads } from '../../data/leadsStore'
import { getCurrentUser } from '../../data/sessionStore'
import { useMicroPermission } from '../../data/rolesStore'

const ST_BADGE = { Planned: 'gray', Active: 'green', Suspended: 'orange', Ceased: 'slate' }
const FEAS = { Feasible: 'green', 'Feasible with warning': 'orange', 'Not feasible': 'red' }
const by = () => getCurrentUser()?.name ?? 'System'

function Stat({ label, used, free, extra }) {
  return (
    <div className="rounded-lg border border-surface-border bg-white px-4 py-3">
      <p className="text-[11px] font-semibold text-gray-500 uppercase tracking-wide">{label}</p>
      <p className="text-sm text-gray-800 mt-1">{extra ?? <><span className="font-semibold">{used}</span> used · <span className="font-semibold">{free}</span> free</>}</p>
    </div>
  )
}

function Wizard({ project, isOpen, onClose }) {
  const [step, setStep] = useState(1)
  const [f, setF] = useState({ who: 'customer', customerId: '', leadId: '', unitId: '', coreCount: 2, bandwidthMbps: 100, vlan: '', ipBlock: '', sla: ILL_SLAS[0], rfsDate: '' })
  const [alloc, setAlloc] = useState(null)
  const [error, setError] = useState('')
  const set = (k, v) => setF(x => ({ ...x, [k]: v }))
  const units = getTowers(project.id).flatMap(t => getUnits({ towerId: t.id }).map(u => ({ ...u, towerCode: t.code })))
  const feas = f.unitId ? checkUnitFeasibility(f.unitId, 'ILL') : null
  const customers = getAllCustomers()
  const leads = getLeads()

  function next() {
    setError('')
    if (step === 1) {
      if (!(f.who === 'customer' ? f.customerId : f.leadId)) return setError('Pick a customer or a lead.')
      if (!f.unitId) return setError('Pick the unit.')
      if (feas.result === 'Not feasible') return setError('This unit is not feasible for ILL — see the reasons.')
      setAlloc(suggestIllAllocation(f.unitId, Number(f.coreCount)))
      setStep(2)
    } else if (step === 2) setStep(3)
  }
  function create() {
    try {
      createIllCircuit({
        projectId: project.id, customerId: f.who === 'customer' ? f.customerId : null, leadId: f.who === 'lead' ? f.leadId : null, unitId: f.unitId,
        bandwidthMbps: f.bandwidthMbps, vlan: f.vlan, ipBlock: f.ipBlock, sla: f.sla, rfsDate: f.rfsDate,
        switchPortRef: alloc.switchPort, ifmsPortRef: alloc.ifmsPort, coreIds: alloc.coreIds.filter(Boolean), spareCoreId: alloc.spareCoreId || null,
      }, by())
      onClose()
      setStep(1); setAlloc(null)
    } catch (e) { setError(e.message) }
  }
  const sw = getSwitches(project.id)
  const freeSwitchPorts = sw.flatMap(s => s.ports.filter(p => p.role === 'ILL-customer' && p.state === 'Free').map(p => ({ switchId: s.id, no: p.no, label: `${s.code} P${String(p.no).padStart(2, '0')} · ${p.speed} ${p.optic}` })))
  const freeIfms = getFrames(project.id).filter(fr => fr.kind === 'IFMS').flatMap(fr => fr.ports.filter(p => p.state === 'Free').map(p => ({ frameId: fr.id, portNo: p.no, label: `${fr.code} P${String(p.no).padStart(2, '0')}` })))
  const freeCores = alloc?.riser ? getCores(alloc.riser.id).filter(k => k.state === 'Free') : []
  const setCoreAt = (i, id) => setAlloc(a => { const ids = [...a.coreIds]; ids[i] = id; return { ...a, coreIds: ids } })

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={`New ILL circuit — step ${step} of 3`} size="lg"
      footer={<>
        <Button variant="secondary" size="sm" onClick={onClose}>Cancel</Button>
        {step > 1 && <Button variant="secondary" size="sm" onClick={() => setStep(step - 1)}>Back</Button>}
        {step < 3 ? <Button size="sm" variant="primary" onClick={next}>Next</Button> : <Button size="sm" variant="primary" onClick={create}>Create as Planned</Button>}
      </>}>
      <div className="space-y-4">
        {error && <p className="text-sm text-red-600">{error}</p>}
        {step === 1 && (
          <>
            <div className="flex gap-2">{['customer', 'lead'].map(w => <Button key={w} size="sm" variant={f.who === w ? 'primary' : 'secondary'} onClick={() => set('who', w)}>{w === 'customer' ? 'Customer' : 'Lead'}</Button>)}</div>
            {f.who === 'customer'
              ? <FormField label="Customer" required><Select value={f.customerId} onChange={e => set('customerId', e.target.value)}><option value="">Select…</option>{customers.slice(0, 300).map(c => <option key={c.id} value={c.id}>{c.id} · {c.name}</option>)}</Select></FormField>
              : <FormField label="Lead" required><Select value={f.leadId} onChange={e => set('leadId', e.target.value)}><option value="">Select…</option>{leads.slice(0, 300).map(l => <option key={l.id} value={l.id}>{l.id} · {l.name ?? l.customerName ?? ''}</option>)}</Select></FormField>}
            <FormField label="Unit" required><Select value={f.unitId} onChange={e => set('unitId', e.target.value)}><option value="">Select…</option>{units.map(u => <option key={u.id} value={u.id}>{u.towerCode} · {u.code}</option>)}</Select></FormField>
            <FormField label="Cores"><Select value={f.coreCount} onChange={e => set('coreCount', e.target.value)}><option value={2}>2 cores (Tx / Rx) + spare</option><option value={1}>1 core (BiDi) + spare</option></Select></FormField>
            {feas && (
              <div className="rounded-lg border border-surface-border p-3 text-sm">
                <Badge variant={FEAS[feas.result]} size="sm">{feas.result}</Badge>
                <ul className="mt-2 list-disc ml-5 text-xs text-gray-600 space-y-0.5">{feas.reasons.map(r => <li key={r}>{r}</li>)}</ul>
              </div>
            )}
          </>
        )}
        {step === 2 && alloc && (
          <>
            <p className="text-xs text-gray-500">Auto-picked — change any of them.</p>
            <FormField label="Core-switch port"><Select value={alloc.switchPort ? `${alloc.switchPort.switchId}:${alloc.switchPort.no}` : ''} onChange={e => { const [switchId, no] = e.target.value.split(':'); setAlloc(a => ({ ...a, switchPort: { switchId, no: Number(no) } })) }}>
              {freeSwitchPorts.map(p => <option key={`${p.switchId}:${p.no}`} value={`${p.switchId}:${p.no}`}>{p.label}</option>)}</Select></FormField>
            <FormField label="IFMS port"><Select value={alloc.ifmsPort ? `${alloc.ifmsPort.frameId}:${alloc.ifmsPort.portNo}` : ''} onChange={e => { const [frameId, no] = e.target.value.split(':'); setAlloc(a => ({ ...a, ifmsPort: { frameId, portNo: Number(no) } })) }}>
              {freeIfms.map(p => <option key={`${p.frameId}:${p.portNo}`} value={`${p.frameId}:${p.portNo}`}>{p.label}</option>)}</Select></FormField>
            <p className="text-xs text-gray-500">Riser {alloc.riser?.code ?? '—'} · duct {alloc.duct?.code ?? '—'}</p>
            {Array.from({ length: Number(f.coreCount) }, (_, i) => (
              <FormField key={i} label={Number(f.coreCount) === 1 ? 'Core (BiDi)' : i === 0 ? 'Core Tx' : 'Core Rx'}>
                <Select value={alloc.coreIds[i] ?? ''} onChange={e => setCoreAt(i, e.target.value)}>{freeCores.map(k => <option key={k.id} value={k.id}>Core {String(k.no).padStart(2, '0')} · {k.colour}</option>)}</Select>
              </FormField>
            ))}
            <FormField label="Spare core"><Select value={alloc.spareCoreId ?? ''} onChange={e => setAlloc(a => ({ ...a, spareCoreId: e.target.value }))}><option value="">None (warns)</option>{freeCores.map(k => <option key={k.id} value={k.id}>Core {String(k.no).padStart(2, '0')} · {k.colour}</option>)}</Select></FormField>
            {alloc.issues.concat(alloc.warnings).map(m => <p key={m} className="text-xs text-amber-700">{m}</p>)}
          </>
        )}
        {step === 3 && (
          <div className="grid grid-cols-2 gap-3">
            <FormField label="Bandwidth (Mbps)" required><Input type="number" value={f.bandwidthMbps} onChange={e => set('bandwidthMbps', e.target.value)} /></FormField>
            <FormField label="VLAN" required><Input type="number" value={f.vlan} onChange={e => set('vlan', e.target.value)} /></FormField>
            <FormField label="IP block"><Input value={f.ipBlock} onChange={e => set('ipBlock', e.target.value)} placeholder="103.20.4.16/29" /></FormField>
            <FormField label="SLA"><Select value={f.sla} onChange={e => set('sla', e.target.value)}>{ILL_SLAS.map(s => <option key={s}>{s}</option>)}</Select></FormField>
            <FormField label="Planned RFS date"><Input type="date" value={f.rfsDate} onChange={e => set('rfsDate', e.target.value)} /></FormField>
          </div>
        )}
      </div>
    </Modal>
  )
}

export default function FtthIllTab({ project }) {
  const canDesign = useMicroPermission('FTTH', 'design')
  const [, tick] = useState(0)
  useEffect(() => subscribeFtth(() => tick(n => n + 1)), [])
  const [wizard, setWizard] = useState(false)
  const [act, setAct] = useState({ open: false, circuit: null, loss: '', error: '' })
  const [prot, setProt] = useState({ open: false, circuit: null, other: '', error: '' })
  const [error, setError] = useState('')
  const cap = getIllCapacity(project.id)
  const circuits = getIllCircuits(project.id)
  const div = getUplinkDiversity(project.id)
  const custName = c => (c.customerId ? (getAllCustomers().find(x => x.id === c.customerId)?.name ?? c.customerId) : c.leadId ? `Lead ${c.leadId}` : '—')
  const run = fn => { if (!assertFtthPerm('design', 'change ILL circuits')) return; try { setError(''); fn() } catch (e) { setError(e.message) } }
  const th = 'px-3 py-2 text-left text-xs font-semibold text-gray-500 uppercase tracking-wide whitespace-nowrap'

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Stat label="Switch ILL ports" used={cap.switchPorts.used} free={cap.switchPorts.free} />
        <Stat label="IFMS ports" used={cap.ifmsPorts.used} free={cap.ifmsPorts.free} />
        <Stat label="ILL riser cores" used={cap.cores.used} free={cap.cores.free} />
        <Stat label="ILL duct fill" extra={cap.ductCount ? <span className={cap.ductFillPct > 40 ? 'text-amber-600 font-semibold' : 'font-semibold'}>{cap.ductFillPct}%</span> : 'no ILL duct'} />
      </div>

      <div className="flex items-center">
        <h3 className="text-sm font-semibold text-gray-800">ILL circuits</h3>
        {canDesign && <Button size="sm" className="ml-auto" icon={<Plus size={13} />} onClick={() => setWizard(true)}>New ILL circuit</Button>}
      </div>
      {error && <p className="text-sm text-red-600">{error}</p>}
      <div className="rounded-xl border border-surface-border bg-white overflow-x-auto">
        <table className="w-full text-sm">
          <thead><tr className="bg-gray-50/60 border-b border-surface-border">{['Circuit', 'Customer', 'Mbps', 'VLAN', 'Switch port', 'IFMS port', 'Cores', 'Riser', 'Floor', 'Status', 'Protection', ''].map(h => <th key={h} className={th}>{h}</th>)}</tr></thead>
          <tbody className="divide-y divide-surface-border">
            {circuits.length === 0 && <tr><td colSpan={12} className="px-4 py-8 text-center text-sm text-gray-400">No ILL circuits yet.</td></tr>}
            {circuits.map(c => (
              <tr key={c.id}>
                <td className="px-3 py-2 font-mono text-xs font-semibold text-brand-blue">{c.code} <AuditHistoryLink objectType="Circuit" objectId={c.id} label={c.code} className="ml-1 font-sans font-normal" /></td>
                <td className="px-3 py-2 text-gray-700">{custName(c)}</td>
                <td className="px-3 py-2">{c.bandwidthMbps}</td>
                <td className="px-3 py-2">{c.vlan}</td>
                <td className="px-3 py-2 text-xs">{describeSwitchPort(c.switchPortRef)}</td>
                <td className="px-3 py-2 text-xs">{describeIfmsPort(c.ifmsPortRef)}</td>
                <td className="px-3 py-2 text-xs">{c.coreIds.map(id => getCore(id)?.no).join(' + ')}{c.spareCoreId ? ` (+${getCore(c.spareCoreId)?.no})` : ' (no spare)'}</td>
                <td className="px-3 py-2 text-xs"><Link className="text-brand-blue hover:underline" to={`/ftth/projects/${project.id}/network?sub=passive&panel=cables&cable=${c.riserCableId}`}>{getCable(c.riserCableId)?.code}</Link></td>
                <td className="px-3 py-2">{c.terminationBox}</td>
                <td className="px-3 py-2"><Badge variant={ST_BADGE[c.status]} size="sm">{c.status}</Badge></td>
                <td className="px-3 py-2 text-xs">{c.protectionPairId ? circuits.find(x => x.id === c.protectionPairId)?.code : '—'}</td>
                <td className="px-3 py-2 whitespace-nowrap text-xs">
                  {canDesign && (c.status === 'Planned' || c.status === 'Suspended') && <button className="text-brand-blue hover:underline mr-2" onClick={() => setAct({ open: true, circuit: c, loss: '', error: '' })}>Activate</button>}
                  {canDesign && c.status === 'Active' && <button className="text-gray-600 hover:underline mr-2" onClick={() => run(() => setIllCircuitStatus(c.id, 'Suspended', by()))}>Suspend</button>}
                  {canDesign && c.status !== 'Ceased' && !c.protectionPairId && <button className="text-gray-600 hover:underline mr-2" onClick={() => setProt({ open: true, circuit: c, other: '', error: '' })}>Link protection</button>}
                  {canDesign && c.status !== 'Ceased' && <button className="text-red-600 hover:underline" onClick={() => { if (window.confirm(`Cease ${c.code} and free its ports and cores?`)) run(() => setIllCircuitStatus(c.id, 'Ceased', by())) }}>Cease</button>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <h3 className="text-sm font-semibold text-gray-800">Uplink diversity</h3>
      {div.length === 0 && <p className="text-sm text-gray-400">No core-switch uplinks defined.</p>}
      {div.map(d => {
        const red = el => d.shared.some(s => s.element === el)
        const row = (label, key, el) => (
          <tr key={label}>
            <td className="px-3 py-2 text-xs text-gray-500">{label}</td>
            <td className={`px-3 py-2 text-sm ${red(el) ? 'bg-red-50 text-red-700 font-semibold' : ''}`}>{d.a[key]}</td>
            <td className={`px-3 py-2 text-sm ${red(el) ? 'bg-red-50 text-red-700 font-semibold' : ''}`}>{d.b[key]}</td>
          </tr>
        )
        return (
          <div key={d.id} className={`rounded-xl border bg-white overflow-hidden ${d.shared.length ? 'border-red-300' : 'border-surface-border'}`}>
            <div className="px-4 py-2 flex items-center gap-2 border-b border-surface-border bg-gray-50/60">
              <span className="text-sm font-semibold text-gray-800">{d.switchCode}</span>
              {d.shared.length > 0 ? <Badge variant="red" size="sm">Red flag — shared {d.shared.map(s => s.element).join(', ')}</Badge> : <Badge variant="green" size="sm">Diverse</Badge>}
            </div>
            <table className="w-full text-sm">
              <thead><tr><th className={th} /><th className={th}>Path A</th><th className={th}>Path B</th></tr></thead>
              <tbody className="divide-y divide-surface-border">{row('Chamber', 'chamber', 'Chamber')}{row('Duct', 'duct', 'Duct')}{row('Cable', 'cable', 'Cable')}{row('Entry FMS', 'fms', 'FMS')}</tbody>
            </table>
          </div>
        )
      })}

      <Wizard project={project} isOpen={wizard} onClose={() => setWizard(false)} />

      <Modal isOpen={act.open} onClose={() => setAct(a => ({ ...a, open: false }))} title={`Activate ${act.circuit?.code ?? ''}`} size="sm"
        footer={<><Button variant="secondary" size="sm" onClick={() => setAct(a => ({ ...a, open: false }))}>Cancel</Button>
          <Button size="sm" variant="primary" onClick={() => { try { activateIllCircuit(act.circuit.id, { measuredLossDb: act.loss }, by()); setAct(a => ({ ...a, open: false })) } catch (e) { setAct(a => ({ ...a, error: e.message })) } }}>Activate</Button></>}>
        <div className="space-y-3">
          <FormField label="Measured loss (dB)" required><Input type="number" step="0.1" value={act.loss} onChange={e => setAct(a => ({ ...a, loss: e.target.value }))} /></FormField>
          {act.error && <p className="text-sm text-red-600">{act.error}</p>}
        </div>
      </Modal>

      <Modal isOpen={prot.open} onClose={() => setProt(p => ({ ...p, open: false }))} title={`Protection pair for ${prot.circuit?.code ?? ''}`} size="sm"
        footer={<><Button variant="secondary" size="sm" onClick={() => setProt(p => ({ ...p, open: false }))}>Cancel</Button>
          <Button size="sm" variant="primary" onClick={() => { try { linkProtectionPair(prot.circuit.id, prot.other, by()); setProt(p => ({ ...p, open: false })) } catch (e) { setProt(p => ({ ...p, error: e.message })) } }}>Link</Button></>}>
        <div className="space-y-3">
          <FormField label="Second circuit (different switch or riser)" required>
            <Select value={prot.other} onChange={e => setProt(p => ({ ...p, other: e.target.value }))}>
              <option value="">Select…</option>
              {circuits.filter(c => c.id !== prot.circuit?.id && !c.protectionPairId && c.status !== 'Ceased').map(c => <option key={c.id} value={c.id}>{c.code} · {getUnit(c.unitId)?.code}</option>)}
            </Select>
          </FormField>
          {prot.error && <p className="text-sm text-red-600">{prot.error}</p>}
        </div>
      </Modal>
    </div>
  )
}
