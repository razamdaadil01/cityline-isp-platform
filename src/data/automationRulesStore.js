let _rules = [
  {
    id: 'AR-001',
    name: 'Expiry reminder – 3 days before expiry',
    eventKey: 'expiryReminder',
    timing: 'Days before',
    days: 3,
    channels: ['SMS', 'WhatsApp'],
    templateOverride: null,
    audience: { area: '', billingType: '', plan: '' },
    active: true,
  },
  {
    id: 'AR-002',
    name: 'Overdue reminder – 3 days after due date',
    eventKey: 'paymentOverdue3',
    timing: 'Days after',
    days: 3,
    channels: ['SMS'],
    templateOverride: null,
    audience: { area: '', billingType: '', plan: '' },
    active: true,
  },
  {
    id: 'AR-003',
    name: 'Overdue reminder – 7 days after due date',
    eventKey: 'paymentOverdue7',
    timing: 'Days after',
    days: 7,
    channels: ['SMS', 'WhatsApp', 'Email'],
    templateOverride: null,
    audience: { area: '', billingType: '', plan: '' },
    active: true,
  },
  {
    id: 'AR-004',
    name: 'eKYC/CAF incomplete – 2 days after activation',
    eventKey: 'cafIncompleteReminder',
    timing: 'Days after',
    days: 2,
    channels: ['SMS', 'WhatsApp'],
    templateOverride: null,
    audience: { area: '', billingType: '', plan: '' },
    active: true,
  },
  {
    id: 'AR-005',
    name: 'eKYC expiring – raise KYC renewal ticket 30 days before',
    eventKey: 'ekycExpiring',
    timing: 'Days before',
    days: 30,
    channels: ['SMS', 'WhatsApp'],
    templateOverride: null,
    audience: { area: '', billingType: '', plan: '' },
    active: true,
    createTicket: true,
    ticketCategory: 'Account',
    ticketSubcategory: 'KYC Renewal',
    ticketAssignTo: '',
    ticketPriority: 'P2',
  },
]

let _seq = 6
let _listeners = []

function notify() { _listeners.forEach(fn => fn(_rules)) }

export function getAutomationRules() { return [..._rules] }

export function subscribeAutomationRules(fn) {
  _listeners.push(fn)
  return () => { _listeners = _listeners.filter(l => l !== fn) }
}

export function addAutomationRule(rule) {
  const id = `AR-${String(_seq++).padStart(3, '0')}`
  const record = { ...rule, id }
  _rules = [..._rules, record]
  notify()
  return record
}

export function updateAutomationRule(id, patch) {
  _rules = _rules.map(r => r.id === id ? { ...r, ...patch } : r)
  notify()
}

export function deleteAutomationRule(id) {
  _rules = _rules.filter(r => r.id !== id)
  notify()
}
