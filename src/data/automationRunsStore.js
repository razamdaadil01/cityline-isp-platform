// Automation Runs store — one record per rule execution (manual or scheduled).
// Seeded with plausible past runs for the 5 migrated rules.

function daysAgo(n, h = 9, m = 0) {
  const d = new Date(Date.now() - n * 86400000)
  d.setUTCHours(h, m, 0, 0)
  return d.toISOString()
}

let _runs = [
  // AR-001: Expiry reminder — 2 days ago (schedule)
  {
    runId: 'RUN-001', ruleId: 'AR-001',
    ruleName: 'Expiry reminder – 3 days before expiry',
    startedAt: daysAgo(2), triggeredBy: 'schedule',
    matched: 2, actionsDone: 2, skipped: 2, errors: 0,
    items: [
      { recordType: 'Customer', recordId: 'RES-2026-0033', recordLabel: 'Anjali Verma',    action: 'sendMessage (SMS)',      result: 'done',    detail: 'SMS sent' },
      { recordType: 'Customer', recordId: 'RES-2026-0033', recordLabel: 'Anjali Verma',    action: 'sendMessage (WhatsApp)', result: 'done',    detail: 'WhatsApp sent' },
      { recordType: 'Customer', recordId: 'RES-2026-0034', recordLabel: 'Dinesh Kulkarni', action: 'sendMessage (SMS)',      result: 'skipped', detail: 'Skipped – DND (promotional)' },
      { recordType: 'Customer', recordId: 'RES-2026-0034', recordLabel: 'Dinesh Kulkarni', action: 'sendMessage (WhatsApp)', result: 'skipped', detail: 'Skipped – DND (promotional)' },
    ],
  },
  // AR-001: 4 days ago (schedule)
  {
    runId: 'RUN-002', ruleId: 'AR-001',
    ruleName: 'Expiry reminder – 3 days before expiry',
    startedAt: daysAgo(4), triggeredBy: 'schedule',
    matched: 1, actionsDone: 2, skipped: 0, errors: 0,
    items: [
      { recordType: 'Customer', recordId: 'RES-2026-0009', recordLabel: 'Arun Kapoor', action: 'sendMessage (SMS)',      result: 'done', detail: 'SMS sent' },
      { recordType: 'Customer', recordId: 'RES-2026-0009', recordLabel: 'Arun Kapoor', action: 'sendMessage (WhatsApp)', result: 'done', detail: 'WhatsApp sent' },
    ],
  },
  // AR-001: 6 days ago (schedule)
  {
    runId: 'RUN-003', ruleId: 'AR-001',
    ruleName: 'Expiry reminder – 3 days before expiry',
    startedAt: daysAgo(6), triggeredBy: 'schedule',
    matched: 1, actionsDone: 2, skipped: 0, errors: 0,
    items: [
      { recordType: 'Customer', recordId: 'RES-2026-0014', recordLabel: 'Pooja Menon', action: 'sendMessage (SMS)',      result: 'done', detail: 'SMS sent' },
      { recordType: 'Customer', recordId: 'RES-2026-0014', recordLabel: 'Pooja Menon', action: 'sendMessage (WhatsApp)', result: 'done', detail: 'WhatsApp sent' },
    ],
  },
  // AR-004: eKYC/CAF incomplete — 1 day ago (schedule)
  {
    runId: 'RUN-004', ruleId: 'AR-004',
    ruleName: 'eKYC/CAF incomplete – 2 days after activation',
    startedAt: daysAgo(1), triggeredBy: 'schedule',
    matched: 2, actionsDone: 1, skipped: 3, errors: 0,
    items: [
      { recordType: 'Customer', recordId: 'RES-2026-0002', recordLabel: 'Priya Sharma', action: 'sendMessage (SMS)',      result: 'done',    detail: 'SMS sent' },
      { recordType: 'Customer', recordId: 'RES-2026-0002', recordLabel: 'Priya Sharma', action: 'sendMessage (WhatsApp)', result: 'skipped', detail: 'Skipped – no WhatsApp number' },
      { recordType: 'Customer', recordId: 'RES-2026-0007', recordLabel: 'Rahul Patil',  action: 'sendMessage (SMS)',      result: 'skipped', detail: 'Skipped – DND (promotional)' },
      { recordType: 'Customer', recordId: 'RES-2026-0007', recordLabel: 'Rahul Patil',  action: 'sendMessage (WhatsApp)', result: 'skipped', detail: 'Skipped – DND (promotional)' },
    ],
  },
  // AR-005: eKYC expiring — 3 days ago (schedule)
  {
    runId: 'RUN-005', ruleId: 'AR-005',
    ruleName: 'eKYC expiring – raise KYC renewal ticket 30 days before',
    startedAt: daysAgo(3), triggeredBy: 'schedule',
    matched: 1, actionsDone: 3, skipped: 0, errors: 0,
    items: [
      { recordType: 'Customer', recordId: 'RES-2026-0001', recordLabel: 'Rajan Mehta', action: 'createTicket',           result: 'done', detail: 'Ticket TKT-2026-0215 created' },
      { recordType: 'Customer', recordId: 'RES-2026-0001', recordLabel: 'Rajan Mehta', action: 'sendMessage (SMS)',      result: 'done', detail: 'SMS sent' },
      { recordType: 'Customer', recordId: 'RES-2026-0001', recordLabel: 'Rajan Mehta', action: 'sendMessage (WhatsApp)', result: 'done', detail: 'WhatsApp sent' },
    ],
  },
  // AR-004: 5 days ago (manual)
  {
    runId: 'RUN-006', ruleId: 'AR-004',
    ruleName: 'eKYC/CAF incomplete – 2 days after activation',
    startedAt: daysAgo(5), triggeredBy: 'manual',
    matched: 3, actionsDone: 5, skipped: 1, errors: 0,
    items: [
      { recordType: 'Customer', recordId: 'RES-2026-0006', recordLabel: 'Deepa Nair',   action: 'sendMessage (SMS)',      result: 'done',    detail: 'SMS sent' },
      { recordType: 'Customer', recordId: 'RES-2026-0006', recordLabel: 'Deepa Nair',   action: 'sendMessage (WhatsApp)', result: 'done',    detail: 'WhatsApp sent' },
      { recordType: 'Customer', recordId: 'RES-2026-0011', recordLabel: 'Nitin Bhatt',  action: 'sendMessage (SMS)',      result: 'done',    detail: 'SMS sent' },
      { recordType: 'Customer', recordId: 'RES-2026-0011', recordLabel: 'Nitin Bhatt',  action: 'sendMessage (WhatsApp)', result: 'skipped', detail: 'Skipped – no WhatsApp number' },
      { recordType: 'Customer', recordId: 'RES-2026-0008', recordLabel: 'Sunita Joshi', action: 'sendMessage (SMS)',      result: 'done',    detail: 'SMS sent' },
      { recordType: 'Customer', recordId: 'RES-2026-0008', recordLabel: 'Sunita Joshi', action: 'sendMessage (WhatsApp)', result: 'done',    detail: 'WhatsApp sent' },
    ],
  },
]

let _seq = 7
let _listeners = []

function notify() { _listeners.forEach(fn => fn([..._runs])) }

export function getAutomationRuns() { return [..._runs] }

export function subscribeAutomationRuns(fn) {
  _listeners.push(fn)
  return () => { _listeners = _listeners.filter(l => l !== fn) }
}

export function addAutomationRun(run) {
  const runId = `RUN-${String(_seq++).padStart(3, '0')}`
  const record = { ...run, runId }
  _runs = [record, ..._runs]
  notify()
  return record
}

export function getRunsByRule(ruleId) {
  return _runs.filter(r => r.ruleId === ruleId).sort((a, b) => b.startedAt.localeCompare(a.startedAt))
}

export function getRunById(runId) {
  return _runs.find(r => r.runId === runId) ?? null
}
