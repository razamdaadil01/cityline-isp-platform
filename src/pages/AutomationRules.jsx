import { useState, useEffect } from 'react'
import { Plus, Edit2, Trash2, Play, CheckCircle2, X, ChevronRight } from 'lucide-react'
import Button from '../components/ui/Button'
import Modal from '../components/ui/Modal'
import Badge from '../components/ui/Badge'
import { FormField, Input, Select } from '../components/ui/FormInputs'
import {
  getAutomationRules, subscribeAutomationRules,
  addAutomationRule, updateAutomationRule, deleteAutomationRule,
} from '../data/automationRulesStore'
import { getAllCustomers, getKycValidity } from '../data/customersData'
import { dispatchNotification } from '../utils/notificationDispatch'
import { EVENT_LABELS, eventLabel } from '../data/eventLabels'
import { getTickets, saveTicket, nextTicketNumber, computeSlaDeadline, getCategorySubcategories } from '../data/ticketsStore'
import { getActiveUsers } from '../data/userStore'
import { logAudit } from '../data/auditLogStore'
import { getMessageLog, subscribeMessageLog } from '../data/messageLogStore'

function fmtDate(iso) {
  if (!iso) return '—'
  return new Date(iso).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
}

const EVENT_KEYS = [
  'expiryReminder', 'paymentOverdue3', 'paymentOverdue7', 'cafIncompleteReminder',
  'invoiceGenerated', 'paymentReceived', 'serviceSuspended', 'serviceRestored',
  'planChanged', 'newConnectionActivated', 'ticketCreated', 'ticketAssigned', 'ticketResolved',
  'ekycExpiring',
]

const TICKET_CATEGORIES = ['Technical', 'Billing', 'Account', 'Network', 'Other']
const TICKET_PRIORITIES = ['P1', 'P2', 'P3', 'P4']

const CHANNELS = ['SMS', 'WhatsApp', 'Email']

const TIMING_OPTIONS = ['Immediately', 'Days before', 'Days after']

const EMPTY_RULE = {
  name: '', eventKey: 'expiryReminder', timing: 'Days before', days: 3,
  channels: ['SMS'], templateOverride: null,
  audience: { area: '', billingType: '', plan: '' }, active: true,
  createTicket: false, ticketCategory: 'Account', ticketSubcategory: 'KYC Renewal',
  ticketAssignTo: '', ticketPriority: 'P2',
}

function matchesAudience(customer, audience) {
  if (audience.area && customer.area !== audience.area && customer.zone !== audience.area) return false
  if (audience.billingType && customer.billingType !== audience.billingType) return false
  if (audience.plan && customer.plan !== audience.plan) return false
  return true
}

function getMatchingCustomers(rule) {
  const today = new Date().toISOString().slice(0, 10)
  const customers = getAllCustomers()

  return customers.filter(c => {
    if (!matchesAudience(c, rule.audience)) return false
    if (rule.timing === 'Immediately') return false

    if (rule.eventKey === 'ekycExpiring') {
      const kyc = getKycValidity(c)
      if (kyc.state === 'not_verified') return false
      if (kyc.state === 'expiring') return true
      if (kyc.state === 'expired') return true
      if (rule.timing === 'Days before' && kyc.daysLeft !== null) {
        return kyc.daysLeft >= 0 && kyc.daysLeft <= rule.days
      }
      return false
    }

    if (rule.timing === 'Days before') {
      // Check expiry = today + days
      if (!c.expiry) return false
      const target = new Date(Date.now() + rule.days * 86400000).toISOString().slice(0, 10)
      return c.expiry === target
    }

    if (rule.timing === 'Days after') {
      if (rule.eventKey === 'cafIncompleteReminder') {
        if (c.cafStatus !== 'Pending') return false
        if (!c.activationDate) return false
        const target = new Date(new Date(c.activationDate).getTime() + rule.days * 86400000).toISOString().slice(0, 10)
        return today === target
      }
      // paymentOverdue: expiry = today - days
      if (!c.expiry) return false
      const target = new Date(Date.now() - rule.days * 86400000).toISOString().slice(0, 10)
      return c.expiry === target
    }
    return false
  })
}

function sevenDaysAgo() {
  return new Date(Date.now() - 7 * 86400000).toISOString().slice(0, 10)
}

export default function AutomationRules() {
  const [rules, setRules] = useState(getAutomationRules)
  const [messageLog, setMessageLog] = useState(getMessageLog)
  const [modalOpen, setModalOpen] = useState(false)
  const [editRule, setEditRule] = useState(null)
  const [form, setForm] = useState(EMPTY_RULE)
  const [deleteConfirm, setDeleteConfirm] = useState(null)
  const [runPreview, setRunPreview] = useState(null)
  const [runResult, setRunResult] = useState(null)

  useEffect(() => subscribeAutomationRules(setRules), [])
  useEffect(() => subscribeMessageLog(setMessageLog), [])

  const cutoff = sevenDaysAgo()
  const activeCount = rules.filter(r => r.active).length
  const msgSent7d = messageLog.filter(m => m.source === 'Automation' && m.status === 'Sent' && m.time.slice(0, 10) >= cutoff).length
  const tickets7d = getTickets().filter(t => t.source === 'automation' && (t.createdAt ?? '').slice(0, 10) >= cutoff).length

  function openAdd() { setEditRule(null); setForm(EMPTY_RULE); setModalOpen(true) }
  function openEdit(rule) { setEditRule(rule); setForm({ ...rule, audience: { ...rule.audience } }); setModalOpen(true) }

  function handleSave() {
    if (!form.name.trim()) return
    if (editRule) {
      updateAutomationRule(editRule.id, form)
    } else {
      addAutomationRule(form)
    }
    setModalOpen(false)
  }

  function handleDelete(id) {
    deleteAutomationRule(id)
    setDeleteConfirm(null)
  }

  function handleToggleActive(rule) {
    updateAutomationRule(rule.id, { active: !rule.active })
  }

  function handleRunPreview() {
    const preview = []
    const existingTickets = getTickets()
    rules.filter(r => r.active && r.timing !== 'Immediately').forEach(rule => {
      const customers = getMatchingCustomers(rule)
      customers.forEach(customer => {
        const willCreateTicket = rule.eventKey === 'ekycExpiring' && rule.createTicket
        let ticketInfo = false
        if (willCreateTicket) {
          const existing = existingTickets.find(t =>
            t.customerId === customer.id &&
            t.source === 'automation' &&
            t.autoReason === 'eKYC Expiry' &&
            !['Resolved', 'Closed', 'Cancelled'].includes(t.status)
          )
          ticketInfo = existing ? { skip: true, openTicketId: existing.id } : true
        }
        if (rule.channels.length > 0) {
          rule.channels.forEach(channel => {
            preview.push({ rule: rule.name, customer: customer.name, customerId: customer.id, channel, ticket: ticketInfo })
          })
        } else if (willCreateTicket) {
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

    rules.filter(r => r.active && r.timing !== 'Immediately').forEach(rule => {
      const customers = getMatchingCustomers(rule)
      customers.forEach(customer => {
        if (rule.channels.length > 0) {
          dispatchNotification(rule.eventKey, customer, {}, 'Automation')
          sent += rule.channels.length
        }
        affectedCustomers.set(customer.id, customer)

        if (rule.eventKey === 'ekycExpiring' && rule.createTicket) {
          const alreadyOpen = existingTickets.some(t =>
            t.customerId === customer.id &&
            t.source === 'automation' &&
            t.autoReason === 'eKYC Expiry' &&
            !['Resolved', 'Closed', 'Cancelled'].includes(t.status)
          )
          if (alreadyOpen) {
            ticketsSkipped++
          } else {
            const id = nextTicketNumber()
            const cat = rule.ticketCategory ?? 'Account'
            const subcat = rule.ticketSubcategory ?? 'KYC Renewal'
            const priority = rule.ticketPriority ?? 'P2'
            const slaDeadline = computeSlaDeadline(now, priority, null)
            const kycValidity = getKycValidity(customer)
            const validTillFmt = fmtDate(kycValidity.validTill)
            const verifiedOnFmt = fmtDate(kycValidity.verifiedOn)
            const customerType = customer.id.startsWith('ENT') ? 'Corporate' : 'Residential'
            saveTicket({
              id,
              customerId: customer.id,
              customerName: customer.name,
              phone: customer.phone ?? null,
              branch: customer.branch ?? null,
              customerType,
              area: customer.area ?? null,
              accountNumber: customer.id,
              subject: `KYC renewal due – valid till ${validTillFmt}`,
              category: cat,
              subcategory: subcat,
              priority,
              status: 'New',
              assignedAgent: rule.ticketAssignTo || null,
              assignedTechnician: null,
              createdAt: now,
              updatedAt: now,
              slaDeadline,
              source: 'automation',
              autoReason: 'eKYC Expiry',
              description: `KYC verified on ${verifiedOnFmt} is valid till ${validTillFmt}. Collect fresh KYC documents from the customer. (Auto-created by rule: ${rule.name})`,
              activityLog: [{ time: now, actor: 'System', action: 'Auto-created by automation rule' }],
              communicationLog: [],
              internalNotesLog: [],
              attachments: [],
              resolution: null,
              duplicateOf: null,
              reopened: false,
            })
            logAudit({
              module: 'Customers',
              action: 'Edit',
              details: `KYC renewal ticket ${id} auto-created (valid till ${validTillFmt})`,
              customerId: customer.id,
            })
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
          <p className="text-sm text-gray-500 mt-0.5">Trigger notifications based on customer lifecycle events</p>
        </div>
        <div className="flex gap-2">
          <Button variant="secondary" icon={<Play size={15} />} onClick={handleRunPreview}>
            Run Automations
          </Button>
          <Button icon={<Plus size={15} />} onClick={openAdd}>Add Rule</Button>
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
              <th className="px-4 py-3 text-left font-semibold text-gray-600">Event</th>
              <th className="px-4 py-3 text-left font-semibold text-gray-600 whitespace-nowrap">Timing</th>
              <th className="px-4 py-3 text-left font-semibold text-gray-600">Channels</th>
              <th className="px-4 py-3 text-left font-semibold text-gray-600">Last Run</th>
              <th className="px-4 py-3 text-left font-semibold text-gray-600">Active</th>
              <th className="px-4 py-3 text-right font-semibold text-gray-600">Actions</th>
            </tr>
          </thead>
          <tbody>
            {rules.map(rule => {
              const ruleMessages = messageLog.filter(m => m.source === 'Automation' && m.eventKey === rule.eventKey)
              const lastMsg = ruleMessages.length > 0
                ? ruleMessages.reduce((a, b) => (a.time > b.time ? a : b))
                : null
              const lastRunTickets = lastMsg
                ? getTickets().filter(t => t.source === 'automation' && t.createdAt && t.createdAt.slice(0, 10) === lastMsg.time.slice(0, 10)).length
                : 0
              return (
                <tr key={rule.id} className="border-b border-gray-100 hover:bg-gray-50">
                  <td className="px-4 py-3 font-medium text-gray-900">{rule.name}</td>
                  <td className="px-4 py-3 text-gray-600">{eventLabel(rule.eventKey)}</td>
                  <td className="px-4 py-3 text-gray-600 whitespace-nowrap">
                    {rule.timing === 'Immediately' ? 'Immediately' : `${rule.timing.replace('Days', '')} ${rule.days} day${rule.days !== 1 ? 's' : ''}`}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex gap-1 flex-wrap">
                      {rule.channels.map(ch => (
                        <span key={ch} className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-blue-50 text-blue-700">{ch}</span>
                      ))}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-xs text-gray-500">
                    {lastMsg ? (
                      <div>
                        <div className="font-mono">{lastMsg.time.slice(0, 16).replace('T', ' ')}</div>
                        <div className="text-gray-400 mt-0.5">{ruleMessages.filter(m => m.time.slice(0, 10) === lastMsg.time.slice(0, 10)).length} msg{lastRunTickets > 0 ? ` · ${lastRunTickets} ticket${lastRunTickets !== 1 ? 's' : ''}` : ''}</div>
                      </div>
                    ) : <span className="text-gray-300">—</span>}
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
                      <button onClick={() => openEdit(rule)} className="p-1.5 rounded-lg text-gray-400 hover:text-brand-blue hover:bg-blue-50 transition-colors"><Edit2 size={14} /></button>
                      <button onClick={() => setDeleteConfirm(rule.id)} className="p-1.5 rounded-lg text-gray-400 hover:text-red-500 hover:bg-red-50 transition-colors"><Trash2 size={14} /></button>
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

      {/* Add/Edit Modal */}
      <Modal isOpen={modalOpen} onClose={() => setModalOpen(false)} title={editRule ? 'Edit Rule' : 'Add Automation Rule'} size="md">
        <div className="space-y-4 p-1">
          <FormField label="Rule Name" required>
            <Input value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} placeholder="e.g. Expiry reminder – 3 days before" />
          </FormField>
          <FormField label="Event" required>
            <Select value={form.eventKey} onChange={e => setForm(f => ({ ...f, eventKey: e.target.value }))}>
              {EVENT_KEYS.map(k => <option key={k} value={k}>{eventLabel(k)}</option>)}
            </Select>
          </FormField>
          <div className="grid grid-cols-2 gap-3">
            <FormField label="Timing">
              <Select value={form.timing} onChange={e => setForm(f => ({ ...f, timing: e.target.value }))}>
                {TIMING_OPTIONS.map(t => <option key={t} value={t}>{t}</option>)}
              </Select>
            </FormField>
            {form.timing !== 'Immediately' && (
              <FormField label="Days">
                <Input type="number" min={1} value={form.days} onChange={e => setForm(f => ({ ...f, days: Number(e.target.value) }))} />
              </FormField>
            )}
          </div>
          <FormField label="Channels" hint={form.eventKey === 'ekycExpiring' ? 'Optional for eKYC – channels will notify in addition to any ticket created.' : undefined}>
            <div className="flex gap-3 mt-1">
              {CHANNELS.map(ch => (
                <label key={ch} className="flex items-center gap-1.5 text-sm cursor-pointer">
                  <input type="checkbox" checked={form.channels.includes(ch)}
                    onChange={e => {
                      const next = e.target.checked ? [...form.channels, ch] : form.channels.filter(c => c !== ch)
                      setForm(f => ({ ...f, channels: next }))
                    }}
                    className="rounded border-gray-300" />
                  {ch}
                </label>
              ))}
            </div>
          </FormField>

          {form.eventKey === 'ekycExpiring' && (
            <div className="pt-2 border-t border-gray-100 space-y-3">
              <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide">Ticket Settings</p>
              <div className="flex items-center justify-between p-3 rounded-lg border border-surface-border">
                <div>
                  <p className="text-sm font-medium text-gray-800">Create ticket automatically</p>
                  <p className="text-xs text-gray-500 mt-0.5">A support ticket will be created for each matching customer</p>
                </div>
                <button
                  type="button"
                  onClick={() => setForm(f => ({ ...f, createTicket: !f.createTicket }))}
                  className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${form.createTicket ? 'bg-brand-blue' : 'bg-gray-200'}`}
                >
                  <span className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${form.createTicket ? 'translate-x-4' : 'translate-x-0'}`} />
                </button>
              </div>
              {form.createTicket && (
                <div className="grid grid-cols-2 gap-3">
                  <FormField label="Category">
                    <Select value={form.ticketCategory} onChange={e => setForm(f => ({ ...f, ticketCategory: e.target.value, ticketSubcategory: '' }))}>
                      {TICKET_CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
                    </Select>
                  </FormField>
                  <FormField label="Subcategory">
                    <Select value={form.ticketSubcategory} onChange={e => setForm(f => ({ ...f, ticketSubcategory: e.target.value }))}>
                      <option value="">— Select —</option>
                      {(getCategorySubcategories()[form.ticketCategory] ?? []).map(s => (
                        <option key={s.name} value={s.name}>{s.name}</option>
                      ))}
                    </Select>
                  </FormField>
                  <FormField label="Assign To">
                    <Select value={form.ticketAssignTo} onChange={e => setForm(f => ({ ...f, ticketAssignTo: e.target.value }))}>
                      <option value="">Unassigned</option>
                      {getActiveUsers().map(u => <option key={u.id} value={u.name}>{u.name}</option>)}
                    </Select>
                  </FormField>
                  <FormField label="Priority">
                    <Select value={form.ticketPriority} onChange={e => setForm(f => ({ ...f, ticketPriority: e.target.value }))}>
                      {TICKET_PRIORITIES.map(p => <option key={p} value={p}>{p}</option>)}
                    </Select>
                  </FormField>
                </div>
              )}
            </div>
          )}
          <div className="pt-2 border-t border-gray-100">
            <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">Audience Filter (optional)</p>
            <div className="grid grid-cols-3 gap-3">
              <FormField label="Area">
                <Input value={form.audience.area} onChange={e => setForm(f => ({ ...f, audience: { ...f.audience, area: e.target.value } }))} placeholder="All" />
              </FormField>
              <FormField label="Billing Type">
                <Select value={form.audience.billingType} onChange={e => setForm(f => ({ ...f, audience: { ...f.audience, billingType: e.target.value } }))}>
                  <option value="">All</option>
                  <option value="Postpaid">Postpaid</option>
                  <option value="Prepaid">Prepaid</option>
                  <option value="Advance">Advance</option>
                </Select>
              </FormField>
              <FormField label="Plan">
                <Input value={form.audience.plan} onChange={e => setForm(f => ({ ...f, audience: { ...f.audience, plan: e.target.value } }))} placeholder="All" />
              </FormField>
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setModalOpen(false)}>Cancel</Button>
            <Button onClick={handleSave} disabled={!form.name.trim() || (form.channels.length === 0 && !(form.eventKey === 'ekycExpiring' && form.createTicket))}>{editRule ? 'Save Changes' : 'Add Rule'}</Button>
          </div>
        </div>
      </Modal>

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

      {/* Run Preview Modal */}
      <Modal isOpen={!!runPreview} onClose={() => setRunPreview(null)} title="Run Automations – Preview" size="lg">
        <div className="space-y-4 p-1">
          {runPreview?.length === 0 ? (
            <p className="text-sm text-gray-500 text-center py-4">No customers match any delayed rule for today.</p>
          ) : (
            <>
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
                          {row.ticket && row.ticket.skip
                            ? <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-gray-100 text-gray-500">Skipped – open ticket {row.ticket.openTicketId}</span>
                            : row.ticket
                              ? <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-amber-50 text-amber-700">Will be created</span>
                              : <span className="text-gray-400 text-xs">—</span>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setRunPreview(null)}>Cancel</Button>
            {runPreview?.length > 0 && (
              <Button icon={<CheckCircle2 size={15} />} onClick={handleConfirmSend}>Confirm & Send</Button>
            )}
          </div>
        </div>
      </Modal>

      {/* Run Result */}
      {runResult && (
        <div className="fixed bottom-6 right-6 z-50 flex items-center gap-2 bg-emerald-600 text-white text-sm font-medium px-4 py-2.5 rounded-xl shadow-lg">
          <CheckCircle2 size={16} />
          Automation run complete — {runResult.sent} message(s) dispatched across {runResult.customers} customer(s){runResult.ticketsCreated > 0 ? `, ${runResult.ticketsCreated} ticket(s) created` : ''}{runResult.ticketsSkipped > 0 ? `, ${runResult.ticketsSkipped} skipped (open ticket exists)` : ''}.
          <button onClick={() => setRunResult(null)} className="ml-1 opacity-70 hover:opacity-100"><X size={14} /></button>
        </div>
      )}
    </div>
  )
}
