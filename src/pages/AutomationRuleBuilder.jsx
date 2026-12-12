import { useState } from 'react'
import { useParams, useNavigate, Link } from 'react-router-dom'
import {
  ArrowLeft, Plus, ChevronUp, ChevronDown, X, Trash2,
  Mail, Ticket, CheckSquare, Clock, PenLine, UserCheck, BellRing,
  Zap, Calendar, AlarmClock, CheckCircle2, AlertTriangle,
} from 'lucide-react'
import Button from '../components/ui/Button'
import { FormField, Input, Select } from '../components/ui/FormInputs'
import {
  getAutomationRules, addAutomationRule, updateAutomationRule,
} from '../data/automationRulesStore'
import { getRunsByRule } from '../data/automationRunsStore'
import {
  MODULE_LIST, MODULE_COLORS, DATE_FIELDS_BY_MODULE, EVENT_KEYS_BY_MODULE,
  FIELDS_BY_MODULE, OPERATORS_BY_TYPE, ACTION_TYPES,
} from '../data/automationFields'
import { getActiveUsers } from '../data/userStore'
import { getCategorySubcategories } from '../data/ticketsStore'

function relativeTime(iso) {
  if (!iso) return '—'
  const diff = Date.now() - new Date(iso).getTime()
  const mins = Math.floor(diff / 60000)
  if (mins < 1) return 'just now'
  if (mins < 60) return `${mins}m ago`
  const hrs = Math.floor(mins / 60)
  if (hrs < 24) return `${hrs}h ago`
  return `${Math.floor(hrs / 24)}d ago`
}

function RecentRunsPanel({ ruleId }) {
  const recent = getRunsByRule(ruleId).slice(0, 5)
  if (recent.length === 0) {
    return <p className="text-sm text-gray-400 italic">No runs recorded yet for this rule.</p>
  }
  return (
    <div className="border border-gray-200 rounded-lg overflow-hidden">
      <table className="w-full text-xs">
        <thead className="bg-gray-50 border-b border-gray-100">
          <tr>
            <th className="px-3 py-2 text-left font-semibold text-gray-500">When</th>
            <th className="px-3 py-2 text-left font-semibold text-gray-500">Triggered</th>
            <th className="px-3 py-2 text-right font-semibold text-gray-500">Matched</th>
            <th className="px-3 py-2 text-right font-semibold text-gray-500">Done</th>
            <th className="px-3 py-2 text-right font-semibold text-gray-500">Skipped</th>
            <th className="px-3 py-2 text-left font-semibold text-gray-500">Status</th>
          </tr>
        </thead>
        <tbody>
          {recent.map(run => (
            <tr key={run.runId} className="border-b border-gray-100 last:border-0">
              <td className="px-3 py-2 text-gray-600">{relativeTime(run.startedAt)}</td>
              <td className="px-3 py-2">
                <span className={`px-1.5 py-0.5 rounded text-[10px] font-semibold uppercase ${
                  run.triggeredBy === 'manual' ? 'bg-purple-100 text-purple-700' : 'bg-blue-100 text-blue-700'
                }`}>{run.triggeredBy}</span>
              </td>
              <td className="px-3 py-2 text-right font-mono text-gray-700">{run.matched}</td>
              <td className="px-3 py-2 text-right font-mono text-emerald-700">{run.actionsDone}</td>
              <td className="px-3 py-2 text-right font-mono text-yellow-700">{run.skipped}</td>
              <td className="px-3 py-2">
                {run.errors > 0
                  ? <span className="inline-flex items-center gap-1 text-red-600"><AlertTriangle size={10} /> {run.errors} failed</span>
                  : run.skipped > 0
                    ? <span className="text-yellow-600">{run.skipped} skipped</span>
                    : <span className="inline-flex items-center gap-1 text-emerald-600"><CheckCircle2 size={10} /> All done</span>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

// ── Empty templates ───────────────────────────────────────────────────────────

function emptyRule() {
  return {
    name: '', description: '', active: false, module: 'Customer',
    trigger: { type: 'event', eventKey: '', dateField: 'expiry', offsetDays: 3, direction: 'before', schedule: { frequency: 'daily', time: '09:00', weekday: 'Monday' } },
    conditions: { match: 'all', rules: [] },
    actions: [],
    stats: { lastRunAt: null, lastRunCount: 0 },
  }
}

function emptyCondition() {
  return { id: `c${Date.now()}`, field: '', operator: 'is', value: '' }
}

function emptyAction(type) {
  const base = { id: `a${Date.now()}${Math.random().toString(36).slice(2, 5)}` }
  if (type === 'sendMessage')  return { ...base, type, channel: 'SMS', templateId: null }
  if (type === 'createTicket') return { ...base, type, category: 'Account', subcategory: '', assigneeId: '', priority: 'P2' }
  if (type === 'createTask')   return { ...base, type, title: '', taskType: 'Follow-up', assigneeId: 'customerSalesExec', dueInDays: 1, priority: 'Medium' }
  if (type === 'updateField')  return { ...base, type, field: '', value: '' }
  if (type === 'assignTo')     return { ...base, type, userId: '', roundRobinBranch: '' }
  if (type === 'wait')         return { ...base, type, days: 1 }
  if (type === 'notifyStaff')  return { ...base, type, userId: '', role: '', message: '' }
  return { ...base, type }
}

// ── Summary sentence ──────────────────────────────────────────────────────────

function buildSummary(form) {
  const parts = []
  const { trigger, conditions, actions, module } = form

  // Trigger
  if (trigger.type === 'event') {
    const ev = (EVENT_KEYS_BY_MODULE[module] ?? []).find(e => e.key === trigger.eventKey)
    if (ev) parts.push(`When ${ev.label} (${module})`)
  } else if (trigger.type === 'date') {
    const df = (DATE_FIELDS_BY_MODULE[module] ?? []).find(d => d.key === trigger.dateField)
    if (df) parts.push(`${trigger.offsetDays} day${trigger.offsetDays !== 1 ? 's' : ''} ${trigger.direction} ${df.label}`)
  } else if (trigger.type === 'schedule') {
    const s = trigger.schedule
    parts.push(s.frequency === 'weekly' ? `Every ${s.weekday} at ${s.time}` : `Daily at ${s.time}`)
  }

  // Conditions
  if (conditions.rules.length > 0) {
    const conds = conditions.rules.map(c => {
      const field = (FIELDS_BY_MODULE[module] ?? []).find(f => f.key === c.field)
      return `${field?.label ?? c.field} ${c.operator.replace('_', ' ')} ${Array.isArray(c.value) ? c.value.join('/') : c.value}`
    })
    parts.push(`if ${conds.join(conditions.match === 'any' ? ' or ' : ' and ')}`)
  }

  // Actions
  const actionDescs = []
  for (const a of actions) {
    if (a.type === 'sendMessage')  actionDescs.push(`send ${a.channel}`)
    else if (a.type === 'createTicket') actionDescs.push(`create ${a.priority} ticket${a.subcategory ? ` (${a.subcategory})` : ''}`)
    else if (a.type === 'createTask')   actionDescs.push(`create task${a.title ? ` "${a.title}"` : ''}`)
    else if (a.type === 'wait')         actionDescs.push(`wait ${a.days} day${a.days !== 1 ? 's' : ''}`)
    else if (a.type === 'updateField')  actionDescs.push(`set ${a.field || '…'} → ${a.value || '…'}`)
    else if (a.type === 'assignTo')     actionDescs.push(`assign to ${a.userId || a.roundRobinBranch || '…'}`)
    else if (a.type === 'notifyStaff')  actionDescs.push(`notify staff`)
  }
  if (actionDescs.length > 0) parts.push(`then ${actionDescs.join(', ')}`)

  if (parts.length === 0) return 'Configure the trigger, conditions, and actions above to preview the summary.'
  return parts.map((p, i) => i === 0 ? p.charAt(0).toUpperCase() + p.slice(1) : p).join(', ') + '.'
}

// ── Action icon map ───────────────────────────────────────────────────────────

const ACTION_ICON = {
  sendMessage:  <Mail size={14} className="text-blue-600" />,
  createTicket: <Ticket size={14} className="text-amber-600" />,
  createTask:   <CheckSquare size={14} className="text-emerald-600" />,
  wait:         <Clock size={14} className="text-purple-500" />,
  updateField:  <PenLine size={14} className="text-gray-500" />,
  assignTo:     <UserCheck size={14} className="text-teal-600" />,
  notifyStaff:  <BellRing size={14} className="text-rose-500" />,
}

// ── Sub-components ────────────────────────────────────────────────────────────

function SectionCard({ number, title, subtitle, children }) {
  return (
    <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
      <div className="flex items-center gap-3 px-5 py-4 border-b border-gray-100 bg-gray-50/60">
        <span className="w-7 h-7 rounded-full bg-brand-blue text-white text-xs font-bold flex items-center justify-center shrink-0">{number}</span>
        <div>
          <h3 className="text-sm font-bold text-gray-900">{title}</h3>
          {subtitle && <p className="text-xs text-gray-500 mt-0.5">{subtitle}</p>}
        </div>
      </div>
      <div className="p-5">{children}</div>
    </div>
  )
}

function ConditionRow({ cond, module, onChange, onRemove }) {
  const fields = FIELDS_BY_MODULE[module] ?? []
  const fieldDef = fields.find(f => f.key === cond.field)
  const operators = OPERATORS_BY_TYPE[fieldDef?.type ?? 'text'] ?? OPERATORS_BY_TYPE.text

  return (
    <div className="flex items-center gap-2 flex-wrap">
      <Select value={cond.field} onChange={e => onChange({ ...cond, field: e.target.value, operator: (OPERATORS_BY_TYPE[(fields.find(f => f.key === e.target.value)?.type ?? 'text')]?.[0]?.key ?? 'is'), value: '' })} className="w-40">
        <option value="">— Field —</option>
        {fields.map(f => <option key={f.key} value={f.key}>{f.label}</option>)}
      </Select>

      <Select value={cond.operator} onChange={e => onChange({ ...cond, operator: e.target.value })} className="w-32">
        {operators.map(op => <option key={op.key} value={op.key}>{op.label}</option>)}
      </Select>

      {fieldDef?.type === 'list' ? (
        <Select value={cond.value} onChange={e => onChange({ ...cond, value: e.target.value })} className="w-40">
          <option value="">— Value —</option>
          {(fieldDef.options ?? []).map(o => <option key={o} value={o}>{o}</option>)}
        </Select>
      ) : cond.operator === 'between' ? (
        <div className="flex items-center gap-1">
          <Input type="number" value={cond.value?.split?.(',')[0] ?? ''} onChange={e => onChange({ ...cond, value: `${e.target.value},${cond.value?.split?.(',')[1] ?? ''}` })} className="w-20" placeholder="From" />
          <span className="text-xs text-gray-500">and</span>
          <Input type="number" value={cond.value?.split?.(',')[1] ?? ''} onChange={e => onChange({ ...cond, value: `${cond.value?.split?.(',')[0] ?? ''},${e.target.value}` })} className="w-20" placeholder="To" />
        </div>
      ) : (
        <Input value={cond.value ?? ''} onChange={e => onChange({ ...cond, value: e.target.value })} className="w-40" placeholder="Value" type={fieldDef?.type === 'number' ? 'number' : 'text'} />
      )}

      <button onClick={onRemove} className="p-1 text-gray-400 hover:text-red-500 transition-colors"><X size={14} /></button>
    </div>
  )
}

function ActionCard({ action, index, total, module, onChange, onRemove, onMoveUp, onMoveDown }) {
  const users = getActiveUsers()
  const catSubs = getCategorySubcategories()
  const fields = FIELDS_BY_MODULE[module] ?? []

  if (action.type === 'wait') {
    return (
      <div className="flex items-center gap-3 py-2 px-4 my-1 bg-purple-50 border border-purple-200 rounded-xl">
        <Clock size={16} className="text-purple-500 shrink-0" />
        <span className="text-sm text-purple-700 font-medium">Wait</span>
        <Input type="number" min={1} value={action.days} onChange={e => onChange({ ...action, days: Number(e.target.value) })} className="w-20 py-1 text-sm" />
        <span className="text-sm text-purple-600">day{action.days !== 1 ? 's' : ''}</span>
        <div className="ml-auto flex items-center gap-1">
          <button disabled={index === 0}         onClick={onMoveUp}   className="p-1 text-purple-400 hover:text-purple-700 disabled:opacity-30"><ChevronUp size={14} /></button>
          <button disabled={index === total - 1} onClick={onMoveDown} className="p-1 text-purple-400 hover:text-purple-700 disabled:opacity-30"><ChevronDown size={14} /></button>
          <button onClick={onRemove} className="p-1 text-purple-400 hover:text-red-500"><X size={14} /></button>
        </div>
      </div>
    )
  }

  const label = ACTION_TYPES.find(t => t.key === action.type)?.label ?? action.type

  return (
    <div className="border border-gray-200 rounded-xl overflow-hidden">
      {/* Header */}
      <div className="flex items-center gap-2 px-4 py-2.5 bg-gray-50 border-b border-gray-100">
        <span className="w-5 h-5 rounded-full bg-gray-200 text-gray-600 text-[10px] font-bold flex items-center justify-center shrink-0">{index + 1}</span>
        {ACTION_ICON[action.type]}
        <span className="text-xs font-semibold text-gray-700 flex-1">{label}</span>
        <div className="flex items-center gap-0.5">
          <button disabled={index === 0}         onClick={onMoveUp}   className="p-1 text-gray-400 hover:text-gray-700 disabled:opacity-30"><ChevronUp size={13} /></button>
          <button disabled={index === total - 1} onClick={onMoveDown} className="p-1 text-gray-400 hover:text-gray-700 disabled:opacity-30"><ChevronDown size={13} /></button>
          <button onClick={onRemove} className="p-1 text-gray-400 hover:text-red-500"><X size={13} /></button>
        </div>
      </div>

      {/* Body */}
      <div className="p-4 space-y-3">
        {action.type === 'sendMessage' && (
          <div className="grid grid-cols-2 gap-3">
            <FormField label="Channel">
              <Select value={action.channel} onChange={e => onChange({ ...action, channel: e.target.value })}>
                {['SMS', 'WhatsApp', 'Email'].map(ch => <option key={ch} value={ch}>{ch}</option>)}
              </Select>
            </FormField>
            <FormField label="Template (optional)">
              <Input value={action.templateId ?? ''} onChange={e => onChange({ ...action, templateId: e.target.value || null })} placeholder="Leave blank for default" />
            </FormField>
          </div>
        )}

        {action.type === 'createTicket' && (
          <div className="grid grid-cols-2 gap-3">
            <FormField label="Category">
              <Select value={action.category} onChange={e => onChange({ ...action, category: e.target.value, subcategory: '' })}>
                {['Technical', 'Billing', 'Account', 'Network', 'Other'].map(c => <option key={c} value={c}>{c}</option>)}
              </Select>
            </FormField>
            <FormField label="Subcategory">
              <Select value={action.subcategory} onChange={e => onChange({ ...action, subcategory: e.target.value })}>
                <option value="">— Select —</option>
                {(catSubs[action.category] ?? []).map(s => <option key={s.name} value={s.name}>{s.name}</option>)}
              </Select>
            </FormField>
            <FormField label="Assign To">
              <Select value={action.assigneeId} onChange={e => onChange({ ...action, assigneeId: e.target.value })}>
                <option value="">Unassigned</option>
                {users.map(u => <option key={u.id} value={u.name}>{u.name}</option>)}
              </Select>
            </FormField>
            <FormField label="Priority">
              <Select value={action.priority} onChange={e => onChange({ ...action, priority: e.target.value })}>
                {['P1', 'P2', 'P3', 'P4'].map(p => <option key={p} value={p}>{p}</option>)}
              </Select>
            </FormField>
          </div>
        )}

        {action.type === 'createTask' && (
          <div className="grid grid-cols-2 gap-3">
            <FormField label="Task Title">
              <Input value={action.title} onChange={e => onChange({ ...action, title: e.target.value })} placeholder="e.g. Follow up with customer" />
            </FormField>
            <FormField label="Type">
              <Input value={action.taskType} onChange={e => onChange({ ...action, taskType: e.target.value })} placeholder="e.g. Follow-up, Installation" />
            </FormField>
            <FormField label="Assign To">
              <Select value={action.assigneeId} onChange={e => onChange({ ...action, assigneeId: e.target.value })}>
                <option value="customerSalesExec">Customer's Sales Exec</option>
                <option value="customerEngineer">Customer's Engineer</option>
                {users.map(u => <option key={u.id} value={u.name}>{u.name}</option>)}
              </Select>
            </FormField>
            <FormField label="Due in (days)">
              <Input type="number" min={0} value={action.dueInDays} onChange={e => onChange({ ...action, dueInDays: Number(e.target.value) })} />
            </FormField>
            <FormField label="Priority">
              <Select value={action.priority} onChange={e => onChange({ ...action, priority: e.target.value })}>
                {['Low', 'Medium', 'High', 'Critical'].map(p => <option key={p} value={p}>{p}</option>)}
              </Select>
            </FormField>
          </div>
        )}

        {action.type === 'updateField' && (
          <div className="grid grid-cols-2 gap-3">
            <FormField label="Field">
              <Select value={action.field} onChange={e => onChange({ ...action, field: e.target.value, value: '' })}>
                <option value="">— Select field —</option>
                {fields.map(f => <option key={f.key} value={f.key}>{f.label}</option>)}
              </Select>
            </FormField>
            <FormField label="New Value">
              {(() => {
                const fd = fields.find(f => f.key === action.field)
                if (fd?.type === 'list') return (
                  <Select value={action.value} onChange={e => onChange({ ...action, value: e.target.value })}>
                    <option value="">— Select —</option>
                    {(fd.options ?? []).map(o => <option key={o} value={o}>{o}</option>)}
                  </Select>
                )
                return <Input value={action.value} onChange={e => onChange({ ...action, value: e.target.value })} placeholder="New value" />
              })()}
            </FormField>
          </div>
        )}

        {action.type === 'assignTo' && (
          <div className="grid grid-cols-2 gap-3">
            <FormField label="Assign to User">
              <Select value={action.userId} onChange={e => onChange({ ...action, userId: e.target.value, roundRobinBranch: '' })}>
                <option value="">— Select user —</option>
                {users.map(u => <option key={u.id} value={u.name}>{u.name}</option>)}
              </Select>
            </FormField>
            <FormField label="Or Round-robin Branch">
              <Input value={action.roundRobinBranch} onChange={e => onChange({ ...action, roundRobinBranch: e.target.value, userId: '' })} placeholder="e.g. South Branch" />
            </FormField>
          </div>
        )}

        {action.type === 'notifyStaff' && (
          <div className="grid grid-cols-2 gap-3">
            <FormField label="Notify User">
              <Select value={action.userId} onChange={e => onChange({ ...action, userId: e.target.value, role: '' })}>
                <option value="">— Select user or role —</option>
                {users.map(u => <option key={u.id} value={u.name}>{u.name}</option>)}
              </Select>
            </FormField>
            <FormField label="Or Notify Role">
              <Input value={action.role} onChange={e => onChange({ ...action, role: e.target.value, userId: '' })} placeholder="e.g. Support Manager" />
            </FormField>
            <div className="col-span-2">
              <FormField label="Message">
                <Input value={action.message} onChange={e => onChange({ ...action, message: e.target.value })} placeholder="Notification message text" />
              </FormField>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

// ── Page ──────────────────────────────────────────────────────────────────────

export default function AutomationRuleBuilder() {
  const { id } = useParams()
  const navigate = useNavigate()
  const isNew = !id

  const [form, setForm] = useState(() => {
    if (isNew) return emptyRule()
    const rule = getAutomationRules().find(r => r.id === id)
    if (!rule) return emptyRule()
    return JSON.parse(JSON.stringify(rule)) // deep clone
  })
  const [errors, setErrors] = useState({})
  const [addActionOpen, setAddActionOpen] = useState(false)

  if (!isNew && !getAutomationRules().find(r => r.id === id) && !form.name) {
    navigate('/automation-rules', { replace: true })
    return null
  }

  function validate() {
    const e = {}
    if (!form.name.trim()) e.name = 'Rule name is required'
    if (form.trigger.type === 'event' && !form.trigger.eventKey) e.eventKey = 'Select an event'
    if (form.trigger.type === 'date' && !form.trigger.dateField) e.dateField = 'Select a date field'
    if (form.actions.length === 0) e.actions = 'At least one action is required'
    return e
  }

  function handleSave(active) {
    const e = validate()
    setErrors(e)
    if (Object.keys(e).length > 0) return
    const toSave = { ...form, active }
    if (isNew) {
      addAutomationRule(toSave)
    } else {
      updateAutomationRule(id, toSave)
    }
    navigate('/automation-rules')
  }

  // Trigger helpers
  function setTrigger(patch) { setForm(f => ({ ...f, trigger: { ...f.trigger, ...patch } })) }
  function setSchedule(patch) { setTrigger({ schedule: { ...form.trigger.schedule, ...patch } }) }

  // Condition helpers
  function addCondition() { setForm(f => ({ ...f, conditions: { ...f.conditions, rules: [...f.conditions.rules, emptyCondition()] } })) }
  function updateCondition(idx, cond) {
    setForm(f => { const r = [...f.conditions.rules]; r[idx] = cond; return { ...f, conditions: { ...f.conditions, rules: r } } })
  }
  function removeCondition(idx) {
    setForm(f => { const r = f.conditions.rules.filter((_, i) => i !== idx); return { ...f, conditions: { ...f.conditions, rules: r } } })
  }

  // Action helpers
  function addAction(type) {
    setForm(f => ({ ...f, actions: [...f.actions, emptyAction(type)] }))
    setAddActionOpen(false)
  }
  function updateAction(idx, action) {
    setForm(f => { const a = [...f.actions]; a[idx] = action; return { ...f, actions: a } })
  }
  function removeAction(idx) {
    setForm(f => ({ ...f, actions: f.actions.filter((_, i) => i !== idx) }))
  }
  function moveAction(idx, dir) {
    setForm(f => {
      const a = [...f.actions]
      const swap = idx + dir
      ;[a[idx], a[swap]] = [a[swap], a[idx]]
      return { ...f, actions: a }
    })
  }

  const eventKeys = EVENT_KEYS_BY_MODULE[form.module] ?? []
  const dateFields = DATE_FIELDS_BY_MODULE[form.module] ?? []
  const summary = buildSummary(form)
  const hasErrors = Object.keys(errors).length > 0

  return (
    <div className="flex flex-col h-full overflow-hidden">
      {/* Top bar */}
      <div className="flex items-center justify-between px-6 py-4 border-b border-gray-200 bg-white shrink-0">
        <div className="flex items-center gap-3">
          <Link to="/automation-rules">
            <button className="w-8 h-8 flex items-center justify-center rounded-lg border border-surface-border hover:bg-gray-50 text-gray-500">
              <ArrowLeft size={15} />
            </button>
          </Link>
          <div>
            <h1 className="text-lg font-bold text-gray-900">{isNew ? 'New Automation Rule' : `Edit: ${form.name || 'Untitled'}`}</h1>
            <p className="text-xs text-gray-500 mt-0.5">Workflow Builder</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Link to="/automation-rules"><Button variant="secondary" size="sm">Cancel</Button></Link>
          <Button variant="secondary" size="sm" onClick={() => handleSave(false)}>Save as Draft</Button>
          <Button size="sm" onClick={() => handleSave(true)}>Save &amp; Activate</Button>
        </div>
      </div>

      {/* Validation banner */}
      {hasErrors && (
        <div className="bg-red-50 border-b border-red-200 px-6 py-2 flex items-center gap-2 text-red-700 text-sm shrink-0">
          <X size={14} />
          {Object.values(errors).join(' · ')}
        </div>
      )}

      {/* Scrollable content */}
      <div className="flex-1 overflow-y-auto px-6 py-6 space-y-5">

        {/* ── 1 Basics ── */}
        <SectionCard number="1" title="Basics" subtitle="Name and module for this rule">
          <div className="grid grid-cols-2 gap-4">
            <div className="col-span-2">
              <FormField label="Rule Name" required error={errors.name}>
                <Input value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} placeholder="e.g. Expiry reminder – 3 days before" />
              </FormField>
            </div>
            <div className="col-span-2">
              <FormField label="Description">
                <Input value={form.description} onChange={e => setForm(f => ({ ...f, description: e.target.value }))} placeholder="Optional description" />
              </FormField>
            </div>
            <FormField label="Module">
              <Select value={form.module} onChange={e => setForm(f => ({
                ...f, module: e.target.value,
                trigger: { ...f.trigger, eventKey: '', dateField: '' },
                conditions: { ...f.conditions, rules: [] },
              }))}>
                {MODULE_LIST.map(m => <option key={m} value={m}>{m}</option>)}
              </Select>
            </FormField>
            <div className="flex items-center gap-3 pt-5">
              <button
                type="button"
                onClick={() => setForm(f => ({ ...f, active: !f.active }))}
                className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${form.active ? 'bg-brand-blue' : 'bg-gray-200'}`}
              >
                <span className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow ring-0 transition ${form.active ? 'translate-x-4' : 'translate-x-0'}`} />
              </button>
              <span className="text-sm text-gray-700">{form.active ? 'Active' : 'Draft (inactive)'}</span>
            </div>
          </div>
        </SectionCard>

        {/* ── 2 Trigger ── */}
        <SectionCard number="2" title="When — Trigger" subtitle="When should this rule fire?">
          <div className="space-y-4">
            {/* Trigger type radio */}
            <div className="grid grid-cols-3 gap-3">
              {[
                { type: 'event',    label: 'When an event happens', icon: <Zap size={16} className="text-purple-500" /> },
                { type: 'date',     label: 'Based on a date field',  icon: <Calendar size={16} className="text-blue-500" /> },
                { type: 'schedule', label: 'On a schedule',          icon: <AlarmClock size={16} className="text-emerald-500" /> },
              ].map(opt => (
                <label
                  key={opt.type}
                  className={`flex items-start gap-2.5 p-3 rounded-xl border-2 cursor-pointer transition-colors ${
                    form.trigger.type === opt.type ? 'border-brand-blue bg-blue-50/50' : 'border-gray-200 hover:border-gray-300'
                  }`}
                >
                  <input
                    type="radio"
                    name="triggerType"
                    value={opt.type}
                    checked={form.trigger.type === opt.type}
                    onChange={() => setTrigger({ type: opt.type })}
                    className="mt-0.5 shrink-0 accent-brand-blue"
                  />
                  <div className="flex flex-col gap-1">
                    {opt.icon}
                    <span className="text-xs font-semibold text-gray-700 leading-tight">{opt.label}</span>
                  </div>
                </label>
              ))}
            </div>

            {/* Event trigger options */}
            {form.trigger.type === 'event' && (
              <FormField label="Event" error={errors.eventKey}>
                <Select value={form.trigger.eventKey} onChange={e => setTrigger({ eventKey: e.target.value })}>
                  <option value="">— Select event —</option>
                  {eventKeys.map(e => <option key={e.key} value={e.key}>{e.label}</option>)}
                </Select>
              </FormField>
            )}

            {/* Date trigger options */}
            {form.trigger.type === 'date' && (
              <div className="flex items-end gap-3 flex-wrap">
                <FormField label="Days" error={errors.offsetDays}>
                  <Input type="number" min={0} value={form.trigger.offsetDays} onChange={e => setTrigger({ offsetDays: Number(e.target.value) })} className="w-24" />
                </FormField>
                <FormField label="Direction">
                  <Select value={form.trigger.direction} onChange={e => setTrigger({ direction: e.target.value })} className="w-28">
                    <option value="before">before</option>
                    <option value="after">after</option>
                  </Select>
                </FormField>
                <FormField label="Date Field" error={errors.dateField}>
                  <Select value={form.trigger.dateField} onChange={e => setTrigger({ dateField: e.target.value })} className="w-44">
                    <option value="">— Select field —</option>
                    {dateFields.map(d => <option key={d.key} value={d.key}>{d.label}</option>)}
                  </Select>
                </FormField>
              </div>
            )}

            {/* Schedule trigger options */}
            {form.trigger.type === 'schedule' && (
              <div className="flex items-end gap-3 flex-wrap">
                <FormField label="Frequency">
                  <Select value={form.trigger.schedule.frequency} onChange={e => setSchedule({ frequency: e.target.value })} className="w-32">
                    <option value="daily">Daily</option>
                    <option value="weekly">Weekly</option>
                  </Select>
                </FormField>
                <FormField label="Time">
                  <Input type="time" value={form.trigger.schedule.time} onChange={e => setSchedule({ time: e.target.value })} className="w-32" />
                </FormField>
                {form.trigger.schedule.frequency === 'weekly' && (
                  <FormField label="Weekday">
                    <Select value={form.trigger.schedule.weekday} onChange={e => setSchedule({ weekday: e.target.value })} className="w-32">
                      {['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'].map(d => <option key={d} value={d}>{d}</option>)}
                    </Select>
                  </FormField>
                )}
              </div>
            )}
          </div>
        </SectionCard>

        {/* ── 3 Conditions ── */}
        <SectionCard number="3" title="If — Conditions" subtitle="Filter which records this rule applies to (optional)">
          <div className="space-y-3">
            {form.conditions.rules.length > 1 && (
              <div className="flex items-center gap-2 text-sm text-gray-600">
                <span>Match</span>
                <select
                  value={form.conditions.match}
                  onChange={e => setForm(f => ({ ...f, conditions: { ...f.conditions, match: e.target.value } }))}
                  className="border border-gray-200 rounded-lg px-2.5 py-1 text-sm font-semibold text-brand-blue focus:outline-none focus:ring-2 focus:ring-brand-blue/30"
                >
                  <option value="all">All</option>
                  <option value="any">Any</option>
                </select>
                <span>of the following conditions:</span>
              </div>
            )}

            {form.conditions.rules.length === 0 && (
              <p className="text-sm text-gray-400 italic">No conditions — this rule applies to all {form.module.toLowerCase()} records.</p>
            )}

            {form.conditions.rules.map((cond, idx) => (
              <ConditionRow
                key={cond.id}
                cond={cond}
                module={form.module}
                onChange={c => updateCondition(idx, c)}
                onRemove={() => removeCondition(idx)}
              />
            ))}

            <button
              onClick={addCondition}
              className="flex items-center gap-1.5 text-sm text-brand-blue hover:text-blue-700 font-medium transition-colors"
            >
              <Plus size={14} /> Add Condition
            </button>
          </div>
        </SectionCard>

        {/* ── 4 Actions ── */}
        <SectionCard number="4" title="Then — Actions" subtitle="What should happen? Actions run in order.">
          <div className="space-y-3">
            {errors.actions && <p className="text-xs text-red-500">{errors.actions}</p>}

            {form.actions.length === 0 && (
              <p className="text-sm text-gray-400 italic">No actions yet — add at least one below.</p>
            )}

            {form.actions.map((action, idx) => (
              <ActionCard
                key={action.id}
                action={action}
                index={idx}
                total={form.actions.length}
                module={form.module}
                onChange={a => updateAction(idx, a)}
                onRemove={() => removeAction(idx)}
                onMoveUp={() => moveAction(idx, -1)}
                onMoveDown={() => moveAction(idx, 1)}
              />
            ))}

            {/* Add action */}
            <div className="relative">
              <button
                onClick={() => setAddActionOpen(o => !o)}
                className="flex items-center gap-1.5 text-sm text-brand-blue hover:text-blue-700 font-medium transition-colors"
              >
                <Plus size={14} /> Add Action
              </button>
              {addActionOpen && (
                <div className="absolute top-7 left-0 z-10 bg-white border border-gray-200 rounded-xl shadow-lg py-1 min-w-[200px]">
                  {ACTION_TYPES.map(t => (
                    <button
                      key={t.key}
                      onClick={() => addAction(t.key)}
                      className="w-full flex items-center gap-2.5 px-4 py-2.5 text-sm text-gray-700 hover:bg-gray-50 text-left transition-colors"
                    >
                      {ACTION_ICON[t.key]}
                      {t.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </SectionCard>

        {/* ── Summary ── */}
        <div className="bg-gradient-to-r from-brand-blue/5 to-purple-50 border border-brand-blue/20 rounded-xl px-5 py-4">
          <p className="text-xs font-bold text-gray-500 uppercase tracking-wide mb-1.5">Summary</p>
          <p className="text-sm text-gray-700 leading-relaxed">{summary}</p>
        </div>

        {/* ── Recent Runs (existing rule only) ── */}
        {!isNew && (
          <SectionCard number="5" title="Recent Runs" subtitle="Last 5 automation runs for this rule">
            <RecentRunsPanel ruleId={id} />
          </SectionCard>
        )}

        {/* Bottom padding */}
        <div className="h-4" />
      </div>

      {/* Fixed bottom bar */}
      <div className="flex items-center justify-between px-6 py-3 border-t border-gray-200 bg-white shrink-0">
        <Link to="/automation-rules" className="text-sm text-gray-500 hover:text-gray-700">← Back to Rules</Link>
        <div className="flex items-center gap-2">
          <Button variant="secondary" onClick={() => handleSave(false)}>Save as Draft</Button>
          <Button onClick={() => handleSave(true)}>Save &amp; Activate</Button>
        </div>
      </div>
    </div>
  )
}
