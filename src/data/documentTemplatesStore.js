let _nextId = 5

function bid() { return 'b' + Math.random().toString(36).slice(2, 8) }

function makeInvoiceBlocks(prefix) {
  return [
    { id: prefix + '1', type: 'text', content: 'Tax Invoice', fontSize: 'xl', bold: true, align: 'center' },
    { id: prefix + '2', type: 'kyc', fields: ['name', 'address', 'phone', 'planName'] },
    { id: prefix + '3', type: 'table', notes: '' },
    { id: prefix + '4', type: 'totals', showTax: true, showDiscount: false },
    { id: prefix + '5', type: 'spacer', height: 'md' },
    { id: prefix + '6', type: 'text', content: 'This is a computer-generated document and does not require a signature.', fontSize: 'xs', bold: false, align: 'center' },
  ]
}

function makeCafBlocks(prefix) {
  return [
    { id: prefix + '1', type: 'text', content: 'Customer Application Form', fontSize: 'xl', bold: true, align: 'center' },
    { id: prefix + '2', type: 'kyc', fields: ['name', 'address', 'phone', 'email', 'planName', 'installationDate', 'connectionType'] },
    { id: prefix + '3', type: 'divider' },
    { id: prefix + '4', type: 'text', content: 'Terms & Conditions', fontSize: 'base', bold: true, align: 'left' },
    { id: prefix + '5', type: 'text', content: 'The subscriber agrees to abide by the terms and conditions of service as outlined in the service agreement.', fontSize: 'xs', bold: false, align: 'left' },
    { id: prefix + '6', type: 'spacer', height: 'lg' },
    { id: prefix + '7', type: 'signature', label: 'Subscriber Signature' },
    { id: prefix + '8', type: 'signature', label: 'Authorized Signatory' },
  ]
}

function makeReceiptBlocks(prefix) {
  return [
    { id: prefix + '1', type: 'text', content: 'Payment Receipt', fontSize: 'xl', bold: true, align: 'center' },
    { id: prefix + '2', type: 'kyc', fields: ['name', 'phone', 'planName'] },
    { id: prefix + '3', type: 'table', notes: '' },
    { id: prefix + '4', type: 'totals', showTax: false, showDiscount: false },
    { id: prefix + '5', type: 'spacer', height: 'sm' },
    { id: prefix + '6', type: 'text', content: 'Thank you for your payment!', fontSize: 'sm', bold: false, align: 'center' },
  ]
}

let _templates = [
  {
    id: 'dt-1',
    name: 'Standard Invoice',
    docType: 'invoice',
    entityId: 1,
    description: 'Default tax invoice template with GST breakdown',
    isDefault: true,
    createdAt: '2024-01-01T00:00:00Z',
    updatedAt: '2024-01-01T00:00:00Z',
    header: { showLogo: true, showEntityName: true, showAddress: true, showGstin: true, layout: 'right' },
    footer: { text: 'Thank you for choosing Cityline!', showPageNumber: true },
    blocks: makeInvoiceBlocks('inv1-'),
  },
  {
    id: 'dt-2',
    name: 'Standard Invoice',
    docType: 'invoice',
    entityId: 2,
    description: 'Default tax invoice template for Fiber Solutions',
    isDefault: true,
    createdAt: '2024-01-01T00:00:00Z',
    updatedAt: '2024-01-01T00:00:00Z',
    header: { showLogo: true, showEntityName: true, showAddress: true, showGstin: true, layout: 'right' },
    footer: { text: 'Thank you for choosing Cityline Fiber!', showPageNumber: true },
    blocks: makeInvoiceBlocks('inv2-'),
  },
  {
    id: 'dt-3',
    name: 'Customer Application Form',
    docType: 'caf',
    entityId: null,
    description: 'Standard customer application form for new connections',
    isDefault: true,
    createdAt: '2024-01-01T00:00:00Z',
    updatedAt: '2024-01-01T00:00:00Z',
    header: { showLogo: true, showEntityName: true, showAddress: false, showGstin: false, layout: 'center' },
    footer: { text: '', showPageNumber: false },
    blocks: makeCafBlocks('caf-'),
  },
  {
    id: 'dt-4',
    name: 'Payment Receipt',
    docType: 'receipt',
    entityId: 1,
    description: 'Standard payment acknowledgment receipt',
    isDefault: true,
    createdAt: '2024-01-01T00:00:00Z',
    updatedAt: '2024-01-01T00:00:00Z',
    header: { showLogo: true, showEntityName: true, showAddress: true, showGstin: false, layout: 'right' },
    footer: { text: 'This is an acknowledgment of payment received.', showPageNumber: false },
    blocks: makeReceiptBlocks('rcp-'),
  },
]

const _listeners = []
function notify() { _listeners.forEach(fn => fn([..._templates])) }

export function getDocTemplates() { return [..._templates] }
export function getDocTemplate(id) { return _templates.find(t => t.id === id) ?? null }
export function getDocTemplatesByType(docType) { return _templates.filter(t => t.docType === docType) }

export function subscribeDocTemplates(fn) {
  _listeners.push(fn)
  return () => {
    const i = _listeners.indexOf(fn)
    if (i !== -1) _listeners.splice(i, 1)
  }
}

export function saveDocTemplate(template) {
  const now = new Date().toISOString()
  if (template.id && _templates.some(t => t.id === template.id)) {
    _templates = _templates.map(t => t.id === template.id ? { ...t, ...template, updatedAt: now } : t)
    notify()
    return _templates.find(t => t.id === template.id)
  }
  const newTpl = { ...template, id: 'dt-' + (_nextId++), createdAt: now, updatedAt: now }
  _templates = [..._templates, newTpl]
  notify()
  return newTpl
}

export function deleteDocTemplate(id) {
  _templates = _templates.filter(t => t.id !== id)
  notify()
}

export function duplicateDocTemplate(id) {
  const src = getDocTemplate(id)
  if (!src) return null
  const now = new Date().toISOString()
  const copy = {
    ...src,
    id: 'dt-' + (_nextId++),
    name: src.name + ' (Copy)',
    isDefault: false,
    createdAt: now,
    updatedAt: now,
    blocks: src.blocks.map(b => ({ ...b, id: bid() })),
  }
  _templates = [..._templates, copy]
  notify()
  return copy
}

export function setDefaultDocTemplate(id) {
  const tpl = getDocTemplate(id)
  if (!tpl) return
  _templates = _templates.map(t =>
    t.docType === tpl.docType && (t.entityId === tpl.entityId || t.entityId == null || tpl.entityId == null)
      ? { ...t, isDefault: t.id === id }
      : t,
  )
  notify()
}

export function makeNewBlock(type) {
  const id = bid()
  switch (type) {
    case 'text':      return { id, type, content: 'New text block', fontSize: 'sm', bold: false, align: 'left' }
    case 'table':     return { id, type, notes: '' }
    case 'totals':    return { id, type, showTax: true, showDiscount: false }
    case 'kyc':       return { id, type, fields: ['name', 'phone', 'planName'] }
    case 'signature': return { id, type, label: 'Signature' }
    case 'divider':   return { id, type }
    case 'spacer':    return { id, type, height: 'md' }
    default:          return { id, type }
  }
}
