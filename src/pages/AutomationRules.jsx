import { useState, useEffect, useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Plus, Edit2, Trash2, Play, CheckCircle2, X, Copy,
  Mail, Ticket, CheckSquare, Clock, PenLine, UserCheck, BellRing,
  History, Download, Eye, ChevronRight,
} from 'lucide-react'
import Button from '../components/ui/Button'
import Modal from '../components/ui/Modal'
import {
  getAutomationRules, subscribeAutomationRules,
  updateAutomationRule, deleteAutomationRule, duplicateAutomationRule,
} from '../data/automationRulesStore'
import {
  getAutomationRuns, subscribeAutomationRuns, addAutomationRun,
} from '../data/automationRunsStore'
import { getAllCustomers, getKycValidity } from '../data/customersData'
import { getInvoices } from '../data/invoicesStore'
import { dispatchNotification } from '../utils/notificationDispatch'
import { getTickets, saveTicket, nextTicketNumber, computeSlaDeadline } from '../data/ticketsStore'
import { logAudit } from '../data/auditLogStore'
import { MODULE_COLORS, DATE_FIELDS_BY_MODULE, allDateFields, allEventKeys } from '../data/automationFields'

// ── Helpers ──────────────────────────────────────────────────────────────────

function fmtDate(iso) {
  if (!iso) return '—'
  return new Date(iso).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
}

function relativeTime(iso) {
  if (!iso) return '—'
  const diff = Date.now() - new Date(iso).getTime()
  const mins = Math.floor(diff / 60000)
  if (mins < 1) return 'just now'
  if (mins < 60) return `${mins}m ago`
  const hrs = Math.floor(mins / 60)
  if (hrs < 24) return `${hrs}h ago`
  const days = Math.floor(hrs / 24)
  return `${days}d ago`
}

function triggerLabel(rule) {
  const { trigger } = rule
  if (!trigger) return '—'
  if (trigger.type === 'event') {
    const ev = allEventKeys().find(e => e.key === trigger.eventKey)
    return `When ${ev?.label ?? trigger.eventKey ?? '—'}`
  }
  if (trigger.type === 'date') {
    const df = allDateFields().find(d => d.key === trigger.dateField)
    return `${trigger.offsetDays}d ${trigger.direction === 'before' ? 'before' : 'after'} ${df?.label ?? trigger.dateField ?? '—'}`
  }
  if (trigger.type === 'schedule') {
    const s = trigger.schedule ?? {}
    return s.frequency === 'weekly'
      ? `Every ${s.weekday ?? 'week'} at ${s.time ?? ''}`
      : `Daily at ${s.time ?? ''}`
  }
  return '—'
}

const ACTION_ICON = {
  sendMessage:  <Mail size={12} />,
  createTicket: <Ticket size={12} />,
  createTask:   <CheckSquare size={12} />,
  wait:         <Clock size={12} />,
  updateField:  <PenLine size={12} />,
  assignTo:     <UserCheck size={12} />,
  notifyStaff:  <BellRing size={12} />,
}

function ActionBadges({ actions = [] }) {
  const counts = {}
  actions.forEach(a => { counts[a.type] = (counts[a.type] ?? 0) + 1 })
  return (
    <div className="flex items-center gap-1.5 flex-wrap">
      {Object.entries(counts).map(([type, n]) => (
        <span key={type} className="inline-flex items-center gap-0.5 text-[11px] font-medium text-gray-600 bg-gray-100 px-1.5 py-0.5 rounded">
          {ACTION_ICON[type]} {n}
        </span>
      ))}
      {actions.length === 0 && <span className="text-xs text-gray-300">None</span>}
    </div>
  )
}

function ResultBadge({ run }) {
  if (!run) return null
  if (run.errors > 0) {
    return <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-red-100 text-red-700">{run.errors} failed</span>
  }
  if (run.skipped > 0) {
    return <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-yellow-100 text-yellow-700">{run.skipped} skipped</span>
  }
  return <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-700"><CheckCircle2 size={10} /> All done</span>
}

function ItemResultBadge({ result }) {
  if (result === 'done')    return <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-700">Done</span>
  if (result === 'skipped') return <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-yellow-100 text-yellow-700">Skipped</span>
  if (result === 'failed')  return <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-red-100 text-red-700">Failed</span>
  return null
}

// ── Run logic ─────────────────────────────────────────────────────────────────

function evaluateConditionRule(customer, cr) {
  let val = customer[cr.field]
  if (cr.field === 'kycState') val = getKycValidity(customer).state
  const v = String(val ?? '').toLowerCase()
  const rv = String(cr.value ?? '').toLowerCase()
  switch (cr.operator) {
    case 'is':         return v === rv
    case 'is_not':     return v !== rv
    case 'contains':   return v.includes(rv)
    case 'eq':         return Number(val) === Number(cr.value)
    case 'neq':        return Number(val) !== Number(cr.value)
    case 'gt':         return Number(val) > Number(cr.value)
    case 'lt':         return Number(val) < Number(cr.value)
    case 'is_any_of':  return (cr.value ?? []).map(x => String(x).toLowerCase()).includes(v)
    case 'is_none_of': return !(cr.value ?? []).map(x => String(x).toLowerCase()).includes(v)
    default:           return true
  }
}

function evaluateConditions(customer, conditions) {
  if (!conditions?.rules?.length) return true
  const results = conditions.rules.map(cr => evaluateConditionRule(customer, cr))
  return conditions.match === 'any' ? results.some(Boolean) : results.every(Boolean)
}

function getMatchingCustomers(rule) {
  if (!rule.trigger || rule.trigger.type !== 'date') return []
  const { dateField, offsetDays, direction } = rule.trigger
  const today = new Date()

  // Invoice-module rules: match against unpaid invoices' due dates
  if (rule.module === 'Invoice') {
    const targetDate = direction === 'after'
      ? new Date(today.getTime() - offsetDays * 86400000).toISOString().slice(0, 10)
      : new Date(today.getTime() + offsetDays * 86400000).toISOString().slice(0, 10)
    const matchedInvoices = getInvoices().filter(inv => {
      if (inv.status === 'paid') return false
      return (inv.dueDate ?? '') === targetDate
    })
    const customerIds = [...new Set(matchedInvoices.map(inv => inv.customerId))]
    const allCustomers = getAllCustomers()
    return customerIds.map(id => allCustomers.find(c => c.id === id)).filter(Boolean)
      .filter(c => evaluateConditions(c, rule.conditions))
  }

  // Customer-module rules
  return getAllCustomers().filter(c => {
    if (!evaluateConditions(c, rule.conditions)) return false

    if (dateField === 'kyc.validTill') {
      const kyc = getKycValidity(c)
      if (kyc.state === 'not_verified') return false
      if (direction === 'before') {
        return kyc.daysLeft !== null && kyc.daysLeft >= 0 && kyc.daysLeft <= offsetDays
      }
      return kyc.daysLeft !== null && kyc.daysLeft < 0 && Math.abs(kyc.daysLeft) <= offsetDays
    }

    const fieldVal = c[dateField]
    if (!fieldVal) return false
    const ms = offsetDays * 86400000
    if (direction === 'before') {
      return fieldVal === new Date(today.getTime() + ms).toISOString().slice(0, 10)
    }
    return fieldVal === new Date(today.getTime() - ms).toISOString().slice(0, 10)
  })
}

function deriveEventKey(rule) {
  if (rule._legacyEventKey) return rule._legacyEventKey
  if (rule.trigger?.type === 'event') return rule.trigger.eventKey
  return null
}

function sevenDaysAgo() {
  return new Date(Date.now() - 7 * 86400000).toISOString().slice(0, 10)
}

function exportRunCSV(run) {
  const header = ['Record Type', 'Record ID', 'Record Label', 'Action', 'Result', 'Detail']
  const rows = run.items.map(i => [i.recordType, i.recordId, i.recordLabel, i.action, i.result, i.detail])
  const csv = [header, ...rows]
    .map(r => r.map(v => `"${String(v ?? '').replace(/"/g, '""')}"`).join(','))
    .join('\n')
  const blob = new Blob([csv], { type: 'text/csv' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `${run.runId}-${run.ruleId}.csv`
  a.click()
  URL.revokeObjectURL(url)
}

// ── Run Detail Drawer ─────────────────────────────────────────────────────────

function RunDetailDrawer({ run, onClose }) {
  if (!run) return null
  return (
    <div className="fixed inset-0 z-50 flex justify-end" onClick={onClose}>
      <div className="fixed inset-0 bg-black/30" />
      <div
        className="relative w-full max-w-2xl bg-white shadow-2xl flex flex-col h-full overflow-hidden"
        onClick={e => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between px-5 py-4 border-b border-gray-200 shrink-0">
          <div>
            <div className="flex items-center gap-2">
              <span className="font-mono text-xs font-semibold text-gray-500">{run.runId}</span>
              <span className={`px-2 py-0.5 rounded text-[10px] font-semibold uppercase ${
                run.triggeredBy === 'manual' ? 'bg-purple-100 text-purple-700' : 'bg-blue-100 text-blue-700'
              }`}>{run.triggeredBy}</span>
            </div>
            <h3 className="text-sm font-bold text-gray-900 mt-1">{run.ruleName}</h3>
            <p className="text-xs text-gray-500 mt-0.5">{new Date(run.startedAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', hour12: false }).replace(',', '')}</p>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg text-gray-400 hover:text-gray-600 hover:bg-gray-100 transition-colors">
            <X size={16} />
          </button>
        </div>

        {/* Summary row */}
        <div className="grid grid-cols-4 gap-3 px-5 py-3 bg-gray-50 border-b border-gray-200 shrink-0">
          {[
            { label: 'Matched',  value: run.matched,      color: 'text-gray-700' },
            { label: 'Done',     value: run.actionsDone,  color: 'text-emerald-700' },
            { label: 'Skipped',  value: run.skipped,      color: 'text-yellow-700' },
            { label: 'Failed',   value: run.errors,       color: 'text-red-600' },
          ].map(s => (
            <div key={s.label} className="text-center">
              <p className={`text-xl font-bold ${s.color}`}>{s.value}</p>
              <p className="text-xs text-gray-500 mt-0.5">{s.label}</p>
            </div>
          ))}
        </div>

        {/* Items table */}
        <div className="flex-1 overflow-y-auto">
          <table className="w-full text-xs">
            <thead className="bg-gray-50 border-b border-gray-100 sticky top-0">
              <tr>
                <th className="px-4 py-2.5 text-left font-semibold text-gray-500">Record</th>
                <th className="px-4 py-2.5 text-left font-semibold text-gray-500">Action</th>
                <th className="px-4 py-2.5 text-left font-semibold text-gray-500">Result</th>
                <th className="px-4 py-2.5 text-left font-semibold text-gray-500">Detail</th>
              </tr>
            </thead>
            <tbody>
              {run.items.map((item, i) => (
                <tr key={i} className="border-b border-gray-100 hover:bg-gray-50">
                  <td className="px-4 py-2.5">
                    <div className="font-medium text-gray-800">{item.recordLabel}</div>
                    <div className="font-mono text-gray-400">{item.recordId}</div>
                  </td>
                  <td className="px-4 py-2.5 text-gray-600">{item.action}</td>
                  <td className="px-4 py-2.5"><ItemResultBadge result={item.result} /></td>
                  <td className="px-4 py-2.5 text-gray-500">{item.detail}</td>
                </tr>
              ))}
              {run.items.length === 0 && (
                <tr><td colSpan={4} className="px-4 py-6 text-center text-gray-400">No items recorded.</td></tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-gray-200 shrink-0 flex justify-end">
          <Button variant="secondary" size="sm" icon={<Download size={13} />} onClick={() => exportRunCSV(run)}>
            Export CSV
          </Button>
        </div>
      </div>
    </div>
  )
}

// ── Page ──────────────────────────────────────────────────────────────────────

export default function AutomationRules() {
  const navigate = useNavigate()
  const [rules, setRules]             = useState(getAutomationRules)
  const [runs, setRuns]               = useState(getAutomationRuns)
  const [activeTab, setActiveTab]     = useState('rules')
  const [deleteConfirm, setDeleteConfirm] = useState(null)
  const [runPreview, setRunPreview]   = useState(null)
  const [runResult, setRunResult]     = useState(null)
  const [runDrawer, setRunDrawer]     = useState(null)
  const [histFilter, setHistFilter]   = useState({ ruleId: '', dateFrom: '', dateTo: '', result: '' })

  useEffect(() => subscribeAutomationRules(setRules), [])
  useEffect(() => subscribeAutomationRuns(setRuns), [])

  // ── KPI ──────────────────────────────────────────────────────────────────
  const cutoff = sevenDaysAgo()
  const activeCount = rules.filter(r => r.active).length
  const runsLast7d = runs.filter(r => r.startedAt.slice(0, 10) >= cutoff)
  const msgSent7d = runsLast7d.flatMap(r => r.items)
    .filter(i => i.action?.startsWith('sendMessage') && i.result === 'done').length
  const tickets7d = runsLast7d.flatMap(r => r.items)
    .filter(i => i.action === 'createTicket' && i.result === 'done').length

  // ── Last run per rule ────────────────────────────────────────────────────
  const lastRunByRule = useMemo(() => {
    const map = {}
    runs.forEach(r => {
      if (!map[r.ruleId] || r.startedAt > map[r.ruleId].startedAt) map[r.ruleId] = r
    })
    return map
  }, [runs])

  // ── Run History filtered ─────────────────────────────────────────────────
  const filteredRuns = useMemo(() => {
    return runs.filter(r => {
      if (histFilter.ruleId && r.ruleId !== histFilter.ruleId) return false
      if (histFilter.dateFrom && r.startedAt.slice(0, 10) < histFilter.dateFrom) return false
      if (histFilter.dateTo   && r.startedAt.slice(0, 10) > histFilter.dateTo)   return false
      if (histFilter.result === 'has_failures' && r.errors === 0 && r.skipped === 0) return false
      if (histFilter.result === 'all_done'     && (r.errors > 0 || r.skipped > 0))   return false
      return true
    }).sort((a, b) => b.startedAt.localeCompare(a.startedAt))
  }, [runs, histFilter])

  // ── Handlers ─────────────────────────────────────────────────────────────

  function handleDelete(id) {
    deleteAutomationRule(id)
    setDeleteConfirm(null)
  }

  function handleRunPreview() {
    const preview = []
    const existingTickets = getTickets()
    rules.filter(r => r.active).forEach(rule => {
      if (!rule.trigger || rule.trigger.type !== 'date') return
      const customers = getMatchingCustomers(rule)
      const sendActions = (rule.actions ?? []).filter(a => a.type === 'sendMessage')
      const ticketAction = (rule.actions ?? []).find(a => a.type === 'createTicket')

      customers.forEach(customer => {
        let ticketInfo = false
        if (ticketAction) {
          const existing = existingTickets.find(t =>
            t.customerId === customer.id && t.source === 'automation' &&
            t.autoReason === 'eKYC Expiry' && !['Resolved', 'Closed', 'Cancelled'].includes(t.status)
          )
          ticketInfo = existing ? { skip: true, openTicketId: existing.id } : true
        }
        if (sendActions.length > 0) {
          sendActions.forEach(a => preview.push({ rule: rule.name, customer: customer.name, customerId: customer.id, channel: a.channel, ticket: ticketInfo }))
        } else if (ticketAction) {
          preview.push({ rule: rule.name, customer: customer.name, customerId: customer.id, channel: null, ticket: ticketInfo })
        }
      })
    })
    setRunPreview(preview)
    setRunResult(null)
  }

  function handleConfirmSend() {
    let totalSent = 0, ticketsCreated = 0, ticketsSkipped = 0
    const affectedCustomers = new Map()
    const existingTickets = getTickets()
    const now = new Date().toISOString()

    rules.filter(r => r.active).forEach(rule => {
      if (!rule.trigger || rule.trigger.type !== 'date') return
      const customers = getMatchingCustomers(rule)
      if (customers.length === 0) return

      const sendActions = (rule.actions ?? []).filter(a => a.type === 'sendMessage')
      const ticketAction = (rule.actions ?? []).find(a => a.type === 'createTicket')
      const waitActions  = (rule.actions ?? []).filter(a => a.type === 'wait')
      const eventKey     = deriveEventKey(rule)
      const runItems     = []

      customers.forEach(customer => {
        affectedCustomers.set(customer.id, customer)
        const isDnd = customer.dnd?.enabled === true

        // Send message actions
        if (sendActions.length > 0) {
          if (!isDnd && eventKey) {
            dispatchNotification(eventKey, customer, {}, 'Automation')
            logAudit({
              module: 'Customers', action: 'Edit',
              details: `Automation: '${rule.name}' sent ${sendActions.map(a => a.channel).join(', ')}`,
              customerId: customer.id,
            })
          }
          sendActions.forEach(a => {
            const skipped = isDnd
            runItems.push({
              recordType: 'Customer', recordId: customer.id, recordLabel: customer.name,
              action: `sendMessage (${a.channel})`,
              result: skipped ? 'skipped' : 'done',
              detail: skipped ? 'Skipped – DND (promotional)' : `${a.channel} sent`,
            })
            if (!skipped) totalSent++
          })
        }

        // Ticket action
        if (ticketAction) {
          const alreadyOpen = existingTickets.some(t =>
            t.customerId === customer.id && t.source === 'automation' &&
            t.autoReason === 'eKYC Expiry' && !['Resolved', 'Closed', 'Cancelled'].includes(t.status)
          )
          if (alreadyOpen) {
            const existing = existingTickets.find(t =>
              t.customerId === customer.id && t.source === 'automation' &&
              t.autoReason === 'eKYC Expiry' && !['Resolved', 'Closed', 'Cancelled'].includes(t.status)
            )
            ticketsSkipped++
            runItems.push({
              recordType: 'Customer', recordId: customer.id, recordLabel: customer.name,
              action: 'createTicket', result: 'skipped',
              detail: `Skipped – open ticket ${existing?.id ?? '—'}`,
            })
          } else {
            const tid = nextTicketNumber()
            const cat = ticketAction.category ?? 'Account'
            const subcat = ticketAction.subcategory ?? 'KYC Renewal'
            const priority = ticketAction.priority ?? 'P2'
            const slaDeadline = computeSlaDeadline(now, priority, null)
            const kycValidity = getKycValidity(customer)
            const validTillFmt = fmtDate(kycValidity.validTill)
            const verifiedOnFmt = fmtDate(kycValidity.verifiedOn)
            const customerType = customer.id.startsWith('ENT') ? 'Corporate' : 'Residential'
            saveTicket({
              id: tid, customerId: customer.id, customerName: customer.name,
              phone: customer.phone ?? null, branch: customer.branch ?? null, customerType,
              area: customer.area ?? null, accountNumber: customer.id,
              subject: `KYC renewal due – valid till ${validTillFmt}`,
              category: cat, subcategory: subcat, priority, status: 'New',
              assignedAgent: ticketAction.assigneeId || null, assignedTechnician: null,
              createdAt: now, updatedAt: now, slaDeadline,
              source: 'automation', autoReason: 'eKYC Expiry',
              description: `KYC verified on ${verifiedOnFmt} is valid till ${validTillFmt}. Collect fresh KYC documents from the customer. (Auto-created by rule: ${rule.name})`,
              activityLog: [{ time: now, actor: 'System', action: 'Auto-created by automation rule' }],
              communicationLog: [], internalNotesLog: [], attachments: [], resolution: null, duplicateOf: null, reopened: false,
            })
            ticketsCreated++
            runItems.push({
              recordType: 'Customer', recordId: customer.id, recordLabel: customer.name,
              action: 'createTicket', result: 'done',
              detail: `Ticket ${tid} created`,
            })
            logAudit({
              module: 'Customers', action: 'Edit',
              details: `Automation: '${rule.name}' – ticket ${tid} created (KYC valid till ${validTillFmt})`,
              customerId: customer.id,
            })
          }
        }

        // Wait actions
        waitActions.forEach(a => {
          const scheduledDate = new Date(Date.now() + a.days * 86400000).toISOString().slice(0, 10)
          const nextActDesc = sendActions.map(sa => sa.channel).join(', ') || 'follow-up'
          runItems.push({
            recordType: 'Customer', recordId: customer.id, recordLabel: customer.name,
            action: `wait (${a.days}d)`, result: 'done',
            detail: `Scheduled: ${nextActDesc} on ${scheduledDate}`,
          })
        })
      })

      const actionsDone  = runItems.filter(i => i.result === 'done').length
      const skippedCount = runItems.filter(i => i.result === 'skipped').length
      const errorsCount  = runItems.filter(i => i.result === 'failed').length

      const newRun = addAutomationRun({
        ruleId: rule.id, ruleName: rule.name,
        startedAt: now, triggeredBy: 'manual',
        matched: customers.length,
        actionsDone, skipped: skippedCount, errors: errorsCount,
        items: runItems,
      })
      updateAutomationRule(rule.id, { stats: { lastRunAt: now, lastRunCount: customers.length } })
    })

    setRunResult({ sent: totalSent, customers: affectedCustomers.size, ticketsCreated, ticketsSkipped })
    setRunPreview(null)
  }

  // ── Rules Table ───────────────────────────────────────────────────────────

  const RulesTab = () => (
    <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-gray-100 bg-gray-50">
            <th className="px-4 py-3 text-left font-semibold text-gray-600 w-72">Rule Name</th>
            <th className="px-4 py-3 text-left font-semibold text-gray-600">Trigger</th>
            <th className="px-4 py-3 text-left font-semibold text-gray-600 whitespace-nowrap">Conditions</th>
            <th className="px-4 py-3 text-left font-semibold text-gray-600">Actions</th>
            <th className="px-4 py-3 text-left font-semibold text-gray-600 whitespace-nowrap">Last Run</th>
            <th className="px-4 py-3 text-left font-semibold text-gray-600">Active</th>
            <th className="px-4 py-3 text-right font-semibold text-gray-600">Actions</th>
          </tr>
        </thead>
        <tbody>
          {rules.map(rule => {
            const condCount = rule.conditions?.rules?.length ?? 0
            const lastRun   = lastRunByRule[rule.id] ?? null
            return (
              <tr
                key={rule.id}
                className="border-b border-gray-100 hover:bg-gray-50 cursor-pointer"
                onClick={() => navigate(`/automation-rules/${rule.id}`)}
              >
                <td className="px-4 py-3">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-medium text-gray-900">{rule.name}</span>
                    <span className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold ${MODULE_COLORS[rule.module] ?? 'bg-gray-100 text-gray-600'}`}>
                      {rule.module}
                    </span>
                    {!rule.active && (
                      <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold bg-gray-100 text-gray-500">
                        Draft
                      </span>
                    )}
                  </div>
                </td>
                <td className="px-4 py-3 text-xs text-gray-600 max-w-[180px]">{triggerLabel(rule)}</td>
                <td className="px-4 py-3 text-xs text-gray-500 whitespace-nowrap">
                  {condCount === 0 ? <span className="text-gray-300">All records</span> : `${condCount} condition${condCount !== 1 ? 's' : ''}`}
                </td>
                <td className="px-4 py-3"><ActionBadges actions={rule.actions ?? []} /></td>
                <td className="px-4 py-3 text-xs text-gray-500">
                  {lastRun
                    ? (
                      <button
                        onClick={e => { e.stopPropagation(); setRunDrawer(lastRun) }}
                        className="text-left hover:text-brand-blue transition-colors group"
                      >
                        <div className="font-medium group-hover:underline">{relativeTime(lastRun.startedAt)}</div>
                        <div className="text-gray-400 mt-0.5">{lastRun.actionsDone} action{lastRun.actionsDone !== 1 ? 's' : ''}</div>
                      </button>
                    )
                    : <span className="text-gray-300">—</span>}
                </td>
                <td className="px-4 py-3" onClick={e => e.stopPropagation()}>
                  <button
                    onClick={() => updateAutomationRule(rule.id, { active: !rule.active })}
                    className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${rule.active ? 'bg-brand-blue' : 'bg-gray-200'}`}
                  >
                    <span className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${rule.active ? 'translate-x-4' : 'translate-x-0'}`} />
                  </button>
                </td>
                <td className="px-4 py-3" onClick={e => e.stopPropagation()}>
                  <div className="flex justify-end gap-1">
                    <button onClick={() => navigate(`/automation-rules/${rule.id}`)} className="p-1.5 rounded-lg text-gray-400 hover:text-brand-blue hover:bg-blue-50 transition-colors" title="Edit"><Edit2 size={14} /></button>
                    <button onClick={() => duplicateAutomationRule(rule.id)} className="p-1.5 rounded-lg text-gray-400 hover:text-purple-600 hover:bg-purple-50 transition-colors" title="Duplicate"><Copy size={14} /></button>
                    <button onClick={() => setDeleteConfirm(rule.id)} className="p-1.5 rounded-lg text-gray-400 hover:text-red-500 hover:bg-red-50 transition-colors" title="Delete"><Trash2 size={14} /></button>
                  </div>
                </td>
              </tr>
            )
          })}
          {rules.length === 0 && (
            <tr><td colSpan={7} className="px-4 py-8 text-center text-gray-400 text-sm">No automation rules configured.</td></tr>
          )}
        </tbody>
      </table>
    </div>
  )

  // ── Run History Tab ───────────────────────────────────────────────────────

  const HistoryTab = () => (
    <div className="space-y-4">
      {/* Filters */}
      <div className="flex flex-wrap items-end gap-3 bg-white rounded-xl border border-gray-200 px-4 py-3">
        <div>
          <label className="block text-xs font-semibold text-gray-500 mb-1">Rule</label>
          <select
            value={histFilter.ruleId}
            onChange={e => setHistFilter(f => ({ ...f, ruleId: e.target.value }))}
            className="border border-gray-200 rounded-lg px-2.5 py-1.5 text-sm text-gray-700 focus:outline-none focus:ring-2 focus:ring-brand-blue/30 min-w-[200px]"
          >
            <option value="">All Rules</option>
            {[...new Map(runs.map(r => [r.ruleId, r.ruleName])).entries()].map(([id, name]) => (
              <option key={id} value={id}>{name}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-xs font-semibold text-gray-500 mb-1">From</label>
          <input type="date" value={histFilter.dateFrom} onChange={e => setHistFilter(f => ({ ...f, dateFrom: e.target.value }))}
            className="border border-gray-200 rounded-lg px-2.5 py-1.5 text-sm text-gray-700 focus:outline-none focus:ring-2 focus:ring-brand-blue/30" />
        </div>
        <div>
          <label className="block text-xs font-semibold text-gray-500 mb-1">To</label>
          <input type="date" value={histFilter.dateTo} onChange={e => setHistFilter(f => ({ ...f, dateTo: e.target.value }))}
            className="border border-gray-200 rounded-lg px-2.5 py-1.5 text-sm text-gray-700 focus:outline-none focus:ring-2 focus:ring-brand-blue/30" />
        </div>
        <div>
          <label className="block text-xs font-semibold text-gray-500 mb-1">Result</label>
          <select
            value={histFilter.result}
            onChange={e => setHistFilter(f => ({ ...f, result: e.target.value }))}
            className="border border-gray-200 rounded-lg px-2.5 py-1.5 text-sm text-gray-700 focus:outline-none focus:ring-2 focus:ring-brand-blue/30"
          >
            <option value="">All</option>
            <option value="all_done">All done</option>
            <option value="has_failures">Has failures / skips</option>
          </select>
        </div>
        {(histFilter.ruleId || histFilter.dateFrom || histFilter.dateTo || histFilter.result) && (
          <button onClick={() => setHistFilter({ ruleId: '', dateFrom: '', dateTo: '', result: '' })} className="text-xs text-gray-500 hover:text-gray-700 underline pb-1">
            Clear filters
          </button>
        )}
      </div>

      {/* Table */}
      <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-gray-100 bg-gray-50">
              <th className="px-4 py-3 text-left font-semibold text-gray-600 whitespace-nowrap">Run Time</th>
              <th className="px-4 py-3 text-left font-semibold text-gray-600">Rule</th>
              <th className="px-4 py-3 text-left font-semibold text-gray-600 whitespace-nowrap">Triggered By</th>
              <th className="px-4 py-3 text-right font-semibold text-gray-600">Matched</th>
              <th className="px-4 py-3 text-right font-semibold text-gray-600">Done</th>
              <th className="px-4 py-3 text-right font-semibold text-gray-600">Skipped</th>
              <th className="px-4 py-3 text-right font-semibold text-gray-600">Failed</th>
              <th className="px-4 py-3 text-left font-semibold text-gray-600">Status</th>
              <th className="px-4 py-3 text-right font-semibold text-gray-600">View</th>
            </tr>
          </thead>
          <tbody>
            {filteredRuns.map(run => (
              <tr key={run.runId} className="border-b border-gray-100 hover:bg-gray-50">
                <td className="px-4 py-3 text-xs text-gray-500 whitespace-nowrap">
                  <div className="font-medium text-gray-700">{relativeTime(run.startedAt)}</div>
                  <div className="font-mono text-gray-400">{new Date(run.startedAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', hour12: false }).replace(',', '')}</div>
                </td>
                <td className="px-4 py-3 text-xs">
                  <div className="font-medium text-gray-800">{run.ruleName}</div>
                  <div className="font-mono text-gray-400">{run.ruleId}</div>
                </td>
                <td className="px-4 py-3">
                  <span className={`px-2 py-0.5 rounded text-[10px] font-semibold uppercase ${
                    run.triggeredBy === 'manual'   ? 'bg-purple-100 text-purple-700' :
                    run.triggeredBy === 'schedule' ? 'bg-blue-100 text-blue-700' :
                    'bg-gray-100 text-gray-600'
                  }`}>{run.triggeredBy}</span>
                </td>
                <td className="px-4 py-3 text-right text-xs font-mono text-gray-700">{run.matched}</td>
                <td className="px-4 py-3 text-right text-xs font-mono text-emerald-700">{run.actionsDone}</td>
                <td className="px-4 py-3 text-right text-xs font-mono text-yellow-700">{run.skipped}</td>
                <td className="px-4 py-3 text-right text-xs font-mono text-red-600">{run.errors}</td>
                <td className="px-4 py-3"><ResultBadge run={run} /></td>
                <td className="px-4 py-3 text-right">
                  <button
                    onClick={() => setRunDrawer(run)}
                    className="p-1.5 rounded-lg text-gray-400 hover:text-brand-blue hover:bg-blue-50 transition-colors"
                    title="View run detail"
                  >
                    <Eye size={14} />
                  </button>
                </td>
              </tr>
            ))}
            {filteredRuns.length === 0 && (
              <tr><td colSpan={9} className="px-4 py-8 text-center text-gray-400 text-sm">No runs match the current filters.</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  )

  return (
    <div className="p-6 space-y-5">
      {/* Page header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-gray-900">Automation Rules</h1>
          <p className="text-sm text-gray-500 mt-0.5">Workflow-driven rules across customer lifecycle</p>
        </div>
        <div className="flex gap-2">
          <Button variant="secondary" icon={<Play size={15} />} onClick={handleRunPreview}>Run Automations</Button>
          <Button icon={<Plus size={15} />} onClick={() => navigate('/automation-rules/new')}>Add Rule</Button>
        </div>
      </div>

      {/* KPI row */}
      <div className="grid grid-cols-3 gap-4">
        <div className="bg-white rounded-xl border border-gray-200 px-5 py-4">
          <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1">Active Rules</p>
          <p className="text-2xl font-bold text-gray-900">{activeCount} <span className="text-sm font-normal text-gray-400">of {rules.length}</span></p>
          <p className="text-xs text-gray-400 mt-0.5">{rules.length - activeCount} draft</p>
        </div>
        <div className="bg-white rounded-xl border border-gray-200 px-5 py-4">
          <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1">Messages Sent (last 7 days)</p>
          <p className="text-2xl font-bold text-blue-700">{msgSent7d}</p>
          <p className="text-xs text-gray-400 mt-0.5">via automation</p>
        </div>
        <div className="bg-white rounded-xl border border-gray-200 px-5 py-4">
          <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1">Tickets Auto-created (last 7 days)</p>
          <p className="text-2xl font-bold text-amber-600">{tickets7d}</p>
          <p className="text-xs text-gray-400 mt-0.5">eKYC & other rules</p>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex border-b border-gray-200">
        {[
          { key: 'rules',   label: 'Rules',       count: rules.length },
          { key: 'history', label: 'Run History',  count: runs.length, icon: <History size={13} /> },
        ].map(tab => (
          <button
            key={tab.key}
            onClick={() => setActiveTab(tab.key)}
            className={`flex items-center gap-1.5 px-4 py-2.5 text-sm font-medium border-b-2 transition-colors ${
              activeTab === tab.key
                ? 'border-brand-blue text-brand-blue'
                : 'border-transparent text-gray-500 hover:text-gray-700'
            }`}
          >
            {tab.icon}
            {tab.label}
            <span className={`text-xs px-1.5 py-0.5 rounded-full font-semibold ${activeTab === tab.key ? 'bg-blue-100 text-blue-700' : 'bg-gray-100 text-gray-500'}`}>
              {tab.count}
            </span>
          </button>
        ))}
      </div>

      {/* Tab content */}
      {activeTab === 'rules'   && <RulesTab />}
      {activeTab === 'history' && <HistoryTab />}

      {/* Delete Confirm */}
      <Modal isOpen={!!deleteConfirm} onClose={() => setDeleteConfirm(null)} title="Delete Rule" size="sm">
        <div className="space-y-4 p-1">
          <p className="text-sm text-gray-700">Are you sure you want to delete this rule? This cannot be undone.</p>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setDeleteConfirm(null)}>Cancel</Button>
            <Button variant="danger" onClick={() => handleDelete(deleteConfirm)}>Delete</Button>
          </div>
        </div>
      </Modal>

      {/* Run Preview */}
      <Modal isOpen={!!runPreview} onClose={() => setRunPreview(null)} title="Run Automations – Preview" size="lg">
        <div className="space-y-4 p-1">
          {runPreview?.length === 0
            ? <p className="text-sm text-gray-500 text-center py-4">No customers or records match any date-based rule for today.</p>
            : <>
                <p className="text-sm text-gray-600">{runPreview?.length} action(s) will be performed:</p>
                <div className="border border-gray-200 rounded-lg overflow-hidden max-h-72 overflow-y-auto">
                  <table className="w-full text-sm">
                    <thead className="bg-gray-50 border-b border-gray-100">
                      <tr>
                        <th className="px-3 py-2 text-left text-xs font-semibold text-gray-500">Rule</th>
                        <th className="px-3 py-2 text-left text-xs font-semibold text-gray-500">Customer</th>
                        <th className="px-3 py-2 text-left text-xs font-semibold text-gray-500">Channel</th>
                        <th className="px-3 py-2 text-left text-xs font-semibold text-gray-500">Ticket</th>
                      </tr>
                    </thead>
                    <tbody>
                      {runPreview?.map((row, i) => (
                        <tr key={i} className="border-b border-gray-100">
                          <td className="px-3 py-2 text-gray-700 text-xs">{row.rule}</td>
                          <td className="px-3 py-2 text-gray-700">{row.customer} <span className="text-gray-400 text-xs font-mono">({row.customerId})</span></td>
                          <td className="px-3 py-2">{row.channel ? <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-blue-50 text-blue-700">{row.channel}</span> : <span className="text-gray-400 text-xs">—</span>}</td>
                          <td className="px-3 py-2">
                            {row.ticket?.skip
                              ? <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-gray-100 text-gray-500">Skipped – {row.ticket.openTicketId}</span>
                              : row.ticket
                                ? <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-amber-50 text-amber-700">Will be created</span>
                                : <span className="text-gray-400 text-xs">—</span>}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>}
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setRunPreview(null)}>Cancel</Button>
            {runPreview?.length > 0 && (
              <Button icon={<CheckCircle2 size={15} />} onClick={handleConfirmSend}>Confirm & Send</Button>
            )}
          </div>
        </div>
      </Modal>

      {/* Run Result toast */}
      {runResult && (
        <div className="fixed bottom-6 right-6 z-50 flex items-center gap-2 bg-emerald-600 text-white text-sm font-medium px-4 py-2.5 rounded-xl shadow-lg">
          <CheckCircle2 size={16} />
          Run complete — {runResult.sent} message(s), {runResult.customers} record(s)
          {runResult.ticketsCreated > 0 ? `, ${runResult.ticketsCreated} ticket(s) created` : ''}
          {runResult.ticketsSkipped > 0 ? `, ${runResult.ticketsSkipped} skipped` : ''}.
          <button onClick={() => setRunResult(null)} className="ml-1 opacity-70 hover:opacity-100"><X size={14} /></button>
        </div>
      )}

      {/* Run Detail Drawer */}
      <RunDetailDrawer run={runDrawer} onClose={() => setRunDrawer(null)} />
    </div>
  )
}
