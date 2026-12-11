import { useState, useEffect, useRef, useCallback, useMemo } from 'react'
import { useParams, useSearchParams, useNavigate } from 'react-router-dom'
import {
  ArrowLeft, ChevronDown, ChevronUp, Plus, Trash2, Check, Building2,
  Type, Table2, Calculator, User, Pen, Minus, AlignCenter,
  AlignLeft, AlignRight, Bold, ChevronRight, Star, AlertCircle,
} from 'lucide-react'
import {
  getDocTemplate, saveDocTemplate, makeNewBlock, makeNewTemplate,
  setDefaultDocTemplate, DOC_VARIABLES, SAMPLE_VALUES,
} from '../data/documentTemplatesStore'
import { logAudit } from '../data/auditLogStore'
import { getActiveCompanyEntities } from '../data/companyEntities'
import { getInvoices } from '../data/invoicesStore'
import { getPayments } from '../data/paymentsStore'
import { CUSTOMERS } from '../data/customersData'
import { amountInWords } from '../data/billingData'
import { normalizeMode } from '../data/paymentModes'
import DocumentRenderer from '../components/documents/DocumentRenderer'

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
  text: 'Text', kyc: 'KYC Details', table: 'Line Items Table',
  totals: 'Totals', signature: 'Signature', divider: 'Divider', spacer: 'Spacer',
}

const KYC_FIELDS = [
  { key: 'name', label: 'Customer Name' }, { key: 'address', label: 'Address' },
  { key: 'phone', label: 'Phone' }, { key: 'email', label: 'Email' },
  { key: 'planName', label: 'Plan Name' }, { key: 'installationDate', label: 'Installation Date' },
  { key: 'connectionType', label: 'Connection Type' },
]

const PAGE_SIZES = { A4: { w: 794, h: 1123 }, Letter: { w: 816, h: 1056 } }
const MM_TO_PX = 3.78 // 1mm ≈ 3.78px at 96dpi

function getPageDims(page) {
  const base = PAGE_SIZES[page?.size] ?? PAGE_SIZES.A4
  return page?.orientation === 'landscape' ? { w: base.h, h: base.w } : base
}

// ── Variable substitution for preview ──────────────────────────────────────

function renderWithVars(text) {
  if (!text) return ''
  return text.replace(/\{\{([^}]+)\}\}/g, (_, key) => {
    const val = SAMPLE_VALUES[key.trim()]
    return val !== undefined ? val : `«${key.trim()}»`
  })
}

// Render text with unknown vars highlighted red
function TextWithVars({ text, style }) {
  if (!text) return <span style={{ color: '#d1d5db', fontStyle: 'italic', ...style }}>Empty text</span>
  const parts = []
  let last = 0
  const re = /\{\{([^}]+)\}\}/g
  let m
  while ((m = re.exec(text)) !== null) {
    if (m.index > last) parts.push({ t: text.slice(last, m.index), ok: true })
    const key = m[1].trim()
    const val = SAMPLE_VALUES[key]
    parts.push({ t: val !== undefined ? val : `{{${key}}}`, ok: val !== undefined })
    last = m.index + m[0].length
  }
  if (last < text.length) parts.push({ t: text.slice(last), ok: true })
  return (
    <span style={style}>
      {parts.map((p, i) => (
        <span key={i} style={p.ok ? undefined : { color: '#ef4444', background: '#fee2e2', borderRadius: 2, padding: '0 2px' }}>{p.t}</span>
      ))}
    </span>
  )
}

// ── Insert Variable helper ──────────────────────────────────────────────────

function VarInsert({ docType, onInsert }) {
  const groups = DOC_VARIABLES[docType] ?? []
  const [open, setOpen] = useState(false)

  if (!groups.length) return null

  return (
    <div className="relative inline-block">
      <button
        type="button"
        onClick={() => setOpen(o => !o)}
        className="inline-flex items-center gap-1 px-2 py-1 text-[10px] font-medium text-blue-700 bg-blue-50 border border-blue-200 rounded hover:bg-blue-100 transition-colors"
      >
        {'{ }'} Insert Variable <ChevronDown size={9} />
      </button>
      {open && (
        <div
          className="absolute z-50 left-0 top-full mt-1 w-56 bg-white border border-gray-200 rounded-xl shadow-lg overflow-hidden"
          onMouseLeave={() => setOpen(false)}
        >
          {groups.map(g => (
            <div key={g.group}>
              <div className="px-3 py-1.5 text-[10px] font-semibold text-gray-400 uppercase tracking-wide bg-gray-50 border-b border-gray-100">{g.label}</div>
              {g.vars.map(v => (
                <button
                  key={v.key}
                  type="button"
                  onClick={() => { onInsert(`{{${g.group}.${v.key}}}`); setOpen(false) }}
                  className="w-full text-left px-3 py-1.5 text-xs text-gray-700 hover:bg-blue-50 hover:text-blue-700 transition-colors"
                >
                  <span className="font-mono text-[10px] text-gray-400 mr-1">{`{{${g.group}.${v.key}}}`}</span>
                  {v.label}
                </button>
              ))}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

// ── Preview components ──────────────────────────────────────────────────────

function HeaderPreview({ header, entity }) {
  const hasContent = header.showEntityName || header.showAddress || header.showGstin
  if (!hasContent && !header.showLogo) return null

  const info = (
    <>
      {header.showEntityName && <p style={{ fontWeight: 700, fontSize: 14, margin: '2px 0' }}>{entity?.name ?? 'Company Name'}</p>}
      {header.showAddress && <p style={{ fontSize: 10, color: '#6b7280', margin: '2px 0' }}>{entity?.address ?? ''}</p>}
      {header.showGstin && entity?.gstin && <p style={{ fontSize: 10, color: '#6b7280', margin: '2px 0' }}>GSTIN: {entity.gstin}</p>}
      {header.rightText && <p style={{ fontSize: 10, color: '#374151', margin: '4px 0 0' }}><TextWithVars text={header.rightText} /></p>}
    </>
  )

  const logo = header.showLogo ? (
    <div style={{ width: 48, height: 48, background: '#dbeafe', borderRadius: 8, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 9, color: '#1d4ed8', fontWeight: 700, flexShrink: 0 }}>LOGO</div>
  ) : null

  const base = { marginBottom: 16, paddingBottom: 12, borderBottom: '2px solid #1d4ed8' }

  if (header.layout === 'center') return (
    <div style={{ ...base, textAlign: 'center' }}>
      {logo && <div style={{ display: 'inline-flex', marginBottom: 8 }}>{logo}</div>}
      {info}
    </div>
  )

  if (header.layout === 'left') return (
    <div style={{ ...base, display: 'flex', alignItems: 'flex-start', gap: 12 }}>
      {logo}
      <div>{info}</div>
    </div>
  )

  return (
    <div style={{ ...base, display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
      {logo}
      <div style={{ textAlign: 'right' }}>{info}</div>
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
        <TextWithVars text={block.content} />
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
              {cols.map((c, i) => <th key={i} style={{ width: c.w, padding: '4px 6px', textAlign: 'left', border: '1px solid #e5e7eb', fontWeight: 600, color: '#374151' }}>{c.label}</th>)}
            </tr>
          </thead>
          <tbody>
            {[1, 2].map(r => (
              <tr key={r}>{cols.map((_, i) => <td key={i} style={{ padding: '3px 6px', border: '1px solid #e5e7eb', color: '#d1d5db' }}>—</td>)}</tr>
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

  if (block.type === 'divider') return <hr style={{ border: 'none', borderTop: '1px solid #e5e7eb', margin: '8px 0' }} />
  if (block.type === 'spacer') {
    const H = { sm: 12, md: 24, lg: 48 }
    return <div style={{ height: H[block.height] ?? 24 }} />
  }
  return null
}

// Convert flat SAMPLE_VALUES {"group.field": val} → nested {group: {field: val}}
function flatToNested(flat) {
  const out = {}
  for (const [k, v] of Object.entries(flat)) {
    const dot = k.indexOf('.')
    if (dot < 0) continue
    const group = k.slice(0, dot)
    const field = k.slice(dot + 1)
    if (!out[group]) out[group] = {}
    out[group][field] = v
  }
  return { ...out, _lines: [], _totals: {} }
}

function buildPreviewDataForRecord(docType, recordId, entities, entity) {
  const fmtCur = n => '₹' + Number(n).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  if (docType === 'invoice') {
    const rawInv = getInvoices().find(i => i.no === recordId)
    if (!rawInv) return null
    const cust = CUSTOMERS.find(c => c.id === rawInv.customerId)
    const ent  = entities.find(e => e.id === rawInv.entityId) ?? entity
    const taxable = rawInv.taxableAmount || 0
    const igst = rawInv.igst ?? 0
    const sgst = rawInv.sgst ?? (igst > 0 ? 0 : Math.round(taxable * 0.09 * 100) / 100)
    const cgst = rawInv.cgst ?? (igst > 0 ? 0 : Math.round(taxable * 0.09 * 100) / 100)
    const grandTotal = rawInv.totalAmount || (taxable + (igst > 0 ? igst : sgst + cgst))
    return {
      customer: { name: cust?.name ?? '', id: rawInv.customerId, address: cust?.address?.billingAddress ?? '', mobile: cust?.phone ?? '', email: cust?.email ?? '', gstin: cust?.gstNo ?? '' },
      plan: { name: rawInv.packageName ?? rawInv.pkg ?? '', speed: '', price: fmtCur(taxable), validity: rawInv.billingPeriod ?? '30 days' },
      invoice: { no: rawInv.no, date: rawInv.date ?? rawInv.issueDate, dueDate: rawInv.dueDate, periodStart: '', periodEnd: '', subtotal: fmtCur(taxable), cgst: fmtCur(cgst), sgst: fmtCur(sgst), igst: fmtCur(igst), total: fmtCur(grandTotal), amountInWords: amountInWords(grandTotal) },
      company: { name: ent?.name ?? '', gstin: ent?.gstin ?? '', address: ent?.address ?? '', bankName: ent?.bank?.bankName ?? '', bankAccount: ent?.bank?.accountNo ?? '', ifsc: ent?.bank?.ifsc ?? '' },
      _lines: (rawInv.lines || []).map(l => ({ description: l.description, hsn: l.hsnSac ?? '', amount: fmtCur(l.amount ?? l.unitPrice * l.quantity), gst: igst > 0 ? 'IGST' : 'GST', total: fmtCur(l.amount ?? l.unitPrice * l.quantity) })),
      _totals: { subtotal: fmtCur(taxable), cgst: fmtCur(cgst), sgst: fmtCur(sgst), igst: fmtCur(igst), total: fmtCur(grandTotal) },
    }
  }
  if (docType === 'receipt') {
    const pmt = getPayments().find(p => p.id === recordId)
    if (!pmt) return null
    const cust = CUSTOMERS.find(c => c.id === pmt.customerId)
    const ent  = entities.find(e => e.id === pmt.entityId) ?? entity
    const paidAmt = pmt.paid || pmt.total || 0
    return {
      customer: { name: cust?.name ?? '', id: pmt.customerId, address: cust?.address?.billingAddress ?? '', mobile: cust?.phone ?? '', email: cust?.email ?? '', gstin: cust?.gstNo ?? '' },
      payment: { receiptNo: pmt.receiptNo, date: pmt.paymentDate ?? pmt.date, mode: normalizeMode(pmt.mode), reference: pmt.orderNo !== '—' ? (pmt.orderNo ?? '') : '', status: pmt.status, amount: fmtCur(paidAmt), inWords: amountInWords(paidAmt), invoiceNos: (pmt.invoiceNos ?? []).filter(Boolean).join(', ') },
      company: { name: ent?.name ?? '', gstin: ent?.gstin ?? '', address: ent?.address ?? '' },
      _lines: [], _totals: { total: fmtCur(paidAmt) },
    }
  }
  if (docType === 'caf') {
    const cust = CUSTOMERS.find(c => String(c.id) === recordId)
    if (!cust) return null
    const cafNo = `CAF-${new Date().getFullYear()}-${String(cust.id).padStart(4, '0')}`
    return {
      customer: { name: cust.name, id: String(cust.id), address: cust.address?.installAddress ?? '', mobile: cust.phone ?? '', email: cust.email ?? '', gstin: cust.gstNo ?? '' },
      plan: { name: cust.plan ?? '', speed: '', price: '', validity: '30 days' },
      caf: { no: cafNo, activationDate: cust.createdOn ?? '', kycType: cust.kyc?.idProofType ?? 'Aadhaar Card', kycNumber: '****' + String(cust.kyc?.aadhaar ?? '').slice(-4), installationAddress: cust.address?.installAddress ?? '', salesExecutive: cust.accountManager ?? '', connectionType: cust.connectionType ?? 'Fiber' },
      company: { name: entity?.name ?? '', gstin: entity?.gstin ?? '', address: entity?.address ?? '' },
      _lines: [], _totals: {},
    }
  }
  return null
}

function EditorPreview({ tpl, entities }) {
  const entity   = entities.find(e => e.id === tpl.entityId) ?? entities[0]
  const [previewId, setPreviewId] = useState('')
  const records = useMemo(() => {
    if (tpl.docType === 'invoice') return getInvoices().slice(0, 30).map(i => ({ id: i.no, label: i.no }))
    if (tpl.docType === 'receipt') return getPayments().slice(0, 30).map(p => ({ id: p.id, label: p.receiptNo ?? p.id }))
    if (tpl.docType === 'caf')     return CUSTOMERS.slice(0, 30).map(c => ({ id: String(c.id), label: c.name }))
    return []
  }, [tpl.docType])
  const data = useMemo(() => {
    if (previewId) {
      const real = buildPreviewDataForRecord(tpl.docType, previewId, entities, entity)
      if (real) return real
    }
    return flatToNested(SAMPLE_VALUES)
  }, [previewId, tpl.docType, entities, entity])
  const page = tpl.page ?? {}
  const sizeLabel = `${page.size ?? 'A4'} ${page.orientation === 'landscape' ? '(Landscape)' : '(Portrait)'}`
  return (
    <div className="sticky top-6">
      <div className="flex items-center justify-between mb-2">
        <p className="text-xs text-gray-500 font-medium">Live Preview</p>
        <span className="text-[10px] text-gray-400">{sizeLabel}</span>
      </div>
      {records.length > 0 && (
        <div className="mb-2">
          <select value={previewId} onChange={e => setPreviewId(e.target.value)}
            className="w-full text-xs border border-gray-200 rounded-lg px-2 py-1.5 focus:outline-none focus:ring-2 focus:ring-brand-blue/30 bg-white">
            <option value="">Preview with sample data</option>
            {records.map(r => <option key={r.id} value={r.id}>{r.label}</option>)}
          </select>
        </div>
      )}
      <DocumentRenderer template={tpl} data={data} mode="preview" entity={entity} />
    </div>
  )
}

function A4Preview({ tpl, entities }) {
  const wrapRef = useRef(null)
  const [scale, setScale] = useState(0.55)
  const entity = entities.find(e => e.id === tpl.entityId)
  const page = tpl.page ?? {}
  const { w: pageW, h: pageH } = getPageDims(page)
  const margins = page.margins ?? { top: 15, bottom: 15, left: 15, right: 15 }
  const padTop = Math.round((margins.top ?? 15) * MM_TO_PX)
  const padBottom = Math.round((margins.bottom ?? 15) * MM_TO_PX)
  const padLeft = Math.round((margins.left ?? 15) * MM_TO_PX)
  const padRight = Math.round((margins.right ?? 15) * MM_TO_PX)
  const hdrH = Math.round((page.headerHeight ?? 0) * MM_TO_PX)
  const ftrH = Math.round((page.footerHeight ?? 0) * MM_TO_PX)

  useEffect(() => {
    if (!wrapRef.current) return
    const obs = new ResizeObserver(([entry]) => {
      setScale(Math.min((entry.contentRect.width - 16) / pageW, 1))
    })
    obs.observe(wrapRef.current)
    return () => obs.disconnect()
  }, [pageW])

  const visH = Math.round(pageH * scale + 16)
  const sizeLabel = `${page.size ?? 'A4'} ${page.orientation === 'landscape' ? '(Landscape)' : '(Portrait)'}`

  return (
    <div ref={wrapRef} className="sticky top-6">
      <div className="flex items-center justify-between mb-2">
        <p className="text-xs text-gray-500 font-medium">Live Preview</p>
        <span className="text-[10px] text-gray-400">{sizeLabel}</span>
      </div>
      <div className="bg-gray-100 rounded-xl overflow-hidden" style={{ height: visH, padding: 8 }}>
        <div
          style={{
            transformOrigin: 'top left',
            transform: `scale(${scale})`,
            width: pageW,
            height: pageH,
            overflow: 'hidden',
            background: '#fff',
            fontFamily: 'Georgia, serif',
            boxSizing: 'border-box',
            position: 'relative',
          }}
          className="shadow-md"
        >
          {/* Header guide */}
          {hdrH > 0 && (
            <div style={{ position: 'absolute', top: 0, left: 0, right: 0, height: hdrH, borderBottom: '1px dashed #93c5fd', background: '#eff6ff22', pointerEvents: 'none', zIndex: 10 }}>
              <span style={{ fontSize: 8, color: '#93c5fd', position: 'absolute', right: 4, top: 2 }}>header {page.headerHeight}mm</span>
            </div>
          )}
          {/* Footer guide */}
          {ftrH > 0 && (
            <div style={{ position: 'absolute', bottom: 0, left: 0, right: 0, height: ftrH, borderTop: '1px dashed #93c5fd', background: '#eff6ff22', pointerEvents: 'none', zIndex: 10 }}>
              <span style={{ fontSize: 8, color: '#93c5fd', position: 'absolute', right: 4, bottom: 2 }}>footer {page.footerHeight}mm</span>
            </div>
          )}

          {/* Content area */}
          <div style={{ position: 'absolute', top: padTop + hdrH, bottom: padBottom + ftrH, left: padLeft, right: padRight, overflow: 'hidden' }}>
            <HeaderPreview header={tpl.header} entity={entity} />
            <div>
              {tpl.blocks.map(block => (
                <BlockPreview key={block.id} block={block} docType={tpl.docType} />
              ))}
            </div>
          </div>

          {/* Footer bar */}
          {(tpl.footer.text || tpl.footer.showPageNumber) && (
            <div style={{ position: 'absolute', bottom: padBottom + ftrH + 4, left: padLeft, right: padRight, borderTop: '1px solid #e5e7eb', paddingTop: 6, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: 9, color: '#9ca3af' }}><TextWithVars text={tpl.footer.text} /></span>
              {tpl.footer.showPageNumber && <span style={{ fontSize: 9, color: '#9ca3af' }}>Page 1 of 1</span>}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

// ── Block settings panels ───────────────────────────────────────────────────

function TextBlockSettings({ block, onChange, docType }) {
  const taRef = useRef(null)

  function insertVar(v) {
    const ta = taRef.current
    if (!ta) { onChange({ content: (block.content ?? '') + v }); return }
    const start = ta.selectionStart
    const end = ta.selectionEnd
    const cur = block.content ?? ''
    onChange({ content: cur.slice(0, start) + v + cur.slice(end) })
    requestAnimationFrame(() => { ta.focus(); ta.setSelectionRange(start + v.length, start + v.length) })
  }

  return (
    <div className="p-3 space-y-3 border-t border-gray-100">
      <div>
        <div className="flex items-center justify-between mb-1">
          <label className="text-xs text-gray-500">Content</label>
          <VarInsert docType={docType} onInsert={insertVar} />
        </div>
        <textarea
          ref={taRef}
          value={block.content ?? ''}
          onChange={e => onChange({ content: e.target.value })}
          rows={3}
          className="w-full text-xs border border-gray-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-brand-blue/30 resize-none"
        />
      </div>
      <div className="flex items-center gap-3 flex-wrap">
        <div>
          <label className="block text-xs text-gray-500 mb-1">Size</label>
          <select value={block.fontSize ?? 'sm'} onChange={e => onChange({ fontSize: e.target.value })} className="text-xs border border-gray-200 rounded-lg px-2 py-1.5 focus:outline-none">
            <option value="xs">XS</option><option value="sm">SM</option>
            <option value="base">Base</option><option value="lg">LG</option><option value="xl">XL</option>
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
  function toggle(key) { onChange({ fields: fields.includes(key) ? fields.filter(f => f !== key) : [...fields, key] }) }
  return (
    <div className="p-3 border-t border-gray-100">
      <label className="block text-xs text-gray-500 mb-2">Fields to include</label>
      <div className="grid grid-cols-2 gap-1.5">
        {KYC_FIELDS.map(f => (
          <label key={f.key} className="flex items-center gap-2 cursor-pointer">
            <input type="checkbox" checked={fields.includes(f.key)} onChange={() => toggle(f.key)} className="rounded border-gray-300 text-brand-blue focus:ring-brand-blue/30" />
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
      <textarea value={block.notes ?? ''} onChange={e => onChange({ notes: e.target.value })} rows={2}
        placeholder="e.g. All amounts in INR. Subject to revision."
        className="w-full text-xs border border-gray-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-brand-blue/30 resize-none" />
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
      <input value={block.label ?? ''} onChange={e => onChange({ label: e.target.value })} placeholder="Signature"
        className="w-full text-xs border border-gray-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-brand-blue/30" />
    </div>
  )
}

function SpacerBlockSettings({ block, onChange }) {
  return (
    <div className="p-3 border-t border-gray-100">
      <label className="block text-xs text-gray-500 mb-1">Height</label>
      <select value={block.height ?? 'md'} onChange={e => onChange({ height: e.target.value })} className="text-xs border border-gray-200 rounded-lg px-2 py-1.5 focus:outline-none">
        <option value="sm">Small</option><option value="md">Medium</option><option value="lg">Large</option>
      </select>
    </div>
  )
}

function BlockSettings({ block, onChange, docType }) {
  if (block.type === 'text')      return <TextBlockSettings block={block} onChange={onChange} docType={docType} />
  if (block.type === 'kyc')       return <KycBlockSettings block={block} onChange={onChange} />
  if (block.type === 'table')     return <TableBlockSettings block={block} onChange={onChange} />
  if (block.type === 'totals')    return <TotalsBlockSettings block={block} onChange={onChange} />
  if (block.type === 'signature') return <SignatureBlockSettings block={block} onChange={onChange} />
  if (block.type === 'spacer')    return <SpacerBlockSettings block={block} onChange={onChange} />
  return null
}

// ── Block row ───────────────────────────────────────────────────────────────

function BlockRow({ block, index, total, expanded, onToggle, onMove, onRemove, onPatch, docType }) {
  const PaletteItem = BLOCK_PALETTE.find(p => p.type === block.type)
  const Icon = PaletteItem?.icon ?? Type
  const hasSettings = block.type !== 'divider'

  return (
    <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
      <div className="flex items-center gap-2 px-3 py-2.5">
        <div className="w-6 h-6 flex items-center justify-center rounded bg-gray-100 text-gray-500 shrink-0">
          <Icon size={12} />
        </div>
        <span className="flex-1 text-xs font-medium text-gray-700 truncate">{BLOCK_LABELS[block.type] ?? block.type}</span>
        <div className="flex items-center gap-0.5">
          <button onClick={() => onMove(index, -1)} disabled={index === 0} title="Move up"
            className="w-6 h-6 flex items-center justify-center text-gray-400 rounded hover:bg-gray-100 disabled:opacity-30 transition-colors"><ChevronUp size={12} /></button>
          <button onClick={() => onMove(index, 1)} disabled={index === total - 1} title="Move down"
            className="w-6 h-6 flex items-center justify-center text-gray-400 rounded hover:bg-gray-100 disabled:opacity-30 transition-colors"><ChevronDown size={12} /></button>
          {hasSettings && (
            <button onClick={onToggle}
              className={`w-6 h-6 flex items-center justify-center rounded transition-colors ${expanded ? 'bg-brand-blue text-white' : 'text-gray-400 hover:bg-gray-100'}`}>
              <ChevronRight size={12} className={`transition-transform ${expanded ? 'rotate-90' : ''}`} />
            </button>
          )}
          <button onClick={() => onRemove(block.id)} title="Remove block"
            className="w-6 h-6 flex items-center justify-center text-gray-400 rounded hover:bg-red-50 hover:text-red-600 transition-colors"><Trash2 size={11} /></button>
        </div>
      </div>
      {expanded && hasSettings && (
        <BlockSettings block={block} onChange={updates => onPatch(block.id, updates)} docType={docType} />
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
      return makeNewTemplate(type, entities[0]?.id ?? null)
    }
    return getDocTemplate(id) ?? null
  })

  const savedRef = useRef(tpl ? JSON.stringify(tpl) : null)
  const isDirty = tpl ? JSON.stringify(tpl) !== savedRef.current : false

  const [expandedBlockId, setExpandedBlockId] = useState(null)
  const [saved, setSaved] = useState(false)
  const [savedAsDefault, setSavedAsDefault] = useState(false)
  const [mobileTab, setMobileTab] = useState('builder')
  const [pageOpen, setPageOpen] = useState(false)
  const [headerOpen, setHeaderOpen] = useState(true)
  const [footerOpen, setFooterOpen] = useState(false)

  // Warn on tab/window close when dirty
  useEffect(() => {
    function onBeforeUnload(e) {
      if (!isDirty) return
      e.preventDefault()
      e.returnValue = ''
    }
    window.addEventListener('beforeunload', onBeforeUnload)
    return () => window.removeEventListener('beforeunload', onBeforeUnload)
  }, [isDirty])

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
  function patchPage(u) { setTpl(t => ({ ...t, page: { ...(t.page ?? {}), ...u } })) }
  function patchMargins(u) { setTpl(t => ({ ...t, page: { ...(t.page ?? {}), margins: { ...(t.page?.margins ?? { top: 15, bottom: 15, left: 15, right: 15 }), ...u } } })) }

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

  function handleBack() {
    if (isDirty && !window.confirm('You have unsaved changes. Leave anyway?')) return
    navigate('/settings/document-templates')
  }

  function handleSave() {
    const result = saveDocTemplate(tpl)
    savedRef.current = JSON.stringify(result)
    setSaved(true)
    setTimeout(() => setSaved(false), 2000)
    if (isNew) {
      navigate(`/settings/document-templates/${result.id}`, { replace: true })
      setTpl(result)
    } else {
      setTpl(result)
    }
  }

  function handleSaveAsDefault() {
    const result = saveDocTemplate(tpl)
    savedRef.current = JSON.stringify(result)
    if (isNew) {
      setTpl(result)
      navigate(`/settings/document-templates/${result.id}`, { replace: true })
    } else {
      setTpl(result)
    }
    setDefaultDocTemplate(result.id)
    logAudit({ module: 'DocumentTemplates', action: 'Edit', details: `Saved "${result.name}" as default ${result.docType} template` })
    setSavedAsDefault(true)
    setTimeout(() => setSavedAsDefault(false), 2000)
  }

  const page = tpl.page ?? {}
  const margins = page.margins ?? { top: 15, bottom: 15, left: 15, right: 15 }

  // Footer var insert
  const footerInputRef = useRef(null)
  function insertFooterVar(v) {
    const inp = footerInputRef.current
    if (!inp) { patchFooter({ text: (tpl.footer.text ?? '') + v }); return }
    const start = inp.selectionStart
    const end = inp.selectionEnd
    const cur = tpl.footer.text ?? ''
    patchFooter({ text: cur.slice(0, start) + v + cur.slice(end) })
    requestAnimationFrame(() => { inp.focus(); inp.setSelectionRange(start + v.length, start + v.length) })
  }

  // Header rightText var insert
  const headerRtRef = useRef(null)
  function insertHeaderVar(v) {
    const inp = headerRtRef.current
    if (!inp) { patchHeader({ rightText: (tpl.header.rightText ?? '') + v }); return }
    const start = inp.selectionStart
    const end = inp.selectionEnd
    const cur = tpl.header.rightText ?? ''
    patchHeader({ rightText: cur.slice(0, start) + v + cur.slice(end) })
    requestAnimationFrame(() => { inp.focus(); inp.setSelectionRange(start + v.length, start + v.length) })
  }

  return (
    <div className="p-6">
      {/* Page header */}
      <div className="flex items-center justify-between gap-4 mb-5 flex-wrap">
        <div className="flex items-center gap-3 min-w-0">
          <button
            onClick={handleBack}
            className="w-8 h-8 flex items-center justify-center rounded-lg border border-gray-200 text-gray-500 hover:bg-gray-50 transition-colors shrink-0"
          >
            <ArrowLeft size={15} />
          </button>
          <div className="min-w-0">
            <h1 className="text-xl font-bold text-gray-900">{isNew ? 'New Template' : 'Edit Template'}</h1>
            {!isNew && <p className="text-xs text-gray-500 mt-0.5 truncate">{tpl.name}</p>}
          </div>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          {isDirty && (
            <span className="inline-flex items-center gap-1 px-2 py-1 text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg">
              <AlertCircle size={11} /> Unsaved changes
            </span>
          )}
          <button
            onClick={handleSaveAsDefault}
            className={`inline-flex items-center gap-1.5 px-3 py-2 text-sm font-medium rounded-lg transition-colors shrink-0 border ${
              savedAsDefault ? 'bg-green-50 text-green-700 border-green-200' : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-50'
            }`}
          >
            <Star size={13} className={savedAsDefault ? 'fill-green-600 text-green-600' : ''} />
            {savedAsDefault ? 'Saved as Default' : 'Save as Default'}
          </button>
          <button
            onClick={handleSave}
            className={`inline-flex items-center gap-1.5 px-3 py-2 text-sm font-medium rounded-lg transition-colors shrink-0 ${
              saved ? 'bg-green-600 text-white' : 'bg-brand-blue text-white hover:bg-blue-700'
            }`}
          >
            {saved ? <><Check size={14} /> Saved</> : 'Save Template'}
          </button>
        </div>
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
              <input value={tpl.name} onChange={e => patch({ name: e.target.value })} placeholder="e.g. Standard Invoice"
                className="w-full text-sm border border-gray-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-brand-blue/30" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">Document Type</label>
                <select value={tpl.docType} onChange={e => patch({ docType: e.target.value })} disabled={!isNew}
                  className="w-full text-sm border border-gray-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-brand-blue/30 disabled:bg-gray-50 disabled:text-gray-500">
                  {DOC_TYPES.map(d => <option key={d.key} value={d.key}>{d.label}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">
                  <span className="inline-flex items-center gap-1"><Building2 size={11} /> Entity</span>
                </label>
                <select value={tpl.entityId ?? ''} onChange={e => patch({ entityId: e.target.value ? Number(e.target.value) : null })}
                  className="w-full text-sm border border-gray-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-brand-blue/30">
                  <option value="">All Entities</option>
                  {entities.map(e => <option key={e.id} value={e.id}>{e.name}</option>)}
                </select>
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">Description (optional)</label>
              <input value={tpl.description ?? ''} onChange={e => patch({ description: e.target.value })} placeholder="Short description of this template"
                className="w-full text-sm border border-gray-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-brand-blue/30" />
            </div>
          </div>

          {/* Page Setup */}
          <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
            <button onClick={() => setPageOpen(o => !o)}
              className="w-full flex items-center justify-between px-4 py-3 text-sm font-semibold text-gray-800 hover:bg-gray-50 transition-colors">
              Page Setup
              <ChevronDown size={14} className={`text-gray-400 transition-transform ${pageOpen ? 'rotate-180' : ''}`} />
            </button>
            {pageOpen && (
              <div className="px-4 pb-4 space-y-3 border-t border-gray-100 pt-3">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs text-gray-500 mb-1">Size</label>
                    <select value={page.size ?? 'A4'} onChange={e => patchPage({ size: e.target.value })}
                      className="w-full text-xs border border-gray-200 rounded-lg px-2 py-1.5 focus:outline-none">
                      <option value="A4">A4</option><option value="Letter">Letter</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs text-gray-500 mb-1">Orientation</label>
                    <div className="flex gap-2">
                      {['portrait', 'landscape'].map(o => (
                        <button key={o} onClick={() => patchPage({ orientation: o })}
                          className={`flex-1 py-1.5 text-xs font-medium rounded-lg border transition-colors capitalize ${(page.orientation ?? 'portrait') === o ? 'bg-brand-blue text-white border-brand-blue' : 'border-gray-200 text-gray-600 hover:bg-gray-50'}`}>
                          {o}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
                <div>
                  <label className="block text-xs text-gray-500 mb-1">Margins (mm)</label>
                  <div className="grid grid-cols-4 gap-2">
                    {[['top', 'Top'], ['bottom', 'Bottom'], ['left', 'Left'], ['right', 'Right']].map(([k, lbl]) => (
                      <div key={k}>
                        <label className="block text-[10px] text-gray-400 mb-0.5">{lbl}</label>
                        <input type="number" min={0} max={50} value={margins[k] ?? 15}
                          onChange={e => patchMargins({ [k]: Number(e.target.value) })}
                          className="w-full text-xs border border-gray-200 rounded-lg px-2 py-1.5 focus:outline-none" />
                      </div>
                    ))}
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs text-gray-500 mb-1">Header Height (mm)</label>
                    <input type="number" min={0} max={80} value={page.headerHeight ?? 0}
                      onChange={e => patchPage({ headerHeight: Number(e.target.value) })}
                      className="w-full text-xs border border-gray-200 rounded-lg px-2 py-1.5 focus:outline-none" />
                    <p className="text-[10px] text-gray-400 mt-0.5">0 = no guide line</p>
                  </div>
                  <div>
                    <label className="block text-xs text-gray-500 mb-1">Footer Height (mm)</label>
                    <input type="number" min={0} max={80} value={page.footerHeight ?? 0}
                      onChange={e => patchPage({ footerHeight: Number(e.target.value) })}
                      className="w-full text-xs border border-gray-200 rounded-lg px-2 py-1.5 focus:outline-none" />
                    <p className="text-[10px] text-gray-400 mt-0.5">0 = no guide line</p>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Header settings */}
          <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
            <button onClick={() => setHeaderOpen(o => !o)}
              className="w-full flex items-center justify-between px-4 py-3 text-sm font-semibold text-gray-800 hover:bg-gray-50 transition-colors">
              Header / Letterhead
              <ChevronDown size={14} className={`text-gray-400 transition-transform ${headerOpen ? 'rotate-180' : ''}`} />
            </button>
            {headerOpen && (
              <div className="px-4 pb-4 space-y-3 border-t border-gray-100">
                <div className="grid grid-cols-2 gap-2 pt-3">
                  {[['showLogo', 'Company Logo'], ['showEntityName', 'Entity Name'], ['showAddress', 'Address'], ['showGstin', 'GSTIN']].map(([key, label]) => (
                    <label key={key} className="flex items-center gap-2 cursor-pointer">
                      <input type="checkbox" checked={!!tpl.header[key]} onChange={e => patchHeader({ [key]: e.target.checked })}
                        className="rounded border-gray-300 text-brand-blue focus:ring-brand-blue/30" />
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
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs text-gray-500">Right-side text (optional)</label>
                    <VarInsert docType={tpl.docType} onInsert={insertHeaderVar} />
                  </div>
                  <input ref={headerRtRef} value={tpl.header.rightText ?? ''} onChange={e => patchHeader({ rightText: e.target.value })}
                    placeholder="e.g. Invoice No: {{invoice.no}}"
                    className="w-full text-xs border border-gray-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-brand-blue/30" />
                </div>
              </div>
            )}
          </div>

          {/* Blocks */}
          <div className="space-y-2">
            {tpl.blocks.map((block, i) => (
              <BlockRow key={block.id} block={block} index={i} total={tpl.blocks.length}
                expanded={expandedBlockId === block.id}
                onToggle={() => setExpandedBlockId(x => x === block.id ? null : block.id)}
                onMove={moveBlock} onRemove={removeBlock} onPatch={patchBlock} docType={tpl.docType} />
            ))}
          </div>

          {/* Add block palette */}
          <div className="bg-white border border-gray-200 rounded-xl p-3">
            <p className="text-xs text-gray-500 font-medium mb-2">Add Block</p>
            <div className="flex flex-wrap gap-2">
              {BLOCK_PALETTE.map(({ type, icon: Icon, label }) => (
                <button key={type} onClick={() => addBlock(type)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-gray-700 bg-gray-50 border border-gray-200 rounded-lg hover:bg-gray-100 transition-colors">
                  <Icon size={12} className="text-gray-500" />{label}
                </button>
              ))}
            </div>
          </div>

          {/* Footer settings */}
          <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
            <button onClick={() => setFooterOpen(o => !o)}
              className="w-full flex items-center justify-between px-4 py-3 text-sm font-semibold text-gray-800 hover:bg-gray-50 transition-colors">
              Footer
              <ChevronDown size={14} className={`text-gray-400 transition-transform ${footerOpen ? 'rotate-180' : ''}`} />
            </button>
            {footerOpen && (
              <div className="px-4 pb-4 space-y-3 border-t border-gray-100 pt-3">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs text-gray-500">Footer text</label>
                    <VarInsert docType={tpl.docType} onInsert={insertFooterVar} />
                  </div>
                  <input ref={footerInputRef} value={tpl.footer.text ?? ''} onChange={e => patchFooter({ text: e.target.value })}
                    placeholder="e.g. Thank you for your business!"
                    className="w-full text-xs border border-gray-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-brand-blue/30" />
                </div>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={!!tpl.footer.showPageNumber} onChange={e => patchFooter({ showPageNumber: e.target.checked })}
                    className="rounded border-gray-300 text-brand-blue focus:ring-brand-blue/30" />
                  <span className="text-xs text-gray-700">Show page number</span>
                </label>
              </div>
            )}
          </div>
        </div>

        {/* ── Preview column ── */}
        <div className={mobileTab === 'preview' ? '' : 'hidden xl:block'}>
          <EditorPreview tpl={tpl} entities={entities} />
        </div>
      </div>
    </div>
  )
}
