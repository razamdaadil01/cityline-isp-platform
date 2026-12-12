// Sales targets store — plan-based model with per-metric targets.
// Legacy per-exec monthly API preserved for backward compat.

import { getAllCustomers } from './customersData'
import { getLeads } from './leadsStore'
import { getPayments } from './paymentsStore'

const TEAM = ['Arjun Kumar', 'Preethi Nair', 'Suresh Babu', 'Anita Sharma', 'Ravi Menon']

// ── Legacy targets (backward compat) ─────────────────────────────────────────

const SEED_TARGETS = [
  { id: 'ST-2026-11-01', salesExecutive: 'Arjun Kumar',  period: '2026-11', targetConnections: 5 },
  { id: 'ST-2026-11-02', salesExecutive: 'Preethi Nair', period: '2026-11', targetConnections: 4 },
  { id: 'ST-2026-11-03', salesExecutive: 'Suresh Babu',  period: '2026-11', targetConnections: 3 },
  { id: 'ST-2026-11-04', salesExecutive: 'Anita Sharma', period: '2026-11', targetConnections: 3 },
  { id: 'ST-2026-11-05', salesExecutive: 'Ravi Menon',   period: '2026-11', targetConnections: 2 },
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

export function ensureMonth(period) {
  const [year, month] = period.split('-').map(Number)
  const prevMonth = month === 1 ? `${year - 1}-12` : `${year}-${String(month - 1).padStart(2, '0')}`

  const existing = _targets.filter(t => t.period === period)
  const existingExecs = new Set(existing.map(t => t.salesExecutive))

  const prev = _targets.filter(t => t.period === prevMonth)
  const prevByExec = Object.fromEntries(prev.map(t => [t.salesExecutive, t.targetConnections]))

  TEAM.forEach(exec => {
    if (!existingExecs.has(exec)) {
      _targets.push({
        id: `ST-${period}-${String(_targets.length + 1).padStart(2, '0')}`,
        salesExecutive: exec,
        period,
        targetConnections: prevByExec[exec] ?? 3,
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

// ── Plan-based model ──────────────────────────────────────────────────────────

function mkOverrides(arr) {
  return arr.map(([execName, leadsWon, revenueCollected = 0]) => ({
    execName, leadsWon, leadsCreated: 0, revenueCollected,
  }))
}

const SEED_PLANS = [
  {
    id: 'PLAN-2026-11',
    name: 'November 2026 Monthly Targets',
    periodType: 'monthly',
    periodStart: '2026-11',
    metrics: {
      leadsWon:        { enabled: true,  target: 17 },
      leadsCreated:    { enabled: false, target: 0  },
      revenueCollected:{ enabled: false, target: 0  },
    },
    appliesTo: { mode: 'all', userIds: [], branches: [] },
    overrides: mkOverrides([
      ['Arjun Kumar', 5], ['Preethi Nair', 4], ['Suresh Babu', 3],
      ['Anita Sharma', 3], ['Ravi Menon', 2],
    ]),
    status: 'Active',
  },
  {
    id: 'PLAN-2026-12',
    name: 'December 2026 Monthly Targets',
    periodType: 'monthly',
    periodStart: '2026-12',
    metrics: {
      leadsWon:        { enabled: true,  target: 17 },
      leadsCreated:    { enabled: false, target: 0  },
      revenueCollected:{ enabled: false, target: 0  },
    },
    appliesTo: { mode: 'all', userIds: [], branches: [] },
    overrides: mkOverrides([
      ['Arjun Kumar', 5], ['Preethi Nair', 4], ['Suresh Babu', 3],
      ['Anita Sharma', 3], ['Ravi Menon', 2],
    ]),
    status: 'Active',
  },
  {
    id: 'PLAN-Q4-2026',
    name: 'Q4 2026 Quarterly Plan',
    periodType: 'quarterly',
    periodStart: '2026-10',
    metrics: {
      leadsWon:        { enabled: true,  target: 45 },
      leadsCreated:    { enabled: false, target: 0  },
      revenueCollected:{ enabled: true,  target: 350000 },
    },
    appliesTo: { mode: 'all', userIds: [], branches: [] },
    overrides: mkOverrides([
      ['Arjun Kumar', 12, 80000], ['Preethi Nair', 10, 70000],
      ['Suresh Babu', 8, 60000], ['Anita Sharma', 8, 60000],
      ['Ravi Menon', 7, 80000],
    ]),
    status: 'Active',
  },
]

let _plans = SEED_PLANS.map(p => ({ ...p }))
const _planListeners = []

function notifyPlans() { _planListeners.forEach(fn => fn([..._plans])) }

export function getPeriodWindow(periodType, periodStart) {
  const [y, m] = periodStart.split('-').map(Number)
  const months = periodType === 'monthly' ? 1
    : periodType === 'quarterly' ? 3
    : periodType === 'half-yearly' ? 6 : 12
  const start = new Date(y, m - 1, 1)
  const end = new Date(y, m - 1 + months, 0, 23, 59, 59, 999)
  return { start, end }
}

export function formatPlanPeriod(plan) {
  const { start, end } = getPeriodWindow(plan.periodType, plan.periodStart)
  const fmt = d => d.toLocaleString('default', { month: 'short', year: 'numeric' })
  if (plan.periodType === 'monthly') return fmt(start)
  return `${fmt(start)} – ${fmt(end)}`
}

export function getPlans() { return [..._plans] }

export function getPlansForPeriod(date) {
  const d = date instanceof Date ? date : new Date(date)
  return _plans.filter(plan => {
    if (plan.status === 'Draft') return false
    const { start, end } = getPeriodWindow(plan.periodType, plan.periodStart)
    return d >= start && d <= end
  })
}

export function getPlan(id) { return _plans.find(p => p.id === id) ?? null }

export function upsertPlan(plan) {
  const idx = _plans.findIndex(p => p.id === plan.id)
  if (idx >= 0) _plans[idx] = plan
  else _plans.push(plan)
  notifyPlans()
}

export function closePlan(id) {
  const idx = _plans.findIndex(p => p.id === id)
  if (idx >= 0) _plans[idx] = { ..._plans[idx], status: 'Closed' }
  notifyPlans()
}

export function duplicatePlan(id) {
  const src = _plans.find(p => p.id === id)
  if (!src) return null
  const copy = {
    ...src,
    id: `PLAN-${Date.now()}`,
    name: `${src.name} (Copy)`,
    status: 'Draft',
    overrides: src.overrides.map(o => ({ ...o })),
    metrics: {
      leadsWon:        { ...src.metrics.leadsWon },
      leadsCreated:    { ...src.metrics.leadsCreated },
      revenueCollected:{ ...src.metrics.revenueCollected },
    },
    appliesTo: { ...src.appliesTo, userIds: [...src.appliesTo.userIds] },
  }
  _plans.push(copy)
  notifyPlans()
  return copy
}

export function subscribePlans(fn) {
  _planListeners.push(fn)
  return () => {
    const i = _planListeners.indexOf(fn)
    if (i !== -1) _planListeners.splice(i, 1)
  }
}

export function getUserTargets(execName, date) {
  return getPlansForPeriod(date).map(plan => {
    const applies = plan.appliesTo.mode === 'all' || plan.appliesTo.userIds.includes(execName)
    if (!applies) return null
    const ovr = plan.overrides.find(o => o.execName === execName)
    return {
      plan,
      leadsWon: plan.metrics.leadsWon.enabled
        ? (ovr != null ? ovr.leadsWon : plan.metrics.leadsWon.target) : null,
      leadsCreated: plan.metrics.leadsCreated.enabled
        ? (ovr != null ? ovr.leadsCreated : plan.metrics.leadsCreated.target) : null,
      revenueCollected: plan.metrics.revenueCollected.enabled
        ? (ovr != null ? ovr.revenueCollected : plan.metrics.revenueCollected.target) : null,
    }
  }).filter(Boolean)
}

function parsePayDate(str) {
  if (!str) return null
  const parts = str.split('-')
  if (parts.length !== 3) return null
  const [d, m, y] = parts.map(Number)
  if (!d || !m || !y) return null
  return new Date(y, m - 1, d)
}

export function computeAchievement(execName, plan) {
  const { start, end } = getPeriodWindow(plan.periodType, plan.periodStart)
  const inWin = d => d != null && d >= start && d <= end

  const myCustomers = getAllCustomers().filter(c => c.salesExecutive === execName)
  // leadsWon = customers activated in this period — matches computeSalesIncentive.activated
  const leadsWon = myCustomers.filter(c => inWin(c.activationDate ? new Date(c.activationDate) : null)).length

  const leads = getLeads().filter(l => l.salesExecutive === execName)
  const leadsCreated = leads.filter(l => inWin(l.createdAt ? new Date(l.createdAt) : null)).length

  const myCustomerIds = new Set(myCustomers.map(c => c.id))
  const revenueCollected = getPayments()
    .filter(p => myCustomerIds.has(p.customerId) && inWin(parsePayDate(p.paymentDate)))
    .reduce((s, p) => s + (p.paid || p.total || 0), 0)

  return { leadsWon, leadsCreated, revenueCollected }
}
