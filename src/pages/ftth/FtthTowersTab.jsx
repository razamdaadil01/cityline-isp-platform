import { useState, useEffect, useMemo } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { getCustomer } from '../../data/customersData'
import { Plus, Pencil, Trash2, Building, X, AlertTriangle, Layers3 } from 'lucide-react'
import Button from '../../components/ui/Button'
import Badge from '../../components/ui/Badge'
import Modal from '../../components/ui/Modal'
import { FormField, Input, Select, Textarea } from '../../components/ui/FormInputs'
import {
  subscribeFtth, getFtthProject, getTowers, getTowerSummary, getFloors, getShafts, getUnits, getUnit, getFloor,
  getProjectCapacity, saveTower, deleteTower, generateFloors, previewGenerateFloors, saveShaft,
  previewGenerateUnits, generateUnits, saveUnit, getFat, getUnitPort, describePonPort,
  TOWER_TYPES, SHAFT_TYPES, DUCT_SIZES_MM, DUCT_USES, UNIT_TYPES, UNIT_STATUSES, UNIT_CODE_PATTERNS,
  LIFECYCLE_STATUSES, markVerified, isUnverified,
} from '../../data/ftthStore'
import { getCurrentUser } from '../../data/sessionStore'
import { useMicroPermission } from '../../data/rolesStore'

const UNIT_CHIP = {
  Passed: 'bg-gray-100 text-gray-600 border-gray-200 hover:border-gray-400',
  Lead: 'bg-amber-100 text-amber-800 border-amber-300 hover:border-amber-500',
  Connected: 'bg-emerald-100 text-emerald-800 border-emerald-300 hover:border-emerald-500',
  Disconnected: 'bg-red-100 text-red-700 border-red-300 hover:border-red-500',
}
const STATUS_BADGE = { Passed: 'gray', Lead: 'yellow', Connected: 'green', Disconnected: 'red' }
const TOWER_STATUS_BADGE = { Planned: 'gray', Installed: 'blue', Active: 'green', Faulty: 'red', Retired: 'slate' }

function Stat({ label, value, warn }) {
  return (
    <div className={`rounded-lg border px-4 py-3 ${warn ? 'border-amber-300 bg-amber-50' : 'border-surface-border bg-white'}`}>
      <p className="text-xl font-bold text-gray-900">{value}</p>
      <p className="text-xs text-gray-500 mt-0.5">{label}</p>
    </div>
  )
}

const emptyTower = projectId => ({
  projectId, code: '', name: '', type: 'Tower', floorsBelow: 0, floorsAbove: 10, hasTerrace: false,
  entryFmsNote: '', status: 'Planned',
})

function TowerModal({ project, tower, isOpen, onClose, onSaved, defaultCode }) {
  const [form, setForm] = useState(emptyTower(project.id))
  const [createFloors, setCreateFloors] = useState(true)
  const [errors, setErrors] = useState({})

  useEffect(() => {
    if (!isOpen) return
    setErrors({})
    setCreateFloors(true)
    setForm(tower ? { ...tower } : { ...emptyTower(project.id), code: defaultCode })
  }, [isOpen, tower, project.id, defaultCode])

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }))

  function submit() {
    try {
      const saved = saveTower(form)
      if (!tower && createFloors) {
        generateFloors(saved.id, { floorsBelow: saved.floorsBelow, floorsAbove: saved.floorsAbove, hasTerrace: saved.hasTerrace })
      }
      onSaved(saved)
      onClose()
    } catch (e) {
      setErrors(e.errors ?? { _: e.message })
    }
  }

  return (
    <Modal
      isOpen={isOpen} onClose={onClose} title={tower ? `Edit tower ${tower.code}` : 'Add tower'} size="md"
      footer={<><Button variant="secondary" size="sm" onClick={onClose}>Cancel</Button><Button size="sm" onClick={submit}>{tower ? 'Save' : 'Add tower'}</Button></>}
    >
      <div className="space-y-4">
        {errors._ && <p className="text-sm text-red-600">{errors._}</p>}
        <div className="grid grid-cols-3 gap-3">
          <FormField label="Code" required error={errors.code} hint="1–4 letters/digits">
            <Input value={form.code} maxLength={4} error={errors.code} onChange={e => set('code', e.target.value.toUpperCase())} />
          </FormField>
          <div className="col-span-2">
            <FormField label="Name" required error={errors.name}>
              <Input value={form.name} error={errors.name} onChange={e => set('name', e.target.value)} placeholder="e.g. Tower B" />
            </FormField>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <FormField label="Type" error={errors.type}>
            <Select value={form.type} onChange={e => set('type', e.target.value)}>
              {TOWER_TYPES.map(t => <option key={t}>{t}</option>)}
            </Select>
          </FormField>
          <FormField label="Status" error={errors.status}>
            <Select value={form.status} onChange={e => set('status', e.target.value)}>
              {LIFECYCLE_STATUSES.map(t => <option key={t}>{t}</option>)}
            </Select>
          </FormField>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <FormField label="Floors below ground" error={errors.floorsBelow} hint="0–9 (B1, B2…)">
            <Input type="number" min={0} max={9} value={form.floorsBelow} error={errors.floorsBelow} onChange={e => set('floorsBelow', e.target.value)} />
          </FormField>
          <FormField label="Floors above ground" error={errors.floorsAbove} hint="0–99 (01…)">
            <Input type="number" min={0} max={99} value={form.floorsAbove} error={errors.floorsAbove} onChange={e => set('floorsAbove', e.target.value)} />
          </FormField>
        </div>
        <label className="flex items-center gap-2 text-sm text-gray-700">
          <input type="checkbox" checked={!!form.hasTerrace} onChange={e => set('hasTerrace', e.target.checked)} /> Has terrace (TR)
        </label>
        <FormField label="Entry FMS note">
          <Textarea value={form.entryFmsNote ?? ''} onChange={e => set('entryFmsNote', e.target.value)} placeholder="Where fibre enters the building" />
        </FormField>
        {!tower && (
          <label className="flex items-center gap-2 text-sm text-gray-700">
            <input type="checkbox" checked={createFloors} onChange={e => setCreateFloors(e.target.checked)} /> Create floors now
          </label>
        )}
      </div>
    </Modal>
  )
}

const emptyShaft = towerId => ({ towerId, code: '', type: 'LV vertical', floorFromId: '', floorToId: '', ducts: [{ sizeMm: 40, use: 'BB' }], photoName: '' })

function ShaftModal({ tower, shaft, floors, isOpen, onClose }) {
  const [form, setForm] = useState(emptyShaft(tower.id))
  const [errors, setErrors] = useState({})

  useEffect(() => {
    if (!isOpen) return
    setErrors({})
    setForm(shaft ? { ...shaft, floorFromId: shaft.floorFromId ?? '', floorToId: shaft.floorToId ?? '', ducts: shaft.ducts.map(d => ({ ...d })) } : emptyShaft(tower.id))
  }, [isOpen, shaft, tower.id])

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }))
  const setDuct = (i, k, v) => setForm(f => ({ ...f, ducts: f.ducts.map((d, j) => j === i ? { ...d, [k]: k === 'sizeMm' ? Number(v) : v } : d) }))

  function submit() {
    try {
      saveShaft(form)
      onClose()
    } catch (e) {
      setErrors(e.errors ?? { _: e.message })
    }
  }

  return (
    <Modal
      isOpen={isOpen} onClose={onClose} title={shaft ? `Edit shaft ${shaft.code}` : `Add shaft to ${tower.code}`} size="md"
      footer={<><Button variant="secondary" size="sm" onClick={onClose}>Cancel</Button><Button size="sm" onClick={submit}>{shaft ? 'Save' : 'Add shaft'}</Button></>}
    >
      <div className="space-y-4">
        {errors._ && <p className="text-sm text-red-600">{errors._}</p>}
        <div className="grid grid-cols-2 gap-3">
          <FormField label="Shaft code" required error={errors.code} hint="S1, S2 (vertical) · H1 (horizontal)">
            <Input value={form.code} disabled={!!shaft} error={errors.code} maxLength={4} onChange={e => set('code', e.target.value.toUpperCase())} />
          </FormField>
          <FormField label="Type" error={errors.type}>
            <Select value={form.type} onChange={e => set('type', e.target.value)}>
              {SHAFT_TYPES.map(t => <option key={t}>{t}</option>)}
            </Select>
          </FormField>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <FormField label="From floor" error={errors.floorFromId}>
            <Select value={form.floorFromId} onChange={e => set('floorFromId', e.target.value)}>
              <option value="">—</option>
              {floors.map(f => <option key={f.id} value={f.id}>{f.code}</option>)}
            </Select>
          </FormField>
          <FormField label="To floor" error={errors.floorToId}>
            <Select value={form.floorToId} onChange={e => set('floorToId', e.target.value)}>
              <option value="">—</option>
              {floors.map(f => <option key={f.id} value={f.id}>{f.code}</option>)}
            </Select>
          </FormField>
        </div>
        <FormField label="Ducts" error={errors.ducts}>
          <div className="space-y-2">
            {form.ducts.map((d, i) => (
              <div key={i} className="flex items-center gap-2">
                <Select value={d.sizeMm} onChange={e => setDuct(i, 'sizeMm', e.target.value)}>
                  {DUCT_SIZES_MM.map(s => <option key={s} value={s}>{s} mm</option>)}
                </Select>
                <Select value={d.use} onChange={e => setDuct(i, 'use', e.target.value)}>
                  {DUCT_USES.map(u => <option key={u}>{u}</option>)}
                </Select>
                <button type="button" onClick={() => setForm(f => ({ ...f, ducts: f.ducts.filter((_, j) => j !== i) }))} className="p-1.5 text-gray-400 hover:text-red-500"><X size={14} /></button>
              </div>
            ))}
            <button type="button" onClick={() => setForm(f => ({ ...f, ducts: [...f.ducts, { sizeMm: 40, use: 'BB' }] }))} className="text-xs text-brand-blue hover:underline">+ Add duct</button>
          </div>
        </FormField>
        <FormField label="Photo (file name)">
          <Input type="file" accept="image/*" onChange={e => set('photoName', e.target.files?.[0]?.name ?? '')} />
          {form.photoName && <p className="text-xs text-gray-500 mt-1">{form.photoName}</p>}
        </FormField>
      </div>
    </Modal>
  )
}

// ── Floors & Units sub-tab ───────────────────────────────────────────────
function FloorGrid({ tower, onOpenUnit, selectedUnitId }) {
  const floors = [...getFloors(tower.id)].reverse() // top floor first
  const units = getUnits({ towerId: tower.id })
  if (floors.length === 0) {
    return <p className="text-sm text-gray-400 py-10 text-center">No floors yet. Use the Bulk setup tab to generate them.</p>
  }
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-3 text-xs text-gray-500 pb-1">
        {UNIT_STATUSES.map(s => (
          <span key={s} className="inline-flex items-center gap-1.5"><span className={`w-3 h-3 rounded border ${UNIT_CHIP[s].split(' ').slice(0, 3).join(' ')}`} />{s}</span>
        ))}
      </div>
      {floors.map(f => {
        const fu = units.filter(u => u.floorId === f.id)
        return (
          <div key={f.id} className="flex items-start gap-3 border border-surface-border rounded-lg px-3 py-2">
            <div className="w-14 shrink-0 pt-1">
              <p className="font-mono text-sm font-bold text-gray-800">{f.code}</p>
              <p className="text-[11px] text-gray-400">{f.unitsCount} units</p>
            </div>
            <div className="flex flex-wrap gap-1.5 min-w-0">
              {fu.length === 0 && <span className="text-xs text-gray-300 pt-1.5">no units</span>}
              {fu.map(u => (
                <button
                  key={u.id} type="button" onClick={() => onOpenUnit(u.id)} title={`${u.code} · ${u.type} · ${u.status}`}
                  className={`px-2 py-1 rounded border text-[11px] font-mono transition-colors ${UNIT_CHIP[u.status]} ${selectedUnitId === u.id ? 'ring-2 ring-brand-blue' : ''}`}
                >
                  {u.code}
                </button>
              ))}
            </div>
          </div>
        )
      })}
    </div>
  )
}

function UnitDrawer({ unitId, canEdit, onClose, projectId }) {
  const unit = unitId ? getUnit(unitId) : null
  const [type, setType] = useState('')
  const [status, setStatus] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    if (unit) { setType(unit.type); setStatus(unit.status); setError('') }
  }, [unitId]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!unit) return null
  const floor = getFloor(unit.floorId)
  const dirty = type !== unit.type || status !== unit.status

  function save() {
    try { saveUnit({ id: unit.id, type, status }); onClose() } catch (e) { setError(e.message) }
  }

  return (
    <aside className="fixed top-0 right-0 bottom-0 w-80 z-40 bg-white border-l border-surface-border shadow-2xl flex flex-col">
      <div className="flex items-center justify-between px-5 py-4 border-b border-surface-border">
        <div>
          <p className="font-mono text-base font-bold text-gray-900">{unit.code}</p>
          <p className="text-xs text-gray-400">Floor {floor?.code ?? '—'}</p>
        </div>
        <button onClick={onClose} className="w-8 h-8 flex items-center justify-center rounded-lg hover:bg-gray-100 text-gray-400"><X size={16} /></button>
      </div>
      <div className="p-5 space-y-4 flex-1 overflow-y-auto">
        <div className="flex items-center gap-2 flex-wrap">
          <Badge variant={STATUS_BADGE[unit.status]} dot>{unit.status}</Badge>
          {isUnverified(unit) && <Badge variant="orange" size="sm">Unverified</Badge>}
          {isUnverified(unit) && canEdit && (
            <Button size="sm" variant="secondary" onClick={() => { try { markVerified('unit', unit.id, getCurrentUser()?.name ?? 'System'); setError('') } catch (e) { setError(e.message) } }}>Mark verified</Button>
          )}
        </div>
        <FormField label="Type">
          <Select value={type} disabled={!canEdit} onChange={e => setType(e.target.value)}>
            {UNIT_TYPES.map(t => <option key={t}>{t}</option>)}
          </Select>
        </FormField>
        <FormField label="Status">
          <Select value={status} disabled={!canEdit} onChange={e => setStatus(e.target.value)}>
            {UNIT_STATUSES.map(t => <option key={t}>{t}</option>)}
          </Select>
        </FormField>
        <div className="text-sm text-gray-500">
          <span className="text-xs text-gray-400 block">Covering FAT</span>
          {(() => {
            const fat = unit.coveringFatId ? getFat(unit.coveringFatId) : null
            if (!fat) return 'not assigned yet'
            const port = getUnitPort(unit.id)
            return (
              <>
                <Link to={`/ftth/projects/${projectId}/fats-ports?fat=${fat.id}`} className="font-mono text-xs text-brand-blue hover:underline">{fat.code}</Link>
                <span className="block text-xs text-gray-500 mt-0.5">
                  {port ? `Port ${port.portNo} · ${port.state}` : 'No port assigned'}
                  {unit.estDropLengthM != null ? ` · est. drop ${unit.estDropLengthM} m` : ''}
                </span>
                {fat.linkedPonPortId && <span className="block text-xs text-gray-400">{describePonPort(fat.linkedPonPortId)}</span>}
              </>
            )
          })()}
        </div>
        {(() => {
          const p = getUnitPort(unit.id)
          const cid = p?.customerId ?? p?.lastCustomerId
          if (!p || !['Active', 'Suspended', 'Vacant'].includes(p.state)) return null
          const c = cid ? getCustomer(cid) : null
          return (
            <div className="text-sm text-gray-500">
              <span className="text-xs text-gray-400 block">{p.state === 'Vacant' ? 'Former customer' : 'Customer'}</span>
              {cid ? <Link to={`/customers/${cid}`} className="text-brand-blue hover:underline">{c?.name ?? cid} · {cid}</Link> : (p.legacyName || '—')}
            </div>
          )
        })()}
        {error && <p className="text-sm text-red-600">{error}</p>}
      </div>
      {canEdit && (
        <div className="px-5 py-4 border-t border-surface-border flex justify-end gap-2">
          <Button variant="secondary" size="sm" onClick={onClose}>Close</Button>
          <Button size="sm" disabled={!dirty} onClick={save}>Save</Button>
        </div>
      )}
    </aside>
  )
}

// ── Shafts sub-tab ───────────────────────────────────────────────────────
function ShaftsPanel({ tower, canManage }) {
  const shafts = getShafts(tower.id)
  const floors = getFloors(tower.id)
  const [modal, setModal] = useState({ open: false, shaft: null })
  const code = id => floors.find(f => f.id === id)?.code ?? '—'

  return (
    <div className="space-y-3">
      {canManage && (
        <div className="flex justify-end">
          <Button size="sm" icon={<Plus size={13} />} onClick={() => setModal({ open: true, shaft: null })}>Add Shaft</Button>
        </div>
      )}
      <div className="rounded-lg border border-surface-border overflow-hidden">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-gray-50/60 border-b border-surface-border">
              {['Code', 'Type', 'Floors', 'Ducts', 'Photo', ''].map(h => <th key={h} className="px-4 py-2.5 text-left text-xs font-semibold text-gray-500 uppercase tracking-wide">{h}</th>)}
            </tr>
          </thead>
          <tbody className="divide-y divide-surface-border">
            {shafts.length === 0 ? (
              <tr><td colSpan={6} className="px-4 py-10 text-center text-sm text-gray-400">No shafts defined for this tower.</td></tr>
            ) : shafts.map(s => (
              <tr key={s.id}>
                <td className="px-4 py-2.5 font-mono font-semibold text-gray-800">{s.code}</td>
                <td className="px-4 py-2.5 text-gray-600">{s.type}</td>
                <td className="px-4 py-2.5 text-gray-600">{code(s.floorFromId)} → {code(s.floorToId)}</td>
                <td className="px-4 py-2.5">
                  <div className="flex flex-wrap gap-1">
                    {s.ducts.length === 0 && <span className="text-xs text-gray-300">—</span>}
                    {s.ducts.map((d, i) => <Badge key={i} variant={d.use === 'ILL' ? 'purple' : 'cyan'} size="sm">{d.sizeMm}mm {d.use}</Badge>)}
                  </div>
                </td>
                <td className="px-4 py-2.5 text-xs text-gray-500">{s.photoName || '—'}</td>
                <td className="px-4 py-2.5 text-right">
                  {canManage && <button onClick={() => setModal({ open: true, shaft: s })} className="p-1.5 text-gray-400 hover:text-brand-blue"><Pencil size={13} /></button>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ShaftModal tower={tower} shaft={modal.shaft} floors={floors} isOpen={modal.open} onClose={() => setModal({ open: false, shaft: null })} />
    </div>
  )
}

// ── Bulk setup sub-tab ───────────────────────────────────────────────────
function BulkPanel({ tower, canManage }) {
  const floors = getFloors(tower.id)
  const [fl, setFl] = useState({ floorsBelow: tower.floorsBelow, floorsAbove: tower.floorsAbove, hasTerrace: tower.hasTerrace })
  const [allFloors, setAllFloors] = useState(true)
  const [pickedFloors, setPickedFloors] = useState([])
  const [perFloor, setPerFloor] = useState(8)
  const [pattern, setPattern] = useState(UNIT_CODE_PATTERNS[0].value)
  const [unitType, setUnitType] = useState('Flat')
  const [msg, setMsg] = useState('')

  useEffect(() => {
    setFl({ floorsBelow: tower.floorsBelow, floorsAbove: tower.floorsAbove, hasTerrace: tower.hasTerrace })
    setPickedFloors([]); setAllFloors(true); setMsg('')
  }, [tower.id]) // eslint-disable-line react-hooks/exhaustive-deps

  const floorPlan = previewGenerateFloors(tower.id, fl)
  const floorIds = allFloors ? 'all' : pickedFloors
  const unitPlan = previewGenerateUnits(tower.id, { floorIds, unitsPerFloor: perFloor, pattern })

  function doFloors() {
    const r = generateFloors(tower.id, fl)
    setMsg(`${r.created.length} floors created, ${r.skipped.length} skipped.`)
  }
  function doUnits() {
    const r = generateUnits(tower.id, { floorIds, unitsPerFloor: perFloor, pattern, type: unitType })
    setMsg(`${r.created.length} units created, ${r.skipped} skipped.`)
  }

  return (
    <div className="grid grid-cols-1 xl:grid-cols-2 gap-5 items-start">
      <div className="rounded-lg border border-surface-border p-4 space-y-3">
        <h4 className="text-sm font-semibold text-gray-800">Generate floors</h4>
        <div className="grid grid-cols-2 gap-3">
          <FormField label="Below ground"><Input type="number" min={0} max={9} value={fl.floorsBelow} onChange={e => setFl(f => ({ ...f, floorsBelow: e.target.value }))} /></FormField>
          <FormField label="Above ground"><Input type="number" min={0} max={99} value={fl.floorsAbove} onChange={e => setFl(f => ({ ...f, floorsAbove: e.target.value }))} /></FormField>
        </div>
        <label className="flex items-center gap-2 text-sm text-gray-700"><input type="checkbox" checked={!!fl.hasTerrace} onChange={e => setFl(f => ({ ...f, hasTerrace: e.target.checked }))} /> Terrace (TR)</label>
        <p className="text-xs text-gray-500">{floorPlan.toCreate.length} floors will be created, {floorPlan.skipped.length} skipped (already exist)</p>
        {canManage && <Button size="sm" disabled={floorPlan.toCreate.length === 0} onClick={doFloors}>Generate floors</Button>}
      </div>

      <div className="rounded-lg border border-surface-border p-4 space-y-3">
        <h4 className="text-sm font-semibold text-gray-800">Generate units</h4>
        <label className="flex items-center gap-2 text-sm text-gray-700"><input type="checkbox" checked={allFloors} onChange={e => setAllFloors(e.target.checked)} /> All floors</label>
        {!allFloors && (
          <div className="flex flex-wrap gap-1.5">
            {floors.map(f => {
              const on = pickedFloors.includes(f.id)
              return (
                <button key={f.id} type="button" onClick={() => setPickedFloors(p => on ? p.filter(x => x !== f.id) : [...p, f.id])}
                  className={`px-2 py-1 rounded border text-xs font-mono ${on ? 'bg-brand-blue text-white border-brand-blue' : 'bg-white text-gray-600 border-surface-border'}`}>{f.code}</button>
              )
            })}
          </div>
        )}
        <div className="grid grid-cols-2 gap-3">
          <FormField label="Units per floor"><Input type="number" min={1} max={500} value={perFloor} onChange={e => setPerFloor(e.target.value)} /></FormField>
          <FormField label="Unit type">
            <Select value={unitType} onChange={e => setUnitType(e.target.value)}>{UNIT_TYPES.map(t => <option key={t}>{t}</option>)}</Select>
          </FormField>
        </div>
        <FormField label="Code pattern">
          <Select value={pattern} onChange={e => setPattern(e.target.value)}>
            {UNIT_CODE_PATTERNS.map(p => <option key={p.value} value={p.value}>{p.label}</option>)}
          </Select>
        </FormField>
        <p className="text-xs text-gray-500">
          Preview: <span className="font-mono">{unitPlan.sample.length ? unitPlan.sample.join(', ') : '—'}</span>
        </p>
        <p className="text-xs text-gray-500">{unitPlan.floorCount} floors / {unitPlan.toCreate} units will be created, {unitPlan.skipped} skipped (already exist)</p>
        {canManage && <Button size="sm" disabled={unitPlan.toCreate === 0} onClick={doUnits}>Generate units</Button>}
      </div>
      {msg && <p className="xl:col-span-2 text-sm text-emerald-700">{msg}</p>}
    </div>
  )
}

// ── Main tab ─────────────────────────────────────────────────────────────
export default function FtthTowersTab({ project }) {
  const canManage = useMicroPermission('FTTH', 'manageMasterData')
  const canEdit = useMicroPermission('FTTH', 'editProject')
  const canImport = useMicroPermission('FTTH', 'importData')
  const navigate = useNavigate()

  const [, tick] = useState(0)
  useEffect(() => subscribeFtth(() => tick(n => n + 1)), [])

  const towers = getTowers(project.id)
  const [selectedId, setSelectedId] = useState(null)
  const [sub, setSub] = useState('floors')
  const [unitId, setUnitId] = useState(null)
  const [towerModal, setTowerModal] = useState({ open: false, tower: null })
  const [deleteError, setDeleteError] = useState('')

  const selected = towers.find(t => t.id === selectedId) ?? towers[0] ?? null
  const cap = getProjectCapacity(project.id)
  const planned = Number(getFtthProject(project.id)?.totalHP) || 0

  const defaultCode = useMemo(() => {
    if (towers.length === 0) return 'T1'
    const used = new Set(towers.map(t => t.code))
    return 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('').find(c => !used.has(c)) ?? ''
  }, [towers])

  function removeTower(t) {
    if (!window.confirm(`Delete tower ${t.code} with all its floors, shafts and units?`)) return
    try { deleteTower(t.id); setDeleteError(''); setSelectedId(null) } catch (e) { setDeleteError(e.message) }
  }

  const SUBS = [{ k: 'floors', l: 'Floors & Units' }, { k: 'shafts', l: 'Shafts' }, { k: 'bulk', l: 'Bulk setup' }]

  return (
    <div className="p-6 space-y-5">
      <div className="grid grid-cols-2 md:grid-cols-6 gap-3">
        <Stat label="Towers" value={cap.towers} />
        <Stat label="Floors" value={cap.floors} />
        <Stat label="Units (HP)" value={cap.hp.toLocaleString('en-IN')} />
        <Stat label="Connected" value={cap.connected.toLocaleString('en-IN')} />
        <Stat label="Leads" value={cap.leads.toLocaleString('en-IN')} />
        <Stat label="Penetration" value={`${cap.penetrationPct}%`} />
      </div>
      <div className={`flex items-center gap-2 text-sm rounded-lg px-4 py-2 ${planned !== cap.hp ? 'bg-amber-50 border border-amber-300 text-amber-800' : 'bg-gray-50 border border-surface-border text-gray-600'}`}>
        {planned !== cap.hp && <AlertTriangle size={14} />}
        Planned HP {planned.toLocaleString('en-IN')} vs actual {cap.hp.toLocaleString('en-IN')}
        {planned !== cap.hp && ' — they differ'}
      </div>
      {deleteError && <p className="text-sm text-red-600">{deleteError}</p>}

      <div className="grid grid-cols-1 lg:grid-cols-[18rem_1fr] gap-5 items-start">
        <div className="space-y-3">
          {canManage && <Button size="sm" icon={<Plus size={13} />} onClick={() => setTowerModal({ open: true, tower: null })}>Add Tower</Button>}
          {towers.length === 0 && (
            <p className="text-sm text-gray-400 py-6">No towers yet.{canImport && <> <Link to={`/ftth/projects/${project.id}/import`} className="text-brand-blue hover:underline">Import towers &amp; units from Excel →</Link></>}</p>
          )}
          {towers.map(t => {
            const sm = getTowerSummary(t.id)
            const active = selected?.id === t.id
            return (
              <div key={t.id} onClick={() => { setSelectedId(t.id); setUnitId(null) }}
                className={`rounded-xl border p-3 cursor-pointer transition-colors ${active ? 'border-brand-blue bg-brand-blue/5' : 'border-surface-border bg-white hover:border-gray-300'}`}>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="flex items-center gap-2"><Building size={14} className="text-gray-400" />
                      <span className="font-mono text-sm font-bold text-gray-800">{t.code}</span>
                      <span className="text-sm text-gray-700 truncate">{t.name}</span>
                    </p>
                    <p className="text-xs text-gray-500 mt-1">{sm.floorRange} · {sm.unitCount} units · {sm.shaftCount} shafts</p>
                  </div>
                  <Badge variant={TOWER_STATUS_BADGE[t.status] ?? 'gray'} size="sm">{t.status}</Badge>
                </div>
                <div className="mt-2 h-1.5 rounded-full bg-gray-100 overflow-hidden"><div className="h-full bg-emerald-500" style={{ width: `${sm.connectedPct}%` }} /></div>
                <div className="flex items-center justify-between mt-1">
                  <span className="flex items-center gap-2">
                    <span className="text-[11px] text-gray-500">{sm.connectedPct}% connected</span>
                    <button type="button" onClick={e => { e.stopPropagation(); navigate(`/ftth/projects/${project.id}/network?sub=riser&tower=${t.id}`) }} className="text-[11px] text-brand-blue hover:underline">Riser view</button>
                  </span>
                  {canManage && (
                    <span className="flex items-center gap-1" onClick={e => e.stopPropagation()}>
                      <button title="Edit tower" onClick={() => setTowerModal({ open: true, tower: t })} className="p-1 text-gray-400 hover:text-brand-blue"><Pencil size={12} /></button>
                      <button title="Delete tower" onClick={() => removeTower(t)} className="p-1 text-gray-400 hover:text-red-500"><Trash2 size={12} /></button>
                    </span>
                  )}
                </div>
              </div>
            )
          })}
        </div>

        <div className="min-w-0">
          {!selected ? (
            <div className="py-16 text-center text-sm text-gray-400"><Layers3 size={32} className="mx-auto mb-2 text-gray-200" />Select or add a tower.</div>
          ) : (
            <div className="space-y-4">
              <div className="flex items-center gap-2">
                <h3 className="text-base font-semibold text-gray-900">{selected.name}</h3>
                <span className="font-mono text-xs text-gray-400">{selected.code} · {selected.type}</span>
              </div>
              <div className="flex border-b border-surface-border">
                {SUBS.map(s => (
                  <button key={s.k} onClick={() => setSub(s.k)}
                    className={`px-4 py-2 text-sm font-medium border-b-2 -mb-px ${sub === s.k ? 'border-brand-blue text-brand-blue' : 'border-transparent text-gray-500 hover:text-gray-700'}`}>{s.l}</button>
                ))}
              </div>
              {sub === 'floors' && <FloorGrid tower={selected} onOpenUnit={setUnitId} selectedUnitId={unitId} />}
              {sub === 'shafts' && <ShaftsPanel tower={selected} canManage={canManage} />}
              {sub === 'bulk' && <BulkPanel tower={selected} canManage={canManage} />}
            </div>
          )}
        </div>
      </div>

      <UnitDrawer unitId={unitId} canEdit={canEdit} projectId={project.id} onClose={() => setUnitId(null)} />
      <TowerModal
        project={project} tower={towerModal.tower} isOpen={towerModal.open} defaultCode={defaultCode}
        onClose={() => setTowerModal({ open: false, tower: null })}
        onSaved={t => { setSelectedId(t.id); setSub('floors') }}
      />
    </div>
  )
}
