import { useState, useEffect, useMemo, Fragment } from 'react'
import { ChevronDown, ChevronRight, History, Download } from 'lucide-react'
import Badge from '../ui/Badge'
import Button from '../ui/Button'
import Modal from '../ui/Modal'
import { Select } from '../ui/FormInputs'
import { getAuditLogs, subscribeAuditLogs, AUDIT_OBJECT_TYPES, AUDIT_SOURCES } from '../../data/auditLogStore'
import { exportWorkbook } from '../../utils/excelExport'

export const SOURCE_BADGE = { Screen: 'blue', Import: 'purple', API: 'orange', System: 'gray' }

export function useAuditRows() {
  const [rows, setRows] = useState(getAuditLogs)
  useEffect(() => subscribeAuditLogs(setRows), [])
  return rows
}

// Field | Old | New table for one audit row's `changes`.
export function ChangesTable({ changes }) {
  if (!changes?.length) return <p className="text-xs text-gray-400 px-4 py-2">No field-level changes recorded.</p>
  return (
    <table className="w-full text-xs">
      <thead><tr className="text-left text-gray-500"><th className="px-4 py-1.5 font-semibold">Field</th><th className="px-4 py-1.5 font-semibold">Old</th><th className="px-4 py-1.5 font-semibold">New</th></tr></thead>
      <tbody className="divide-y divide-surface-border">
        {changes.map((c, i) => (
          <tr key={i}><td className="px-4 py-1.5 font-mono text-gray-700">{c.field}</td><td className="px-4 py-1.5 text-red-600 break-all">{c.old}</td><td className="px-4 py-1.5 text-emerald-700 break-all">{c.new}</td></tr>
        ))}
      </tbody>
    </table>
  )
}

export const summarizeChanges = changes => !changes?.length ? '—' : changes.slice(0, 2).map(c => `${c.field}: ${c.old} → ${c.new}`).join('; ') + (changes.length > 2 ? ` (+${changes.length - 2} more)` : '')

export function exportAuditRows(filename, rows) {
  exportWorkbook(filename, [{
    name: 'Audit',
    rows: rows.flatMap(r => (r.changes?.length ? r.changes : [{ field: '', old: '', new: '' }]).map(c => ({
      'Log ID': r.id, When: r.timestamp, User: r.user, Action: r.action, 'Object type': r.objectType ?? '', Object: r.objectCode ?? '',
      Field: c.field, Old: c.old, New: c.new, Source: r.source ?? '', Details: r.details,
    }))),
  }])
}

// Expandable table of audit rows (who / when / object / changes / source).
export function AuditRowsTable({ rows, empty = 'No audit rows.' }) {
  const [open, setOpen] = useState(null)
  if (!rows.length) return <p className="text-sm text-gray-400 px-4 py-3">{empty}</p>
  return (
    <table className="w-full text-sm">
      <thead className="bg-gray-50/60 text-xs text-gray-500 uppercase tracking-wide">
        <tr><th className="w-6" /><th className="px-3 py-2 text-left">When</th><th className="px-3 py-2 text-left">Who</th><th className="px-3 py-2 text-left">Object</th><th className="px-3 py-2 text-left">Changes</th><th className="px-3 py-2 text-left">Source</th></tr>
      </thead>
      <tbody className="divide-y divide-surface-border">
        {rows.map(r => (
          <Fragment key={r.id}>
            <tr className="hover:bg-gray-50/50 cursor-pointer" onClick={() => setOpen(open === r.id ? null : r.id)}>
              <td className="pl-2 text-gray-400">{r.changes?.length ? (open === r.id ? <ChevronDown size={13} /> : <ChevronRight size={13} />) : null}</td>
              <td className="px-3 py-2 font-mono text-xs text-gray-500 whitespace-nowrap">{r.timestamp}</td>
              <td className="px-3 py-2 text-xs text-gray-600">{r.user}</td>
              <td className="px-3 py-2 text-xs"><span className="text-gray-500">{r.objectType ?? r.module}</span> <span className="font-medium text-gray-800">{r.objectCode ?? ''}</span></td>
              <td className="px-3 py-2 text-xs text-gray-600 max-w-[320px] truncate" title={r.details}>{r.changes?.length ? summarizeChanges(r.changes) : r.details}</td>
              <td className="px-3 py-2">{r.source ? <Badge variant={SOURCE_BADGE[r.source] ?? 'gray'} size="sm">{r.source}</Badge> : <span className="text-xs text-gray-300">—</span>}</td>
            </tr>
            {open === r.id && <tr><td /><td colSpan={5} className="bg-gray-50/40 border-l-2 border-brand-blue/30"><ChangesTable changes={r.changes} /></td></tr>}
          </Fragment>
        ))}
      </tbody>
    </table>
  )
}

// Project "Audit" section: every FTTH row of this project, filter + export.
export function ProjectAuditSection({ project }) {
  const all = useAuditRows()
  const [type, setType] = useState('')
  const [source, setSource] = useState('')
  const rows = useMemo(() => all.filter(r => r.module === 'FTTH' && r.projectId === project.id && (!type || r.objectType === type) && (!source || r.source === source)), [all, project.id, type, source])
  return (
    <section>
      <div className="flex items-center gap-2 mb-2 flex-wrap">
        <h3 className="text-xs font-semibold text-gray-500 uppercase tracking-wide mr-auto">Audit ({rows.length})</h3>
        <div className="w-36"><Select value={type} onChange={e => setType(e.target.value)}><option value="">All object types</option>{AUDIT_OBJECT_TYPES.map(t => <option key={t} value={t}>{t}</option>)}</Select></div>
        <div className="w-32"><Select value={source} onChange={e => setSource(e.target.value)}><option value="">All sources</option>{AUDIT_SOURCES.map(t => <option key={t} value={t}>{t}</option>)}</Select></div>
        <Button size="xs" variant="secondary" icon={<Download size={12} />} onClick={() => exportAuditRows(`${project.code}-audit.xlsx`, rows)}>Export</Button>
      </div>
      <div className="rounded-xl border border-surface-border bg-white overflow-x-auto max-h-[28rem] overflow-y-auto"><AuditRowsTable rows={rows} empty="No audit rows for this project yet." /></div>
    </section>
  )
}

// "History" link + modal listing only one object's audit rows.
export function AuditHistoryLink({ objectType, objectId, label, className = '' }) {
  const [open, setOpen] = useState(false)
  const all = useAuditRows()
  const rows = useMemo(() => (open ? all.filter(r => r.objectType === objectType && r.objectId === objectId) : []), [all, open, objectType, objectId])
  return (
    <>
      <button type="button" onClick={e => { e.stopPropagation(); setOpen(true) }} className={`inline-flex items-center gap-1 text-xs text-brand-blue hover:underline ${className}`}>
        <History size={12} /> History
      </button>
      <Modal isOpen={open} onClose={() => setOpen(false)} title={`History — ${objectType}${label ? ` ${label}` : ''}`} size="xl"
        footer={<Button variant="secondary" size="sm" onClick={() => setOpen(false)}>Close</Button>}>
        <div className="-m-1 overflow-x-auto"><AuditRowsTable rows={rows} empty="No audit rows for this object." /></div>
      </Modal>
    </>
  )
}
