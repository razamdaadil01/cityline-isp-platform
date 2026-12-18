import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { Building2, AlertTriangle, CheckCircle2, XCircle } from 'lucide-react'
import { FormField, Select } from '../ui/FormInputs'
import {
  getFeasibleProjects, getTowers, getFloors, getUnits, checkUnitFeasibility, getFtthSettings,
} from '../../data/ftthStore'
import { findOpenLeadForUnit } from '../../utils/ftthFlow'

const RESULT_STYLE = {
  'Feasible': { box: 'border-emerald-300 bg-emerald-50', text: 'text-emerald-800', Icon: CheckCircle2 },
  'Feasible with warning': { box: 'border-amber-300 bg-amber-50', text: 'text-amber-800', Icon: AlertTriangle },
  'Not feasible': { box: 'border-red-300 bg-red-50', text: 'text-red-700', Icon: XCircle },
}

// Result card for one unit — also used on the lead detail page.
export function FeasibilityCard({ unitId, service = 'BB', result: given, exceptLeadId, compact = false }) {
  const fe = useMemo(() => checkUnitFeasibility(unitId, service), [unitId, service, given])
  const st = RESULT_STYLE[fe.result]
  const open = findOpenLeadForUnit(unitId, exceptLeadId)
  return (
    <div className={`rounded-xl border p-3 space-y-2 ${st.box}`}>
      <div className={`flex items-center gap-2 text-sm font-semibold ${st.text}`}><st.Icon size={16} />{fe.result}</div>
      {open && <p className="text-xs text-amber-800 flex items-center gap-1"><AlertTriangle size={12} />Unit {fe.unit?.code} already has lead <Link className="underline" to={`/sales/leads/${open.id}`}>{open.id}</Link></p>}
      {fe.reasons.length > 0 && <ul className="list-disc pl-5 text-xs text-gray-700 space-y-0.5">{fe.reasons.map((r, i) => <li key={i}>{r}</li>)}</ul>}
      {fe.fat && !compact && (
        <div className="text-xs text-gray-700 space-y-0.5">
          <p><span className="text-gray-500">FAT </span><span className="font-mono font-semibold">{fe.fat.code}</span></p>
          <p className="text-gray-600">{[fe.fat.ponLabel, fe.fat.s1Label, fe.fat.splitterRatio, `${fe.fat.used}/${fe.fat.capacity} ports used`].filter(Boolean).join(' · ')}</p>
        </div>
      )}
      {fe.fat && (
        <p className="text-xs text-gray-600">
          Free ports: <b>{fe.freePorts}</b>{fe.estDropLengthM != null ? <> · Est. drop: <b>{fe.estDropLengthM} m</b></> : null}
          {fe.pon ? <> · PON {fe.pon.pct}% ({fe.pon.used}/{fe.pon.cap})</> : null}
        </p>
      )}
    </div>
  )
}

// value: { projectId, towerId, floorId, unitId } | null. Dropdowns only (V10).
export default function FtthUnitPicker({ value, onChange, areaHint = '', exceptLeadId = null, service = 'BB', showResult = true }) {
  const v = value ?? {}
  const projects = useMemo(() => {
    const all = getFeasibleProjects()
    const h = String(areaHint ?? '').trim().toLowerCase()
    if (!h) return all
    const match = all.filter(p => [p.areaRef?.locality, p.areaRef?.area, p.name].some(x => x && (h.includes(x.toLowerCase()) || x.toLowerCase().includes(h))))
    return match.length ? match : all
  }, [areaHint])
  const towers = v.projectId ? getTowers(v.projectId) : []
  const floors = v.towerId ? [...getFloors(v.towerId)].reverse() : []
  const units = v.floorId ? getUnits({ floorId: v.floorId }).filter(u => u.type !== 'Common Area').sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true })) : []

  const set = patch => onChange({ ...v, ...patch })
  const empty = !v.projectId

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <FormField label="Project (RFS or later)">
          <Select value={v.projectId ?? ''} onChange={e => onChange(e.target.value ? { projectId: e.target.value } : null)}>
            <option value="">— None (non-FTTH building) —</option>
            {projects.map(p => <option key={p.id} value={p.id}>{p.code} · {p.name}</option>)}
          </Select>
        </FormField>
        <FormField label="Tower">
          <Select value={v.towerId ?? ''} disabled={empty} onChange={e => onChange({ projectId: v.projectId, towerId: e.target.value || undefined })}>
            <option value="">Select…</option>
            {towers.map(t => <option key={t.id} value={t.id}>{t.code} — {t.name}</option>)}
          </Select>
        </FormField>
        <FormField label="Floor">
          <Select value={v.floorId ?? ''} disabled={!v.towerId} onChange={e => onChange({ projectId: v.projectId, towerId: v.towerId, floorId: e.target.value || undefined })}>
            <option value="">Select…</option>
            {floors.map(f => <option key={f.id} value={f.id}>{f.code}</option>)}
          </Select>
        </FormField>
        <FormField label="Unit">
          <Select value={v.unitId ?? ''} disabled={!v.floorId} onChange={e => set({ unitId: e.target.value || undefined })}>
            <option value="">Select…</option>
            {units.map(u => <option key={u.id} value={u.id}>{u.code} · {u.type} · {u.status}</option>)}
          </Select>
        </FormField>
      </div>
      {showResult && v.unitId && <FeasibilityCard unitId={v.unitId} service={service} exceptLeadId={exceptLeadId} />}
      {!v.unitId && !empty && <p className="text-xs text-gray-400 flex items-center gap-1"><Building2 size={12} />Pick a unit to check feasibility (max drop {getFtthSettings().maxDropLengthM} m).</p>}
    </div>
  )
}
