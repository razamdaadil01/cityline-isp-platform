import { useState, useEffect } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  Plus, Edit2, Trash2, Play, CheckCircle2, X, Copy,
  Mail, Ticket, CheckSquare, Clock, PenLine, UserCheck, BellRing,
} from 'lucide-react'
import Button from '../components/ui/Button'
import Modal from '../components/ui/Modal'
import {
  getAutomationRules, subscribeAutomationRules,
  updateAutomationRule, deleteAutomationRule, duplicateAutomationRule,
} from '../data/automationRulesStore'
import { getAllCustomers, getKycValidity } from '../data/customersData'
import { dispatchNotification } from '../utils/notificationDispatch'
import { getTickets, saveTicket, nextTicketNumber, computeSlaDeadline } from '../data/ticketsStore'
import { logAudit } from '../data/auditLogStore'
import { getMessageLog, subscribeMessageLog } from '../data/messageLogStore'
import { MODULE_COLORS, DATE_FIELDS_BY_MODULE, EVENT_KEYS_BY_MODULE, allDateFields, allEventKeys } from '../data/automationFields'

// ── Helpers ──────────────────────────────────────────────────────────────────

function fmtDate(iso) {
  if (!iso) return '—'
  return new Date(iso).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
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

// ── Run logic (preserved from migration) ─────────────────────────────────────

function evaluateConditionRule(customer, cr) {
  let val = customer[cr.field]
  if (cr.field === 'kycState') val = getKycValidity(customer).state
  const v = String(val ?? '').toLowerCase()
  const rv = String(cr.value ?? '').toLowerCase()
  switch (cr.operator) {
    case 'is':        return v === rv
    case 'is_not':    return v !== rv
    case 'contains':  return v.includes(rv)
    case 'eq':        return Number(val) === Number(cr.value)
    case 'neq':       return Number(val) !== Number(cr.value)
    case 'gt':        return Number(val) > Number(cr.value)
    case 'lt':        return Number(val) < Number(cr.value)
    case 'is_any_of': return (cr.value ?? []).map(x => String(x).toLowerCase()).includes(v)
    case 'is_none_of':return !(cr.value ?? []).map(x => String(x).toLowerCase()).includes(v)
    default:          return true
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
  const todayStr = today.toISOString().slice(0, 10)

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

// ── Page ──────────────────────────────────────────────────────────────────────

export default function AutomationRules() {
  const navigate = useNavigate()
  const [rules, setRules] = useState(getAutomationRules)
  const [messageLog, setMessageLog] = useState(getMessageLog)
  const [deleteConfirm, setDeleteConfirm] = useState(null)
  const [runPreview, setRunPreview] = useState(null)
  const [runResult, setRunResult] = useState(null)

  useEffect(() => subscribeAutomationRules(setRules), [])
  useEffect(() => subscribeMessageLog(setMessageLog), [])

  const cutoff = sevenDaysAgo()
  const activeCount = rules.filter(r => r.active).length
  const msgSent7d = messageLog.filter(m => m.source === 'Automation' && m.status === 'Sent' && m.time.slice(0, 10) >= cutoff).length
  const tickets7d = getTickets().filter(t => t.source === 'automation' && (t.createdAt ?? '').slice(0, 10) >= cutoff).length

  function handleToggleActive(rule) {
    updateAutomationRule(rule.id, { active: !rule.active })
  }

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
    let sent = 0, ticketsCreated = 0, ticketsSkipped = 0
    const affectedCustomers = new Map()
    const existingTickets = getTickets()
    const now = new Date().toISOString()

    rules.filter(r => r.active).forEach(rule => {
      if (!rule.trigger || rule.trigger.type !== 'date') return
      const customers = getMatchingCustomers(rule)
      const sendActions = (rule.actions ?? []).filter(a => a.type === 'sendMessage')
      const ticketAction = (rule.actions ?? []).find(a => a.type === 'createTicket')
      const eventKey = deriveEventKey(rule)

      customers.forEach(customer => {
        if (sendActions.length > 0 && eventKey) {
          dispatchNotification(eventKey, customer, {}, 'Automation')
          sent += sendActions.length
        }
        affectedCustomers.set(customer.id, customer)

        if (ticketAction) {
          const alreadyOpen = existingTickets.some(t =>
            t.customerId === customer.id && t.source === 'automation' &&
            t.autoReason === 'eKYC Expiry' && !['Resolved', 'Closed', 'Cancelled'].includes(t.status)
          )
          if (alreadyOpen) {
            ticketsSkipped++
          } else {
            const id = nextTicketNumber()
            const cat = ticketAction.category ?? 'Account'
            const subcat = ticketAction.subcategory ?? 'KYC Renewal'
            const priority = ticketAction.priority ?? 'P2'
            const slaDeadline = computeSlaDeadline(now, priority, null)
            const kycValidity = getKycValidity(customer)
            const validTillFmt = fmtDate(kycValidity.validTill)
            const verifiedOnFmt = fmtDate(kycValidity.verifiedOn)
            const customerType = customer.id.startsWith('ENT') ? 'Corporate' : 'Residential'
            saveTicket({
              id, customerId: customer.id, customerName: customer.name,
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
            logAudit({ module: 'Customers', action: 'Edit', details: `KYC renewal ticket ${id} auto-created (valid till ${validTillFmt})`, customerId: customer.id })
            ticketsCreated++
          }
        }
      })
    })

    setRunResult({ sent, customers: affectedCustomers.size, ticketsCreated, ticketsSkipped })
    setRunPreview(null)
  }

  return (
    <div className="p-6 space-y-5">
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
          <p className="text-2xl font-bold text-gray-900">{activeCount}</p>
          <p className="text-xs text-gray-400 mt-0.5">{rules.length} total</p>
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

      {/* Rules Table */}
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
              const ruleMessages = messageLog.filter(m => m.source === 'Automation' && m.eventKey === rule._legacyEventKey)
              const lastMsg = ruleMessages.length > 0 ? ruleMessages.reduce((a, b) => (a.time > b.time ? a : b)) : null
              const condCount = rule.conditions?.rules?.length ?? 0
              return (
                <tr key={rule.id} className="border-b border-gray-100 hover:bg-gray-50">
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-medium text-gray-900">{rule.name}</span>
                      <span className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold ${MODULE_COLORS[rule.module] ?? 'bg-gray-100 text-gray-600'}`}>
                        {rule.module}
                      </span>
                    </div>
                  </td>
                  <td className="px-4 py-3 text-xs text-gray-600 max-w-[180px]">{triggerLabel(rule)}</td>
                  <td className="px-4 py-3 text-xs text-gray-500 whitespace-nowrap">
                    {condCount === 0 ? <span className="text-gray-300">All records</span> : `${condCount} condition${condCount !== 1 ? 's' : ''}`}
                  </td>
                  <td className="px-4 py-3"><ActionBadges actions={rule.actions ?? []} /></td>
                  <td className="px-4 py-3 text-xs text-gray-500">
                    {lastMsg
                      ? <div>
                          <div className="font-mono">{lastMsg.time.slice(0, 16).replace('T', ' ')}</div>
                          <div className="text-gray-400 mt-0.5">{ruleMessages.filter(m => m.time.slice(0, 10) === lastMsg.time.slice(0, 10)).length} msg</div>
                        </div>
                      : <span className="text-gray-300">—</span>}
                  </td>
                  <td className="px-4 py-3">
                    <button
                      onClick={() => handleToggleActive(rule)}
                      className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${rule.active ? 'bg-brand-blue' : 'bg-gray-200'}`}
                    >
                      <span className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${rule.active ? 'translate-x-4' : 'translate-x-0'}`} />
                    </button>
                  </td>
                  <td className="px-4 py-3">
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

      {/* Delete Confirm */}
      <Modal isOpen={!!deleteConfirm} onClose={() => setDeleteConfirm(null)} title="Delete Rule" size="sm">
        <div className="space-y-4 p-1">
          <p className="text-sm text-gray-700">Are you sure you want to delete this rule?</p>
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
            ? <p className="text-sm text-gray-500 text-center py-4">No customers match any date-based rule for today.</p>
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
          Run complete — {runResult.sent} message(s), {runResult.customers} customer(s){runResult.ticketsCreated > 0 ? `, ${runResult.ticketsCreated} ticket(s) created` : ''}{runResult.ticketsSkipped > 0 ? `, ${runResult.ticketsSkipped} skipped` : ''}.
          <button onClick={() => setRunResult(null)} className="ml-1 opacity-70 hover:opacity-100"><X size={14} /></button>
        </div>
      )}
    </div>
  )
}
