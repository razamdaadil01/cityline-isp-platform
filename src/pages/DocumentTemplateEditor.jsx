import { useState, useEffect, useRef } from 'react'
import { useParams, useSearchParams, useNavigate } from 'react-router-dom'
import {
  ArrowLeft, ChevronDown, ChevronUp, Plus, Trash2, Check, Building2,
  Type, Table2, Calculator, User, Pen, Minus, AlignCenter,
  AlignLeft, AlignRight, Bold, ChevronRight,
} from 'lucide-react'
import {
  getDocTemplate, saveDocTemplate, makeNewBlock,
} from '../data/documentTemplatesStore'
import { getActiveCompanyEntities } from '../data/companyEntities'

const DOC_TYPES = [
  { key: 'invoice', label: 'Invoice' },
  { key: 'caf',     label: 'CAF' },
  { key: 'receipt', label: 'Receipt' },
]

const BLOCK_PALETTE = [
  { type: 'text',      icon: Type,       label: 'Text' },
  { type: 'kyc',       icon: User,       label: 'KYC Details' },
  { type: 'table',     icon: Table2,     label: 'Line Items' },
  { type: 'totals',    icon: Calculator, label: 'Totals' },
  { type: 'signature', icon: Pen,        label: 'Signature' },
  { type: 'divider',   icon: Minus,      label: 'Divider' },
  { type: 'spacer',    icon: AlignCenter, label: 'Spacer' },
]

const BLOCK_LABELS = {
  text: 'Text',
  kyc: 'KYC Details',
  table: 'Line Items Table',
  totals: 'Totals',
  signature: 'Signature',
  divider: 'Divider',
  spacer: 'Spacer',
}

const KYC_FIELDS = [
  { key: 'name',             label: 'Customer Name' },
  { key: 'address',          label: 'Address' },
  { key: 'phone',            label: 'Phone' },
  { key: 'email',            label: 'Email' },
  { key: 'planName',         label: 'Plan Name' },
  { key: 'installationDate', label: 'Installation Date' },
  { key: 'connectionType',   label: 'Connection Type' },
]

const A4_W = 794
const A4_H = 1123

// ── Preview components ──────────────────────────────────────────────────────

function HeaderPreview({ header, entity }) {
  const hasContent = header.showEntityName || header.showAddress || header.showGstin
  if (!hasContent && !header.showLogo) return null

  if (header.layout === 'center') {
    return (
      <div style={{ textAlign: 'center', marginBottom: 16, paddingBottom: 12, borderBottom: '2px solid #1d4ed8' }}>
        {header.showLogo && (
          <div style={{ width: 48, height: 48, background: '#dbeafe', borderRadius: 8, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: 9, color: '#1d4ed8', fontWeight: 700, marginBottom: 8 }}>
            LOGO
          </div>
        )}
        {header.showEntityName && <p style={{ fontWeight: 700, fontSize: 14, margin: '2px 0' }}>{entity?.name ?? 'Company Name'}</p>}
        {header.showAddress && <p style={{ fontSize: 10, color: '#6b7280', margin: '2px 0' }}>{entity?.address ?? ''}</p>}
        {header.showGstin && entity?.gstin && <p style={{ fontSize: 10, color: '#6b7280', margin: '2px 0' }}>GSTIN: {entity.gstin}</p>}
      </div>
    )
  }

  if (header.layout === 'left') {
    return (
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12, marginBottom: 16, paddingBottom: 12, borderBottom: '2px solid #1d4ed8' }}>
        {header.showLogo && (
          <div style={{ width: 48, height: 48, background: '#dbeafe', borderRadius: 8, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 9, color: '#1d4ed8', fontWeight: 700, flexShrink: 0 }}>
            LOGO
          </div>
        )}
        <div>
          {header.showEntityName && <p style={{ fontWeight: 700, fontSize: 14, margin: '2px 0' }}>{entity?.name ?? 'Company Name'}</p>}
          {header.showAddress && <p style={{ fontSize: 10, color: '#6b7280', margin: '2px 0' }}>{entity?.address ?? ''}</p>}
          {header.showGstin && entity?.gstin && <p style={{ fontSize: 10, color: '#6b7280', margin: '2px 0' }}>GSTIN: {entity.gstin}</p>}
        </div>
      </div>
    )
  }

  // right layout (default)
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 16, paddingBottom: 12, borderBottom: '2px solid #1d4ed8' }}>
      {header.showLogo && (
        <div style={{ width: 48, height: 48, background: '#dbeafe', borderRadius: 8, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 9, color: '#1d4ed8', fontWeight: 700, flexShrink: 0 }}>
          LOGO
        </div>
      )}
      <div style={{ textAlign: 'right' }}>
        {header.showEntityName && <p style={{ fontWeight: 700, fontSize: 14, margin: '2px 0' }}>{entity?.name ?? 'Company Name'}</p>}
        {header.showAddress && <p style={{ fontSize: 10, color: '#6b7280', margin: '2px 0', maxWidth: 240 }}>{entity?.address ?? ''}</p>}
        {header.showGstin && entity?.gstin && <p style={{ fontSize: 10, color: '#6b7280', margin: '2px 0' }}>GSTIN: {entity.gstin}</p>}
      </div>
    </div>
  )
}

const TABLE_COLS = {
  invoice: [
    { label: 'Description', w: '40%' }, { label: 'HSN/SAC', w: '15%' },
    { label: 'Amount (₹)', w: '15%' }, { label: 'GST', w: '10%' }, { label: 'Total (₹)', w: '20%' },
  ],
  receipt: [
    { label: 'Description', w: '55%' }, { label: 'Amount (₹)', w: '25%' }, { label: 'Mode', w: '20%' },
  ],
  caf: [
    { label: 'Package', w: '50%' }, { label: 'Speed', w: '25%' }, { label: 'Monthly (₹)', w: '25%' },
  ],
}

function BlockPreview({ block, docType }) {
  if (block.type === 'text') {
    const SIZE = { xs: 10, sm: 11, base: 13, lg: 16, xl: 20 }
    return (
      <p style={{ fontSize: SIZE[block.fontSize] ?? 13, fontWeight: block.bold ? 700 : 400, textAlign: block.align ?? 'left', marginBottom: 8, color: '#1f2937' }}>
        {block.content || <span style={{ color: '#d1d5db', fontStyle: 'italic' }}>Empty text</span>}
      </p>
    )
  }

  if (block.type === 'table') {
    const cols = TABLE_COLS[docType] ?? TABLE_COLS.invoice
    return (
      <div style={{ marginBottom: 12 }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 10 }}>
          <thead>
            <tr style={{ background: '#f3f4f6' }}>
              {cols.map((c, i) => (
                <th key={i} style={{ width: c.w, padding: '4px 6px', textAlign: 'left', border: '1px solid #e5e7eb', fontWeight: 600, color: '#374151' }}>{c.label}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {[1, 2].map(r => (
              <tr key={r}>
                {cols.map((_, i) => (
                  <td key={i} style={{ padding: '3px 6px', border: '1px solid #e5e7eb', color: '#d1d5db' }}>—</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        {block.notes && <p style={{ fontSize: 9, color: '#6b7280', marginTop: 3 }}>{block.notes}</p>}
      </div>
    )
  }

  if (block.type === 'totals') {
    return (
      <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 12 }}>
        <table style={{ fontSize: 10, minWidth: 180 }}>
          <tbody>
            <tr><td style={{ padding: '2px 8px', color: '#6b7280' }}>Subtotal</td><td style={{ padding: '2px 8px', textAlign: 'right', color: '#d1d5db' }}>₹ —</td></tr>
            {block.showDiscount && <tr><td style={{ padding: '2px 8px', color: '#6b7280' }}>Discount</td><td style={{ padding: '2px 8px', textAlign: 'right', color: '#d1d5db' }}>₹ —</td></tr>}
            {block.showTax && <>
              <tr><td style={{ padding: '2px 8px', color: '#6b7280' }}>CGST (9%)</td><td style={{ padding: '2px 8px', textAlign: 'right', color: '#d1d5db' }}>₹ —</td></tr>
              <tr><td style={{ padding: '2px 8px', color: '#6b7280' }}>SGST (9%)</td><td style={{ padding: '2px 8px', textAlign: 'right', color: '#d1d5db' }}>₹ —</td></tr>
            </>}
            <tr style={{ borderTop: '1px solid #e5e7eb' }}>
              <td style={{ padding: '4px 8px', fontWeight: 700, color: '#111827' }}>Total</td>
              <td style={{ padding: '4px 8px', textAlign: 'right', fontWeight: 700, color: '#d1d5db' }}>₹ —</td>
            </tr>
          </tbody>
        </table>
      </div>
    )
  }

  if (block.type === 'kyc') {
    const LABELS = { name: 'Customer Name', address: 'Address', phone: 'Phone', email: 'Email', planName: 'Plan', installationDate: 'Installation Date', connectionType: 'Connection Type' }
    return (
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '4px 16px', marginBottom: 12, fontSize: 10 }}>
        {(block.fields ?? []).map(f => (
          <div key={f} style={{ display: 'flex', gap: 4 }}>
            <span style={{ color: '#6b7280', minWidth: 80, flexShrink: 0 }}>{LABELS[f] ?? f}:</span>
            <span style={{ color: '#d1d5db', borderBottom: '0.5px solid #d1d5db', flex: 1 }} />
          </div>
        ))}
      </div>
    )
  }

  if (block.type === 'signature') {
    return (
      <div style={{ display: 'inline-block', marginBottom: 16, marginRight: 32 }}>
        <div style={{ width: 160, height: 36, borderBottom: '1px solid #374151' }} />
        <p style={{ fontSize: 9, color: '#6b7280', marginTop: 3 }}>{block.label || 'Signature'}</p>
      </div>
    )
  }

  if (block.type === 'divider') {
    return <hr style={{ border: 'none', borderTop: '1px solid #e5e7eb', margin: '8px 0' }} />
  }

  if (block.type === 'spacer') {
    const H = { sm: 12, md: 24, lg: 48 }
    return <div style={{ height: H[block.height] ?? 24 }} />
  }

  return null
}

function A4Preview({ tpl, entities }) {
  const wrapRef = useRef(null)
  const [scale, setScale] = useState(0.55)
  const entity = entities.find(e => e.id === tpl.entityId)

  useEffect(() => {
    if (!wrapRef.current) return
    const obs = new ResizeObserver(([entry]) => {
      setScale(Math.min((entry.contentRect.width - 16) / A4_W, 1))
    })
    obs.observe(wrapRef.current)
    return () => obs.disconnect()
  }, [])

  const visH = Math.round(A4_H * scale + 16)

  return (
    <div ref={wrapRef} className="sticky top-6">
      <p className="text-xs text-gray-500 font-medium mb-2">Live Preview — A4</p>
      <div
        className="bg-gray-100 rounded-xl overflow-hidden"
        style={{ height: visH, padding: 8 }}
      >
        <div
          style={{
            transformOrigin: 'top left',
            transform: `scale(${scale})`,
            width: A4_W,
            height: A4_H,
            overflow: 'hidden',
            background: '#fff',
            fontFamily: 'Georgia, serif',
            padding: '48px 56px',
            boxSizing: 'border-box',
            position: 'relative',
          }}
          className="shadow-md"
        >
          <HeaderPreview header={tpl.header} entity={entity} />

          <div style={{ flex: 1 }}>
            {tpl.blocks.map(block => (
              <BlockPreview key={block.id} block={block} docType={tpl.docType} />
            ))}
          </div>

          {/* Footer */}
          {(tpl.footer.text || tpl.footer.showPageNumber) && (
            <div style={{ position: 'absolute', bottom: 32, left: 56, right: 56, borderTop: '1px solid #e5e7eb', paddingTop: 8, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: 9, color: '#9ca3af' }}>{tpl.footer.text}</span>
              {tpl.footer.showPageNumber && <span style={{ fontSize: 9, color: '#9ca3af' }}>Page 1 of 1</span>}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

// ── Block settings panels ───────────────────────────────────────────────────

function TextBlockSettings({ block, onChange }) {
  return (
    <div className="p-3 space-y-3 border-t border-gray-100">
      <div>
        <label className="block text-xs text-gray-500 mb-1">Content</label>
        <textarea
          value={block.content ?? ''}
          onChange={e => onChange({ content: e.target.value })}
          rows={3}
          className="w-full text-xs border border-gray-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-brand-blue/30 resize-none"
        />
      </div>
      <div className="flex items-center gap-3 flex-wrap">
        <div>
          <label className="block text-xs text-gray-500 mb-1">Size</label>
          <select
            value={block.fontSize ?? 'sm'}
            onChange={e => onChange({ fontSize: e.target.value })}
            className="text-xs border border-gray-200 rounded-lg px-2 py-1.5 focus:outline-none"
          >
            <option value="xs">XS</option>
            <option value="sm">SM</option>
            <option value="base">Base</option>
            <option value="lg">LG</option>
            <option value="xl">XL</option>
          </select>
        </div>
        <div>
          <label className="block text-xs text-gray-500 mb-1">Align</label>
          <div className="flex gap-1">
            {[['left', AlignLeft], ['center', AlignCenter], ['right', AlignRight]].map(([val, Icon]) => (
              <button key={val} onClick={() => onChange({ align: val })}
                className={`w-7 h-7 flex items-center justify-center rounded border transition-colors ${block.align === val ? 'bg-brand-blue text-white border-brand-blue' : 'border-gray-200 text-gray-500 hover:bg-gray-50'}`}>
                <Icon size={12} />
              </button>
            ))}
          </div>
        </div>
        <div>
          <label className="block text-xs text-gray-500 mb-1">Bold</label>
          <button onClick={() => onChange({ bold: !block.bold })}
            className={`w-7 h-7 flex items-center justify-center rounded border transition-colors ${block.bold ? 'bg-brand-blue text-white border-brand-blue' : 'border-gray-200 text-gray-500 hover:bg-gray-50'}`}>
            <Bold size={12} />
          </button>
        </div>
      </div>
    </div>
  )
}

function KycBlockSettings({ block, onChange }) {
  const fields = block.fields ?? []
  function toggle(key) {
    onChange({ fields: fields.includes(key) ? fields.filter(f => f !== key) : [...fields, key] })
  }
  return (
    <div className="p-3 border-t border-gray-100">
      <label className="block text-xs text-gray-500 mb-2">Fields to include</label>
      <div className="grid grid-cols-2 gap-1.5">
        {KYC_FIELDS.map(f => (
          <label key={f.key} className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={fields.includes(f.key)}
              onChange={() => toggle(f.key)}
              className="rounded border-gray-300 text-brand-blue focus:ring-brand-blue/30"
            />
            <span className="text-xs text-gray-700">{f.label}</span>
          </label>
        ))}
      </div>
    </div>
  )
}

function TableBlockSettings({ block, onChange }) {
  return (
    <div className="p-3 border-t border-gray-100">
      <label className="block text-xs text-gray-500 mb-1">Notes (shown below table)</label>
      <textarea
        value={block.notes ?? ''}
        onChange={e => onChange({ notes: e.target.value })}
        rows={2}
        placeholder="e.g. All amounts in INR. Subject to revision."
        className="w-full text-xs border border-gray-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-brand-blue/30 resize-none"
      />
    </div>
  )
}

function TotalsBlockSettings({ block, onChange }) {
  return (
    <div className="p-3 space-y-2 border-t border-gray-100">
      <label className="flex items-center gap-2 cursor-pointer">
        <input type="checkbox" checked={!!block.showTax} onChange={e => onChange({ showTax: e.target.checked })} className="rounded border-gray-300 text-brand-blue focus:ring-brand-blue/30" />
        <span className="text-xs text-gray-700">Show GST breakdown (CGST + SGST)</span>
      </label>
      <label className="flex items-center gap-2 cursor-pointer">
        <input type="checkbox" checked={!!block.showDiscount} onChange={e => onChange({ showDiscount: e.target.checked })} className="rounded border-gray-300 text-brand-blue focus:ring-brand-blue/30" />
        <span className="text-xs text-gray-700">Show discount row</span>
      </label>
    </div>
  )
}

function SignatureBlockSettings({ block, onChange }) {
  return (
    <div className="p-3 border-t border-gray-100">
      <label className="block text-xs text-gray-500 mb-1">Label</label>
      <input
        value={block.label ?? ''}
        onChange={e => onChange({ label: e.target.value })}
        placeholder="Signature"
        className="w-full text-xs border border-gray-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-brand-blue/30"
      />
    </div>
  )
}

function SpacerBlockSettings({ block, onChange }) {
  return (
    <div className="p-3 border-t border-gray-100">
      <label className="block text-xs text-gray-500 mb-1">Height</label>
      <select
        value={block.height ?? 'md'}
        onChange={e => onChange({ height: e.target.value })}
        className="text-xs border border-gray-200 rounded-lg px-2 py-1.5 focus:outline-none"
      >
        <option value="sm">Small</option>
        <option value="md">Medium</option>
        <option value="lg">Large</option>
      </select>
    </div>
  )
}

function BlockSettings({ block, onChange }) {
  if (block.type === 'text')      return <TextBlockSettings block={block} onChange={onChange} />
  if (block.type === 'kyc')       return <KycBlockSettings block={block} onChange={onChange} />
  if (block.type === 'table')     return <TableBlockSettings block={block} onChange={onChange} />
  if (block.type === 'totals')    return <TotalsBlockSettings block={block} onChange={onChange} />
  if (block.type === 'signature') return <SignatureBlockSettings block={block} onChange={onChange} />
  if (block.type === 'spacer')    return <SpacerBlockSettings block={block} onChange={onChange} />
  return null
}

// ── Block row in builder ────────────────────────────────────────────────────

function BlockRow({ block, index, total, expanded, onToggle, onMove, onRemove, onPatch }) {
  const PaletteItem = BLOCK_PALETTE.find(p => p.type === block.type)
  const Icon = PaletteItem?.icon ?? Type
  const hasSettings = !['divider'].includes(block.type)

  return (
    <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
      <div className="flex items-center gap-2 px-3 py-2.5">
        <div className="w-6 h-6 flex items-center justify-center rounded bg-gray-100 text-gray-500 shrink-0">
          <Icon size={12} />
        </div>
        <span className="flex-1 text-xs font-medium text-gray-700 truncate">{BLOCK_LABELS[block.type] ?? block.type}</span>
        <div className="flex items-center gap-0.5">
          <button onClick={() => onMove(index, -1)} disabled={index === 0} title="Move up"
            className="w-6 h-6 flex items-center justify-center text-gray-400 rounded hover:bg-gray-100 disabled:opacity-30 transition-colors">
            <ChevronUp size={12} />
          </button>
          <button onClick={() => onMove(index, 1)} disabled={index === total - 1} title="Move down"
            className="w-6 h-6 flex items-center justify-center text-gray-400 rounded hover:bg-gray-100 disabled:opacity-30 transition-colors">
            <ChevronDown size={12} />
          </button>
          {hasSettings && (
            <button onClick={onToggle}
              className={`w-6 h-6 flex items-center justify-center rounded transition-colors ${expanded ? 'bg-brand-blue text-white' : 'text-gray-400 hover:bg-gray-100'}`}>
              <ChevronRight size={12} className={`transition-transform ${expanded ? 'rotate-90' : ''}`} />
            </button>
          )}
          <button onClick={() => onRemove(block.id)} title="Remove block"
            className="w-6 h-6 flex items-center justify-center text-gray-400 rounded hover:bg-red-50 hover:text-red-600 transition-colors">
            <Trash2 size={11} />
          </button>
        </div>
      </div>
      {expanded && hasSettings && (
        <BlockSettings block={block} onChange={updates => onPatch(block.id, updates)} />
      )}
    </div>
  )
}

// ── Main editor ─────────────────────────────────────────────────────────────

export default function DocumentTemplateEditor() {
  const { id } = useParams()
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()
  const isNew = id === 'new'
  const entities = getActiveCompanyEntities()

  const [tpl, setTpl] = useState(() => {
    if (isNew) {
      const type = searchParams.get('type') ?? 'invoice'
      return {
        id: null,
        name: '',
        docType: type,
        entityId: entities[0]?.id ?? null,
        description: '',
        isDefault: false,
        header: { showLogo: true, showEntityName: true, showAddress: true, showGstin: true, layout: 'right' },
        footer: { text: '', showPageNumber: true },
        blocks: [],
      }
    }
    return getDocTemplate(id) ?? null
  })

  const [expandedBlockId, setExpandedBlockId] = useState(null)
  const [saved, setSaved] = useState(false)
  const [mobileTab, setMobileTab] = useState('builder')
  const [headerOpen, setHeaderOpen] = useState(true)
  const [footerOpen, setFooterOpen] = useState(false)

  if (!tpl) {
    return (
      <div className="p-6 flex flex-col items-center justify-center gap-3 min-h-[300px]">
        <p className="text-gray-500 text-sm">Template not found.</p>
        <button onClick={() => navigate('/settings/document-templates')} className="text-brand-blue text-sm hover:underline">
          Back to Document Templates
        </button>
      </div>
    )
  }

  function patch(updates) { setTpl(t => ({ ...t, ...updates })) }
  function patchHeader(u) { setTpl(t => ({ ...t, header: { ...t.header, ...u } })) }
  function patchFooter(u) { setTpl(t => ({ ...t, footer: { ...t.footer, ...u } })) }

  function addBlock(type) {
    const b = makeNewBlock(type)
    setTpl(t => ({ ...t, blocks: [...t.blocks, b] }))
    setExpandedBlockId(b.id)
  }

  function removeBlock(blockId) {
    setTpl(t => ({ ...t, blocks: t.blocks.filter(b => b.id !== blockId) }))
    if (expandedBlockId === blockId) setExpandedBlockId(null)
  }

  function moveBlock(index, direction) {
    const to = index + direction
    if (to < 0 || to >= tpl.blocks.length) return
    const next = [...tpl.blocks]
    const [item] = next.splice(index, 1)
    next.splice(to, 0, item)
    setTpl(t => ({ ...t, blocks: next }))
  }

  function patchBlock(blockId, updates) {
    setTpl(t => ({ ...t, blocks: t.blocks.map(b => b.id === blockId ? { ...b, ...updates } : b) }))
  }

  function handleSave() {
    const result = saveDocTemplate(tpl)
    setSaved(true)
    setTimeout(() => setSaved(false), 2000)
    if (isNew) {
      navigate(`/settings/document-templates/${result.id}`, { replace: true })
      setTpl(result)
    }
  }

  return (
    <div className="p-6">
      {/* Page header */}
      <div className="flex items-center justify-between gap-4 mb-5">
        <div className="flex items-center gap-3 min-w-0">
          <button
            onClick={() => navigate('/settings/document-templates')}
            className="w-8 h-8 flex items-center justify-center rounded-lg border border-gray-200 text-gray-500 hover:bg-gray-50 transition-colors shrink-0"
          >
            <ArrowLeft size={15} />
          </button>
          <div className="min-w-0">
            <h1 className="text-xl font-bold text-gray-900">{isNew ? 'New Template' : 'Edit Template'}</h1>
            {!isNew && <p className="text-xs text-gray-500 mt-0.5 truncate">{tpl.name}</p>}
          </div>
        </div>
        <button
          onClick={handleSave}
          className={`inline-flex items-center gap-1.5 px-3 py-2 text-sm font-medium rounded-lg transition-colors shrink-0 ${
            saved ? 'bg-green-600 text-white' : 'bg-brand-blue text-white hover:bg-blue-700'
          }`}
        >
          {saved ? <><Check size={14} /> Saved</> : 'Save Template'}
        </button>
      </div>

      {/* Mobile Builder / Preview toggle */}
      <div className="flex gap-1 xl:hidden mb-4 bg-gray-100 p-1 rounded-lg w-fit">
        {['builder', 'preview'].map(t => (
          <button key={t} onClick={() => setMobileTab(t)}
            className={`px-4 py-1.5 rounded-md text-sm font-medium transition-colors capitalize ${mobileTab === t ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500 hover:text-gray-700'}`}>
            {t}
          </button>
        ))}
      </div>

      {/* Split layout */}
      <div className="xl:grid xl:gap-6" style={{ gridTemplateColumns: '55fr 45fr' }}>

        {/* ── Builder column ── */}
        <div className={`space-y-4 ${mobileTab === 'builder' ? '' : 'hidden xl:block'}`}>

          {/* Template meta */}
          <div className="bg-white border border-gray-200 rounded-xl p-4 space-y-3">
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">Template Name</label>
              <input
                value={tpl.name}
                onChange={e => patch({ name: e.target.value })}
                placeholder="e.g. Standard Invoice"
                className="w-full text-sm border border-gray-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-brand-blue/30"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">Document Type</label>
                <select
                  value={tpl.docType}
                  onChange={e => patch({ docType: e.target.value })}
                  disabled={!isNew}
                  className="w-full text-sm border border-gray-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-brand-blue/30 disabled:bg-gray-50 disabled:text-gray-500"
                >
                  {DOC_TYPES.map(d => <option key={d.key} value={d.key}>{d.label}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">
                  <span className="inline-flex items-center gap-1"><Building2 size={11} /> Entity</span>
                </label>
                <select
                  value={tpl.entityId ?? ''}
                  onChange={e => patch({ entityId: e.target.value ? Number(e.target.value) : null })}
                  className="w-full text-sm border border-gray-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-brand-blue/30"
                >
                  <option value="">All Entities</option>
                  {entities.map(e => <option key={e.id} value={e.id}>{e.name}</option>)}
                </select>
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">Description (optional)</label>
              <input
                value={tpl.description ?? ''}
                onChange={e => patch({ description: e.target.value })}
                placeholder="Short description of this template"
                className="w-full text-sm border border-gray-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-brand-blue/30"
              />
            </div>
          </div>

          {/* Header settings */}
          <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
            <button
              onClick={() => setHeaderOpen(o => !o)}
              className="w-full flex items-center justify-between px-4 py-3 text-sm font-semibold text-gray-800 hover:bg-gray-50 transition-colors"
            >
              Header / Letterhead
              <ChevronDown size={14} className={`text-gray-400 transition-transform ${headerOpen ? 'rotate-180' : ''}`} />
            </button>
            {headerOpen && (
              <div className="px-4 pb-4 space-y-3 border-t border-gray-100">
                <div className="grid grid-cols-2 gap-2 pt-3">
                  {[
                    ['showLogo', 'Company Logo'],
                    ['showEntityName', 'Entity Name'],
                    ['showAddress', 'Address'],
                    ['showGstin', 'GSTIN'],
                  ].map(([key, label]) => (
                    <label key={key} className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={!!tpl.header[key]}
                        onChange={e => patchHeader({ [key]: e.target.checked })}
                        className="rounded border-gray-300 text-brand-blue focus:ring-brand-blue/30"
                      />
                      <span className="text-xs text-gray-700">{label}</span>
                    </label>
                  ))}
                </div>
                <div>
                  <label className="block text-xs text-gray-500 mb-1">Layout</label>
                  <div className="flex gap-2">
                    {['left', 'center', 'right'].map(l => (
                      <button key={l} onClick={() => patchHeader({ layout: l })}
                        className={`flex-1 py-1.5 text-xs font-medium rounded-lg border transition-colors capitalize ${tpl.header.layout === l ? 'bg-brand-blue text-white border-brand-blue' : 'border-gray-200 text-gray-600 hover:bg-gray-50'}`}>
                        {l}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Blocks */}
          <div className="space-y-2">
            {tpl.blocks.map((block, i) => (
              <BlockRow
                key={block.id}
                block={block}
                index={i}
                total={tpl.blocks.length}
                expanded={expandedBlockId === block.id}
                onToggle={() => setExpandedBlockId(x => x === block.id ? null : block.id)}
                onMove={moveBlock}
                onRemove={removeBlock}
                onPatch={patchBlock}
              />
            ))}
          </div>

          {/* Add block palette */}
          <div className="bg-white border border-gray-200 rounded-xl p-3">
            <p className="text-xs text-gray-500 font-medium mb-2">Add Block</p>
            <div className="flex flex-wrap gap-2">
              {BLOCK_PALETTE.map(({ type, icon: Icon, label }) => (
                <button
                  key={type}
                  onClick={() => addBlock(type)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-gray-700 bg-gray-50 border border-gray-200 rounded-lg hover:bg-gray-100 transition-colors"
                >
                  <Icon size={12} className="text-gray-500" />
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* Footer settings */}
          <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
            <button
              onClick={() => setFooterOpen(o => !o)}
              className="w-full flex items-center justify-between px-4 py-3 text-sm font-semibold text-gray-800 hover:bg-gray-50 transition-colors"
            >
              Footer
              <ChevronDown size={14} className={`text-gray-400 transition-transform ${footerOpen ? 'rotate-180' : ''}`} />
            </button>
            {footerOpen && (
              <div className="px-4 pb-4 space-y-3 border-t border-gray-100 pt-3">
                <div>
                  <label className="block text-xs text-gray-500 mb-1">Footer text</label>
                  <input
                    value={tpl.footer.text ?? ''}
                    onChange={e => patchFooter({ text: e.target.value })}
                    placeholder="e.g. Thank you for your business!"
                    className="w-full text-xs border border-gray-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-brand-blue/30"
                  />
                </div>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={!!tpl.footer.showPageNumber}
                    onChange={e => patchFooter({ showPageNumber: e.target.checked })}
                    className="rounded border-gray-300 text-brand-blue focus:ring-brand-blue/30"
                  />
                  <span className="text-xs text-gray-700">Show page number</span>
                </label>
              </div>
            )}
          </div>
        </div>

        {/* ── Preview column ── */}
        <div className={mobileTab === 'preview' ? '' : 'hidden xl:block'}>
          <A4Preview tpl={tpl} entities={entities} />
        </div>
      </div>
    </div>
  )
}
