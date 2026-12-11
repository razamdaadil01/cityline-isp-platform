import { logAudit } from './auditLogStore'

export const DOC_VARIABLES = {
  invoice: [
    { group: 'customer', label: 'Customer', vars: [
      { key: 'name', label: 'Name' }, { key: 'id', label: 'Customer ID' },
      { key: 'address', label: 'Address' }, { key: 'mobile', label: 'Mobile' },
      { key: 'email', label: 'Email' }, { key: 'gstin', label: 'GSTIN' },
    ]},
    { group: 'plan', label: 'Plan', vars: [
      { key: 'name', label: 'Plan Name' }, { key: 'speed', label: 'Speed' },
      { key: 'price', label: 'Price' }, { key: 'validity', label: 'Validity' },
    ]},
    { group: 'invoice', label: 'Invoice', vars: [
      { key: 'no', label: 'Invoice No.' }, { key: 'date', label: 'Date' },
      { key: 'dueDate', label: 'Due Date' }, { key: 'periodStart', label: 'Period Start' },
      { key: 'periodEnd', label: 'Period End' }, { key: 'subtotal', label: 'Subtotal' },
      { key: 'cgst', label: 'CGST' }, { key: 'sgst', label: 'SGST' },
      { key: 'igst', label: 'IGST' }, { key: 'total', label: 'Total' },
      { key: 'amountInWords', label: 'Amount in Words' },
    ]},
    { group: 'company', label: 'Company', vars: [
      { key: 'name', label: 'Company Name' }, { key: 'gstin', label: 'GSTIN' },
      { key: 'address', label: 'Address' }, { key: 'bankName', label: 'Bank Name' },
      { key: 'bankAccount', label: 'Bank Account' }, { key: 'ifsc', label: 'IFSC' },
    ]},
  ],
  receipt: [
    { group: 'customer', label: 'Customer', vars: [
      { key: 'name', label: 'Name' }, { key: 'id', label: 'Customer ID' },
      { key: 'address', label: 'Address' }, { key: 'mobile', label: 'Mobile' },
    ]},
    { group: 'plan', label: 'Plan', vars: [
      { key: 'name', label: 'Plan Name' }, { key: 'speed', label: 'Speed' },
    ]},
    { group: 'payment', label: 'Payment', vars: [
      { key: 'receiptNo', label: 'Receipt No.' }, { key: 'date', label: 'Date' },
      { key: 'mode', label: 'Mode' }, { key: 'reference', label: 'Reference' },
      { key: 'amount', label: 'Amount' },
    ]},
    { group: 'company', label: 'Company', vars: [
      { key: 'name', label: 'Company Name' }, { key: 'gstin', label: 'GSTIN' },
      { key: 'address', label: 'Address' },
    ]},
  ],
  caf: [
    { group: 'customer', label: 'Customer', vars: [
      { key: 'name', label: 'Name' }, { key: 'id', label: 'Customer ID' },
      { key: 'address', label: 'Address' }, { key: 'mobile', label: 'Mobile' },
      { key: 'email', label: 'Email' }, { key: 'gstin', label: 'GSTIN' },
    ]},
    { group: 'plan', label: 'Plan', vars: [
      { key: 'name', label: 'Plan Name' }, { key: 'speed', label: 'Speed' },
      { key: 'price', label: 'Price' }, { key: 'validity', label: 'Validity' },
    ]},
    { group: 'caf', label: 'CAF', vars: [
      { key: 'no', label: 'CAF No.' }, { key: 'activationDate', label: 'Activation Date' },
      { key: 'kycType', label: 'KYC Type' }, { key: 'kycNumber', label: 'KYC Number (masked)' },
      { key: 'installationAddress', label: 'Installation Address' },
      { key: 'salesExecutive', label: 'Sales Executive' },
    ]},
    { group: 'company', label: 'Company', vars: [
      { key: 'name', label: 'Company Name' }, { key: 'gstin', label: 'GSTIN' },
      { key: 'address', label: 'Address' },
    ]},
  ],
}

export const SAMPLE_VALUES = {
  'customer.name': 'Rajan Mehta',
  'customer.id': 'RES-2026-0001',
  'customer.address': '12, Patel Nagar, New Delhi – 110008',
  'customer.mobile': '+91 98765 43210',
  'customer.email': 'rajan.mehta@example.com',
  'customer.gstin': '07AAAPZ0123B1Z5',
  'plan.name': 'FTTH 100Mbps',
  'plan.speed': '100 Mbps',
  'plan.price': '₹999',
  'plan.validity': '30 days',
  'invoice.no': 'CL-INV-2026-0012',
  'invoice.date': '01 Dec 2026',
  'invoice.dueDate': '10 Dec 2026',
  'invoice.periodStart': '01 Dec 2026',
  'invoice.periodEnd': '31 Dec 2026',
  'invoice.subtotal': '₹999.00',
  'invoice.cgst': '₹89.91',
  'invoice.sgst': '₹89.91',
  'invoice.igst': '₹0.00',
  'invoice.total': '₹1,178.82',
  'invoice.amountInWords': 'One Thousand One Hundred Seventy-Eight Rupees and Eighty-Two Paise',
  'company.name': 'Cityline Internet Pvt Ltd',
  'company.gstin': '07AAABZ1234C1Z3',
  'company.address': 'A-12, Tech Park, Delhi – 110092',
  'company.bankName': 'HDFC Bank',
  'company.bankAccount': '50100123456789',
  'company.ifsc': 'HDFC0001234',
  'payment.receiptNo': 'CL-RCP-2026-0045',
  'payment.date': '01 Dec 2026',
  'payment.mode': 'UPI',
  'payment.reference': 'UPI123456789',
  'payment.amount': '₹999.00',
  'caf.no': 'CL-CAF-2026-0089',
  'caf.activationDate': '05 Dec 2026',
  'caf.kycType': 'Aadhaar',
  'caf.kycNumber': 'XXXX XXXX 4567',
  'caf.installationAddress': '12, Patel Nagar, New Delhi – 110008',
  'caf.salesExecutive': 'Rahul Sharma',
}

const DEFAULT_PAGE = { size: 'A4', orientation: 'portrait', margins: { top: 15, bottom: 15, left: 15, right: 15 }, headerHeight: 0, footerHeight: 0 }

let _nextId = 7

function bid() { return 'b' + Math.random().toString(36).slice(2, 8) }

function makeInvoiceBlocks(prefix) {
  return [
    { id: prefix + '1', type: 'text', content: 'Tax Invoice — {{invoice.no}}', fontSize: 'xl', bold: true, align: 'center' },
    { id: prefix + '2', type: 'kyc', fields: ['name', 'address', 'phone', 'planName'] },
    { id: prefix + '3', type: 'table', notes: '' },
    { id: prefix + '4', type: 'totals', showTax: true, showDiscount: false },
    { id: prefix + '5', type: 'spacer', height: 'md' },
    { id: prefix + '6', type: 'text', content: 'Invoice Date: {{invoice.date}}  |  Due: {{invoice.dueDate}}  |  Period: {{invoice.periodStart}} – {{invoice.periodEnd}}', fontSize: 'xs', bold: false, align: 'center' },
    { id: prefix + '7', type: 'text', content: 'Amount in words: {{invoice.amountInWords}}', fontSize: 'xs', bold: false, align: 'left' },
    { id: prefix + '8', type: 'text', content: 'This is a computer-generated document and does not require a signature.', fontSize: 'xs', bold: false, align: 'center' },
  ]
}

function makeCafBlocks(prefix) {
  return [
    { id: prefix + '1', type: 'text', content: 'Customer Application Form — {{caf.no}}', fontSize: 'xl', bold: true, align: 'center' },
    { id: prefix + '2', type: 'text', content: 'Activation Date: {{caf.activationDate}}  |  Sales Executive: {{caf.salesExecutive}}', fontSize: 'xs', bold: false, align: 'center' },
    { id: prefix + '3', type: 'kyc', fields: ['name', 'address', 'phone', 'email', 'planName', 'installationDate', 'connectionType'] },
    { id: prefix + '4', type: 'text', content: 'KYC Type: {{caf.kycType}}  |  KYC No.: {{caf.kycNumber}}', fontSize: 'xs', bold: false, align: 'left' },
    { id: prefix + '5', type: 'text', content: 'Installation Address: {{caf.installationAddress}}', fontSize: 'xs', bold: false, align: 'left' },
    { id: prefix + '6', type: 'divider' },
    { id: prefix + '7', type: 'text', content: 'Terms & Conditions', fontSize: 'base', bold: true, align: 'left' },
    { id: prefix + '8', type: 'text', content: 'The subscriber agrees to abide by the terms and conditions of service as outlined in the service agreement.', fontSize: 'xs', bold: false, align: 'left' },
    { id: prefix + '9', type: 'spacer', height: 'lg' },
    { id: prefix + '10', type: 'signature', label: 'Subscriber Signature' },
    { id: prefix + '11', type: 'signature', label: 'Authorized Signatory' },
  ]
}

function makeReceiptBlocks(prefix) {
  return [
    { id: prefix + '1', type: 'text', content: 'Payment Receipt — {{payment.receiptNo}}', fontSize: 'xl', bold: true, align: 'center' },
    { id: prefix + '2', type: 'text', content: 'Date: {{payment.date}}  |  Mode: {{payment.mode}}  |  Ref: {{payment.reference}}', fontSize: 'xs', bold: false, align: 'center' },
    { id: prefix + '3', type: 'kyc', fields: ['name', 'phone', 'planName'] },
    { id: prefix + '4', type: 'table', notes: '' },
    { id: prefix + '5', type: 'totals', showTax: false, showDiscount: false },
    { id: prefix + '6', type: 'spacer', height: 'sm' },
    { id: prefix + '7', type: 'text', content: 'Amount Received: {{payment.amount}}', fontSize: 'sm', bold: true, align: 'right' },
    { id: prefix + '8', type: 'text', content: 'Thank you for your payment, {{customer.name}}!', fontSize: 'sm', bold: false, align: 'center' },
  ]
}

let _templates = [
  {
    id: 'dt-1', name: 'Standard Invoice', docType: 'invoice', entityId: 1,
    description: 'Default tax invoice template with GST breakdown', isDefault: true,
    createdAt: '2024-01-01T00:00:00Z', updatedAt: '2024-01-01T00:00:00Z',
    page: { ...DEFAULT_PAGE },
    header: { showLogo: true, showEntityName: true, showAddress: true, showGstin: true, layout: 'right', rightText: '' },
    footer: { text: 'Thank you for choosing Cityline!', showPageNumber: true },
    blocks: makeInvoiceBlocks('inv1-'),
  },
  {
    id: 'dt-2', name: 'Standard Invoice', docType: 'invoice', entityId: 2,
    description: 'Default tax invoice template for Fiber Solutions', isDefault: true,
    createdAt: '2024-01-01T00:00:00Z', updatedAt: '2024-01-01T00:00:00Z',
    page: { ...DEFAULT_PAGE },
    header: { showLogo: true, showEntityName: true, showAddress: true, showGstin: true, layout: 'right', rightText: '' },
    footer: { text: 'Thank you for choosing Cityline Fiber!', showPageNumber: true },
    blocks: makeInvoiceBlocks('inv2-'),
  },
  {
    id: 'dt-3', name: 'Customer Application Form', docType: 'caf', entityId: 1,
    description: 'Standard customer application form for new connections (Entity 1)', isDefault: true,
    createdAt: '2024-01-01T00:00:00Z', updatedAt: '2024-01-01T00:00:00Z',
    page: { ...DEFAULT_PAGE },
    header: { showLogo: true, showEntityName: true, showAddress: false, showGstin: false, layout: 'center', rightText: '' },
    footer: { text: '', showPageNumber: false },
    blocks: makeCafBlocks('caf1-'),
  },
  {
    id: 'dt-4', name: 'Payment Receipt', docType: 'receipt', entityId: 1,
    description: 'Standard payment acknowledgment receipt', isDefault: true,
    createdAt: '2024-01-01T00:00:00Z', updatedAt: '2024-01-01T00:00:00Z',
    page: { ...DEFAULT_PAGE },
    header: { showLogo: true, showEntityName: true, showAddress: true, showGstin: false, layout: 'right', rightText: '' },
    footer: { text: 'This is an acknowledgment of payment received.', showPageNumber: false },
    blocks: makeReceiptBlocks('rcp1-'),
  },
  {
    id: 'dt-5', name: 'Customer Application Form', docType: 'caf', entityId: 2,
    description: 'Standard customer application form for new connections (Entity 2)', isDefault: true,
    createdAt: '2024-01-01T00:00:00Z', updatedAt: '2024-01-01T00:00:00Z',
    page: { ...DEFAULT_PAGE },
    header: { showLogo: true, showEntityName: true, showAddress: false, showGstin: false, layout: 'center', rightText: '' },
    footer: { text: '', showPageNumber: false },
    blocks: makeCafBlocks('caf2-'),
  },
  {
    id: 'dt-6', name: 'Payment Receipt', docType: 'receipt', entityId: 2,
    description: 'Standard payment acknowledgment receipt (Entity 2)', isDefault: true,
    createdAt: '2024-01-01T00:00:00Z', updatedAt: '2024-01-01T00:00:00Z',
    page: { ...DEFAULT_PAGE },
    header: { showLogo: true, showEntityName: true, showAddress: true, showGstin: false, layout: 'right', rightText: '' },
    footer: { text: 'This is an acknowledgment of payment received.', showPageNumber: false },
    blocks: makeReceiptBlocks('rcp2-'),
  },
]

const _listeners = []
function notify() { _listeners.forEach(fn => fn([..._templates])) }

export function getDocTemplates() { return [..._templates] }
export function getDocTemplate(id) { return _templates.find(t => t.id === id) ?? null }
export function getDocTemplatesByType(docType) { return _templates.filter(t => t.docType === docType) }
export function getDefaultDocTemplate(docType, entityId) {
  return _templates.find(t => t.docType === docType && t.entityId === entityId && t.isDefault)
    ?? _templates.find(t => t.docType === docType && t.isDefault)
    ?? null
}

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
  const tpl = getDocTemplate(id)
  if (!tpl) return { ok: false, reason: 'not_found' }
  if (tpl.isDefault) return { ok: false, reason: 'is_default' }
  _templates = _templates.filter(t => t.id !== id)
  notify()
  return { ok: true }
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
    t.docType === tpl.docType && t.entityId === tpl.entityId
      ? { ...t, isDefault: t.id === id }
      : t,
  )
  logAudit({ module: 'DocumentTemplates', action: 'Edit', details: `Set "${tpl.name}" as default ${tpl.docType} template${tpl.entityId ? ` for entity ${tpl.entityId}` : ''}` })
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

export function makeNewTemplate(docType, entityId) {
  return {
    id: null,
    name: '',
    docType,
    entityId,
    description: '',
    isDefault: false,
    page: { ...DEFAULT_PAGE },
    header: { showLogo: true, showEntityName: true, showAddress: true, showGstin: true, layout: 'right', rightText: '' },
    footer: { text: '', showPageNumber: true },
    blocks: [],
  }
}
