// Automation rules store — workflow-builder shape.
// Legacy rules migrated automatically; run logic is in AutomationRules.jsx.

let _rules = [
  {
    id: 'AR-001',
    name: 'Expiry reminder – 3 days before expiry',
    description: 'Notify customers 3 days before their plan expires.',
    active: true,
    module: 'Customer',
    _legacyEventKey: 'expiryReminder',
    trigger: { type: 'date', dateField: 'expiry', offsetDays: 3, direction: 'before', eventKey: '', schedule: { frequency: 'daily', time: '09:00', weekday: 'Monday' } },
    conditions: { match: 'all', rules: [] },
    actions: [
      { id: 'a1', type: 'sendMessage', channel: 'SMS',      templateId: null },
      { id: 'a2', type: 'sendMessage', channel: 'WhatsApp', templateId: null },
    ],
    stats: { lastRunAt: null, lastRunCount: 0 },
  },
  {
    id: 'AR-002',
    name: 'Overdue reminder – 3 days after due date',
    description: 'Send SMS when a customer invoice is 3 days past its due date.',
    active: true,
    module: 'Invoice',
    _legacyEventKey: 'paymentOverdue3',
    trigger: { type: 'date', dateField: 'dueDate', offsetDays: 3, direction: 'after', eventKey: '', schedule: { frequency: 'daily', time: '09:00', weekday: 'Monday' } },
    conditions: { match: 'all', rules: [] },
    actions: [
      { id: 'a1', type: 'sendMessage', channel: 'SMS', templateId: null },
    ],
    stats: { lastRunAt: null, lastRunCount: 0 },
  },
  {
    id: 'AR-003',
    name: 'Overdue reminder – 7 days after due date',
    description: 'Send SMS, WhatsApp and email when invoice is 7 days overdue.',
    active: true,
    module: 'Invoice',
    _legacyEventKey: 'paymentOverdue7',
    trigger: { type: 'date', dateField: 'dueDate', offsetDays: 7, direction: 'after', eventKey: '', schedule: { frequency: 'daily', time: '09:00', weekday: 'Monday' } },
    conditions: { match: 'all', rules: [] },
    actions: [
      { id: 'a1', type: 'sendMessage', channel: 'SMS',      templateId: null },
      { id: 'a2', type: 'sendMessage', channel: 'WhatsApp', templateId: null },
      { id: 'a3', type: 'sendMessage', channel: 'Email',    templateId: null },
    ],
    stats: { lastRunAt: null, lastRunCount: 0 },
  },
  {
    id: 'AR-004',
    name: 'eKYC/CAF incomplete – 2 days after activation',
    description: 'Remind customer to complete CAF/KYC 2 days after activation.',
    active: true,
    module: 'Customer',
    _legacyEventKey: 'cafIncompleteReminder',
    trigger: { type: 'date', dateField: 'activationDate', offsetDays: 2, direction: 'after', eventKey: '', schedule: { frequency: 'daily', time: '09:00', weekday: 'Monday' } },
    conditions: { match: 'all', rules: [{ id: 'c1', field: 'cafStatus', operator: 'is_not', value: 'Complete' }] },
    actions: [
      { id: 'a1', type: 'sendMessage', channel: 'SMS',      templateId: null },
      { id: 'a2', type: 'sendMessage', channel: 'WhatsApp', templateId: null },
    ],
    stats: { lastRunAt: null, lastRunCount: 0 },
  },
  {
    id: 'AR-005',
    name: 'eKYC expiring – raise KYC renewal ticket 30 days before',
    description: 'Create a KYC renewal ticket and notify customer 30 days before KYC expires.',
    active: true,
    module: 'Customer',
    _legacyEventKey: 'ekycExpiring',
    trigger: { type: 'date', dateField: 'kyc.validTill', offsetDays: 30, direction: 'before', eventKey: '', schedule: { frequency: 'daily', time: '09:00', weekday: 'Monday' } },
    conditions: { match: 'all', rules: [] },
    actions: [
      { id: 'a1', type: 'createTicket', category: 'Account', subcategory: 'KYC Renewal', assigneeId: '', priority: 'P2' },
      { id: 'a2', type: 'sendMessage',  channel: 'SMS',      templateId: null },
      { id: 'a3', type: 'sendMessage',  channel: 'WhatsApp', templateId: null },
    ],
    stats: { lastRunAt: null, lastRunCount: 0 },
  },
]

let _seq = 6
let _listeners = []

function notify() { _listeners.forEach(fn => fn([..._rules])) }

export function getAutomationRules() { return [..._rules] }

export function subscribeAutomationRules(fn) {
  _listeners.push(fn)
  return () => { _listeners = _listeners.filter(l => l !== fn) }
}

export function addAutomationRule(rule) {
  const id = `AR-${String(_seq++).padStart(3, '0')}`
  const record = { ...rule, id, stats: rule.stats ?? { lastRunAt: null, lastRunCount: 0 } }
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

export function duplicateAutomationRule(id) {
  const src = _rules.find(r => r.id === id)
  if (!src) return null
  return addAutomationRule({
    ...src,
    name: `${src.name} (copy)`,
    active: false,
    stats: { lastRunAt: null, lastRunCount: 0 },
  })
}
