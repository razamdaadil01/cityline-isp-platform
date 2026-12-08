import { useState, useEffect } from 'react'
import {
  Plus, Trash2, ChevronUp, ChevronDown, GripVertical,
  Save, CheckCircle, Type, Hash, Phone, Mail, List,
  ToggleLeft, Calendar, Upload, AlignLeft, ExternalLink,
  Link2, Code2, X,
} from 'lucide-react'
import Button from '../components/ui/Button'
import { FormField, Input, Select } from '../components/ui/FormInputs'
import { getFormModules, setFormModule, setFormModuleConfig, subscribeFormModules } from '../data/customFormStore'
import { getLeads, subscribeLeads } from '../data/leadsStore'

const FIELD_TYPES = [
  'Text', 'Number', 'Phone', 'Email', 'Dropdown',
  'Multi-select', 'Date', 'Yes/No Toggle', 'File Upload', 'Textarea',
]

const FIELD_TYPE_ICON = {
  'Text': Type, 'Number': Hash, 'Phone': Phone, 'Email': Mail,
  'Dropdown': List, 'Multi-select': List, 'Date': Calendar,
  'Yes/No Toggle': ToggleLeft, 'File Upload': Upload, 'Textarea': AlignLeft,
}

const NON_SALES_KEYS = ['complaint', 'installationRequest']

function FieldRow({ field, index, total, onMove, onUpdate, onRemove }) {
  const [expanded, setExpanded] = useState(false)
  const Icon = FIELD_TYPE_ICON[field.type] ?? Type
  return (
    <div className="bg-white border border-gray-200 rounded-xl overflow-hidden hover:shadow-sm transition-shadow">
      <div className="flex items-center gap-2 px-3 py-2.5">
        <div className="flex flex-col gap-0.5 shrink-0">
          <button disabled={index === 0} onClick={() => onMove(index, index - 1)} className="w-4 h-4 flex items-center justify-center hover:text-brand-blue disabled:opacity-20 text-gray-300"><ChevronUp size={12} /></button>
          <GripVertical size={13} className="text-gray-200 mx-auto" />
          <button disabled={index === total - 1} onClick={() => onMove(index, index + 1)} className="w-4 h-4 flex items-center justify-center hover:text-brand-blue disabled:opacity-20 text-gray-300"><ChevronDown size={12} /></button>
        </div>
        <div className="flex items-center gap-1.5 px-2 py-1 bg-gray-100 rounded-lg text-xs font-semibold text-gray-600 shrink-0">
          <Icon size={12} />{field.type}
        </div>
        <span className="flex-1 text-sm font-medium text-gray-800 truncate">{field.label || <span className="text-gray-400 italic">Untitled</span>}</span>
        {field.required && <span className="text-xs bg-red-50 text-red-600 px-1.5 py-0.5 rounded font-medium">Required</span>}
        <button onClick={() => setExpanded(e => !e)} className="text-xs text-brand-blue hover:underline">{expanded ? 'Collapse' : 'Edit'}</button>
        <button onClick={() => onRemove(index)} className="p-1 text-gray-300 hover:text-red-500 transition-colors"><Trash2 size={13} /></button>
      </div>
      {expanded && (
        <div className="border-t border-gray-100 px-4 py-3 bg-gray-50 grid grid-cols-2 gap-3">
          <FormField label="Field Label">
            <Input value={field.label} onChange={e => onUpdate(index, { label: e.target.value })} />
          </FormField>
          <FormField label="Field Type">
            <Select value={field.type} onChange={e => onUpdate(index, { type: e.target.value })}>
              {FIELD_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
            </Select>
          </FormField>
          <FormField label="Placeholder">
            <Input value={field.placeholder} onChange={e => onUpdate(index, { placeholder: e.target.value })} />
          </FormField>
          <FormField label="">
            <label className="flex items-center gap-2 mt-5 text-sm cursor-pointer">
              <input type="checkbox" checked={field.required} onChange={e => onUpdate(index, { required: e.target.checked })} className="rounded border-gray-300" />
              Required
            </label>
          </FormField>
          {(field.type === 'Dropdown' || field.type === 'Multi-select') && (
            <div className="col-span-2">
              <FormField label="Options (comma-separated)">
                <Input value={(field.options ?? []).join(', ')} onChange={e => onUpdate(index, { options: e.target.value.split(',').map(s => s.trim()).filter(Boolean) })} placeholder="Option 1, Option 2, Option 3" />
              </FormField>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

function newField(moduleKey) {
  return {
    id: `${moduleKey}-${Date.now()}`,
    type: 'Text', label: '', placeholder: '', required: false, options: [],
  }
}

export default function FormTemplates() {
  const [modules, setModules] = useState(() => {
    const all = getFormModules()
    return Object.fromEntries(NON_SALES_KEYS.map(k => [k, all[k]]))
  })
  const [activeKey, setActiveKey] = useState('complaint')
  const [fields, setFields] = useState(() => {
    const all = getFormModules()
    return Object.fromEntries(NON_SALES_KEYS.map(k => [k, all[k]?.fields ?? []]))
  })
  const [saved, setSaved] = useState(false)
  const [copied, setCopied] = useState(false)
  const [embedOpen, setEmbedOpen] = useState(false)
  const [websiteLeadsThisMonth, setWebsiteLeadsThisMonth] = useState(() => {
    const m = new Date().toISOString().slice(0, 7)
    return getLeads().filter(l => l.source === 'Website' && (l.createdAt ?? '').startsWith(m)).length
  })

  useEffect(() => subscribeLeads(all => {
    const m = new Date().toISOString().slice(0, 7)
    setWebsiteLeadsThisMonth(all.filter(l => l.source === 'Website' && (l.createdAt ?? '').startsWith(m)).length)
  }), [])

  useEffect(() => subscribeFormModules(m => {
    setModules(Object.fromEntries(NON_SALES_KEYS.map(k => [k, m[k]])))
    setFields(Object.fromEntries(NON_SALES_KEYS.map(k => [k, m[k]?.fields ?? []])))
  }), [])

  function handleMove(index, to) {
    const next = [...fields[activeKey]]
    const [item] = next.splice(index, 1)
    next.splice(to, 0, item)
    setFields(f => ({ ...f, [activeKey]: next }))
  }

  function handleUpdate(index, patch) {
    const next = fields[activeKey].map((f, i) => i === index ? { ...f, ...patch } : f)
    setFields(f => ({ ...f, [activeKey]: next }))
  }

  function handleRemove(index) {
    const next = fields[activeKey].filter((_, i) => i !== index)
    setFields(f => ({ ...f, [activeKey]: next }))
  }

  function handleAddField() {
    setFields(f => ({ ...f, [activeKey]: [...f[activeKey], newField(activeKey)] }))
  }

  function handleSave() {
    setFormModule(activeKey, fields[activeKey])
    setSaved(true)
    setTimeout(() => setSaved(false), 2000)
  }

  const mod = modules[activeKey]

  return (
    <div className="p-6 space-y-5 max-w-3xl mx-auto">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-gray-900">Form Templates</h1>
          <p className="text-sm text-gray-500 mt-0.5">Configure non-sales forms for customer-facing portals</p>
        </div>
        <div className="flex items-center gap-2">
          {activeKey === 'installationRequest' && websiteLeadsThisMonth > 0 && (
            <span className="text-xs text-sky-700 font-medium bg-sky-50 border border-sky-200 px-2.5 py-1 rounded-lg">
              Website leads this month: {websiteLeadsThisMonth}
            </span>
          )}
          <Button variant="secondary" size="sm" icon={<ExternalLink size={14} />}
            onClick={() => window.open(`/forms/${activeKey}`, '_blank')}>
            Preview Form
          </Button>
          {activeKey === 'installationRequest' && (
            <>
              <Button variant="secondary" size="sm" icon={<Link2 size={14} />}
                onClick={() => {
                  navigator.clipboard.writeText(`${window.location.origin}/forms/installationRequest`)
                  setCopied(true)
                  setTimeout(() => setCopied(false), 2000)
                }}>
                {copied ? 'Copied!' : 'Copy Link'}
              </Button>
              <Button variant="secondary" size="sm" icon={<Code2 size={14} />}
                onClick={() => setEmbedOpen(true)}>
                Embed
              </Button>
            </>
          )}
        </div>
      </div>
      {embedOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40" onClick={() => setEmbedOpen(false)}>
          <div className="bg-white rounded-2xl shadow-xl border border-gray-200 p-6 max-w-lg w-full mx-4" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-bold text-gray-900">Embed Form</h3>
              <button onClick={() => setEmbedOpen(false)} className="p-1 text-gray-400 hover:text-gray-700 rounded-lg hover:bg-gray-100">
                <X size={16} />
              </button>
            </div>
            <p className="text-sm text-gray-500 mb-3">Copy this code and paste it into your website's HTML:</p>
            <pre className="bg-gray-50 border border-gray-200 rounded-lg p-3 text-xs text-gray-800 font-mono whitespace-pre-wrap break-all select-all">{`<iframe\n  src="${window.location.origin}/forms/installationRequest"\n  width="100%"\n  height="700"\n  frameborder="0"\n  style="border:none;border-radius:12px;"\n  title="New Connection Request"\n></iframe>`}</pre>
            <button
              onClick={() => {
                navigator.clipboard.writeText(`<iframe\n  src="${window.location.origin}/forms/installationRequest"\n  width="100%"\n  height="700"\n  frameborder="0"\n  style="border:none;border-radius:12px;"\n  title="New Connection Request"\n></iframe>`)
                setEmbedOpen(false)
              }}
              className="mt-4 w-full px-4 py-2 bg-brand-blue text-white rounded-lg text-sm font-medium hover:bg-opacity-90 transition-colors"
            >
              Copy Embed Code
            </button>
          </div>
        </div>
      )}

      {/* Module tabs */}
      <div className="flex gap-2">
        {NON_SALES_KEYS.map(key => (
          <button
            key={key}
            onClick={() => setActiveKey(key)}
            className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors ${activeKey === key ? 'bg-brand-blue text-white' : 'bg-white border border-gray-200 text-gray-700 hover:bg-gray-50'}`}
          >
            <span className="flex items-center gap-1.5">
              {modules[key]?.name ?? key}
              {key === 'installationRequest' && websiteLeadsThisMonth > 0 && (
                <span className="inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 bg-sky-100 text-sky-700 text-[10px] font-bold rounded-full">
                  {websiteLeadsThisMonth}
                </span>
              )}
            </span>
          </button>
        ))}
      </div>

      {/* Form Name */}
      <div className="bg-white rounded-xl border border-gray-200 p-4">
        <FormField label="Form Name">
          <Input
            value={mod?.name ?? ''}
            onChange={e => setModules(m => ({ ...m, [activeKey]: { ...m[activeKey], name: e.target.value } }))}
            onBlur={e => setFormModuleConfig(activeKey, { name: e.target.value })}
          />
        </FormField>
      </div>

      {/* Fields */}
      <div className="space-y-2">
        {fields[activeKey]?.map((field, i) => (
          <FieldRow
            key={field.id}
            field={field}
            index={i}
            total={fields[activeKey].length}
            onMove={handleMove}
            onUpdate={handleUpdate}
            onRemove={handleRemove}
          />
        ))}
        <button
          onClick={handleAddField}
          className="w-full border-2 border-dashed border-gray-200 rounded-xl py-3 text-sm text-gray-400 hover:text-brand-blue hover:border-brand-blue transition-colors flex items-center justify-center gap-2"
        >
          <Plus size={15} /> Add Field
        </button>
      </div>

      <div className="flex justify-end">
        <Button icon={saved ? <CheckCircle size={15} /> : <Save size={15} />} onClick={handleSave}>
          {saved ? 'Saved!' : 'Save Template'}
        </Button>
      </div>
    </div>
  )
}
