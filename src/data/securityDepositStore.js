// Security Deposit store — module-level pub/sub pattern (mirrors settlementStore.js).
// Replaces the scalar customer.payment.securityDeposit as the source of truth.
// Backward compat: getDepositHeldAmount(customerId) returns the held amount,
// so any caller that just needs a number continues to work unchanged.

export const DEPOSIT_MODES = ['Cash', 'UPI', 'NEFT', 'Cheque']
export const DEPOSIT_STATUSES = ['Held', 'Partially Refunded', 'Refunded', 'Adjusted']

// ── Seed deposits for demo customers ─────────────────────────────────────────
const SEED_DEPOSITS = [
  {
    depositId: 'DEP-2023-0001', customerId: 'RES-2026-0001',
    amount: 1000, collectedOn: '2023-01-10', mode: 'Cash', referenceNo: '', collectedBy: 'Admin User',
    status: 'Held', refundedAmount: 0, adjustedAmount: 0, notes: '',
    transactions: [
      { type: 'collected', date: '2023-01-10', amount: 1000, mode: 'Cash', referenceNo: '', by: 'Admin User', notes: 'Collected at time of installation' },
    ],
  },
  {
    depositId: 'DEP-2024-0001', customerId: 'RES-2026-0002',
    amount: 500, collectedOn: '2024-11-15', mode: 'UPI', referenceNo: 'UPI-20241115-002', collectedBy: 'Admin User',
    status: 'Held', refundedAmount: 0, adjustedAmount: 0, notes: '',
    transactions: [
      { type: 'collected', date: '2024-11-15', amount: 500, mode: 'UPI', referenceNo: 'UPI-20241115-002', by: 'Admin User', notes: '' },
    ],
  },
  {
    depositId: 'DEP-2024-0002', customerId: 'RES-2026-0003',
    amount: 500, collectedOn: '2024-03-10', mode: 'Cash', referenceNo: '', collectedBy: 'Admin User',
    status: 'Refunded', refundedAmount: 500, adjustedAmount: 0, notes: 'Service suspended — deposit refunded on request',
    transactions: [
      { type: 'collected', date: '2024-03-10', amount: 500, mode: 'Cash', referenceNo: '', by: 'Admin User', notes: '' },
      { type: 'refunded', date: '2026-04-22', amount: 500, mode: 'NEFT', referenceNo: 'NEFT-20260422-003', by: 'billing@cityline.in', notes: 'Full deposit refunded on account suspension request' },
    ],
  },
  {
    depositId: 'DEP-2025-0001', customerId: 'ENT-2026-0001',
    amount: 5000, collectedOn: '2025-07-05', mode: 'NEFT', referenceNo: 'NEFT-20250705-ENT001', collectedBy: 'Admin User',
    status: 'Adjusted', refundedAmount: 0, adjustedAmount: 5000, notes: 'Adjusted against outstanding balance at final settlement',
    transactions: [
      { type: 'collected', date: '2025-07-05', amount: 5000, mode: 'NEFT', referenceNo: 'NEFT-20250705-ENT001', by: 'Admin User', notes: 'Enterprise customer — higher security deposit' },
      { type: 'adjusted', date: '2026-09-15', amount: 5000, mode: '', referenceNo: '', by: 'billing@cityline.in', notes: 'Adjusted against outstanding balance per final settlement' },
    ],
  },
  {
    depositId: 'DEP-2025-0002', customerId: 'RES-2026-0004',
    amount: 1000, collectedOn: '2025-06-20', mode: 'UPI', referenceNo: 'UPI-20250620-004', collectedBy: 'Admin User',
    status: 'Held', refundedAmount: 0, adjustedAmount: 0, notes: '',
    transactions: [
      { type: 'collected', date: '2025-06-20', amount: 1000, mode: 'UPI', referenceNo: 'UPI-20250620-004', by: 'Admin User', notes: '' },
    ],
  },
]

let _deposits = [...SEED_DEPOSITS]
let _nextSeq = 6
const _listeners = []

function notify() { _listeners.forEach(fn => fn([..._deposits])) }

export function getDeposits() { return [..._deposits] }

export function getDeposit(customerId) {
  return _deposits.find(d => d.customerId === customerId) ?? null
}

export function getDepositHeldAmount(customerId) {
  const d = getDeposit(customerId)
  if (!d) return 0
  if (d.status === 'Held') return d.amount
  if (d.status === 'Partially Refunded') return d.amount - d.refundedAmount - d.adjustedAmount
  return 0
}

export function subscribeDeposits(fn) {
  _listeners.push(fn)
  return () => {
    const i = _listeners.indexOf(fn)
    if (i > -1) _listeners.splice(i, 1)
  }
}

export function nextDepositId() {
  const year = new Date().getFullYear()
  return `DEP-${year}-${String(_nextSeq++).padStart(4, '0')}`
}

export function recordDeposit({ customerId, amount, collectedOn, mode, referenceNo, collectedBy, notes }) {
  const depositId = nextDepositId()
  const deposit = {
    depositId,
    customerId,
    amount: Number(amount),
    collectedOn,
    mode,
    referenceNo: referenceNo || '',
    collectedBy: collectedBy || 'Admin User',
    status: 'Held',
    refundedAmount: 0,
    adjustedAmount: 0,
    notes: notes || '',
    transactions: [
      { type: 'collected', date: collectedOn, amount: Number(amount), mode, referenceNo: referenceNo || '', by: collectedBy || 'Admin User', notes: notes || '' },
    ],
  }
  _deposits = [deposit, ..._deposits]
  notify()
  return deposit
}

export function refundDeposit(customerId, { amount, date, mode, referenceNo, notes }) {
  _deposits = _deposits.map(d => {
    if (d.customerId !== customerId) return d
    const newRefunded = d.refundedAmount + Number(amount)
    const heldAfter = d.amount - newRefunded - d.adjustedAmount
    const newStatus = heldAfter <= 0 ? 'Refunded' : 'Partially Refunded'
    return {
      ...d,
      status: newStatus,
      refundedAmount: newRefunded,
      transactions: [
        ...d.transactions,
        { type: 'refunded', date, amount: Number(amount), mode: mode || '', referenceNo: referenceNo || '', by: 'Admin User', notes: notes || '' },
      ],
    }
  })
  notify()
}

export function adjustDeposit(customerId, { amount, date, notes }) {
  _deposits = _deposits.map(d => {
    if (d.customerId !== customerId) return d
    const newAdjusted = d.adjustedAmount + Number(amount)
    const heldAfter = d.amount - d.refundedAmount - newAdjusted
    const newStatus = heldAfter <= 0 ? 'Adjusted' : 'Partially Refunded'
    return {
      ...d,
      status: newStatus,
      adjustedAmount: newAdjusted,
      transactions: [
        ...d.transactions,
        { type: 'adjusted', date, amount: Number(amount), mode: '', referenceNo: '', by: 'Admin User', notes: notes || '' },
      ],
    }
  })
  notify()
}
