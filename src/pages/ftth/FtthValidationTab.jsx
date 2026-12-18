import { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import { CheckCircle2, AlertTriangle, XCircle, MinusCircle, ChevronDown, ChevronRight, RefreshCw, Download } from 'lucide-react'
import Button from '../../components/ui/Button'
import Badge from '../../components/ui/Badge'
import Modal from '../../components/ui/Modal'
import { FormField, Textarea } from '../../components/ui/FormInputs'
import { subscribeFtth, validateProject, overrideValidation } from '../../data/ftthStore'
import { getCurrentUser } from '../../data/sessionStore'
import { useMicroPermission } from '../../data/rolesStore'
import { exportWorkbook } from '../../utils/excelExport'

const STATUS = {
  pass: { Icon: CheckCircle2, cls: 'text-emerald-600', label: 'Pass' },
  warn: { Icon: AlertTriangle, cls: 'text-amber-500', label: 'Warn' },
  block: { Icon: XCircle, cls: 'text-red-600', label: 'Block' },
  na: { Icon: MinusCircle, cls: 'text-gray-400', label: 'N/A' },
}
const SEV_BADGE = { block: 'red', warn: 'yellow', info: 'gray' }

export default function FtthValidationTab({ project }) {
  const canOverride = useMicroPermission('FTTH', 'approve')
  const [, tick] = useState(0)
  useEffect(() => subscribeFtth(() => tick(n => n + 1)), [])
  const [open, setOpen] = useState({})
  const [ovr, setOvr] = useState({ open: false, issue: null, reason: '', error: '' })
  const res = validateProject(project.id)
  const { counts } = res

  function exportXlsx() {
    exportWorkbook(`validation-${project.code}.xlsx`, [
      { name: 'Rules', rows: res.rules.map(r => ({ Rule: r.id, Text: r.title, Action: r.action, Status: STATUS[r.status].label, Issues: r.issues.length, Passed: r.passCount, Note: r.na ?? '' })) },
      { name: 'Issues', rows: res.issues.map(i => ({ Rule: i.ruleId, Severity: i.severity, Type: i.objectType, Object: i.code, Message: i.message })) },
    ])
  }
  function submitOverride() {
    try {
      overrideValidation(project.id, ovr.issue.ruleId, ovr.issue.objectId, ovr.reason, getCurrentUser()?.name ?? 'System')
      setOvr({ open: false, issue: null, reason: '', error: '' })
    } catch (e) { setOvr(o => ({ ...o, error: e.message })) }
  }

  return (
    <div className="p-6 space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <div className="text-sm font-semibold text-gray-800">
          <span className={counts.block ? 'text-red-600' : ''}>{counts.block} blocking</span> · <span className={counts.warn ? 'text-amber-600' : ''}>{counts.warn} warnings</span> · <span className="text-emerald-700">{counts.passed} passed</span>
          {counts.na > 0 && <span className="text-gray-400"> · {counts.na} n/a</span>}
        </div>
        <div className="ml-auto flex gap-2">
          <Button size="sm" variant="secondary" icon={<RefreshCw size={13} />} onClick={() => tick(n => n + 1)}>Re-run checks</Button>
          <Button size="sm" variant="secondary" icon={<Download size={13} />} onClick={exportXlsx}>Export</Button>
        </div>
      </div>

      <div className="rounded-xl border border-surface-border bg-white divide-y divide-surface-border">
        {res.rules.map(r => {
          const st = STATUS[r.status]
          const isOpen = !!open[r.id]
          const expandable = r.issues.length > 0 || !!r.na
          return (
            <div key={r.id}>
              <button type="button" disabled={!expandable} onClick={() => setOpen(o => ({ ...o, [r.id]: !o[r.id] }))}
                className="w-full flex items-start gap-3 px-4 py-3 text-left hover:bg-gray-50 disabled:hover:bg-white">
                <st.Icon size={18} className={`${st.cls} mt-0.5 shrink-0`} />
                <div className="min-w-0 flex-1">
                  <p className="text-sm text-gray-800"><span className="font-semibold">{r.id}</span> · {r.title}</p>
                  <p className="text-xs text-gray-500 mt-0.5">
                    {r.na ? r.na : `${r.passCount} passed · ${r.failCount} failing`} · Action: {r.action}
                  </p>
                </div>
                <Badge variant={r.status === 'block' ? 'red' : r.status === 'warn' ? 'yellow' : r.status === 'pass' ? 'green' : 'gray'} size="sm">{r.issues.length ? `${r.issues.length} issue${r.issues.length > 1 ? 's' : ''}` : st.label}</Badge>
                {expandable && (isOpen ? <ChevronDown size={14} className="text-gray-400 mt-1" /> : <ChevronRight size={14} className="text-gray-400 mt-1" />)}
              </button>
              {isOpen && r.issues.length > 0 && (
                <div className="bg-gray-50/60 divide-y divide-surface-border border-t border-surface-border">
                  {r.issues.map((i, n) => (
                    <div key={`${i.objectId}-${n}`} className="flex items-start gap-3 px-12 py-2 text-sm">
                      <Badge variant={SEV_BADGE[i.severity]} size="sm">{i.severity === 'info' ? 'Overridden' : i.severity}</Badge>
                      <span className="text-xs text-gray-500 w-20 shrink-0 pt-0.5">{i.objectType}</span>
                      <div className="min-w-0 flex-1">
                        <Link to={i.link} className="font-medium text-brand-blue hover:underline">{i.code}</Link>
                        <span className="text-gray-600"> — {i.message}</span>
                      </div>
                      {i.overridable && canOverride && <Button size="xs" variant="secondary" onClick={() => setOvr({ open: true, issue: i, reason: '', error: '' })}>Override</Button>}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )
        })}
      </div>

      <Modal isOpen={ovr.open} onClose={() => setOvr(o => ({ ...o, open: false }))} title="Override V3" size="sm"
        footer={<><Button variant="secondary" size="sm" onClick={() => setOvr(o => ({ ...o, open: false }))}>Cancel</Button><Button size="sm" variant="primary" onClick={submitOverride}>Override</Button></>}>
        <div className="space-y-3">
          <p className="text-sm text-gray-600">{ovr.issue?.code} — {ovr.issue?.message}</p>
          <FormField label="Reason" required>
            <Textarea rows={3} value={ovr.reason} onChange={e => setOvr(o => ({ ...o, reason: e.target.value }))} placeholder="Why is this loss acceptable?" />
          </FormField>
          {ovr.error && <p className="text-sm text-red-600">{ovr.error}</p>}
        </div>
      </Modal>
    </div>
  )
}
