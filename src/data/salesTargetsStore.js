// Sales targets store — per-salesperson, per-month connection count targets.
// Shape: { id, salesExecutive, period 'YYYY-MM', targetConnections }

const TEAM = ['Arjun Kumar', 'Preethi Nair', 'Suresh Babu', 'Anita Sharma', 'Ravi Menon']

const SEED_TARGETS = [
  // November 2026
  { id: 'ST-2026-11-01', salesExecutive: 'Arjun Kumar',  period: '2026-11', targetConnections: 5 },
  { id: 'ST-2026-11-02', salesExecutive: 'Preethi Nair', period: '2026-11', targetConnections: 4 },
  { id: 'ST-2026-11-03', salesExecutive: 'Suresh Babu',  period: '2026-11', targetConnections: 3 },
  { id: 'ST-2026-11-04', salesExecutive: 'Anita Sharma', period: '2026-11', targetConnections: 3 },
  { id: 'ST-2026-11-05', salesExecutive: 'Ravi Menon',   period: '2026-11', targetConnections: 2 },
  // December 2026 — copied from November
  { id: 'ST-2026-12-01', salesExecutive: 'Arjun Kumar',  period: '2026-12', targetConnections: 5 },
  { id: 'ST-2026-12-02', salesExecutive: 'Preethi Nair', period: '2026-12', targetConnections: 4 },
  { id: 'ST-2026-12-03', salesExecutive: 'Suresh Babu',  period: '2026-12', targetConnections: 3 },
  { id: 'ST-2026-12-04', salesExecutive: 'Anita Sharma', period: '2026-12', targetConnections: 3 },
  { id: 'ST-2026-12-05', salesExecutive: 'Ravi Menon',   period: '2026-12', targetConnections: 2 },
]

let _targets = [...SEED_TARGETS]
const _listeners = []

function notify() { _listeners.forEach(fn => fn([..._targets])) }

export function getSalesTargets() { return [..._targets] }

export function getSalesTargetsForPeriod(period) {
  return _targets.filter(t => t.period === period)
}

export function getSalesTargetForExec(salesExecutive, period) {
  return _targets.find(t => t.salesExecutive === salesExecutive && t.period === period) ?? null
}

export function upsertSalesTarget(salesExecutive, period, targetConnections) {
  const existing = _targets.find(t => t.salesExecutive === salesExecutive && t.period === period)
  if (existing) {
    existing.targetConnections = targetConnections
  } else {
    _targets.push({
      id: `ST-${period}-${String(_targets.length + 1).padStart(2, '0')}`,
      salesExecutive,
      period,
      targetConnections,
    })
  }
  notify()
}

// Copies previous month's targets into `period` for any exec that has no target yet.
// Returns the period's full target list after the operation.
export function ensureMonth(period) {
  const [year, month] = period.split('-').map(Number)
  const prevMonth = month === 1 ? `${year - 1}-12` : `${year}-${String(month - 1).padStart(2, '0')}`

  const existing = _targets.filter(t => t.period === period)
  const existingExecs = new Set(existing.map(t => t.salesExecutive))

  const prev = _targets.filter(t => t.period === prevMonth)
  const prevByExec = Object.fromEntries(prev.map(t => [t.salesExecutive, t.targetConnections]))

  TEAM.forEach(exec => {
    if (!existingExecs.has(exec)) {
      const copied = prevByExec[exec] ?? 3
      _targets.push({
        id: `ST-${period}-${String(_targets.length + 1).padStart(2, '0')}`,
        salesExecutive: exec,
        period,
        targetConnections: copied,
      })
    }
  })

  notify()
  return getSalesTargetsForPeriod(period)
}

export function subscribeSalesTargets(fn) {
  _listeners.push(fn)
  return () => {
    const i = _listeners.indexOf(fn)
    if (i !== -1) _listeners.splice(i, 1)
  }
}

export { TEAM as SALES_TEAM }
