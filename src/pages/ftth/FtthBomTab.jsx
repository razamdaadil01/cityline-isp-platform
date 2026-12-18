import { useState, useEffect } from 'react'
import { assertFtthPerm } from '../../utils/ftthAccess'
import { Download } from 'lucide-react'
import Button from '../../components/ui/Button'
import Badge from '../../components/ui/Badge'
import Modal from '../../components/ui/Modal'
import { FormField, Input, Select } from '../../components/ui/FormInputs'
import {
  subscribeFtth, getBoms, getBomReconciliation, getDesignVersions, getDesignStatus, generateBom, issueBom, closeBom,
  recordMaterialIssue, recordMaterialReturn, getCables, setCableActualLength, getFtthSettings,
} from '../../data/ftthStore'
import { getStores } from '../../data/storeStore'
import { getCurrentUser } from '../../data/sessionStore'
import { useMicroPermission } from '../../data/rolesStore'
import { exportWorkbook } from '../../utils/excelExport'
import { formatDateTime } from './ftthShared'

const BOM_BADGE = { Draft: 'gray', Issued: 'orange', Closed: 'green' }
const LINE_BADGE = { Installed: 'green', Deviated: 'orange', Pending: 'gray' }
const by = () => getCurrentUser()?.name ?? 'System'
const today = () => new Date().toISOString().slice(0, 10)
const GROUPS = ['FAT boxes', 'Splitters', 'Frames', 'Cable (metres)', 'Ducts / PVC', 'Consumables']

export default function FtthBomTab({ project }) {
  const canDesign = useMicroPermission('FTTH', 'design')
  const canApprove = useMicroPermission('FTTH', 'approve')
  const canStores = useMicroPermission('FTTH', 'stores')
  const [, tick] = useState(0)
  useEffect(() => subscribeFtth(() => tick(n => n + 1)), [])
  const [view, setView] = useState('bom')
  const [sel, setSel] = useState('')
  const [error, setError] = useState('')
  const [mv, setMv] = useState({ open: false, kind: 'issue', lineKey: '', qty: '', date: today(), drumNo: '', storeId: '', error: '' })

  const st = getDesignStatus(project.id)
  const boms = getBoms(project.id)
  const frozenVersions = getDesignVersions(project.id).filter(v => v.status === 'Approved' || v.status === 'Superseded')
  const bom = boms.find(b => b.id === sel) ?? boms[0] ?? null
  const act = fn => { try { setError(''); fn() } catch (e) { setError(e.message) } }
  const rec = bom ? getBomReconciliation(project.id, bom.id) : null
  const stores = getStores()
  const settings = getFtthSettings()

  function exportXlsx() {
    exportWorkbook(`bom-${project.code}-v${bom.versionNo}.xlsx`, [
      { name: 'BoM', rows: bom.lines.map(l => ({ Group: l.group, 'Item code': l.itemCode, Description: l.description, Unit: l.unit, Design: l.designQty, Allowance: l.allowanceQty, Total: l.totalQty, 'Drum plan': l.drum, Source: l.source.join(', ') })) },
      { name: 'Reconciliation', rows: rec.rows.map(r => ({ Description: r.line.description, Unit: r.line.unit, Issued: r.issued, Installed: r.installed, Returned: r.returned, Wastage: r.wastage, 'Wastage %': r.wastagePct, Status: r.status, Flag: r.flagged ? 'Over limit' : '' })) },
    ])
  }
  function submitMove() {
    if (!assertFtthPerm('stores', 'record stock movements')) return
    try {
      const fn = mv.kind === 'issue' ? recordMaterialIssue : recordMaterialReturn
      fn(project.id, bom.id, { lineKey: mv.lineKey, qty: mv.qty, date: mv.date, drumNo: mv.drumNo, storeId: mv.storeId }, by())
      setMv(m => ({ ...m, open: false }))
    } catch (e) { setMv(m => ({ ...m, error: e.message })) }
  }
  const openMove = (kind, lineKey = '') => setMv({ open: true, kind, lineKey, qty: '', date: today(), drumNo: '', storeId: stores[0]?.id ?? '', error: '' })
  const mvLine = bom?.lines.find(l => l.key === mv.lineKey)
  const th = 'px-3 py-2 text-left text-xs font-semibold text-gray-500 uppercase tracking-wide whitespace-nowrap'

  return (
    <div className="p-6 space-y-4">
      {st.unapproved && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-800">
          BoM is generated from approved versions only. The live design is v{st.latest.no} ({st.latest.status}).
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        {boms.length > 0 && (
          <div className="w-56">
            <Select value={bom?.id ?? ''} onChange={e => setSel(e.target.value)}>
              {boms.map(b => <option key={b.id} value={b.id}>BoM · design v{b.versionNo} · {b.status}</option>)}
            </Select>
          </div>
        )}
        {bom && <Badge variant={BOM_BADGE[bom.status]} size="sm">{bom.status}{bom.isrRef ? ` · ${bom.isrRef}` : ''}</Badge>}
        {frozenVersions.filter(v => !boms.some(b => b.versionNo === v.no)).map(v => (
          canDesign && <Button key={v.no} size="sm" variant="secondary" onClick={() => act(() => generateBom(project.id, v.no, by()))}>Generate BoM for v{v.no}</Button>
        ))}
        {bom && (
          <div className="ml-auto flex gap-2">
            <Button size="sm" variant="secondary" icon={<Download size={13} />} onClick={exportXlsx}>Export Excel</Button>
            {bom.status === 'Draft' && canApprove && <Button size="sm" variant="primary" onClick={() => act(() => issueBom(project.id, bom.id, by()))}>Issue to stores</Button>}
            {bom.status === 'Issued' && canApprove && <Button size="sm" variant="secondary" onClick={() => act(() => closeBom(project.id, bom.id, by()))}>Close BoM</Button>}
          </div>
        )}
      </div>
      {error && <p className="text-sm text-red-600">{error}</p>}
      {!bom && <div className="rounded-xl border border-dashed border-surface-border p-10 text-center text-sm text-gray-400">No BoM yet — approve a design version to generate one.</div>}

      {bom && (
        <>
          <p className="text-xs text-gray-500">Generated {formatDateTime(bom.generatedAt)} by {bom.generatedBy}{bom.issuedAt && ` · issued ${formatDateTime(bom.issuedAt)} by ${bom.issuedBy} (${bom.isrRef} — stores request reference, stub)`}</p>
          <div className="flex gap-1 border-b border-surface-border">
            {[['bom', 'Bill of materials'], ['recon', `Reconciliation${rec.flagged ? ` (${rec.flagged} flagged)` : ''}`], ['lengths', 'Actual cable lengths']].map(([k, l]) => (
              <button key={k} onClick={() => setView(k)} className={`px-4 py-2 text-sm font-medium -mb-px border-b-2 ${view === k ? 'border-brand-blue text-brand-blue' : 'border-transparent text-gray-500 hover:text-gray-700'}`}>{l}</button>
            ))}
          </div>

          {view === 'bom' && (
            <div className="rounded-xl border border-surface-border bg-white overflow-x-auto">
              <table className="w-full text-sm">
                <thead><tr className="bg-gray-50/60 border-b border-surface-border">{['Item code', 'Description', 'Unit', 'Design', 'Allowance', 'Total', 'Drum plan', 'Source'].map(h => <th key={h} className={th}>{h}</th>)}</tr></thead>
                <tbody>
                  {GROUPS.map(g => {
                    const rows = bom.lines.filter(l => l.group === g)
                    if (!rows.length) return null
                    return [
                      <tr key={g} className="bg-gray-50"><td colSpan={8} className="px-3 py-1.5 text-xs font-semibold text-gray-600 uppercase">{g}</td></tr>,
                      ...rows.map(l => (
                        <tr key={l.key} className="border-t border-surface-border">
                          <td className="px-3 py-2 font-mono text-xs">{l.itemCode === 'Unmapped' ? <Badge variant="gray" size="sm">Unmapped</Badge> : l.itemCode}</td>
                          <td className="px-3 py-2 text-gray-800">{l.description}</td>
                          <td className="px-3 py-2 text-gray-500">{l.unit}</td>
                          <td className="px-3 py-2 font-mono">{l.designQty}</td>
                          <td className="px-3 py-2 font-mono text-gray-500">{l.allowanceQty}</td>
                          <td className="px-3 py-2 font-mono font-semibold">{l.totalQty}</td>
                          <td className="px-3 py-2 text-xs text-gray-500">{l.drum}</td>
                          <td className="px-3 py-2 text-xs text-gray-500 max-w-xs truncate" title={l.source.join(', ')}>{l.source.join(', ')}</td>
                        </tr>
                      )),
                    ]
                  })}
                  <tr className="border-t-2 border-surface-border bg-gray-50/60 font-semibold">
                    <td colSpan={8} className="px-3 py-2 text-sm">{bom.lines.length} lines · {bom.lines.filter(l => l.itemCode === 'Unmapped').length} unmapped · cable allowance {settings.cableAllowancePct}% · drums {settings.drumSizesM.join(' / ')} m</td>
                  </tr>
                </tbody>
              </table>
            </div>
          )}

          {view === 'recon' && (
            <div className="space-y-3">
              {bom.status === 'Draft' && <p className="text-sm text-amber-700">Issue the BoM to stores first — movements can be recorded once it is Issued.</p>}
              {bom.status === 'Issued' && canStores && (
                <div className="flex gap-2">
                  <Button size="sm" variant="secondary" onClick={() => openMove('issue')}>Record issue</Button>
                  <Button size="sm" variant="secondary" onClick={() => openMove('return')}>Record return</Button>
                </div>
              )}
              <div className="rounded-xl border border-surface-border bg-white overflow-x-auto">
                <table className="w-full text-sm">
                  <thead><tr className="bg-gray-50/60 border-b border-surface-border">{['Item', 'Unit', 'Issued', 'Installed', 'Returned', 'Wastage', 'Wastage %', 'As-built'].map(h => <th key={h} className={th}>{h}</th>)}</tr></thead>
                  <tbody className="divide-y divide-surface-border">
                    {rec.rows.map(r => (
                      <tr key={r.line.key} className={r.flagged ? 'bg-red-50' : ''}>
                        <td className="px-3 py-2 text-gray-800">{r.line.description}</td>
                        <td className="px-3 py-2 text-gray-500">{r.line.unit}</td>
                        <td className="px-3 py-2 font-mono">{r.issued}</td>
                        <td className="px-3 py-2 font-mono">{r.installed}</td>
                        <td className="px-3 py-2 font-mono">{r.returned}</td>
                        <td className={`px-3 py-2 font-mono ${r.flagged ? 'text-red-600 font-semibold' : ''}`}>{r.line.noWastage ? '—' : r.wastage}</td>
                        <td className={`px-3 py-2 font-mono ${r.flagged ? 'text-red-600 font-semibold' : ''}`}>{r.line.noWastage ? '—' : `${r.wastagePct}%`}{r.flagged && ' ⚑'}</td>
                        <td className="px-3 py-2"><Badge variant={LINE_BADGE[r.status]} size="sm">{r.status}</Badge></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="text-xs text-gray-500">Wastage = Issued − Installed − Returned. Lines above {settings.wastageFlagPct}% of the issued quantity are flagged. Installed counts FATs / frames / splitters that are Installed or Active, cables with their actual length (default: planned), and live drops.</p>
              {bom.issues.length + bom.returns.length > 0 && (
                <div className="rounded-xl border border-surface-border bg-white divide-y divide-surface-border">
                  {[...bom.issues.map(e => ({ ...e, kind: 'Issue' })), ...bom.returns.map(e => ({ ...e, kind: 'Return' }))].sort((a, b) => a.at.localeCompare(b.at)).map(e => (
                    <div key={e.id} className="px-4 py-2 text-xs text-gray-600 flex gap-3">
                      <Badge variant={e.kind === 'Issue' ? 'blue' : 'purple'} size="sm">{e.kind}</Badge>
                      <span className="flex-1">{bom.lines.find(l => l.key === e.lineKey)?.description}</span>
                      <span className="font-mono">{e.qty}</span><span>{e.date}</span><span>{e.by}</span>{e.drumNo && <span>drum {e.drumNo}</span>}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {view === 'lengths' && (
            <div className="rounded-xl border border-surface-border bg-white overflow-x-auto">
              <table className="w-full text-sm">
                <thead><tr className="bg-gray-50/60 border-b border-surface-border">{['Cable', 'Type', 'Planned m', 'Actual m'].map(h => <th key={h} className={th}>{h}</th>)}</tr></thead>
                <tbody className="divide-y divide-surface-border">
                  {getCables(project.id).filter(c => c.status !== 'Retired').map(c => (
                    <tr key={c.id}>
                      <td className="px-3 py-2 font-mono text-xs">{c.code}</td>
                      <td className="px-3 py-2 text-gray-600">{c.type} {c.fiberCount}F</td>
                      <td className="px-3 py-2 font-mono">{c.lengthM ?? '—'}</td>
                      <td className="px-3 py-2">
                        {canDesign
                          ? <input type="number" min="0" step="0.5" defaultValue={c.actualLengthM ?? c.lengthM ?? ''} key={`${c.id}-${c.actualLengthM}`} onBlur={e => act(() => setCableActualLength(c.id, e.target.value === String(c.lengthM) ? '' : e.target.value, by()))} className="w-24 border border-surface-border rounded px-1.5 py-1 text-xs" />
                          : <span className="font-mono">{c.actualLengthM ?? c.lengthM ?? '—'}</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}

      <Modal isOpen={mv.open} onClose={() => setMv(m => ({ ...m, open: false }))} title={mv.kind === 'issue' ? 'Record issue' : 'Record return'} size="md"
        footer={<><Button variant="secondary" size="sm" onClick={() => setMv(m => ({ ...m, open: false }))}>Cancel</Button><Button size="sm" variant="primary" onClick={submitMove}>Save</Button></>}>
        <div className="space-y-3">
          <FormField label="BoM line" required>
            <Select value={mv.lineKey} onChange={e => setMv(m => ({ ...m, lineKey: e.target.value }))}>
              <option value="">Select…</option>
              {bom?.lines.map(l => <option key={l.key} value={l.key}>{l.description} ({l.unit})</option>)}
            </Select>
          </FormField>
          <div className="grid grid-cols-2 gap-3">
            <FormField label={`Quantity${mvLine ? ` (${mvLine.unit})` : ''}`} required><Input type="number" min="0" value={mv.qty} onChange={e => setMv(m => ({ ...m, qty: e.target.value }))} /></FormField>
            <FormField label="Date" required><Input type="date" value={mv.date} onChange={e => setMv(m => ({ ...m, date: e.target.value }))} /></FormField>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <FormField label="Store"><Select value={mv.storeId} onChange={e => setMv(m => ({ ...m, storeId: e.target.value }))}>{stores.map(s => <option key={s.id} value={s.id}>{s.storeName}</option>)}</Select></FormField>
            {mvLine?.key.startsWith('CAB|') && <FormField label="Drum no."><Input value={mv.drumNo} onChange={e => setMv(m => ({ ...m, drumNo: e.target.value }))} /></FormField>}
          </div>
          <p className="text-xs text-gray-500">By {by()}</p>
          {mv.error && <p className="text-sm text-red-600">{mv.error}</p>}
        </div>
      </Modal>
    </div>
  )
}
