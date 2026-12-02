import { useState, useEffect, useRef } from 'react'
import {
  FileText, Plus, Edit2, ToggleLeft, ToggleRight,
  Smartphone, MessageSquare, Mail, Search, X, Info,
  CheckCircle2,
} from 'lucide-react'
import Button from '../components/ui/Button'
import Modal from '../components/ui/Modal'
import {
  getTemplates, saveTemplate, toggleTemplate, subscribeTemplates,
  EVENT_META,
} from '../data/notificationTemplatesStore'
import { render, TEMPLATE_VARS } from '../utils/templateRender'

// ── Constants ─────────────────────────────────────────────────────────────────

const CHANNELS = ['SMS', 'WhatsApp', 'Email']
const TYPES    = ['Transactional', 'Promotional']

const CHANNEL_ICON = {
  SMS:      Smartphone,
  WhatsApp: MessageSquare,
  Email:    Mail,
}
const CHANNEL_COLOR = {
  SMS:      'text-green-600 bg-green-50 border-green-200',
  WhatsApp: 'text-emerald-600 bg-emerald-50 border-emerald-200',
  Email:    'text-blue-600 bg-blue-50 border-blue-200',
}
const TYPE_COLOR = {
  Transactional: 'text-blue-700 bg-blue-50 border-blue-200',
  Promotional:   'text-orange-700 bg-orange-50 border-orange-200',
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
  channel: 'SMS',
  messageType: 'Transactional',
  subject: '',
  body: '',
  dltTemplateId: '',
  active: true,
}

function smsSegments(body) {
  if (!body) return 0
  return Math.ceil(body.length / 160)
}

// ── Chip row ──────────────────────────────────────────────────────────────────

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

// ── Editor Modal ──────────────────────────────────────────────────────────────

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
      dltTemplateId: form.dltTemplateId.trim() || null,
    })
    setSaved(true)
    setTimeout(() => { setSaved(false); onClose() }, 900)
  }

  const preview = render(form.body, SAMPLE_VARS)
  const charCount = form.body.length
  const segments  = smsSegments(form.body)

  const eventOptions = [
    { value: 'custom', label: 'Custom (Broadcast)' },
    ...Object.entries(EVENT_META).map(([k, v]) => ({ value: k, label: v.name })),
  ]

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={form.id ? 'Edit Template' : 'New Template'}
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
          {/* Name */}
          <div>
            <label className="block text-xs font-semibold text-gray-600 mb-1">Template Name *</label>
            <input
              className="w-full border border-surface-border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-blue/30"
              placeholder="e.g. Invoice Generated"
              value={form.name}
              onChange={e => set('name', e.target.value)}
            />
          </div>

          {/* Event + Channel + Type */}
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
              <select
                className="w-full border border-surface-border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-blue/30"
                value={form.channel}
                onChange={e => set('channel', e.target.value)}
              >
                {CHANNELS.map(c => <option key={c}>{c}</option>)}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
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
            {form.channel === 'SMS' && (
              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1">DLT Template ID</label>
                <input
                  className="w-full border border-surface-border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-blue/30"
                  placeholder="DLT-XXX-001"
                  value={form.dltTemplateId}
                  onChange={e => set('dltTemplateId', e.target.value)}
                />
              </div>
            )}
          </div>

          {/* Subject (Email only) */}
          {form.channel === 'Email' && (
            <div>
              <label className="block text-xs font-semibold text-gray-600 mb-1">Subject</label>
              <input
                className="w-full border border-surface-border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-blue/30"
                placeholder="e.g. Invoice #{invoice_no} Generated"
                value={form.subject}
                onChange={e => set('subject', e.target.value)}
              />
            </div>
          )}

          {/* Body */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-xs font-semibold text-gray-600">Message Body *</label>
              {form.channel === 'SMS' && (
                <span className="text-[11px] text-gray-400">
                  {charCount} chars · {segments} segment{segments !== 1 ? 's' : ''}
                </span>
              )}
            </div>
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

          {form.channel === 'Email' ? (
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
          ) : form.channel === 'WhatsApp' ? (
            <div className="bg-[#e5ddd5] rounded-xl p-4 min-h-[160px]">
              <div className="bg-white rounded-xl rounded-tl-none px-4 py-3 shadow-sm max-w-[90%]">
                <pre className="whitespace-pre-wrap font-sans text-sm text-gray-800 leading-relaxed">
                  {preview || <span className="text-gray-300 italic">No body yet…</span>}
                </pre>
                <p className="text-[10px] text-gray-400 text-right mt-1">12:34 PM ✓✓</p>
              </div>
            </div>
          ) : (
            <div className="bg-gray-50 border border-surface-border rounded-xl p-4">
              <div className="flex items-start gap-2.5">
                <div className="w-8 h-8 rounded-full bg-green-100 flex items-center justify-center shrink-0">
                  <Smartphone size={14} className="text-green-600" />
                </div>
                <div className="flex-1">
                  <p className="text-xs font-semibold text-gray-700 mb-1">SMS Preview</p>
                  <p className="text-sm text-gray-700 leading-relaxed">
                    {preview || <span className="text-gray-300 italic">No body yet…</span>}
                  </p>
                  {form.body.length > 0 && (
                    <p className="text-[10px] text-gray-400 mt-2">
                      {charCount} / {segments * 160} chars · {segments} SMS segment{segments !== 1 ? 's' : ''}
                    </p>
                  )}
                </div>
              </div>
            </div>
          )}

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

// ── Page ──────────────────────────────────────────────────────────────────────

export default function MessageTemplates() {
  const [templates, setTemplates] = useState(getTemplates)
  const [search, setSearch]       = useState('')
  const [filterChannel, setFilterChannel] = useState('All')
  const [filterType, setFilterType]       = useState('All')
  const [editorOpen, setEditorOpen]       = useState(false)
  const [editing, setEditing]             = useState(null)

  useEffect(() => {
    return subscribeTemplates(setTemplates)
  }, [])

  const filtered = templates.filter(t => {
    if (filterChannel !== 'All' && t.channel !== filterChannel) return false
    if (filterType    !== 'All' && t.messageType !== filterType) return false
    if (search) {
      const q = search.toLowerCase()
      return (
        t.name.toLowerCase().includes(q) ||
        t.eventKey.toLowerCase().includes(q) ||
        t.body.toLowerCase().includes(q)
      )
    }
    return true
  })

  const openNew  = () => { setEditing(null);  setEditorOpen(true) }
  const openEdit = (t) => { setEditing(t);    setEditorOpen(true) }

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
        <Button icon={<Plus size={15} />} onClick={openNew}>New Template</Button>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-2.5">
        <div className="relative flex-1 min-w-[200px] max-w-xs">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            className="w-full pl-8 pr-3 py-2 text-sm border border-surface-border rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-blue/30"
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
          value={filterChannel}
          onChange={e => setFilterChannel(e.target.value)}
        >
          <option value="All">All Channels</option>
          {CHANNELS.map(c => <option key={c}>{c}</option>)}
        </select>

        <select
          className="border border-surface-border rounded-lg px-3 py-2 text-sm focus:outline-none"
          value={filterType}
          onChange={e => setFilterType(e.target.value)}
        >
          <option value="All">All Types</option>
          {TYPES.map(t => <option key={t}>{t}</option>)}
        </select>

        <span className="text-xs text-gray-400 ml-auto">
          {filtered.length} of {templates.length} templates
        </span>
      </div>

      {/* Table */}
      <div className="bg-white rounded-xl border border-surface-border shadow-card overflow-hidden">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-gray-50/80 border-b border-surface-border">
              <th className="text-left px-5 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wide">Name / Event</th>
              <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wide">Channel</th>
              <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wide">Type</th>
              <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wide">Preview</th>
              <th className="px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wide text-center">Active</th>
              <th className="px-4 py-3" />
            </tr>
          </thead>
          <tbody className="divide-y divide-surface-border">
            {filtered.length === 0 && (
              <tr>
                <td colSpan={6} className="px-5 py-10 text-center text-sm text-gray-400">
                  No templates match your filters.
                </td>
              </tr>
            )}
            {filtered.map(t => {
              const ChanIcon = CHANNEL_ICON[t.channel]
              const eventLabel = t.eventKey === 'custom'
                ? 'Custom (Broadcast)'
                : (EVENT_META[t.eventKey]?.name ?? t.eventKey)
              return (
                <tr key={t.id} className="hover:bg-gray-50/50 transition-colors">
                  <td className="px-5 py-3.5">
                    <p className="font-medium text-gray-800 leading-tight">{t.name}</p>
                    <p className="text-xs text-gray-400 mt-0.5">{eventLabel}</p>
                  </td>
                  <td className="px-4 py-3.5">
                    <span className={`inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1 rounded-full border ${CHANNEL_COLOR[t.channel]}`}>
                      <ChanIcon size={11} />
                      {t.channel}
                    </span>
                  </td>
                  <td className="px-4 py-3.5">
                    <span className={`inline-flex items-center text-xs font-medium px-2.5 py-1 rounded-full border ${TYPE_COLOR[t.messageType]}`}>
                      {t.messageType}
                    </span>
                  </td>
                  <td className="px-4 py-3.5 max-w-[280px]">
                    <p className="text-xs text-gray-500 truncate leading-relaxed">
                      {t.body.slice(0, 90)}{t.body.length > 90 ? '…' : ''}
                    </p>
                  </td>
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
                  <td className="px-4 py-3.5 text-right">
                    <button
                      onClick={() => openEdit(t)}
                      className="p-1.5 rounded-lg hover:bg-gray-100 text-gray-400 hover:text-gray-600 transition-colors"
                    >
                      <Edit2 size={14} />
                    </button>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      {/* Editor Modal */}
      <TemplateEditor
        isOpen={editorOpen}
        onClose={() => setEditorOpen(false)}
        initial={editing}
      />
    </div>
  )
}
