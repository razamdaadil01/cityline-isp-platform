import { useState, useEffect, useRef } from 'react'
import { useSearchParams } from 'react-router-dom'
import {
  FileText, Plus, Edit2, ToggleLeft, ToggleRight,
  Smartphone, MessageSquare, Mail, Search, X, Info,
  CheckCircle2, RefreshCw, Eye, MapPin, Trash2, AlertCircle,
} from 'lucide-react'
import Button from '../components/ui/Button'
import Modal from '../components/ui/Modal'
import {
  getTemplates, saveTemplate, toggleTemplate, deleteTemplate,
  subscribeTemplates, syncFromProvider, saveVariableMap,
  EVENT_META,
} from '../data/notificationTemplatesStore'
import { render, TEMPLATE_VARS } from '../utils/templateRender'

// ── Constants ─────────────────────────────────────────────────────────────────

const CHANNELS = ['Email', 'SMS', 'WhatsApp']
const TYPES    = ['Transactional', 'Promotional']

const CHANNEL_ICON = {
  SMS:      Smartphone,
  WhatsApp: MessageSquare,
  Email:    Mail,
}
const TYPE_COLOR = {
  Transactional: 'text-blue-700 bg-blue-50 border-blue-200',
  Promotional:   'text-orange-700 bg-orange-50 border-orange-200',
}
const APPROVAL_COLOR = {
  Approved: 'text-green-700 bg-green-50 border-green-200',
  Pending:  'text-amber-700 bg-amber-50 border-amber-200',
  Rejected: 'text-red-700 bg-red-50 border-red-200',
}

const SAMPLE_VARS = {
  customer_name: 'Rahul Sharma',
  customer_id:   'CL-1042',
  plan:          '50 Mbps Unlimited',
  amount:        '799',
  invoice_no:    'INV-2024-0051',
  due_date:      '25 Dec 2024',
  expiry_date:   '31 Dec 2024',
  ticket_no:     'TKT-9801',
  payment_link:  'https://pay.cityline.in/abc123',
  company_name:  'Cityline Networks',
}

const EMPTY_FORM = {
  id: null,
  name: '',
  eventKey: 'custom',
  channel: 'Email',
  messageType: 'Transactional',
  subject: '',
  body: '',
  dltTemplateId: '',
  active: true,
}

function fmtDateTime(iso) {
  if (!iso) return '—'
  return new Date(iso).toLocaleString('en-IN', {
    day: '2-digit', month: 'short', year: 'numeric',
    hour: '2-digit', minute: '2-digit',
  })
}

function extractProviderPlaceholders(body) {
  if (!body) return []
  const regex = /\{\{(\d+)\}\}|\{#([^#]+)#\}/g
  const seen = new Set()
  const phs = []
  let match
  while ((match = regex.exec(body)) !== null) {
    const ph = match[0]
    if (!seen.has(ph)) { seen.add(ph); phs.push(ph) }
  }
  return phs
}

function formatVarLabel(v) {
  return v.split('_').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ')
}

function parseBodyParts(body) {
  const parts = []
  const regex = /\{([^{}]+)\}/g
  let last = 0
  let match
  while ((match = regex.exec(body)) !== null) {
    if (match.index > last) parts.push({ type: 'text', value: body.slice(last, match.index) })
    parts.push({ type: 'var', value: match[1] })
    last = match.index + match[0].length
  }
  if (last < body.length) parts.push({ type: 'text', value: body.slice(last) })
  return parts
}

// ── Preview chips cell ────────────────────────────────────────────────────────

function PreviewCell({ body }) {
  const fullText = body.replace(/\{([^{}]+)\}/g, (_, v) => `[${formatVarLabel(v)}]`)
  const parts = parseBodyParts(body)

  return (
    <div className="max-w-[280px] overflow-hidden whitespace-nowrap" title={fullText}>
      <span className="inline-flex items-baseline gap-0.5">
        {parts.map((p, i) =>
          p.type === 'text'
            ? <span key={i} className="text-xs text-gray-500">{p.value}</span>
            : <span key={i} className="inline-flex items-center text-[10px] font-medium px-1.5 py-px rounded bg-gray-100 text-gray-500 border border-gray-200 leading-tight mx-px">
                {`[${formatVarLabel(p.value)}]`}
              </span>
        )}
      </span>
    </div>
  )
}

// ── Chip row (for editor) ─────────────────────────────────────────────────────

function VarChips({ onInsert }) {
  return (
    <div className="flex flex-wrap gap-1.5 mt-1">
      {TEMPLATE_VARS.map(v => (
        <button
          key={v}
          type="button"
          onClick={() => onInsert(v)}
          className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-blue-50 border border-blue-200 text-blue-700 hover:bg-blue-100 transition-colors"
        >
          {`{${v}}`}
        </button>
      ))}
    </div>
  )
}

// ── Email Editor Modal ────────────────────────────────────────────────────────

function TemplateEditor({ isOpen, onClose, initial }) {
  const [form, setForm] = useState(EMPTY_FORM)
  const [saved, setSaved] = useState(false)
  const textareaRef = useRef(null)

  useEffect(() => {
    if (isOpen) {
      setForm(initial ?? EMPTY_FORM)
      setSaved(false)
    }
  }, [isOpen, initial])

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }))

  const insertVar = (varName) => {
    const ta = textareaRef.current
    if (!ta) return
    const start = ta.selectionStart
    const end   = ta.selectionEnd
    const text  = form.body
    const inserted = text.slice(0, start) + `{${varName}}` + text.slice(end)
    set('body', inserted)
    setTimeout(() => {
      ta.focus()
      const pos = start + varName.length + 2
      ta.setSelectionRange(pos, pos)
    }, 0)
  }

  const handleSave = () => {
    if (!form.name.trim() || !form.body.trim()) return
    saveTemplate({
      ...form,
      name: form.name.trim(),
      body: form.body.trim(),
      subject: form.subject.trim(),
      dltTemplateId: null,
      source: 'platform',
      approvalStatus: null,
      providerTemplateId: null,
      lastSyncedAt: null,
      variableMap: null,
    })
    setSaved(true)
    setTimeout(() => { setSaved(false); onClose() }, 900)
  }

  const preview = render(form.body, SAMPLE_VARS)

  const eventOptions = [
    { value: 'custom', label: 'Custom (Broadcast)' },
    ...Object.entries(EVENT_META).map(([k, v]) => ({ value: k, label: v.name })),
  ]

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={form.id ? 'Edit Email Template' : 'New Email Template'}
      size="xl"
      footer={
        <div className="flex items-center gap-3 justify-end">
          {saved && (
            <span className="flex items-center gap-1.5 text-xs font-medium text-green-600">
              <CheckCircle2 size={13} /> Saved!
            </span>
          )}
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button onClick={handleSave} disabled={!form.name.trim() || !form.body.trim()}>
            {form.id ? 'Save Changes' : 'Add Template'}
          </Button>
        </div>
      }
    >
      <div className="grid grid-cols-2 gap-4">
        {/* Left column — form */}
        <div className="space-y-3">
          <div>
            <label className="block text-xs font-semibold text-gray-600 mb-1">Template Name *</label>
            <input
              className="w-full border border-surface-border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-blue/30"
              placeholder="e.g. Invoice Generated"
              value={form.name}
              onChange={e => set('name', e.target.value)}
            />
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-xs font-semibold text-gray-600 mb-1">Event</label>
              <select
                className="w-full border border-surface-border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-blue/30"
                value={form.eventKey}
                onChange={e => set('eventKey', e.target.value)}
              >
                {eventOptions.map(o => (
                  <option key={o.value} value={o.value}>{o.label}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-600 mb-1">Channel</label>
              <div className="flex items-center gap-2 border border-surface-border rounded-lg px-3 py-2 bg-blue-50/60">
                <Mail size={13} className="text-blue-600" />
                <span className="text-sm font-medium text-blue-700">Email</span>
              </div>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-gray-600 mb-1">Message Type</label>
            <select
              className="w-full border border-surface-border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-blue/30"
              value={form.messageType}
              onChange={e => set('messageType', e.target.value)}
            >
              {TYPES.map(t => <option key={t}>{t}</option>)}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-gray-600 mb-1">Subject</label>
            <input
              className="w-full border border-surface-border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-blue/30"
              placeholder="e.g. Invoice #{invoice_no} Generated"
              value={form.subject}
              onChange={e => set('subject', e.target.value)}
            />
          </div>

          <div>
            <label className="text-xs font-semibold text-gray-600 block mb-1">Message Body *</label>
            <textarea
              ref={textareaRef}
              rows={6}
              className="w-full border border-surface-border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-blue/30 resize-none font-mono"
              placeholder="Type your message… click a variable chip below to insert it at the cursor."
              value={form.body}
              onChange={e => set('body', e.target.value)}
            />
            <VarChips onInsert={insertVar} />
          </div>
        </div>

        {/* Right column — live preview */}
        <div className="space-y-3">
          <p className="text-xs font-semibold text-gray-600">Live Preview</p>
          <div className="text-[11px] text-gray-400 flex items-center gap-1.5">
            <Info size={11} className="shrink-0" />
            Showing sample values for variables
          </div>

          <div className="border border-surface-border rounded-xl overflow-hidden text-sm">
            <div className="bg-gray-50 px-4 py-2.5 border-b border-surface-border">
              <span className="text-xs text-gray-400 font-medium">From:</span>
              <span className="ml-2 text-gray-600">noreply@cityline.in</span>
            </div>
            {form.subject && (
              <div className="bg-gray-50 px-4 py-2.5 border-b border-surface-border">
                <span className="text-xs text-gray-400 font-medium">Subject:</span>
                <span className="ml-2 text-gray-700 font-medium">
                  {render(form.subject, SAMPLE_VARS)}
                </span>
              </div>
            )}
            <div className="p-4">
              <pre className="whitespace-pre-wrap font-sans text-sm text-gray-700 leading-relaxed">
                {preview || <span className="text-gray-300 italic">No body yet…</span>}
              </pre>
            </div>
          </div>

          <div className="flex items-center gap-3 pt-1">
            <span className="text-xs font-semibold text-gray-600">Active</span>
            <button
              type="button"
              onClick={() => set('active', !form.active)}
              className={`relative w-10 h-5 rounded-full transition-colors duration-200 ${form.active ? 'bg-brand-blue' : 'bg-gray-200'}`}
            >
              <span className={`absolute top-0.5 left-0.5 w-4 h-4 bg-white rounded-full shadow transition-transform duration-200 ${form.active ? 'translate-x-5' : 'translate-x-0'}`} />
            </button>
          </div>
        </div>
      </div>
    </Modal>
  )
}

// ── View Modal (read-only for provider templates) ─────────────────────────────

function ViewModal({ isOpen, onClose, template }) {
  if (!template) return null
  const preview = render(template.body, SAMPLE_VARS)

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="View Template" size="lg">
      <div className="space-y-4">
        <div className="grid grid-cols-3 gap-3 p-3 bg-gray-50 rounded-xl border border-surface-border text-sm">
          <div>
            <p className="text-xs text-gray-400 mb-0.5">Provider Template ID</p>
            <p className="font-mono font-medium text-gray-700 text-xs">{template.providerTemplateId ?? '—'}</p>
          </div>
          <div>
            <p className="text-xs text-gray-400 mb-0.5">Approval Status</p>
            <span className={`inline-flex items-center text-xs font-semibold px-2 py-0.5 rounded-full border ${APPROVAL_COLOR[template.approvalStatus] ?? 'bg-gray-50 border-gray-200 text-gray-600'}`}>
              {template.approvalStatus ?? '—'}
            </span>
          </div>
          <div>
            <p className="text-xs text-gray-400 mb-0.5">Last Synced</p>
            <p className="text-xs text-gray-600">{fmtDateTime(template.lastSyncedAt)}</p>
          </div>
        </div>

        <div>
          <p className="text-xs font-semibold text-gray-600 mb-1">Message Body</p>
          <pre className="bg-gray-50 rounded-xl p-3 text-sm text-gray-700 whitespace-pre-wrap font-sans border border-surface-border leading-relaxed">
            {template.body}
          </pre>
        </div>

        <div>
          <p className="text-xs font-semibold text-gray-600 mb-1 flex items-center gap-1.5">
            Preview
            <span className="text-[11px] font-normal text-gray-400">(with sample values)</span>
          </p>
          <pre className="bg-blue-50 rounded-xl p-3 text-sm text-gray-700 whitespace-pre-wrap font-sans border border-blue-100 leading-relaxed">
            {preview || <span className="text-gray-400 italic">No preview available</span>}
          </pre>
        </div>

        <div className="flex justify-end">
          <Button variant="secondary" onClick={onClose}>Close</Button>
        </div>
      </div>
    </Modal>
  )
}

// ── Map to Event Modal ────────────────────────────────────────────────────────

function MapToEventModal({ isOpen, onClose, template }) {
  const [selectedEvent, setSelectedEvent] = useState('')
  const [varMappings, setVarMappings] = useState({})

  useEffect(() => {
    if (isOpen && template) {
      setSelectedEvent(template.eventKey ?? '')
      const phs = extractProviderPlaceholders(template.body)
      const initial = {}
      phs.forEach(ph => { initial[ph] = template.variableMap?.[ph] ?? '' })
      setVarMappings(initial)
    }
  }, [isOpen, template])

  if (!template) return null

  const eventOptions = [
    { value: 'custom', label: 'Custom (Broadcast)' },
    ...Object.entries(EVENT_META).map(([k, v]) => ({ value: k, label: v.name })),
  ]

  const placeholders = extractProviderPlaceholders(template.body)

  const handleSave = () => {
    if (!selectedEvent) return
    saveVariableMap(template.id, selectedEvent, varMappings)
    onClose()
  }

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Map to Event" size="sm">
      <div className="space-y-4">
        <div>
          <label className="block text-xs font-semibold text-gray-600 mb-1">Event *</label>
          <select
            className="w-full border border-surface-border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-blue/30"
            value={selectedEvent}
            onChange={e => setSelectedEvent(e.target.value)}
          >
            <option value="">— Select event —</option>
            {eventOptions.map(o => (
              <option key={o.value} value={o.value}>{o.label}</option>
            ))}
          </select>
        </div>

        <div>
          <p className="text-xs font-semibold text-gray-600 mb-1">Template Body</p>
          <pre className="bg-gray-50 rounded-lg p-3 text-xs text-gray-600 whitespace-pre-wrap font-mono max-h-28 overflow-y-auto border border-surface-border">
            {template.body}
          </pre>
        </div>

        {placeholders.length > 0 && (
          <div>
            <p className="text-xs font-semibold text-gray-600 mb-2">Map Variables</p>
            <div className="space-y-2">
              {placeholders.map(ph => (
                <div key={ph} className="flex items-center gap-2">
                  <code className="shrink-0 text-xs bg-amber-50 border border-amber-200 text-amber-700 px-2 py-1 rounded font-mono">{ph}</code>
                  <span className="text-gray-400 text-xs">→</span>
                  <select
                    className="flex-1 border border-surface-border rounded-lg px-2 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-brand-blue/30"
                    value={varMappings[ph] ?? ''}
                    onChange={e => setVarMappings(m => ({ ...m, [ph]: e.target.value }))}
                  >
                    <option value="">— skip —</option>
                    {TEMPLATE_VARS.map(v => <option key={v} value={v}>{v}</option>)}
                  </select>
                </div>
              ))}
            </div>
          </div>
        )}

        {placeholders.length === 0 && (
          <div className="flex items-center gap-2 p-2.5 bg-green-50 border border-green-200 rounded-lg">
            <CheckCircle2 size={13} className="text-green-500 shrink-0" />
            <p className="text-xs text-green-700">This template already uses our variable format — no remapping needed.</p>
          </div>
        )}

        <div className="flex justify-end gap-2 pt-1">
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button onClick={handleSave} disabled={!selectedEvent}>Save Mapping</Button>
        </div>
      </div>
    </Modal>
  )
}

// ── Page ──────────────────────────────────────────────────────────────────────

export default function MessageTemplates() {
  const [searchParams, setSearchParams] = useSearchParams()
  const activeChannel = searchParams.get('channel') ?? 'Email'

  const [templates, setTemplates]           = useState(getTemplates)
  const [search, setSearch]                 = useState('')
  const [filterType, setFilterType]         = useState('All')
  const [filterNotMapped, setFilterNotMapped] = useState(false)
  const [editorOpen, setEditorOpen]         = useState(false)
  const [editing, setEditing]               = useState(null)
  const [viewTemplate, setViewTemplate]     = useState(null)
  const [mapTemplate, setMapTemplate]       = useState(null)
  const [deleteId, setDeleteId]             = useState(null)
  const [toast, setToast]                   = useState(null)

  useEffect(() => {
    return subscribeTemplates(setTemplates)
  }, [])

  useEffect(() => {
    setFilterNotMapped(false)
  }, [activeChannel])

  const showToast = (msg) => {
    setToast(msg)
    setTimeout(() => setToast(null), 3500)
  }

  const setActiveChannel = (ch) => setSearchParams({ channel: ch })
  const countFor = (ch) => templates.filter(t => t.channel === ch).length

  const tabTemplates = templates.filter(t => t.channel === activeChannel)

  const filtered = tabTemplates.filter(t => {
    if (filterType !== 'All' && t.messageType !== filterType) return false
    if (filterNotMapped && t.eventKey) return false
    if (search) {
      const q = search.toLowerCase()
      return (
        t.name.toLowerCase().includes(q) ||
        (t.eventKey ?? '').toLowerCase().includes(q) ||
        t.body.toLowerCase().includes(q) ||
        (t.providerTemplateId ?? '').toLowerCase().includes(q)
      )
    }
    return true
  })

  const approvedCount  = tabTemplates.filter(t => t.approvalStatus === 'Approved').length
  const notMappedCount = tabTemplates.filter(t => !t.eventKey).length

  const lastSynced = tabTemplates.reduce((max, t) => {
    if (!t.lastSyncedAt) return max
    return !max || t.lastSyncedAt > max ? t.lastSyncedAt : max
  }, null)

  const openNew  = () => { setEditing(null); setEditorOpen(true) }
  const openEdit = (t) => { setEditing(t);   setEditorOpen(true) }

  const handleSync = () => {
    syncFromProvider()
    showToast('Synced 2 new templates from provider')
  }

  const handleDelete = (id) => {
    deleteTemplate(id)
    setDeleteId(null)
  }

  const isProviderTab = activeChannel !== 'Email'

  return (
    <div className="p-6 space-y-5">
      {/* Header */}
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div>
          <div className="flex items-center gap-2.5 mb-0.5">
            <FileText size={20} className="text-brand-blue" />
            <h1 className="text-xl font-bold text-gray-900">Message Templates</h1>
          </div>
          <p className="text-sm text-gray-500">
            Manage SMS, WhatsApp and Email templates for automated notifications and broadcasts
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          {activeChannel === 'Email' ? (
            <Button icon={<Plus size={15} />} onClick={openNew}>New Template</Button>
          ) : (
            <>
              {lastSynced && (
                <span className="text-xs text-gray-400">
                  Last synced: {fmtDateTime(lastSynced)}
                </span>
              )}
              <Button
                variant="secondary"
                icon={<RefreshCw size={14} />}
                onClick={handleSync}
              >
                Sync from Provider
              </Button>
            </>
          )}
        </div>
      </div>

      {/* Tabs + search/filter row */}
      <div className="flex items-center gap-2.5 flex-wrap">
        {/* Channel tabs */}
        <div className="flex border border-surface-border rounded-lg overflow-hidden text-sm">
          {CHANNELS.map(ch => {
            const Icon = CHANNEL_ICON[ch]
            const count = countFor(ch)
            const isActive = activeChannel === ch
            return (
              <button
                key={ch}
                onClick={() => setActiveChannel(ch)}
                className={`flex items-center gap-1.5 px-4 py-2 font-medium transition-colors border-r last:border-r-0 border-surface-border ${
                  isActive
                    ? 'bg-brand-blue text-white'
                    : 'bg-white text-gray-600 hover:bg-gray-50'
                }`}
              >
                <Icon size={13} />
                {ch}
                <span className={`text-[11px] px-1.5 py-0.5 rounded-full font-semibold leading-none ${
                  isActive ? 'bg-white/20 text-white' : 'bg-gray-100 text-gray-500'
                }`}>{count}</span>
              </button>
            )
          })}
        </div>

        {/* Search + type filter — right-aligned */}
        <div className="ml-auto flex items-center gap-2">
          <div className="relative">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <input
              className="pl-8 pr-8 py-2 text-sm border border-surface-border rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-blue/30 w-52"
              placeholder="Search templates…"
              value={search}
              onChange={e => setSearch(e.target.value)}
            />
            {search && (
              <button onClick={() => setSearch('')} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600">
                <X size={13} />
              </button>
            )}
          </div>

          <select
            className="border border-surface-border rounded-lg px-3 py-2 text-sm focus:outline-none"
            value={filterType}
            onChange={e => setFilterType(e.target.value)}
          >
            <option value="All">All Types</option>
            {TYPES.map(t => <option key={t}>{t}</option>)}
          </select>
        </div>
      </div>

      {/* KPI line — SMS/WA tabs only */}
      {isProviderTab && (
        <div className="flex items-center gap-2 text-xs">
          <span className="text-gray-500">{approvedCount} approved</span>
          <span className="text-gray-300">·</span>
          <button
            onClick={() => setFilterNotMapped(f => !f)}
            className={`font-medium underline underline-offset-2 transition-colors ${
              filterNotMapped ? 'text-amber-600' : 'text-gray-500 hover:text-amber-600'
            }`}
          >
            {notMappedCount} not mapped
          </button>
          {filterNotMapped && (
            <button
              onClick={() => setFilterNotMapped(false)}
              className="text-gray-400 hover:text-gray-600"
              title="Clear filter"
            >
              <X size={11} />
            </button>
          )}
        </div>
      )}

      {/* Gray info line — SMS/WA tabs only */}
      {isProviderTab && (
        <div className="flex items-center gap-1.5 text-xs text-gray-400">
          <Info size={12} className="shrink-0" />
          <span>
            {activeChannel} templates are read-only, synced from the provider.
            Use <strong className="font-medium text-gray-500">Map to Event</strong> to link a template to a notification trigger.
          </span>
        </div>
      )}

      {/* Table */}
      <div className="bg-white rounded-xl border border-surface-border shadow-card overflow-hidden">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-gray-50/80 border-b border-surface-border">
              <th className="text-left px-5 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wide">Template</th>
              <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wide">Type</th>
              {isProviderTab && (
                <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wide">Status</th>
              )}
              <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wide">Preview</th>
              <th className="px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wide text-center">Active</th>
              <th className="px-4 py-3" />
            </tr>
          </thead>
          <tbody className="divide-y divide-surface-border">
            {filtered.length === 0 && (
              <tr>
                <td colSpan={isProviderTab ? 6 : 5} className="px-5 py-12 text-center text-sm text-gray-400">
                  {search || filterType !== 'All' || filterNotMapped
                    ? 'No templates match your filters.'
                    : activeChannel === 'Email'
                      ? 'No email templates yet. Click New Template to create one.'
                      : `No ${activeChannel} templates yet. Click Sync from Provider.`
                  }
                </td>
              </tr>
            )}
            {filtered.map(t => (
              <tr key={t.id} className="hover:bg-gray-50/50 transition-colors">
                {/* Template name + sub-label */}
                <td className="px-5 py-3.5">
                  <p className="font-medium text-gray-800 leading-tight">{t.name}</p>
                  {activeChannel === 'Email'
                    ? t.subject && (
                        <p className="text-xs text-gray-400 mt-0.5 truncate max-w-[260px]">{t.subject}</p>
                      )
                    : t.providerTemplateId && (
                        <p className="text-[11px] font-mono text-gray-400 mt-0.5 truncate max-w-[200px]">{t.providerTemplateId}</p>
                      )
                  }
                </td>

                {/* Type */}
                <td className="px-4 py-3.5">
                  <span className={`inline-flex items-center text-xs font-medium px-2.5 py-1 rounded-full border ${TYPE_COLOR[t.messageType]}`}>
                    {t.messageType}
                  </span>
                </td>

                {/* Status — provider tabs only */}
                {isProviderTab && (
                  <td className="px-4 py-3.5">
                    {!t.eventKey ? (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-700">
                        <AlertCircle size={10} />
                        Not mapped
                      </span>
                    ) : t.approvalStatus ? (
                      <span className={`inline-flex items-center text-xs font-semibold px-2 py-0.5 rounded-full border ${APPROVAL_COLOR[t.approvalStatus] ?? 'bg-gray-50 border-gray-200 text-gray-500'}`}>
                        {t.approvalStatus}
                      </span>
                    ) : null}
                  </td>
                )}

                {/* Preview chips */}
                <td className="px-4 py-3.5">
                  <PreviewCell body={t.body} />
                </td>

                {/* Active toggle */}
                <td className="px-4 py-3.5 text-center">
                  <button
                    onClick={() => toggleTemplate(t.id)}
                    className="inline-flex"
                    title={t.active ? 'Disable' : 'Enable'}
                  >
                    {t.active
                      ? <ToggleRight size={22} className="text-brand-blue" />
                      : <ToggleLeft  size={22} className="text-gray-300" />
                    }
                  </button>
                </td>

                {/* Actions */}
                <td className="px-4 py-3.5">
                  <div className="flex items-center justify-end gap-0.5">
                    {isProviderTab ? (
                      <>
                        <button
                          onClick={() => setViewTemplate(t)}
                          className="group flex items-center gap-1 px-2 py-1.5 rounded-lg hover:bg-gray-100 text-gray-400 hover:text-gray-600 transition-all"
                          title="View"
                        >
                          <Eye size={14} />
                          <span className="text-xs font-medium max-w-0 overflow-hidden group-hover:max-w-xs transition-all duration-150 whitespace-nowrap">View</span>
                        </button>
                        <button
                          onClick={() => setMapTemplate(t)}
                          className="group flex items-center gap-1 px-2 py-1.5 rounded-lg hover:bg-blue-50 text-gray-400 hover:text-brand-blue transition-all"
                          title="Map to Event"
                        >
                          <MapPin size={14} />
                          <span className="text-xs font-medium max-w-0 overflow-hidden group-hover:max-w-xs transition-all duration-150 whitespace-nowrap">Map</span>
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          onClick={() => openEdit(t)}
                          className="group flex items-center gap-1 px-2 py-1.5 rounded-lg hover:bg-gray-100 text-gray-400 hover:text-gray-600 transition-all"
                          title="Edit"
                        >
                          <Edit2 size={14} />
                          <span className="text-xs font-medium max-w-0 overflow-hidden group-hover:max-w-xs transition-all duration-150 whitespace-nowrap">Edit</span>
                        </button>
                        <button
                          onClick={() => setDeleteId(t.id)}
                          className="group flex items-center gap-1 px-2 py-1.5 rounded-lg hover:bg-red-50 text-gray-400 hover:text-red-500 transition-all"
                          title="Delete"
                        >
                          <Trash2 size={14} />
                          <span className="text-xs font-medium max-w-0 overflow-hidden group-hover:max-w-xs transition-all duration-150 whitespace-nowrap">Delete</span>
                        </button>
                      </>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Email Editor Modal */}
      <TemplateEditor
        isOpen={editorOpen}
        onClose={() => setEditorOpen(false)}
        initial={editing}
      />

      {/* View Modal */}
      <ViewModal
        isOpen={!!viewTemplate}
        onClose={() => setViewTemplate(null)}
        template={viewTemplate}
      />

      {/* Map to Event Modal */}
      <MapToEventModal
        isOpen={!!mapTemplate}
        onClose={() => setMapTemplate(null)}
        template={mapTemplate}
      />

      {/* Delete confirm */}
      {deleteId && (
        <Modal
          isOpen
          onClose={() => setDeleteId(null)}
          title="Delete Template"
          size="sm"
          footer={
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setDeleteId(null)}>Cancel</Button>
              <Button variant="danger" onClick={() => handleDelete(deleteId)}>Delete</Button>
            </div>
          }
        >
          <p className="text-sm text-gray-600">Are you sure you want to delete this template? This cannot be undone.</p>
        </Modal>
      )}

      {/* Toast */}
      {toast && (
        <div className="fixed bottom-6 right-6 bg-gray-900 text-white text-sm px-4 py-2.5 rounded-xl shadow-lg z-50 flex items-center gap-2">
          <CheckCircle2 size={14} className="text-green-400" />
          {toast}
        </div>
      )}
    </div>
  )
}
