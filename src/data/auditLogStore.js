// Audit Log store — module-level pub/sub pattern (mirrors productStore.js).
// Extracted from AuditLog.jsx, which previously generated 120 random mock
// entries as a local SEED_LOGS const with no export and no write function —
// nothing else in the app could ever add a real entry, despite the page's
// own "Immutable" badge implying otherwise. logAudit() below is the real
// write path every other Inventory store now calls into directly (never
// from a UI component, so nothing can bypass it).

export const MODULES = ['Customers', 'Billing', 'Resellers', 'Packages', 'Network', 'Support', 'Settings', 'Auth', 'Inventory', 'Assets', 'Projects', 'Sales', 'Feasibility', 'Installations', 'FTTH']
export const ACTIONS = ['Create', 'Edit', 'Delete', 'Login', 'Logout', 'Export', 'View']

// ── Seed generation — mock history only, not used by the real write path ──
const SEED_USERS   = ['admin@cityline.in', 'rahul.ops@cityline.in', 'billing@cityline.in', 'support@cityline.in']
const SEED_DEVICES = ['Chrome / Windows', 'Safari / macOS', 'Firefox / Linux', 'Chrome / Android', 'Edge / Windows']
const SEED_IPS     = ['192.168.1.10', '103.25.44.81', '49.37.128.55', '10.0.0.5', '203.197.12.44']

const SEED_DETAILS_MAP = {
  'Customers-Create':   ['Added new customer Rajan Mehta (RES-2026-0030)', 'Created account for Priya Sharma', 'New residential customer onboarded'],
  'Customers-Edit':     ['Updated plan for ENT-2026-0001 to FTTH 200Mbps', 'Changed contact number for RES-2026-0011', 'Modified expiry date for RES-2026-0022'],
  'Customers-Delete':   ['Deleted inactive account RES-2026-0015', 'Removed duplicate entry RES-2026-0004'],
  'Billing-Create':     ['Invoice INV-2026-0451 generated', 'Receipt issued for payment ₹999'],
  'Billing-Edit':       ['Updated invoice INV-2026-0440 due date', 'Corrected amount on INV-2026-0388'],
  'Resellers-Create':   ['Added reseller: Raj Networks (RS-001)', 'New reseller DigiLink onboarded'],
  'Resellers-Edit':     ['Updated profit margin for RS-007 to 25%', 'Wallet top-up ₹10,000 for RS-002'],
  'Packages-Create':    ['Created package FTTH 300Mbps ₹1,399/mo', 'Added OTT bundle package'],
  'Packages-Edit':      ['Updated price for FTTB 50Mbps to ₹649', 'Modified validity period for Wireless plans'],
  'Packages-Delete':    ['Deprecated package Wireless 10Mbps'],
  'Network-Edit':       ['Updated OLT-AW-01 configuration', 'Changed port mapping on JAZE-MUM-01'],
  'Settings-Edit':      ['Modified SMTP settings', 'Updated SMS gateway credentials', 'Changed system timezone to Asia/Kolkata'],
  'Support-Create':     ['Ticket TK-2026-0189 opened by Sunita Joshi', 'New escalation created for RES-2026-0006'],
  'Support-Edit':       ['Ticket TK-2026-0180 status changed to Resolved', 'Assigned ticket to support team'],
  'Auth-Login':         ['Successful login from Chrome / Windows', 'Login from new device detected'],
  'Auth-Logout':        ['User session ended normally'],
  'Inventory-Create':   ['Added 20 units of ONU TP-Link XS-010X-Q to stock'],
  'Inventory-Edit':     ['Updated stock count for Cat6 cable to 450m'],
}

function randomFrom(arr) { return arr[Math.floor(Math.random() * arr.length)] }
function randomDetails(module, action) {
  const key = `${module}-${action}`
  const pool = SEED_DETAILS_MAP[key] || [`${action} performed on ${module} module`]
  return randomFrom(pool)
}

const SEED = Array.from({ length: 120 }, (_, i) => {
  const action = randomFrom(ACTIONS)
  const module = action === 'Login' || action === 'Logout' ? 'Auth' : randomFrom(MODULES.filter(m => m !== 'Auth'))
  const d      = new Date(2026, 4, 7 - Math.floor(i / 15), 23 - (i % 12), (i * 7) % 60, (i * 13) % 60)
  return {
    id:        `LOG-${String(i + 1).padStart(5, '0')}`,
    timestamp: d.toISOString().replace('T', ' ').slice(0, 19),
    user:      randomFrom(SEED_USERS),
    action,
    module,
    details:   randomDetails(module, action),
    ip:        randomFrom(SEED_IPS),
    device:    randomFrom(SEED_DEVICES),
  }
}).sort((a, b) => b.timestamp.localeCompare(a.timestamp))

// ── Per-customer seed entries — realistic history for key seeded customers ──
const CUSTOMER_SEED = [
  // RES-2026-0001 Rajan Mehta
  { id: 'LOG-00121', timestamp: '2026-06-10 10:00:00', user: 'admin@cityline.in',   action: 'Create', module: 'Customers',     details: 'Customer account created for Rajan Mehta (RES-2026-0001)',                    ip: '192.168.1.10', device: 'Chrome / Windows', customerId: 'RES-2026-0001' },
  { id: 'LOG-00122', timestamp: '2026-06-10 11:05:00', user: 'admin@cityline.in',   action: 'Edit',   module: 'Customers',     details: 'KYC documents submitted and approved for RES-2026-0001',                     ip: '192.168.1.10', device: 'Chrome / Windows', customerId: 'RES-2026-0001' },
  { id: 'LOG-00123', timestamp: '2026-07-05 09:30:00', user: 'billing@cityline.in', action: 'Edit',   module: 'Customers',     details: 'Payment of ₹999 recorded via UPI for customer RES-2026-0001 — settled INV-2026-0501', ip: '10.0.0.5', device: 'Chrome / Windows', customerId: 'RES-2026-0001' },
  { id: 'LOG-00124', timestamp: '2026-08-15 14:20:00', user: 'admin@cityline.in',   action: 'Edit',   module: 'Customers',     details: 'Plan changed for RES-2026-0001 from FTTH 100Mbps to FTTH 200Mbps',              ip: '192.168.1.10', device: 'Chrome / Windows', customerId: 'RES-2026-0001' },
  { id: 'LOG-00125', timestamp: '2026-09-05 10:00:00', user: 'billing@cityline.in', action: 'Edit',   module: 'Customers',     details: 'Payment of ₹1,499 recorded via NEFT for customer RES-2026-0001',               ip: '10.0.0.5', device: 'Edge / Windows', customerId: 'RES-2026-0001' },
  { id: 'LOG-00126', timestamp: '2026-10-12 11:45:00', user: 'support@cityline.in', action: 'Create', module: 'Support',       details: 'Ticket TKT-2026-1032 raised for RES-2026-0001 — intermittent connection drops', ip: '103.25.44.81', device: 'Chrome / Windows', customerId: 'RES-2026-0001' },
  { id: 'LOG-00127', timestamp: '2026-10-14 15:00:00', user: 'support@cityline.in', action: 'Edit',   module: 'Support',       details: 'Ticket TKT-2026-1032 resolved for RES-2026-0001 — technician visit completed', ip: '103.25.44.81', device: 'Chrome / Windows', customerId: 'RES-2026-0001' },
  { id: 'LOG-00128', timestamp: '2026-11-05 09:30:00', user: 'billing@cityline.in', action: 'Edit',   module: 'Customers',     details: 'Payment of ₹1,499 recorded via UPI for customer RES-2026-0001',                ip: '10.0.0.5', device: 'Chrome / Windows', customerId: 'RES-2026-0001' },
  // RES-2026-0002 Priya Sharma
  { id: 'LOG-00129', timestamp: '2026-07-15 10:00:00', user: 'admin@cityline.in',   action: 'Create', module: 'Customers',     details: 'Customer account created for Priya Sharma (RES-2026-0002)',                    ip: '192.168.1.10', device: 'Chrome / Windows', customerId: 'RES-2026-0002' },
  { id: 'LOG-00130', timestamp: '2026-07-15 10:30:00', user: 'admin@cityline.in',   action: 'Edit',   module: 'Customers',     details: 'CAF form submitted for verification — RES-2026-0002',                          ip: '192.168.1.10', device: 'Chrome / Windows', customerId: 'RES-2026-0002' },
  { id: 'LOG-00131', timestamp: '2026-08-01 14:00:00', user: 'billing@cityline.in', action: 'Edit',   module: 'Customers',     details: 'Payment of ₹649 recorded via Cash for customer RES-2026-0002',                ip: '10.0.0.5', device: 'Edge / Windows', customerId: 'RES-2026-0002' },
  { id: 'LOG-00132', timestamp: '2026-09-01 11:30:00', user: 'billing@cityline.in', action: 'Edit',   module: 'Customers',     details: 'Payment of ₹649 recorded via NEFT for customer RES-2026-0002',                ip: '10.0.0.5', device: 'Edge / Windows', customerId: 'RES-2026-0002' },
  { id: 'LOG-00133', timestamp: '2026-10-05 16:00:00', user: 'support@cityline.in', action: 'Edit',   module: 'Customers',     details: 'SMS sent to RES-2026-0002: plan renewal reminder',                             ip: '103.25.44.81', device: 'Chrome / Windows', customerId: 'RES-2026-0002' },
  { id: 'LOG-00134', timestamp: '2026-11-01 09:15:00', user: 'billing@cityline.in', action: 'Edit',   module: 'Customers',     details: 'Payment of ₹649 recorded via UPI for customer RES-2026-0002',                 ip: '10.0.0.5', device: 'Chrome / Windows', customerId: 'RES-2026-0002' },
  // RES-2026-0003 Suresh Kumar
  { id: 'LOG-00135', timestamp: '2026-03-10 10:00:00', user: 'admin@cityline.in',   action: 'Create', module: 'Customers',     details: 'Customer account created for Suresh Kumar (RES-2026-0003)',                   ip: '192.168.1.10', device: 'Chrome / Windows', customerId: 'RES-2026-0003' },
  { id: 'LOG-00136', timestamp: '2026-04-01 11:00:00', user: 'billing@cityline.in', action: 'Edit',   module: 'Customers',     details: 'Payment of ₹449 recorded via Cash for customer RES-2026-0003',                ip: '10.0.0.5', device: 'Chrome / Windows', customerId: 'RES-2026-0003' },
  { id: 'LOG-00137', timestamp: '2026-04-15 14:30:00', user: 'admin@cityline.in',   action: 'Edit',   module: 'Customers',     details: 'Subscription suspended for RES-2026-0003 — non-payment beyond 15 days',       ip: '192.168.1.10', device: 'Chrome / Windows', customerId: 'RES-2026-0003' },
  { id: 'LOG-00138', timestamp: '2026-05-02 09:00:00', user: 'billing@cityline.in', action: 'Edit',   module: 'Customers',     details: 'Reactivation payment of ₹898 recorded via UPI for customer RES-2026-0003 (2 months)', ip: '10.0.0.5', device: 'Chrome / Windows', customerId: 'RES-2026-0003' },
  { id: 'LOG-00139', timestamp: '2026-07-10 14:20:00', user: 'admin@cityline.in',   action: 'Edit',   module: 'Customers',     details: 'Account suspended for RES-2026-0003 — non-payment for 25 days',                ip: '192.168.1.10', device: 'Chrome / Windows', customerId: 'RES-2026-0003' },
  { id: 'LOG-00140', timestamp: '2026-11-20 10:00:00', user: 'support@cityline.in', action: 'Create', module: 'Support',       details: 'Ticket TKT-2026-1198 raised for RES-2026-0003 — service not restored after payment', ip: '103.25.44.81', device: 'Chrome / Windows', customerId: 'RES-2026-0003' },
  // ENT-2026-0001 Vikram Industries
  { id: 'LOG-00141', timestamp: '2026-07-05 09:00:00', user: 'admin@cityline.in',   action: 'Create', module: 'Customers',     details: 'Customer account created for Vikram Industries Pvt Ltd (ENT-2026-0001)',       ip: '192.168.1.10', device: 'Chrome / Windows', customerId: 'ENT-2026-0001' },
  { id: 'LOG-00142', timestamp: '2026-07-06 10:00:00', user: 'admin@cityline.in',   action: 'Edit',   module: 'Customers',     details: 'KYC approved and GST verified (27AAACV5055K1ZP) for ENT-2026-0001',            ip: '192.168.1.10', device: 'Chrome / Windows', customerId: 'ENT-2026-0001' },
  { id: 'LOG-00143', timestamp: '2026-07-10 14:00:00', user: 'admin@cityline.in',   action: 'Edit',   module: 'Customers',     details: 'Services activated for ENT-2026-0001: ILL + Business BB on P2P 1Gbps',          ip: '192.168.1.10', device: 'Chrome / Windows', customerId: 'ENT-2026-0001' },
  { id: 'LOG-00144', timestamp: '2026-08-15 10:00:00', user: 'billing@cityline.in', action: 'Edit',   module: 'Customers',     details: 'Payment of ₹12,999 recorded via NEFT for customer ENT-2026-0001',              ip: '10.0.0.5', device: 'Edge / Windows', customerId: 'ENT-2026-0001' },
  { id: 'LOG-00145', timestamp: '2026-09-10 15:30:00', user: 'billing@cityline.in', action: 'Create', module: 'Billing',       details: 'Invoice INV-2026-0882 generated for ENT-2026-0001 — ₹12,999',                  ip: '10.0.0.5', device: 'Edge / Windows', customerId: 'ENT-2026-0001' },
  { id: 'LOG-00146', timestamp: '2026-10-15 14:00:00', user: 'billing@cityline.in', action: 'Edit',   module: 'Customers',     details: 'Payment of ₹12,999 recorded via RTGS for customer ENT-2026-0001',              ip: '10.0.0.5', device: 'Edge / Windows', customerId: 'ENT-2026-0001' },
  { id: 'LOG-00147', timestamp: '2026-11-10 10:00:00', user: 'admin@cityline.in',   action: 'Edit',   module: 'Customers',     details: 'Plan renewed for ENT-2026-0001: P2P 1Gbps — extended to 2027-11-15',           ip: '192.168.1.10', device: 'Chrome / Windows', customerId: 'ENT-2026-0001' },
  // RES-2026-0004 Anita Desai
  { id: 'LOG-00148', timestamp: '2026-06-20 10:00:00', user: 'admin@cityline.in',   action: 'Create', module: 'Customers',     details: 'Customer account created for Anita Desai (RES-2026-0004)',                     ip: '192.168.1.10', device: 'Chrome / Windows', customerId: 'RES-2026-0004' },
  { id: 'LOG-00149', timestamp: '2026-06-20 11:00:00', user: 'admin@cityline.in',   action: 'Edit',   module: 'Customers',     details: 'KYC documents uploaded and approved for RES-2026-0004',                       ip: '192.168.1.10', device: 'Chrome / Windows', customerId: 'RES-2026-0004' },
  { id: 'LOG-00150', timestamp: '2026-07-01 11:30:00', user: 'admin@cityline.in',   action: 'Edit',   module: 'Customers',     details: 'Service activated for RES-2026-0004: FTTH 200Mbps + OTT bundle',               ip: '192.168.1.10', device: 'Chrome / Windows', customerId: 'RES-2026-0004' },
  { id: 'LOG-00151', timestamp: '2026-07-30 14:00:00', user: 'billing@cityline.in', action: 'Edit',   module: 'Customers',     details: 'Payment of ₹1,999 recorded via NEFT for customer RES-2026-0004',               ip: '10.0.0.5', device: 'Edge / Windows', customerId: 'RES-2026-0004' },
  { id: 'LOG-00152', timestamp: '2026-09-01 09:30:00', user: 'billing@cityline.in', action: 'Edit',   module: 'Customers',     details: 'Payment of ₹1,999 recorded via UPI for customer RES-2026-0004',                ip: '10.0.0.5', device: 'Chrome / Windows', customerId: 'RES-2026-0004' },
  { id: 'LOG-00153', timestamp: '2026-10-01 10:30:00', user: 'billing@cityline.in', action: 'Edit',   module: 'Customers',     details: 'Payment of ₹1,999 recorded via NEFT for customer RES-2026-0004',               ip: '10.0.0.5', device: 'Edge / Windows', customerId: 'RES-2026-0004' },
  { id: 'LOG-00154', timestamp: '2026-11-01 09:00:00', user: 'billing@cityline.in', action: 'Edit',   module: 'Customers',     details: 'Payment of ₹1,999 recorded via UPI for customer RES-2026-0004',                ip: '10.0.0.5', device: 'Chrome / Windows', customerId: 'RES-2026-0004' },
]

const ALL_SEED = [...SEED, ...CUSTOMER_SEED].sort((a, b) => b.timestamp.localeCompare(a.timestamp))

let _logs = [...ALL_SEED]
let _nextSeq = 155
const _listeners = []

function notify() { _listeners.forEach(fn => fn([..._logs])) }

export function getAuditLogs() { return _logs }

export function getAuditLogsByCustomer(customerId) {
  return _logs.filter(e => e.customerId === customerId)
}

export function subscribeAuditLogs(fn) {
  _listeners.push(fn)
  return () => { const i = _listeners.indexOf(fn); if (i >= 0) _listeners.splice(i, 1) }
}

// The real write path — called directly from inside other stores'
// create/edit functions (productStore.js, vendorStore.js, purchaseStore.js,
// etc.) so an entry is written whenever the underlying action actually
// happens, never left to a UI component to remember to call. Always
// prepends (newest first), matching the seed's own sort order.
export const AUDIT_OBJECT_TYPES = ['Project', 'Tower', 'Floor', 'Shaft', 'Unit', 'FAT', 'Port', 'Splitter', 'Frame', 'Cable', 'Core', 'Duct', 'Circuit', 'DesignVersion', 'BoM', 'Settings']
export const AUDIT_SOURCES = ['Screen', 'Import', 'API', 'System']

// Rows for one object (FTTH object-level "History" links) — newest first.
export function getAuditLogsByObject(objectType, objectId) {
  return _logs.filter(e => e.objectType === objectType && e.objectId === objectId)
}

// Generic field-level diff of two plain records → [{ field, old, new }].
// Shallow + nested objects up to `depth` levels (dotted paths); arrays of
// primitives compare as joined strings, arrays of objects element-wise by
// index. Keys in `ignore` (e.g. history, updatedAt) are skipped. Pure — knows
// nothing about any module, so ftthStore can use it without a circular import.
const show = v => v === undefined || v === null || v === '' ? '—' : typeof v === 'object' ? JSON.stringify(v) : String(v)
export function diffObjects(a, b, { ignore = [], depth = 2, max = 60 } = {}) {
  const out = []
  const skip = new Set(ignore)
  const walk = (x, y, path, d) => {
    if (out.length >= max) return
    const keys = new Set([...Object.keys(x ?? {}), ...Object.keys(y ?? {})])
    for (const k of keys) {
      if (skip.has(k)) continue
      const field = path ? `${path}.${k}` : k
      const ov = x?.[k], nv = y?.[k]
      if (ov === nv) continue
      const isObj = v => v && typeof v === 'object' && !Array.isArray(v)
      if (isObj(ov) && isObj(nv) && d < depth) { walk(ov, nv, field, d + 1); continue }
      if (Array.isArray(ov) && Array.isArray(nv)) {
        if (ov.every(i => typeof i !== 'object') && nv.every(i => typeof i !== 'object')) {
          if (ov.join(', ') !== nv.join(', ')) out.push({ field, old: show(ov.join(', ')), new: show(nv.join(', ')) })
          continue
        }
        if (d < depth) {
          const n = Math.max(ov.length, nv.length)
          for (let i = 0; i < n; i++) {
            if (JSON.stringify(ov[i]) === JSON.stringify(nv[i])) continue
            if (isObj(ov[i]) && isObj(nv[i])) walk(ov[i], nv[i], `${field}[${i + 1}]`, d + 1)
            else out.push({ field: `${field}[${i + 1}]`, old: show(ov[i]), new: show(nv[i]) })
          }
          continue
        }
      }
      if (JSON.stringify(ov) === JSON.stringify(nv)) continue
      out.push({ field, old: show(ov), new: show(nv) })
    }
  }
  walk(a, b, '', 0)
  return out.slice(0, max)
}

// The real write path — called directly from inside other stores'
// create/edit functions (productStore.js, vendorStore.js, purchaseStore.js,
// etc.) so an entry is written whenever the underlying action actually
// happens, never left to a UI component to remember to call. Always
// prepends (newest first), matching the seed's own sort order.
// Optional FTTH-style fields (all backwards compatible — existing callers
// don't pass them): objectType / objectId / objectCode identify the changed
// network object, `changes` is [{field, old, new}], `source` is
// 'Screen' | 'Import' | 'API' | 'System', `projectId` scopes the row to a
// project, and `timestamp` ('YYYY-MM-DD HH:mm:ss') back-dates seed rows.
export function logAudit({ user, action, module, details, ip, device, customerId, objectType, objectId, objectCode, changes, source, projectId, timestamp }) {
  const entry = {
    id: `LOG-${String(_nextSeq++).padStart(5, '0')}`,
    timestamp: timestamp || new Date().toISOString().replace('T', ' ').slice(0, 19),
    user: user || 'admin@cityline.in',
    action,
    module,
    details: details || '',
    ip: ip || '—',
    device: device || '—',
    ...(customerId ? { customerId } : {}),
    ...(objectType ? { objectType, objectId, objectCode } : {}),
    ...(changes?.length ? { changes } : {}),
    ...(source ? { source } : {}),
    ...(projectId ? { projectId } : {}),
  }
  _logs = timestamp ? [entry, ..._logs].sort((x, y) => y.timestamp.localeCompare(x.timestamp)) : [entry, ..._logs]
  notify()
  return entry
}
