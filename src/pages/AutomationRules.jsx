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
import { getAllCustomers } from '../data/customersData'
import { dispatchNotification } from '../utils/notificationDispatch'
import { EVENT_LABELS, eventLabel } from '../data/eventLabels'

const EVENT_KEYS = [
  'expiryReminder', 'paymentOverdue3', 'paymentOverdue7', 'cafIncompleteReminder',
  'invoiceGenerated', 'paymentReceived', 'serviceSuspended', 'serviceRestored',
  'planChanged', 'newConnectionActivated', 'ticketCreated', 'ticketAssigned', 'ticketResolved',
]

const CHANNELS = ['SMS', 'WhatsApp', 'Email']

const TIMING_OPTIONS = ['Immediately', 'Days before', 'Days after']

const EMPTY_RULE = {
  name: '', eventKey: 'expiryReminder', timing: 'Days before', days: 3,
  channels: ['SMS'], templateOverride: null,
  audience: { area: '', billingType: '', plan: '' }, active: true,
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

export default function AutomationRules() {
  const [rules, setRules] = useState(getAutomationRules)
  const [modalOpen, setModalOpen] = useState(false)
  const [editRule, setEditRule] = useState(null)
  const [form, setForm] = useState(EMPTY_RULE)
  const [deleteConfirm, setDeleteConfirm] = useState(null)
  const [runPreview, setRunPreview] = useState(null)
  const [runResult, setRunResult] = useState(null)

  useEffect(() => subscribeAutomationRules(setRules), [])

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
    rules.filter(r => r.active && r.timing !== 'Immediately').forEach(rule => {
      const customers = getMatchingCustomers(rule)
      customers.forEach(customer => {
        rule.channels.forEach(channel => {
          preview.push({ rule: rule.name, customer: customer.name, customerId: customer.id, channel })
        })
      })
    })
    setRunPreview(preview)
    setRunResult(null)
  }

  function handleConfirmSend() {
    let sent = 0, skipped = 0
    const affectedCustomers = new Map()

    rules.filter(r => r.active && r.timing !== 'Immediately').forEach(rule => {
      const customers = getMatchingCustomers(rule)
      customers.forEach(customer => {
        dispatchNotification(rule.eventKey, customer, {}, 'Automation')
        sent += rule.channels.length
        affectedCustomers.set(customer.id, customer)
      })
    })

    setRunResult({ sent, customers: affectedCustomers.size })
    setRunPreview(null)
  }

  return (
    <div className="p-6 space-y-5 max-w-5xl mx-auto">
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

      {/* Rules Table */}
      <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-gray-100 bg-gray-50">
              <th className="px-4 py-3 text-left font-semibold text-gray-600">Rule Name</th>
              <th className="px-4 py-3 text-left font-semibold text-gray-600">Event</th>
              <th className="px-4 py-3 text-left font-semibold text-gray-600">Timing</th>
              <th className="px-4 py-3 text-left font-semibold text-gray-600">Channels</th>
              <th className="px-4 py-3 text-left font-semibold text-gray-600">Active</th>
              <th className="px-4 py-3 text-right font-semibold text-gray-600">Actions</th>
            </tr>
          </thead>
          <tbody>
            {rules.map(rule => (
              <tr key={rule.id} className="border-b border-gray-100 hover:bg-gray-50">
                <td className="px-4 py-3 font-medium text-gray-900">{rule.name}</td>
                <td className="px-4 py-3 text-gray-600">{eventLabel(rule.eventKey)}</td>
                <td className="px-4 py-3 text-gray-600">
                  {rule.timing === 'Immediately' ? 'Immediately' : `${rule.timing.replace('Days', '')} ${rule.days} day${rule.days !== 1 ? 's' : ''}`}
                </td>
                <td className="px-4 py-3">
                  <div className="flex gap-1 flex-wrap">
                    {rule.channels.map(ch => (
                      <span key={ch} className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-blue-50 text-blue-700">{ch}</span>
                    ))}
                  </div>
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
            ))}
            {rules.length === 0 && (
              <tr><td colSpan={6} className="px-4 py-8 text-center text-gray-400 text-sm">No automation rules configured.</td></tr>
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
          <FormField label="Channels">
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
            <Button onClick={handleSave} disabled={!form.name.trim() || form.channels.length === 0}>{editRule ? 'Save Changes' : 'Add Rule'}</Button>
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
              <p className="text-sm text-gray-600">{runPreview?.length} message(s) will be sent:</p>
              <div className="border border-gray-200 rounded-lg overflow-hidden max-h-72 overflow-y-auto">
                <table className="w-full text-sm">
                  <thead className="bg-gray-50 border-b border-gray-100">
                    <tr>
                      <th className="px-3 py-2 text-left text-xs font-semibold text-gray-500">Rule</th>
                      <th className="px-3 py-2 text-left text-xs font-semibold text-gray-500">Customer</th>
                      <th className="px-3 py-2 text-left text-xs font-semibold text-gray-500">Channel</th>
                    </tr>
                  </thead>
                  <tbody>
                    {runPreview?.map((row, i) => (
                      <tr key={i} className="border-b border-gray-100">
                        <td className="px-3 py-2 text-gray-700 text-xs">{row.rule}</td>
                        <td className="px-3 py-2 text-gray-700">{row.customer} <span className="text-gray-400 text-xs font-mono">({row.customerId})</span></td>
                        <td className="px-3 py-2"><span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-blue-50 text-blue-700">{row.channel}</span></td>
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
          Automation run complete — {runResult.sent} messages dispatched across {runResult.customers} customer(s).
          <button onClick={() => setRunResult(null)} className="ml-1 opacity-70 hover:opacity-100"><X size={14} /></button>
        </div>
      )}
    </div>
  )
}
