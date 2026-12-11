import { useState, useEffect, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { FileText, Plus, Copy, Trash2, Edit2, Star, Building2, ChevronDown, MoreVertical } from 'lucide-react'
import {
  getDocTemplates, subscribeDocTemplates, deleteDocTemplate,
  duplicateDocTemplate, setDefaultDocTemplate,
} from '../data/documentTemplatesStore'
import { getActiveCompanyEntities } from '../data/companyEntities'

const DOC_TYPES = [
  { key: 'invoice', label: 'Invoice',                   badge: 'text-blue-700 bg-blue-50 border-blue-200' },
  { key: 'caf',     label: 'Customer Agreement (CAF)',   badge: 'text-emerald-700 bg-emerald-50 border-emerald-200' },
  { key: 'receipt', label: 'Payment Receipt',            badge: 'text-purple-700 bg-purple-50 border-purple-200' },
]

function MiniA4() {
  return (
    <div className="bg-gray-50 border border-gray-200 rounded-lg p-2.5 flex flex-col gap-1 h-20">
      <div className="flex justify-between items-start gap-1">
        <div className="w-5 h-5 bg-blue-100 rounded" />
        <div className="flex flex-col items-end gap-0.5">
          <div className="h-1.5 w-16 bg-gray-200 rounded" />
          <div className="h-1 w-12 bg-gray-100 rounded" />
        </div>
      </div>
      <div className="h-px bg-gray-200 my-0.5" />
      <div className="flex flex-col gap-0.5">
        {[14, 10, 18, 12, 8].map((w, i) => (
          <div key={i} className="h-1 rounded bg-gray-200" style={{ width: w * 4, maxWidth: '100%' }} />
        ))}
      </div>
    </div>
  )
}

function CardMenu({ template, onEdit, onDuplicate, onSetDefault, onDelete }) {
  const [open, setOpen] = useState(false)
  const [deleteError, setDeleteError] = useState(false)
  const [awaitConfirm, setAwaitConfirm] = useState(false)
  const ref = useRef(null)

  useEffect(() => {
    if (!open) return
    function handler(e) { if (ref.current && !ref.current.contains(e.target)) setOpen(false) }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [open])

  function handleDelete() {
    if (template.isDefault) { setDeleteError(true); setOpen(false); return }
    if (!awaitConfirm) { setAwaitConfirm(true); return }
    onDelete(template.id)
    setOpen(false)
    setAwaitConfirm(false)
  }

  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => { setOpen(o => !o); setDeleteError(false); setAwaitConfirm(false) }}
        className="w-7 h-7 flex items-center justify-center text-gray-400 rounded-lg hover:bg-gray-100 transition-colors"
      >
        <MoreVertical size={13} />
      </button>
      {open && (
        <div className="absolute right-0 top-full mt-1 w-48 bg-white border border-gray-200 rounded-xl shadow-lg z-30 overflow-hidden">
          <button onClick={() => { onEdit(template.id); setOpen(false) }}
            className="w-full flex items-center gap-2 px-3 py-2 text-xs text-gray-700 hover:bg-gray-50 transition-colors">
            <Edit2 size={12} /> Edit
          </button>
          {!template.isDefault && (
            <button onClick={() => { onSetDefault(template.id); setOpen(false) }}
              className="w-full flex items-center gap-2 px-3 py-2 text-xs text-gray-700 hover:bg-blue-50 hover:text-blue-700 transition-colors">
              <Star size={12} /> Set as Default
            </button>
          )}
          <button onClick={() => { onDuplicate(template.id); setOpen(false) }}
            className="w-full flex items-center gap-2 px-3 py-2 text-xs text-gray-700 hover:bg-gray-50 transition-colors">
            <Copy size={12} /> Duplicate
          </button>
          <div className="border-t border-gray-100" />
          <button onClick={handleDelete}
            className={`w-full flex items-center gap-2 px-3 py-2 text-xs transition-colors ${
              awaitConfirm ? 'text-red-700 bg-red-50 hover:bg-red-100' : 'text-gray-700 hover:bg-red-50 hover:text-red-600'
            }`}>
            <Trash2 size={12} /> {awaitConfirm ? 'Confirm delete?' : 'Delete'}
          </button>
        </div>
      )}
      {deleteError && (
        <div className="absolute right-0 top-full mt-1 w-56 bg-white border border-amber-200 rounded-xl shadow-lg z-30 p-3">
          <p className="text-xs text-amber-700">Set another template as default first.</p>
          <button onClick={() => setDeleteError(false)} className="mt-1.5 text-[10px] text-gray-400 hover:text-gray-600">Dismiss</button>
        </div>
      )}
    </div>
  )
}

function TemplateCard({ template, entities, onEdit, onDuplicate, onDelete, onSetDefault }) {
  const entity = entities.find(e => e.id === template.entityId)
  const docType = DOC_TYPES.find(d => d.key === template.docType)

  return (
    <div className={`bg-white border rounded-xl p-4 flex flex-col gap-3 hover:shadow-sm transition-shadow ${
      template.isDefault ? 'border-brand-blue/40 ring-1 ring-brand-blue/20' : 'border-surface-border'
    }`}>
      {/* Top */}
      <div className="flex items-start gap-2">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-1.5 flex-wrap">
            <h3 className="text-sm font-semibold text-gray-900 truncate">{template.name}</h3>
            {template.isDefault && (
              <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 bg-blue-50 text-blue-700 text-[10px] font-semibold rounded-full border border-blue-200">
                <Star size={8} fill="currentColor" /> Default
              </span>
            )}
          </div>
          {template.description && (
            <p className="text-xs text-gray-500 mt-0.5 line-clamp-2">{template.description}</p>
          )}
        </div>
        <CardMenu template={template} onEdit={onEdit} onDuplicate={onDuplicate} onSetDefault={onSetDefault} onDelete={onDelete} />
      </div>

      {/* Meta */}
      <div className="flex items-center gap-1.5 flex-wrap">
        <span className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-medium border ${docType?.badge ?? ''}`}>
          {docType?.label ?? template.docType}
        </span>
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium text-gray-600 bg-gray-100 border border-gray-200">
          <Building2 size={10} />
          {entity?.name ?? 'All Entities'}
        </span>
      </div>

      {/* Mini preview */}
      <MiniA4 />

      {/* Actions */}
      <div className="flex items-center gap-1 pt-1 border-t border-surface-border">
        <button
          onClick={() => onEdit(template.id)}
          className="flex-1 inline-flex items-center justify-center gap-1.5 px-2 py-1.5 text-xs font-medium text-gray-700 bg-white border border-surface-border rounded-lg hover:bg-gray-50 transition-colors"
        >
          <Edit2 size={12} /> Edit
        </button>
        {!template.isDefault && (
          <button onClick={() => onSetDefault(template.id)} title="Set as default"
            className="inline-flex items-center justify-center w-7 h-7 text-gray-400 border border-surface-border rounded-lg hover:bg-gray-50 hover:text-blue-600 transition-colors">
            <Star size={12} />
          </button>
        )}
        <button onClick={() => onDuplicate(template.id)} title="Duplicate"
          className="inline-flex items-center justify-center w-7 h-7 text-gray-400 border border-surface-border rounded-lg hover:bg-gray-50 transition-colors">
          <Copy size={12} />
        </button>
      </div>
    </div>
  )
}

export default function DocumentTemplates() {
  const navigate = useNavigate()
  const [templates, setTemplates] = useState(() => getDocTemplates())
  const [activeTab, setActiveTab] = useState('invoice')
  const [entityFilter, setEntityFilter] = useState('all')
  const entities = getActiveCompanyEntities()

  useEffect(() => subscribeDocTemplates(setTemplates), [])

  const counts = Object.fromEntries(DOC_TYPES.map(d => [d.key, templates.filter(t => t.docType === d.key).length]))

  const filtered = templates
    .filter(t => t.docType === activeTab)
    .filter(t => entityFilter === 'all' || t.entityId == null || String(t.entityId) === entityFilter)

  function handleNew() {
    navigate(`/settings/document-templates/new?type=${activeTab}`)
  }

  function handleDelete(id) {
    deleteDocTemplate(id)
  }

  return (
    <div className="p-6">
      {/* Header */}
      <div className="flex items-center justify-between gap-4 mb-5">
        <div>
          <h1 className="text-xl font-bold text-gray-900">Document Templates</h1>
          <p className="text-sm text-gray-500 mt-0.5">Printable templates for invoices, agreement forms, and receipts</p>
        </div>
        <button onClick={handleNew}
          className="inline-flex items-center gap-1.5 px-3 py-2 bg-brand-blue text-white text-sm font-medium rounded-lg hover:bg-blue-700 transition-colors shrink-0">
          <Plus size={14} /> New Template
        </button>
      </div>

      {/* Tabs + entity filter */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
        <div className="flex gap-1 flex-wrap">
          {DOC_TYPES.map(dt => (
            <button key={dt.key} onClick={() => setActiveTab(dt.key)}
              className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors inline-flex items-center gap-2 ${
                activeTab === dt.key ? 'bg-brand-blue text-white' : 'bg-white border border-gray-200 text-gray-700 hover:bg-gray-50'
              }`}>
              {dt.label}
              <span className={`inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 text-[10px] font-bold rounded-full ${
                activeTab === dt.key ? 'bg-white/20 text-white' : 'bg-gray-100 text-gray-600'
              }`}>{counts[dt.key] ?? 0}</span>
            </button>
          ))}
        </div>

        <div className="relative">
          <select value={entityFilter} onChange={e => setEntityFilter(e.target.value)}
            className="pl-3 pr-7 py-1.5 text-sm border border-gray-200 rounded-lg bg-white text-gray-700 appearance-none cursor-pointer focus:outline-none focus:ring-2 focus:ring-brand-blue/30">
            <option value="all">All Entities</option>
            {entities.map(e => <option key={e.id} value={String(e.id)}>{e.name}</option>)}
          </select>
          <ChevronDown size={12} className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
        </div>
      </div>

      {/* Grid */}
      {filtered.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-16 text-center">
          <div className="w-12 h-12 bg-gray-100 rounded-xl flex items-center justify-center mb-3">
            <FileText size={22} className="text-gray-400" />
          </div>
          <p className="text-sm font-medium text-gray-700">No templates yet</p>
          <p className="text-xs text-gray-500 mt-1 mb-4">Create your first template for this document type</p>
          <button onClick={handleNew}
            className="inline-flex items-center gap-1.5 px-3 py-2 bg-brand-blue text-white text-sm font-medium rounded-lg hover:bg-blue-700 transition-colors">
            <Plus size={14} /> New Template
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {filtered.map(template => (
            <TemplateCard
              key={template.id}
              template={template}
              entities={entities}
              onEdit={id => navigate(`/settings/document-templates/${id}`)}
              onDuplicate={duplicateDocTemplate}
              onDelete={handleDelete}
              onSetDefault={setDefaultDocTemplate}
            />
          ))}
        </div>
      )}
    </div>
  )
}
