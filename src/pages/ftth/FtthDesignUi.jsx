import { useState, useEffect } from 'react'
import { assertFtthPerm } from '../../utils/ftthAccess'
import { Link } from 'react-router-dom'
import { XCircle, AlertTriangle, CheckCircle2 } from 'lucide-react'
import Button from '../../components/ui/Button'
import Badge from '../../components/ui/Badge'
import Modal from '../../components/ui/Modal'
import { FormField, Textarea } from '../../components/ui/FormInputs'
import {
  getDesignStatus, getDesignVersions, validateProject, getUplinkDiversity, submitDesignVersion, approveDesignVersion, rejectDesignVersion, subscribeDesignNotice,
} from '../../data/ftthStore'
import { getCurrentUser } from '../../data/sessionStore'
import { useMicroPermission } from '../../data/rolesStore'
import { formatDateTime } from './ftthShared'

export const VERSION_BADGE = { Draft: 'gray', 'In review': 'orange', Approved: 'green', Superseded: 'slate' }
const by = () => getCurrentUser()?.name ?? 'System'

// Overview "Design" card: submit → approve / reject.
export function DesignCard({ project, compact = false }) {
  const canDesign = useMicroPermission('FTTH', 'design')
  const canApprove = useMicroPermission('FTTH', 'approve')
  const [error, setError] = useState('')
  const [reject, setReject] = useState({ open: false, reason: '' })
  const st = getDesignStatus(project.id)
  const latest = st.latest
  if (!latest) return null
  const versions = getDesignVersions(project.id)
  const cur = versions.find(v => v.no === latest.no)
  const act = fn => { try { setError(''); fn() } catch (e) { setError(e.message) } }
  const val = validateProject(project.id)
  return (
    <div className={compact ? 'h-full' : ''}>
      {!compact && <h3 className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">Design</h3>}
      <div className={`rounded-lg border border-surface-border divide-y divide-surface-border ${compact ? 'h-full bg-white' : ''}`}>
        {compact && (
          <div className="px-4 py-2.5 flex items-center justify-between">
            <span className="text-sm font-semibold text-gray-800">Design</span>
            <Link to={`/ftth/projects/${project.id}/history`} className="text-xs text-brand-blue hover:underline">Versions →</Link>
          </div>
        )}
        <div className="px-5 py-2.5 flex items-center justify-between">
          <span className="text-sm text-gray-800 font-medium">v{latest.no}</span>
          <Badge variant={VERSION_BADGE[latest.status]} size="sm">{latest.status}</Badge>
        </div>
        <div className="px-5 py-2 text-xs text-gray-500">
          {st.approved ? `Approved v${st.approved.no} · ${formatDateTime(st.approved.approvedAt)} · ${st.approved.approvedBy}` : 'No approved version yet'}
          {!['Approved', 'Superseded'].includes(latest.status) && <div className="mt-0.5">{cur?.diffFromPrev?.length ?? 0} change(s) vs the last approved version · {val.counts.block} blocking issue(s)</div>}
          {latest.rejectedReason && latest.status === 'Draft' && <div className="mt-0.5 text-red-600">Returned: {latest.rejectedReason}</div>}
        </div>
        {error && <div className="px-5 py-2 text-xs text-red-600">{error}</div>}
        <div className="px-5 py-2.5 flex flex-wrap gap-2 items-center">
          {latest.status === 'Draft' && canDesign && <Button size="xs" variant="primary" onClick={() => assertFtthPerm('design', 'submit a design') && act(() => submitDesignVersion(project.id, by()))}>Submit v{latest.no} for review</Button>}
          {latest.status === 'In review' && canApprove && <>
            <Button size="xs" variant="primary" onClick={() => assertFtthPerm('approve', 'approve a design') && act(() => approveDesignVersion(project.id, by()))}>Approve v{latest.no}</Button>
            <Button size="xs" variant="secondary" onClick={() => setReject({ open: true, reason: '' })}>Reject</Button>
          </>}
          {latest.status === 'In review' && !canApprove && <span className="text-xs text-gray-400">Waiting for the project head to approve.</span>}
          {!compact && <Link to={`/ftth/projects/${project.id}/history`} className="text-xs text-brand-blue hover:underline ml-auto">Versions &amp; diff →</Link>}
        </div>
      </div>
      <Modal isOpen={reject.open} onClose={() => setReject(r => ({ ...r, open: false }))} title={`Reject design v${latest.no}`} size="sm"
        footer={<><Button variant="secondary" size="sm" onClick={() => setReject(r => ({ ...r, open: false }))}>Cancel</Button>
          <Button size="sm" variant="danger" onClick={() => assertFtthPerm('approve', 'reject a design') && act(() => { rejectDesignVersion(project.id, reject.reason, by()); setReject({ open: false, reason: '' }) })}>Reject</Button></>}>
        <FormField label="Reason" required><Textarea rows={3} value={reject.reason} onChange={e => setReject(r => ({ ...r, reason: e.target.value }))} /></FormField>
      </Modal>
    </div>
  )
}

export function ValidationCard({ project, compact = false }) {
  const { counts, issues } = validateProject(project.id)
  const blocking = issues.filter(i => i.severity === 'block')
  const diversity = getUplinkDiversity(project.id).filter(d => d.shared.length)
  if (compact) {
    return (
      <div className="h-full rounded-lg border border-surface-border bg-white">
        <div className="px-4 py-2.5 flex items-center justify-between border-b border-surface-border">
          <span className="text-sm font-semibold text-gray-800">Validation</span>
          <Link to={`/ftth/projects/${project.id}/validation`} className="text-xs text-brand-blue hover:underline">Open →</Link>
        </div>
        <div className="px-4 py-3 space-y-2 text-sm">
          <div className="flex gap-4">
            <span className={`inline-flex items-center gap-1 ${counts.block ? 'text-red-600 font-medium' : 'text-gray-700'}`}><XCircle size={14} />{counts.block} blocking</span>
            <span className={`inline-flex items-center gap-1 ${counts.warn ? 'text-amber-600 font-medium' : 'text-gray-700'}`}><AlertTriangle size={14} />{counts.warn} warnings</span>
            <span className="inline-flex items-center gap-1 text-emerald-700"><CheckCircle2 size={14} />{counts.passed} passed</span>
          </div>
          {blocking.slice(0, 2).map((i, k) => <p key={k} className="text-xs text-red-600 truncate" title={i.message}>{i.ruleId} · {i.code}: {i.message}</p>)}
          {blocking.length > 2 && <p className="text-xs text-gray-400">+{blocking.length - 2} more</p>}
          {diversity.slice(0, 1).map(d => <p key={d.id} className="text-xs text-red-600 truncate">⚑ Uplink diversity: {d.switchCode} paths share a hop</p>)}
        </div>
      </div>
    )
  }
  return (
    <div>
      <h3 className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">Validation</h3>
      <div className="rounded-lg border border-surface-border divide-y divide-surface-border">
        <div className="px-5 py-2.5 text-sm">
          <span className={counts.block ? 'text-red-600 font-medium' : 'text-gray-700'}>{counts.block} blocking</span> · <span className={counts.warn ? 'text-amber-600 font-medium' : 'text-gray-700'}>{counts.warn} warnings</span> · <span className="text-emerald-700">{counts.passed} passed</span>
        </div>
        {diversity.map(d => (
          <div key={d.id} className="px-5 py-2 text-xs text-red-600 font-medium">⚑ Uplink diversity: {d.switchCode} paths A/B share {d.shared.map(s => `${s.element} ${s.value}`).join(', ')}</div>
        ))}
        <div className="px-5 py-2.5"><Link to={`/ftth/projects/${project.id}/validation`} className="text-xs text-brand-blue hover:underline">Open Validation →</Link></div>
      </div>
    </div>
  )
}

// Toast for "Change opened design vN (Draft)".
export function DesignToast({ projectId }) {
  const [msg, setMsg] = useState(null)
  useEffect(() => subscribeDesignNotice(n => { if (n.projectId === projectId) setMsg(n) }), [projectId])
  useEffect(() => {
    if (!msg) return undefined
    const t = setTimeout(() => setMsg(null), 6000)
    return () => clearTimeout(t)
  }, [msg])
  if (!msg) return null
  return (
    <div className="fixed bottom-6 right-6 z-50 rounded-lg bg-gray-900 text-white text-sm px-4 py-3 shadow-lg flex items-center gap-3">
      {msg.text}
      <button type="button" className="text-gray-300 hover:text-white" onClick={() => setMsg(null)}>×</button>
    </div>
  )
}

function SnapshotTable({ title, rows, cols }) {
  if (!rows?.length) return null
  return (
    <div className="rounded-xl border border-surface-border bg-white overflow-hidden">
      <div className="px-4 py-2 text-xs font-semibold text-gray-500 uppercase bg-gray-50/60 border-b border-surface-border">{title} ({rows.length})</div>
      <table className="w-full text-xs">
        <thead><tr className="text-gray-500">{cols.map(c => <th key={c[0]} className="px-4 py-1.5 text-left font-medium">{c[0]}</th>)}</tr></thead>
        <tbody className="divide-y divide-surface-border">
          {rows.map(r => <tr key={r.key}><td className="px-4 py-1.5 font-medium text-gray-800">{r.label.replace(/^(FAT|Splitter|Cable|Duct) /, '')}</td>{cols.slice(1).map(c => <td key={c[0]} className="px-4 py-1.5 text-gray-600">{String(r.data[c[1]] ?? '—') || '—'}</td>)}</tr>)}
        </tbody>
      </table>
    </div>
  )
}

// Wraps the Network / FATs tabs: version banner + "View vN" read-only as-approved mode.
export function DesignGate({ project, children }) {
  const [viewApproved, setViewApproved] = useState(false)
  const st = getDesignStatus(project.id)
  if (!st.latest) return children
  const approved = st.approved ? getDesignVersions(project.id).find(v => v.no === st.approved.no) : null
  const snap = approved?.snapshot
  return (
    <div>
      <div className={`px-6 py-2 text-xs flex items-center gap-3 border-b ${st.unapproved ? 'bg-amber-50 border-amber-200 text-amber-800' : 'bg-gray-50 border-surface-border text-gray-600'}`}>
        <span>{viewApproved && approved ? `Viewing as-approved design v${approved.no} (read-only)` : `Viewing live design · v${st.latest.no} ${st.latest.status}${st.unapproved ? ' (unapproved changes)' : ''}`}</span>
        {approved && (st.unapproved || viewApproved) && (
          <button type="button" className="underline font-medium" onClick={() => setViewApproved(v => !v)}>{viewApproved ? 'Back to live design' : `View v${approved.no}`}</button>
        )}
      </div>
      {viewApproved && snap ? (
        <div className="p-6 space-y-4">
          <SnapshotTable title="FATs" rows={snap.fats} cols={[['FAT'], ['Ratio', 'ratio'], ['Ports', 'ports'], ['Fed by', 'fedBy'], ['Served floors', 'served']]} />
          <SnapshotTable title="Splitters" rows={snap.splitters} cols={[['Splitter'], ['Level', 'level'], ['Ratio', 'ratio'], ['Status', 'status'], ['Connections', 'outputs'], ['Parent', 'parent']]} />
          <SnapshotTable title="Cables" rows={snap.cables} cols={[['Cable'], ['Type', 'type'], ['Fibres', 'fibres'], ['Length m', 'lengthM'], ['Duct', 'duct'], ['Taps', 'taps']]} />
          <SnapshotTable title="Ducts" rows={snap.ducts} cols={[['Duct'], ['Use', 'use'], ['Capacity', 'capacity'], ['Legacy', 'legacy'], ['Cables', 'cables']]} />
        </div>
      ) : children}
    </div>
  )
}
