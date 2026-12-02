import { logAudit } from './auditLogStore'

export const BADGE_COLORS = [
  { value: 'yellow',  label: 'Gold',    bg: 'bg-yellow-100',  text: 'text-yellow-800' },
  { value: 'gray',    label: 'Silver',  bg: 'bg-gray-200',    text: 'text-gray-700'   },
  { value: 'orange',  label: 'Bronze',  bg: 'bg-orange-100',  text: 'text-orange-700' },
  { value: 'purple',  label: 'Purple',  bg: 'bg-purple-100',  text: 'text-purple-700' },
  { value: 'blue',    label: 'Blue',    bg: 'bg-blue-100',    text: 'text-blue-700'   },
  { value: 'green',   label: 'Green',   bg: 'bg-green-100',   text: 'text-green-700'  },
  { value: 'red',     label: 'Red',     bg: 'bg-red-100',     text: 'text-red-700'    },
]

export function colorFor(color) {
  return BADGE_COLORS.find(c => c.value === color) ?? BADGE_COLORS[0]
}

let _seq = 100
function genId() { return `badge-${Date.now()}-${++_seq}` }

let _badges = [
  { id: 'badge-gold',    name: 'Gold',    color: 'yellow', type: 'Tenure',  minMonths: 24, packageIds: [], priority: 1, active: true },
  { id: 'badge-silver',  name: 'Silver',  color: 'gray',   type: 'Tenure',  minMonths: 12, packageIds: [], priority: 2, active: true },
  { id: 'badge-bronze',  name: 'Bronze',  color: 'orange', type: 'Tenure',  minMonths: 6,  packageIds: [], priority: 3, active: true },
  {
    id: 'badge-premium', name: 'Premium', color: 'purple', type: 'Package',
    packageIds: ['BWP-009','BWP-010','BWP-011','BWP-012','BWP-013','BWP-014','BWP-015'],
    minMonths: 0, priority: 1, active: true,
  },
]

const _listeners = new Set()
function notify() { _listeners.forEach(fn => fn()) }

export function subscribeLoyaltyBadges(fn) {
  _listeners.add(fn)
  return () => _listeners.delete(fn)
}

export function getLoyaltyBadges() { return _badges }

export function saveLoyaltyBadge(badge) {
  if (_badges.some(b => b.id === badge.id)) {
    _badges = _badges.map(b => b.id === badge.id ? { ...badge } : b)
    logAudit({ module: 'Settings', action: 'Badge Updated', details: `Badge "${badge.name}" updated` })
  } else {
    _badges = [..._badges, { ...badge, id: genId() }]
    logAudit({ module: 'Settings', action: 'Badge Created', details: `Badge "${badge.name}" created` })
  }
  notify()
}

export function deleteLoyaltyBadge(id) {
  const badge = _badges.find(b => b.id === id)
  _badges = _badges.filter(b => b.id !== id)
  if (badge) logAudit({ module: 'Settings', action: 'Badge Deleted', details: `Badge "${badge.name}" deleted` })
  notify()
}

export function toggleLoyaltyBadge(id) {
  _badges = _badges.map(b => b.id === id ? { ...b, active: !b.active } : b)
  notify()
}

const MON = { Jan:0,Feb:1,Mar:2,Apr:3,May:4,Jun:5,Jul:6,Aug:7,Sep:8,Oct:9,Nov:10,Dec:11 }

function parseTenureMonths(createdOn) {
  if (!createdOn) return 0
  const m = createdOn.match(/^(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})$/)
  if (!m) return 0
  const created = new Date(Number(m[3]), MON[m[2].slice(0, 3)] ?? 0, Number(m[1]))
  const now = new Date()
  return (now.getFullYear() - created.getFullYear()) * 12 + (now.getMonth() - created.getMonth())
}

export function getBadgesForCustomer(customer) {
  if (!customer) return []
  const active = _badges.filter(b => b.active)
  const months = parseTenureMonths(customer.createdOn)
  const pkgId = customer.subscription?.packageId ?? ''
  const result = []

  // Highest-priority matching Tenure badge
  const tenure = active
    .filter(b => b.type === 'Tenure' && months >= b.minMonths)
    .sort((a, b) => a.priority - b.priority)
  if (tenure.length) result.push({ ...tenure[0], source: 'auto' })

  // Highest-priority matching Package badge
  const pkg = active
    .filter(b => b.type === 'Package' && pkgId && b.packageIds.includes(pkgId))
    .sort((a, b) => a.priority - b.priority)
  if (pkg.length) result.push({ ...pkg[0], source: 'auto' })

  // All manual badges
  for (const mb of (customer.manualBadges ?? [])) {
    const badge = _badges.find(b => b.id === mb.badgeId)
    if (badge) result.push({ ...badge, source: 'manual', reason: mb.reason, assignedBy: mb.assignedBy, date: mb.date, _mbKey: mb.badgeId + '|' + mb.date })
  }

  return result
}
