import { useState, useEffect, useRef } from 'react'

const PAGE_SIZES = { A4: { w: 794, h: 1123 }, Letter: { w: 816, h: 1056 } }
const MM_TO_PX = 3.78

function getPageDims(page) {
  const base = PAGE_SIZES[page?.size] ?? PAGE_SIZES.A4
  return page?.orientation === 'landscape' ? { w: base.h, h: base.w } : base
}

export function resolveVariables(text, data) {
  if (!text) return ''
  return text.replace(/\{\{([^}]+)\}\}/g, (_, key) => {
    const [group, field] = key.trim().split('.')
    const val = data?.[group]?.[field]
    return val !== undefined && val !== null && val !== '' ? String(val) : ''
  })
}

function TextWithVars({ text, style, data, mode }) {
  if (!text) return <span style={{ color: '#d1d5db', fontStyle: 'italic', ...style }}>Empty text</span>

  if (mode === 'print') {
    return <span style={style}>{resolveVariables(text, data)}</span>
  }

  // Preview: highlight unresolved vars in red
  const parts = []
  let last = 0
  const re = /\{\{([^}]+)\}\}/g
  let m
  while ((m = re.exec(text)) !== null) {
    if (m.index > last) parts.push({ t: text.slice(last, m.index), ok: true })
    const key = m[1].trim()
    const [group, field] = key.split('.')
    const val = data?.[group]?.[field]
    parts.push({ t: val !== undefined && val !== null ? String(val) : `{{${key}}}`, ok: val !== undefined && val !== null })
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

function DocHeader({ header, entity, data, mode }) {
  const hasContent = header.showEntityName || header.showAddress || header.showGstin
  if (!hasContent && !header.showLogo) return null

  const info = (
    <>
      {header.showEntityName && <p style={{ fontWeight: 700, fontSize: 14, margin: '2px 0' }}>{entity?.name ?? 'Company Name'}</p>}
      {header.showAddress && entity?.address && <p style={{ fontSize: 10, color: '#6b7280', margin: '2px 0' }}>{entity.address}</p>}
      {header.showGstin && entity?.gstin && <p style={{ fontSize: 10, color: '#6b7280', margin: '2px 0' }}>GSTIN: {entity.gstin}</p>}
      {header.rightText && (
        <p style={{ fontSize: 10, color: '#374151', margin: '4px 0 0' }}>
          <TextWithVars text={header.rightText} data={data} mode={mode} />
        </p>
      )}
    </>
  )

  const logo = header.showLogo ? (
    entity?.logoUrl
      ? <img src={entity.logoUrl} alt="logo" style={{ width: 48, height: 48, borderRadius: 8, objectFit: 'contain', flexShrink: 0 }} />
      : <div style={{ width: 48, height: 48, background: '#dbeafe', borderRadius: 8, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 9, color: '#1d4ed8', fontWeight: 700, flexShrink: 0 }}>LOGO</div>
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
    { label: 'Description', w: '40%', key: 'description' },
    { label: 'HSN/SAC',     w: '15%', key: 'hsn' },
    { label: 'Amount (₹)', w: '15%', key: 'amount' },
    { label: 'GST',         w: '10%', key: 'gst' },
    { label: 'Total (₹)',  w: '20%', key: 'total' },
  ],
  receipt: [
    { label: 'Description', w: '55%', key: 'description' },
    { label: 'Amount (₹)', w: '25%', key: 'amount' },
    { label: 'Mode',        w: '20%', key: 'mode' },
  ],
  caf: [
    { label: 'Package',      w: '50%', key: 'package' },
    { label: 'Speed',        w: '25%', key: 'speed' },
    { label: 'Monthly (₹)', w: '25%', key: 'monthly' },
  ],
}

const KYC_FIELD_MAP = {
  name:             d => d?.customer?.name,
  address:          d => d?.customer?.address,
  phone:            d => d?.customer?.mobile,
  email:            d => d?.customer?.email,
  planName:         d => d?.plan?.name,
  installationDate: d => d?.caf?.activationDate,
  connectionType:   d => d?._connectionType,
}

const KYC_LABELS = {
  name: 'Customer Name', address: 'Address', phone: 'Phone', email: 'Email',
  planName: 'Plan', installationDate: 'Installation Date', connectionType: 'Connection Type',
}

function DocBlock({ block, docType, data, mode }) {
  if (block.type === 'text') {
    const SIZE = { xs: 10, sm: 11, base: 13, lg: 16, xl: 20 }
    return (
      <p style={{ fontSize: SIZE[block.fontSize] ?? 13, fontWeight: block.bold ? 700 : 400, textAlign: block.align ?? 'left', marginBottom: 8, color: '#1f2937' }}>
        <TextWithVars text={block.content} data={data} mode={mode} />
      </p>
    )
  }

  if (block.type === 'table') {
    const cols = TABLE_COLS[docType] ?? TABLE_COLS.invoice
    const lines = data?._lines
    const hasRealLines = mode === 'print' && Array.isArray(lines) && lines.length > 0
    return (
      <div style={{ marginBottom: 12 }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 10 }}>
          <thead>
            <tr style={{ background: '#f3f4f6' }}>
              {cols.map((c, i) => (
                <th key={i} style={{ width: c.w, padding: '4px 6px', textAlign: 'left', border: '1px solid #e5e7eb', fontWeight: 600, color: '#374151' }}>
                  {c.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {hasRealLines
              ? lines.map((row, ri) => (
                <tr key={ri}>
                  {cols.map((c, ci) => (
                    <td key={ci} style={{ padding: '3px 6px', border: '1px solid #e5e7eb', color: '#374151' }}>
                      {row[c.key] ?? '—'}
                    </td>
                  ))}
                </tr>
              ))
              : [1, 2].map(r => (
                <tr key={r}>
                  {cols.map((_, i) => <td key={i} style={{ padding: '3px 6px', border: '1px solid #e5e7eb', color: '#d1d5db' }}>—</td>)}
                </tr>
              ))
            }
          </tbody>
        </table>
        {block.notes && <p style={{ fontSize: 9, color: '#6b7280', marginTop: 3 }}>{block.notes}</p>}
      </div>
    )
  }

  if (block.type === 'totals') {
    const totals = data?._totals
    const hasReal = mode === 'print' && totals
    const ph = (v) => <span style={{ color: '#d1d5db' }}>₹ —</span>
    const rv = (v) => <span style={{ color: '#374151' }}>{v}</span>
    const showIgst = hasReal && totals.igst && totals.igst !== '₹0.00'
    return (
      <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 12 }}>
        <table style={{ fontSize: 10, minWidth: 180 }}>
          <tbody>
            <tr>
              <td style={{ padding: '2px 8px', color: '#6b7280' }}>Subtotal</td>
              <td style={{ padding: '2px 8px', textAlign: 'right' }}>{hasReal ? rv(totals.subtotal) : ph()}</td>
            </tr>
            {block.showDiscount && (
              <tr>
                <td style={{ padding: '2px 8px', color: '#6b7280' }}>Discount</td>
                <td style={{ padding: '2px 8px', textAlign: 'right' }}>{hasReal && totals.discount ? rv(totals.discount) : ph()}</td>
              </tr>
            )}
            {block.showTax && (showIgst ? (
              <tr>
                <td style={{ padding: '2px 8px', color: '#6b7280' }}>IGST</td>
                <td style={{ padding: '2px 8px', textAlign: 'right' }}>{hasReal ? rv(totals.igst) : ph()}</td>
              </tr>
            ) : (
              <>
                <tr>
                  <td style={{ padding: '2px 8px', color: '#6b7280' }}>CGST (9%)</td>
                  <td style={{ padding: '2px 8px', textAlign: 'right' }}>{hasReal ? rv(totals.cgst) : ph()}</td>
                </tr>
                <tr>
                  <td style={{ padding: '2px 8px', color: '#6b7280' }}>SGST (9%)</td>
                  <td style={{ padding: '2px 8px', textAlign: 'right' }}>{hasReal ? rv(totals.sgst) : ph()}</td>
                </tr>
              </>
            ))}
            <tr style={{ borderTop: '1px solid #e5e7eb' }}>
              <td style={{ padding: '4px 8px', fontWeight: 700, color: '#111827' }}>Total</td>
              <td style={{ padding: '4px 8px', textAlign: 'right', fontWeight: 700 }}>
                {hasReal ? <span style={{ color: '#111827' }}>{totals.total}</span> : ph()}
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    )
  }

  if (block.type === 'kyc') {
    return (
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '4px 16px', marginBottom: 12, fontSize: 10 }}>
        {(block.fields ?? []).map(f => {
          const val = KYC_FIELD_MAP[f]?.(data)
          const hasVal = mode === 'print' && val
          return (
            <div key={f} style={{ display: 'flex', gap: 4 }}>
              <span style={{ color: '#6b7280', minWidth: 80, flexShrink: 0 }}>{KYC_LABELS[f] ?? f}:</span>
              {hasVal
                ? <span style={{ color: '#374151', flex: 1 }}>{val}</span>
                : <span style={{ color: '#d1d5db', borderBottom: '0.5px solid #d1d5db', flex: 1 }} />
              }
            </div>
          )
        })}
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

// ── Print layout ─────────────────────────────────────────────────────────────
// Full-size, natural-flow rendering used in document pages (window.print()).

function PrintLayout({ template, data, entity }) {
  const page = template.page ?? {}
  const margins = page.margins ?? { top: 15, bottom: 15, left: 15, right: 15 }
  const pad = {
    paddingTop:    Math.round((margins.top ?? 15) * MM_TO_PX),
    paddingBottom: Math.round((margins.bottom ?? 15) * MM_TO_PX),
    paddingLeft:   Math.round((margins.left ?? 15) * MM_TO_PX),
    paddingRight:  Math.round((margins.right ?? 15) * MM_TO_PX),
  }

  return (
    <div style={{ ...pad, fontFamily: 'Georgia, serif', background: '#fff', boxSizing: 'border-box', minWidth: 0 }}>
      <DocHeader header={template.header} entity={entity} data={data} mode="print" />
      <div>
        {template.blocks.map(block => (
          <DocBlock key={block.id} block={block} docType={template.docType} data={data} mode="print" />
        ))}
      </div>
      {(template.footer.text || template.footer.showPageNumber) && (
        <div style={{ marginTop: 16, paddingTop: 6, borderTop: '1px solid #e5e7eb', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span style={{ fontSize: 9, color: '#9ca3af' }}>
            <TextWithVars text={template.footer.text} data={data} mode="print" />
          </span>
          {template.footer.showPageNumber && <span style={{ fontSize: 9, color: '#9ca3af' }}>Page 1 of 1</span>}
        </div>
      )}
    </div>
  )
}

// ── Preview layout ────────────────────────────────────────────────────────────
// Scaled A4 box used in the template editor.

function PreviewLayout({ template, data, entity }) {
  const wrapRef = useRef(null)
  const [scale, setScale] = useState(0.55)
  const page = template.page ?? {}
  const { w: pageW, h: pageH } = getPageDims(page)
  const margins = page.margins ?? { top: 15, bottom: 15, left: 15, right: 15 }
  const padTop    = Math.round((margins.top    ?? 15) * MM_TO_PX)
  const padBottom = Math.round((margins.bottom ?? 15) * MM_TO_PX)
  const padLeft   = Math.round((margins.left   ?? 15) * MM_TO_PX)
  const padRight  = Math.round((margins.right  ?? 15) * MM_TO_PX)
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
          {hdrH > 0 && (
            <div style={{ position: 'absolute', top: 0, left: 0, right: 0, height: hdrH, borderBottom: '1px dashed #93c5fd', background: '#eff6ff22', pointerEvents: 'none', zIndex: 10 }}>
              <span style={{ fontSize: 8, color: '#93c5fd', position: 'absolute', right: 4, top: 2 }}>header {page.headerHeight}mm</span>
            </div>
          )}
          {ftrH > 0 && (
            <div style={{ position: 'absolute', bottom: 0, left: 0, right: 0, height: ftrH, borderTop: '1px dashed #93c5fd', background: '#eff6ff22', pointerEvents: 'none', zIndex: 10 }}>
              <span style={{ fontSize: 8, color: '#93c5fd', position: 'absolute', right: 4, bottom: 2 }}>footer {page.footerHeight}mm</span>
            </div>
          )}

          <div style={{ position: 'absolute', top: padTop + hdrH, bottom: padBottom + ftrH, left: padLeft, right: padRight, overflow: 'hidden' }}>
            <DocHeader header={template.header} entity={entity} data={data} mode="preview" />
            <div>
              {template.blocks.map(block => (
                <DocBlock key={block.id} block={block} docType={template.docType} data={data} mode="preview" />
              ))}
            </div>
          </div>

          {(template.footer.text || template.footer.showPageNumber) && (
            <div style={{ position: 'absolute', bottom: padBottom + ftrH + 4, left: padLeft, right: padRight, borderTop: '1px solid #e5e7eb', paddingTop: 6, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: 9, color: '#9ca3af' }}>
                <TextWithVars text={template.footer.text} data={data} mode="preview" />
              </span>
              {template.footer.showPageNumber && <span style={{ fontSize: 9, color: '#9ca3af' }}>Page 1 of 1</span>}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

// ── Main export ───────────────────────────────────────────────────────────────

export default function DocumentRenderer({ template, data, mode = 'print', entity = null }) {
  if (!template) return null
  if (mode === 'preview') return <PreviewLayout template={template} data={data} entity={entity} />
  return <PrintLayout template={template} data={data} entity={entity} />
}
