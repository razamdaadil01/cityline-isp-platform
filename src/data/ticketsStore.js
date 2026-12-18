// ─── Constants ──────────────────────────────────────────────────────────────

export const TICKET_STATUSES = [
  'New', 'Assigned', 'In Progress', 'Waiting for Customer', 'Waiting for Technician',
  'Waiting for NOC', 'Waiting for Billing', 'Resolved', 'Closed', 'Reopened',
  'Cancelled', 'Duplicate',
]

// Statuses where the ticket is no longer being actively worked
export const CLOSED_STATUSES = ['Resolved', 'Closed', 'Cancelled', 'Duplicate']

export const PRIORITIES = ['P1', 'P2', 'P3', 'P4']
export const PRIORITY_LABEL = { P1: 'P1 · Critical', P2: 'P2 · High', P3: 'P3 · Medium', P4: 'P4 · Low' }

// Admin-configurable SLA response windows (hours), per priority. Seeded with the
// previous hardcoded defaults; editable via Settings > SLA Configuration through
// getSlaHours()/saveSlaHours()/subscribeSlaHours() below. Changing this only
// affects SLA deadlines computed from this point forward (new tickets, and
// existing tickets the next time their priority changes) — it never retroactively
// recalculates a ticket's already-stored slaDeadline.
let _slaHours = { P1: 4, P2: 8, P3: 24, P4: 72 }
const _slaHoursListeners = []

function notifySlaHours() { _slaHoursListeners.forEach(fn => fn({ ..._slaHours })) }

export function getSlaHours() { return { ..._slaHours } }

export function saveSlaHours(newHours) {
  _slaHours = { ..._slaHours, ...newHours }
  notifySlaHours()
  return { ..._slaHours }
}

export function subscribeSlaHours(fn) {
  _slaHoursListeners.push(fn)
  return () => {
    const i = _slaHoursListeners.indexOf(fn)
    if (i !== -1) _slaHoursListeners.splice(i, 1)
  }
}

// Admin-configurable Support settings, editable via Settings > Support Configuration.
// allowMultipleOpenComplaints: OFF (default) blocks Create Ticket's duplicate-check step
// unless the agent gives a reason; ON lets agents create additional tickets freely.
let _supportSettings = { allowMultipleOpenComplaints: false }
const _supportSettingsListeners = []

function notifySupportSettings() { _supportSettingsListeners.forEach(fn => fn({ ..._supportSettings })) }

export function getSupportSettings() { return { ..._supportSettings } }

export function saveSupportSettings(newSettings) {
  _supportSettings = { ..._supportSettings, ...newSettings }
  notifySupportSettings()
  return { ..._supportSettings }
}

export function subscribeSupportSettings(fn) {
  _supportSettingsListeners.push(fn)
  return () => {
    const i = _supportSettingsListeners.indexOf(fn)
    if (i !== -1) _supportSettingsListeners.splice(i, 1)
  }
}

// Admin-configurable complaint category → subcategory map, editable via
// Settings > Complaint Categories through getCategorySubcategories()/
// saveCategorySubcategories()/subscribeCategorySubcategories() below — same
// pattern as the SLA hours store above. CATEGORY_SUBCATEGORIES and CATEGORIES
// stay exported directly (reassigned in place on every save) so existing
// `import { CATEGORIES } from ...` consumers keep working without a rewrite;
// a component that needs its rendered list to update the instant an admin
// saves a change (rather than on next render for an unrelated reason) should
// subscribe via subscribeCategorySubcategories() instead of relying on the
// static import.
// Each subcategory is { name: string, slaHours: number, active: boolean }.
// slaHours defaults to 8 (P2 window) for all seed entries.
export let CATEGORY_SUBCATEGORIES = {
  Connectivity: [
    { name: 'No Internet',             slaHours: 8, active: true },
    { name: 'Intermittent Connection', slaHours: 8, active: true },
    { name: 'Fiber Cut',               slaHours: 8, active: true },
  ],
  Performance: [
    { name: 'Slow Speed',     slaHours: 8, active: true },
    { name: 'High Latency',   slaHours: 8, active: true },
    { name: 'OTT Buffering',  slaHours: 8, active: true },
  ],
  Billing: [
    { name: 'Invoice Query',           slaHours: 8, active: true },
    { name: 'Payment Not Reflected',   slaHours: 8, active: true },
    { name: 'Plan Upgrade/Downgrade',  slaHours: 8, active: true },
  ],
  Hardware: [
    { name: 'Router Issue',   slaHours: 8, active: true },
    { name: 'ONU/CPE Fault',  slaHours: 8, active: true },
    { name: 'Cabling Issue',  slaHours: 8, active: true },
  ],
  Network: [
    { name: 'Outage',           slaHours: 8, active: true },
    { name: 'OLT Port Down',    slaHours: 8, active: true },
    { name: 'Backbone Issue',   slaHours: 8, active: true },
  ],
  Installation: [
    { name: 'New Connection Delay', slaHours: 8, active: true },
    { name: 'Relocation',           slaHours: 8, active: true },
  ],
  Account: [
    { name: 'KYC Update',     slaHours: 8, active: true },
    { name: 'KYC Renewal',    slaHours: 8, active: true },
    { name: 'Address Change', slaHours: 8, active: true },
  ],
  // Own category rather than a subcategory under Account — Phase 1's
  // Customer Disconnection flow (CustomerDetail.jsx's Terminate action,
  // customersData.js's 'Pending Disconnection' status) auto-creates a
  // ticket here, and later phases (hardware recovery, billing settlement)
  // are expected to add their own subcategories under it rather than
  // overload Account's KYC/Address-Change scope.
  Disconnection: [
    { name: 'Disconnection Request', slaHours: 8, active: true },
  ],
  Other: [
    { name: 'General Query', slaHours: 8, active: true },
    { name: 'Feedback',      slaHours: 8, active: true },
  ],
}
export let CATEGORIES = Object.keys(CATEGORY_SUBCATEGORIES)

// Active/inactive status for top-level categories. true = active, false = inactive.
// Seeded with all active; editable via Settings > Complaint Categories.
export let CATEGORY_STATUS = Object.fromEntries(CATEGORIES.map(c => [c, true]))

const _categorySubcategoriesListeners = []
const _categoryStatusListeners = []

function notifyCategorySubcategories() { _categorySubcategoriesListeners.forEach(fn => fn({ ...CATEGORY_SUBCATEGORIES })) }
function notifyCategoryStatus() { _categoryStatusListeners.forEach(fn => fn({ ...CATEGORY_STATUS })) }

export function getCategorySubcategories() { return { ...CATEGORY_SUBCATEGORIES } }

export function saveCategorySubcategories(newData) {
  CATEGORY_SUBCATEGORIES = { ...newData }
  CATEGORIES = Object.keys(CATEGORY_SUBCATEGORIES)
  notifyCategorySubcategories()
  return { ...CATEGORY_SUBCATEGORIES }
}

export function subscribeCategorySubcategories(fn) {
  _categorySubcategoriesListeners.push(fn)
  return () => {
    const i = _categorySubcategoriesListeners.indexOf(fn)
    if (i !== -1) _categorySubcategoriesListeners.splice(i, 1)
  }
}

export function getCategoryStatus() { return { ...CATEGORY_STATUS } }

export function saveCategoryStatus(newStatus) {
  CATEGORY_STATUS = { ...CATEGORY_STATUS, ...newStatus }
  notifyCategoryStatus()
  return { ...CATEGORY_STATUS }
}

export function subscribeCategoryStatus(fn) {
  _categoryStatusListeners.push(fn)
  return () => {
    const i = _categoryStatusListeners.indexOf(fn)
    if (i !== -1) _categoryStatusListeners.splice(i, 1)
  }
}

export const AREAS = [
  'Andheri West', 'Andheri East', 'Bandra West', 'Bandra East',
  'Mahim', 'Chembur', 'Nariman Point', 'Colaba',
  'Goregaon', 'Versova', 'MIDC Andheri', 'Juhu', 'Malad West', 'Santacruz', 'SEEPZ',
  'Powai', 'Borivali', 'Kandivali', 'BKC', 'Ghatkopar', 'Mulund', 'Vikhroli', 'Bhandup',
  'Kurla', 'Dadar', 'Matunga', 'Lower Parel', 'Worli', 'Thane West', 'Navi Mumbai', 'Mira Road',
]

export const AGENTS = ['Ravi T.', 'Neha M.', 'Arjun P.', 'Sita K.', 'Kiran B.']

export const TECHNICIANS = ['Suresh Iyer', 'Prakash Yadav', 'Manoj Verma', 'Dinesh Kumar', 'Vikram Singh']

// Office/support teams a ticket can be assigned to — the same names already used
// in seed tickets' officeTeam field (Ticket Detail's Assignment Overview card).
export const OFFICE_TEAMS = ['Team A', 'Team B', 'Team C']

export const TECHNICIAN_SKILLS = [
  'Fiber Splicing', 'Router Configuration', 'ONU Replacement',
  'General Troubleshooting', 'Cabling & Wiring', 'OLT/Network Diagnostics',
]

// Richer per-technician profile (skills/active flag) for the Schedule Technician
// Visit flow. TECHNICIANS above stays a plain name list so existing dropdowns
// (Ticket List bulk-assign, Create Ticket) are unaffected.
// distanceFromCustomer is static mock data (km) for demo purposes — not a real
// GPS/routing calculation.
//
// userId bridges each profile to userStore.js's canonical Technician
// roster (role='engineer' users — see that file's INITIAL_USERS comment),
// same as installationsStore.js's FIELD_ENGINEERS does. These 5 names never
// collided with an existing user (unlike FIELD_ENGINEERS' eng-002/003/005)
// — u11-u15 were created fresh with these exact names specifically to back
// this list, closing the gap the technician-dashboard audit found ("two
// disjoint rosters that never intersect by name").
export const TECHNICIAN_PROFILES = [
  { name: 'Suresh Iyer', skills: ['Fiber Splicing', 'OLT/Network Diagnostics'], active: true, distanceFromCustomer: 1.5, userId: 'u11' },
  { name: 'Prakash Yadav', skills: ['Cabling & Wiring', 'General Troubleshooting'], active: true, distanceFromCustomer: 0.8, userId: 'u12' },
  { name: 'Manoj Verma', skills: ['ONU Replacement', 'Fiber Splicing'], active: true, distanceFromCustomer: 5.1, userId: 'u13' },
  { name: 'Dinesh Kumar', skills: ['Router Configuration', 'General Troubleshooting'], active: true, distanceFromCustomer: 2.4, userId: 'u14' },
  { name: 'Vikram Singh', skills: ['Fiber Splicing', 'General Troubleshooting'], active: true, distanceFromCustomer: 3.7, userId: 'u15' },
]

// NAS Port ID reference table — the exact port IDs already used by tickets'
// nasPortId field/NAS Port correlation card, with each port's area/branch. Single
// source of truth for NAS Port selection across Ticket and Outage creation so
// no separate ID scheme is invented.
export const NAS_PORTS = [
  { id: 'OLT-ANW-01/PON-2/Port-05', area: 'Andheri West', branch: 'Andheri Branch' },
  { id: 'OLT-ANW-01/PON-2/Port-08', area: 'Andheri West', branch: 'Andheri Branch' },
  { id: 'OLT-ANW-01/PON-2/Port-11', area: 'Andheri West', branch: 'Andheri Branch' },
  { id: 'OLT-ANW-02/PON-3/Port-12', area: 'Andheri East', branch: 'Andheri Branch' },
  { id: 'OLT-BW-01/PON-1/Port-03', area: 'Bandra West', branch: 'Bandra Branch' },
  { id: 'OLT-BE-01/PON-1/Port-09', area: 'Bandra East', branch: 'Bandra Branch' },
  { id: 'OLT-NP-01/PON-4/Port-02', area: 'Nariman Point', branch: 'Colaba Branch' },
  { id: 'OLT-COL-01/PON-1/Port-06', area: 'Colaba', branch: 'Colaba Branch' },
  { id: 'OLT-CHB-01/PON-1/Port-04', area: 'Chembur', branch: 'Chembur Branch' },
]
export const NAS_PORT_IDS = NAS_PORTS.map(p => p.id)
export function areaForNasPort(id) { return NAS_PORTS.find(p => p.id === id)?.area ?? null }
export function branchForNasPort(id) { return NAS_PORTS.find(p => p.id === id)?.branch ?? null }
export function branchesForNasPorts(ids) { return [...new Set((ids ?? []).map(branchForNasPort).filter(Boolean))] }

export const CONTACT_METHODS = ['Phone', 'Email', 'WhatsApp', 'Portal', 'Walk-in']

export const RESOLUTION_TYPES = ['Fixed Remotely', 'Technician Visit', 'Escalated', 'Customer Education', 'Other']

export const TECH_VISIT_STATUSES = [
  'Visit Scheduled', 'Technician Travelling', 'Technician Reached',
  'Work Started', 'Work Completed', 'Follow-up Required',
]

// Statuses only reachable through a dedicated action (Resolve / Close / Reopen modals),
// never a plain status-dropdown selection.
export const GATED_STATUSES = ['Resolved', 'Closed', 'Reopened']

const H = 3600000 // 1 hour in ms
const NOW = Date.now()

// ── FTTH seed tickets (P3-1): faults on seeded FTTH broadband customers.
// Linked by customerId only; ticketsStore imports neither ftthStore nor customersData
// (customersData → userAssignmentStore → ticketsStore would be a cycle), so the first
// active RES- customers are listed by id, in the order ftthStore seeds them onto FAT ports.
const _ftthCustomers = [
  ['RES-2026-0002', 'Priya Sharma'], ['RES-2026-0004', 'Anita Desai'], ['RES-2026-0006', 'Deepa Nair'],
  ['RES-2026-0007', 'Rahul Patil'], ['RES-2026-0009', 'Arun Kapoor'], ['RES-2026-0010', 'Kavitha Rao'],
  ['RES-2026-0012', 'Meera Gupta'], ['RES-2026-0013', 'Sanjay Verma'], ['RES-2026-0014', 'Pooja Menon'],
].map(([id, name]) => ({ id, name }))
const _ftthSeedSpec = [
  // [custIdx, category, subcategory, priority, status, hoursAgoCreated, hoursToResolve|null, rootCause]
  [0, 'Connectivity', 'No Internet', 'P2', 'Closed', 20 * 24, 6, 'Drop cable damaged at FAT'],
  [0, 'Network', 'Intermittent Connection', 'P3', 'Closed', 12 * 24, 10, 'Dirty connector at FAT port'],
  [0, 'Connectivity', 'No Internet', 'P2', 'In Progress', 30, null, null],
  [1, 'Hardware', 'Router Issue', 'P3', 'Closed', 18 * 24, 4, 'ONT power adapter failure'],
  [1, 'Connectivity', 'No Internet', 'P2', 'Resolved', 5 * 24, 8, 'Drop cable damaged at FAT'],
  [2, 'Performance', 'Slow Speed', 'P4', 'Closed', 9 * 24, 3, 'Wi-Fi interference'],
  [3, 'Network', 'OLT Port Down', 'P1', 'Closed', 7 * 24, 12, 'Splitter port fault'],
  [4, 'Connectivity', 'No Internet', 'P2', 'New', 6, null, null],
  [5, 'Installation', 'Cabling Issue', 'P3', 'Closed', 25 * 24, 30, 'Cabling Issue'],
  [6, 'Billing', 'Wrong Charge', 'P4', 'Closed', 14 * 24, 2, 'Billing adjustment'],
  [7, 'Network', 'Intermittent Connection', 'P3', 'Assigned', 3 * 24, null, null],
  [8, 'Hardware', 'Router Issue', 'P3', 'Closed', 11 * 24, 5, 'ONT power adapter failure'],
]
const FTTH_SEED_TICKETS = _ftthSeedSpec.filter(r => _ftthCustomers[r[0]]).map((r, i) => {
  const [ci, category, subcategory, priority, status, ago, hrs, rootCause] = r
  const c = _ftthCustomers[ci]
  const createdAt = new Date(NOW - ago * H).toISOString()
  const resolvedAt = hrs != null ? new Date(NOW - ago * H + hrs * H).toISOString() : null
  return {
    id: `TKT-2026-${String(900 + i + 1).padStart(6, '0')}`,
    customerId: c.id, customerName: c.name, phone: '', accountNumber: c.id,
    officeTeam: null, branch: '', customerType: 'Residential',
    category, subcategory, priority, status, assignedAgent: 'Support Desk', assignedTechnician: hrs != null ? 'Vikram Singh' : null,
    area: '', createdAt, updatedAt: resolvedAt ?? createdAt, outageLinked: false, reopened: false,
    description: `${subcategory} reported on FTTH connection.`, customerAddress: '', plan: 'FTTH 100Mbps',
    billingStatus: 'Paid up to date', connectionStatus: 'Connected',
    resolution: resolvedAt ? { rootCause, resolutionDetails: rootCause, resolutionType: 'Technician Visit', customerUpdate: 'Resolved.', resolvedAt, resolvedBy: 'Vikram Singh' } : null,
  }
})

// Today's field jobs for one engineer (relative dates, so the demo always has data): a fault and a power check.
const _todayIso = new Date(NOW).toISOString().slice(0, 10)
const FTTH_FIELD_TICKETS = [
  [913, 2, 'Connectivity', 'No Internet', 'P2', 'No Internet — ONT red LOS light', '11:30', 'Fault visit'],
  [914, 3, 'Network', 'Intermittent Connection', 'P3', 'Optical power check at FAT', '15:00', 'Power check'],
].map(([n, ci, category, subcategory, priority, subject, visitTime, note]) => {
  const c = _ftthCustomers[ci]
  const createdAt = new Date(NOW - 3 * H).toISOString()
  return {
    id: `TKT-2026-000${n}`, subject, customerId: c.id, customerName: c.name, phone: '', accountNumber: c.id, officeTeam: null, branch: '', customerType: 'Residential',
    category, subcategory, priority, status: 'Assigned', assignedAgent: 'Support Desk', assignedTechnician: 'Arjun Kumar', area: '', createdAt, updatedAt: createdAt,
    outageLinked: false, reopened: false, description: `${note} requested for the FTTH connection.`, customerAddress: '', plan: 'FTTH 100Mbps',
    billingStatus: 'Paid up to date', connectionStatus: 'Connected', resolution: null,
    technicianVisit: { technician: 'Arjun Kumar', technicians: ['Arjun Kumar'], visitDate: _todayIso, visitTime, visitStatus: 'Scheduled', notes: note, diagnosis: '', photos: [], materialsUsed: [] },
  }
})

function slaDeadlineFor(createdAt, priority, subcategorySlaHours) {
  const hours = subcategorySlaHours ?? _slaHours[priority]
  return new Date(new Date(createdAt).getTime() + hours * H).toISOString()
}

export const computeSlaDeadline = slaDeadlineFor

function subcategoryHoursFor(ticket) {
  const subs = CATEGORY_SUBCATEGORIES[ticket.category]
  if (!subs) return null
  const obj = subs.find(s => s.name === ticket.subcategory)
  return obj ? obj.slaHours : null
}

// 'On Track' | 'Due Soon' | 'Breached' — 'Due Soon' = within 20% of SLA window remaining
export function slaStatusOf(ticket) {
  if (CLOSED_STATUSES.includes(ticket.status)) return 'Met'
  const deadline = new Date(ticket.slaDeadline).getTime()
  const remaining = deadline - Date.now()
  if (remaining <= 0) return 'Breached'
  const hours = subcategoryHoursFor(ticket) ?? _slaHours[ticket.priority]
  const windowMs = hours * H
  if (remaining < windowMs * 0.2) return 'Due Soon'
  return 'On Track'
}

// ─── Seed data ──────────────────────────────────────────────────────────────

const SEED = [
  {
    id: 'TKT-2026-000101',
    subject: 'Complete Internet Outage',
    customerName: 'Mohan Lal', phone: '9765432198', accountNumber: 'ACC-100231',
    networkStatus: 'Offline', opticalPower: -29.8, lastOutageAt: new Date(NOW - 76 * H).toISOString(),
    planExpireDate: new Date(NOW + 45 * 24 * H).toISOString(), nasPortId: 'OLT-ANW-01/PON-2/Port-05',
    officeTeam: 'Team A', branch: 'Andheri Branch', customerType: 'Residential',
    category: 'Connectivity', subcategory: 'No Internet',
    priority: 'P1', status: 'New',
    assignedAgent: null, assignedTechnician: null,
    area: 'Andheri West',
    createdAt: new Date(NOW - 6 * H).toISOString(), updatedAt: new Date(NOW - 0.5 * H).toISOString(),
    outageLinked: false, reopened: false,
    description: 'Customer reports complete loss of internet since this morning. ONU signal light is red.',
    customerAddress: 'Andheri West', plan: 'FTTH 100Mbps', billingStatus: 'Paid up to date', connectionStatus: 'Connected',
    attachments: ['onu_status_screenshot.jpg', 'call_recording_9821.mp3'],
    documents: [
      { name: 'ID_Proof.pdf', size: '312 KB', uploadedAt: new Date(NOW - 5.8 * H).toISOString(), uploadedBy: 'Ravi T.' },
      { name: 'Signed_Agreement.pdf', size: '1.1 MB', uploadedAt: new Date(NOW - 5.6 * H).toISOString(), uploadedBy: 'Ravi T.' },
    ],
    activityLog: [
      { time: new Date(NOW - 6 * H).toISOString(), actor: 'System', action: 'Ticket created' },
      { time: new Date(NOW - 5.5 * H).toISOString(), actor: 'System', action: 'Status changed to Assigned' },
      { time: new Date(NOW - 5.3 * H).toISOString(), actor: 'System', action: 'Assigned to Team A' },
      { time: new Date(NOW - 4 * H).toISOString(), actor: 'Ravi T.', action: 'Comment added — "Advised customer to power-cycle ONU, issue persists, escalating."' },
      { time: new Date(NOW - 3 * H).toISOString(), actor: 'Ravi T.', action: 'Technician visit scheduled with Suresh Iyer for ' + new Date(NOW + 18 * H).toISOString().slice(0, 10) + ' 11:00' },
      { time: new Date(NOW - 1 * H).toISOString(), actor: 'Ravi T.', action: 'Status changed to In Progress' },
      { time: new Date(NOW - 0.5 * H).toISOString(), actor: 'System', action: 'Customer notified via WhatsApp' },
    ],
    communicationLog: [
      { time: new Date(NOW - 0.33 * H).toISOString(), actor: 'Support Desk', channel: 'Call', text: 'Call duration: 3m 45s — Customer reported no internet since early morning. ONU light red. Advised power-cycle; issue persists.' },
      { time: new Date(NOW - 0.17 * H).toISOString(), actor: 'Support Desk', channel: 'Call', text: 'Call duration: 1m 52s — Follow-up call; customer confirmed still no connectivity, escalated for urgent action.' },
    ],
  },
  {
    id: 'TKT-2026-000102',
    subject: 'Invoice Amount Mismatch',
    customerName: 'Radha Krishnan', phone: '9812334455', accountNumber: 'ACC-100455',
    networkStatus: 'Online', opticalPower: -17.2, lastOutageAt: new Date(NOW - 260 * H).toISOString(),
    planExpireDate: new Date(NOW + 12 * 24 * H).toISOString(), nasPortId: 'OLT-BW-01/PON-1/Port-03',
    officeTeam: 'Team A', branch: 'Bandra Branch', customerType: 'Corporate',
    category: 'Billing', subcategory: 'Invoice Query',
    priority: 'P2', status: 'Assigned',
    assignedAgent: 'Neha M.', assignedTechnician: null,
    area: 'Bandra West',
    createdAt: new Date(NOW - 5 * H).toISOString(), updatedAt: new Date(NOW - 0.5 * H).toISOString(),
    firstResponseAt: new Date(NOW - 4.7 * H).toISOString(),
    outageLinked: false, reopened: false,
    description: 'Invoice amount mismatch — customer claims a promotional offer was not applied.',
    customerAddress: 'Bandra West', plan: 'FTTB 50Mbps', billingStatus: 'Overdue', connectionStatus: 'Connected',
    activityLog: [
      { time: new Date(NOW - 5 * H).toISOString(), actor: 'System', action: 'Ticket created' },
      { time: new Date(NOW - 4.8 * H).toISOString(), actor: 'System', action: 'Status changed to Assigned' },
      { time: new Date(NOW - 4.75 * H).toISOString(), actor: 'System', action: 'Assigned to Neha M. (Team A)' },
      { time: new Date(NOW - 4 * H).toISOString(), actor: 'Neha M.', action: 'Comment added — "Called to clarify the promotional offer details; customer to share screenshot."' },
      { time: new Date(NOW - 2.5 * H).toISOString(), actor: 'Neha M.', action: 'Comment added — "Customer confirmed screenshot shared, verifying with billing team."' },
      { time: new Date(NOW - 1 * H).toISOString(), actor: 'Neha M.', action: 'Comment added — "Informed customer that the promotional discount will be adjusted in the next invoice cycle."' },
      { time: new Date(NOW - 0.5 * H).toISOString(), actor: 'System', action: 'Customer notified via WhatsApp' },
    ],
    communicationLog: [
      { time: new Date(NOW - 4 * H).toISOString(), actor: 'Neha M.', channel: 'Call', text: 'Call duration: 5m 02s — Called to clarify the promotional offer details; customer to share screenshot.' },
      { time: new Date(NOW - 2.5 * H).toISOString(), actor: 'Neha M.', channel: 'Call', text: 'Call duration: 2m 40s — Follow-up call; customer confirmed screenshot shared, verifying with billing team.' },
      { time: new Date(NOW - 1 * H).toISOString(), actor: 'Neha M.', channel: 'Call', text: 'Call duration: 3m 15s — Informed customer that the promotional discount will be adjusted in the next invoice cycle.' },
    ],
  },
  {
    id: 'TKT-2026-000103',
    subject: 'OLT Port Flapping — SLA at Risk',
    customerName: 'Deepak Patel', phone: '9988776655', accountNumber: 'ACC-100612',
    networkStatus: 'Offline', opticalPower: -30.6, lastOutageAt: null,
    planExpireDate: new Date(NOW + 90 * 24 * H).toISOString(), nasPortId: 'OLT-ANW-02/PON-3/Port-12',
    officeTeam: 'Team A', branch: 'Andheri Branch', customerType: 'Residential',
    category: 'Network', subcategory: 'OLT Port Down',
    priority: 'P1', status: 'In Progress',
    assignedAgent: 'Ravi T.', assignedTechnician: 'Suresh Iyer',
    area: 'Andheri East',
    createdAt: new Date(NOW - 9 * H).toISOString(), updatedAt: new Date(NOW - 1 * H).toISOString(),
    firstResponseAt: new Date(NOW - 8.8 * H).toISOString(),
    outageLinked: true, outageId: 'OUT-2026-000004', reopened: false,
    description: 'OLT-ANW-02 port 12 flapping intermittently. Field technician dispatched — SLA at risk.',
    customerAddress: 'Andheri East', plan: 'FTTH 200Mbps', billingStatus: 'Paid up to date', connectionStatus: 'Connected',
    activityLog: [
      { time: new Date(NOW - 9 * H).toISOString(), actor: 'System', action: 'Ticket created' },
      { time: new Date(NOW - 8.9 * H).toISOString(), actor: 'System', action: 'Status changed to Assigned' },
      { time: new Date(NOW - 8.85 * H).toISOString(), actor: 'System', action: 'Assigned to Ravi T. (Team A)' },
      { time: new Date(NOW - 8 * H).toISOString(), actor: 'Ravi T.', action: 'Comment added — "Customer escalated again; confirmed technician dispatched to OLT-ANW-02."' },
      { time: new Date(NOW - 7 * H).toISOString(), actor: 'Ravi T.', action: 'Technician visit scheduled with Suresh Iyer for ' + new Date(NOW - 1 * H).toISOString().slice(0, 10) + ' 11:30' },
      { time: new Date(NOW - 6 * H).toISOString(), actor: 'System', action: 'Status changed to In Progress' },
      { time: new Date(NOW - 1 * H).toISOString(), actor: 'Suresh Iyer', action: 'Hardware added: SFP Module (OLT-grade)' },
    ],
    technicianVisit: {
      technician: 'Suresh Iyer',
      visitDate: new Date(NOW - 1 * H).toISOString().slice(0, 10),
      visitTime: '11:30',
      visitStatus: 'Work Started',
      notes: 'On-site at OLT-ANW-02. Confirmed intermittent port flapping on port 12.',
      diagnosis: 'Suspected damaged SFP module on OLT port 12 causing signal flap.',
      photos: ['olt_port12_before.jpg'],
      materialsUsed: [],
      completionDetails: '',
    },
    communicationLog: [
      { time: new Date(NOW - 8 * H).toISOString(), actor: 'Ravi T.', channel: 'Call', text: 'Call duration: 6m 20s — Customer escalated again; confirmed technician dispatched to OLT-ANW-02.' },
      { time: new Date(NOW - 5 * H).toISOString(), actor: 'Ravi T.', channel: 'Call', text: 'Call duration: 2m 10s — Customer called for a status update; informed technician is on-site working on port 12.' },
      { time: new Date(NOW - 1 * H).toISOString(), actor: 'Ravi T.', channel: 'Call', text: 'Call duration: 3m 05s — Follow-up call; confirmed signal stabilizing, asked customer to monitor for further drops.' },
    ],
  },
  {
    id: 'TKT-2026-000104',
    subject: 'Router Status Check Pending',
    customerName: 'Sunita Rao', phone: '9123456789', accountNumber: 'ACC-100789',
    networkStatus: 'Online', opticalPower: -19.5, lastOutageAt: new Date(NOW - 400 * H).toISOString(),
    planExpireDate: null, nasPortId: 'OLT-ANW-01/PON-2/Port-08',
    officeTeam: 'Team A', branch: 'Andheri Branch', customerType: 'Residential',
    category: 'Hardware', subcategory: 'Router Issue',
    priority: 'P3', status: 'Waiting for Customer',
    assignedAgent: 'Sita K.', assignedTechnician: null,
    area: 'Andheri West',
    createdAt: new Date(NOW - 30 * H).toISOString(), updatedAt: new Date(NOW - 8 * H).toISOString(),
    firstResponseAt: new Date(NOW - 29.5 * H).toISOString(),
    outageLinked: false, reopened: false,
    description: 'Asked customer to power-cycle the router and share a screenshot of the status LEDs.',
    customerAddress: 'Andheri West', plan: 'FTTH 100Mbps', billingStatus: 'Paid up to date', connectionStatus: 'Connected',
    communicationLog: [
      { time: new Date(NOW - 28 * H).toISOString(), actor: 'Sita K.', channel: 'Call', text: 'Call duration: 2m 58s — Asked customer to power-cycle the router and share the LED status screenshot.' },
      { time: new Date(NOW - 8 * H).toISOString(), actor: 'Sita K.', channel: 'Call', text: 'Call duration: 1m 45s — Follow-up call; customer hasn\'t sent the screenshot yet, requested again.' },
    ],
  },
  {
    id: 'TKT-2026-000105',
    subject: 'Fiber Patch Cord Replacement',
    customerName: 'Arjun Nair', phone: '9876543210', accountNumber: 'ACC-100893',
    networkStatus: 'Online', opticalPower: -21.3, lastOutageAt: new Date(NOW - 500 * H).toISOString(),
    planExpireDate: new Date(NOW + 200 * 24 * H).toISOString(), nasPortId: 'OLT-NP-01/PON-4/Port-02',
    officeTeam: 'Team B', branch: 'Colaba Branch', customerType: 'Corporate',
    category: 'Hardware', subcategory: 'Cabling Issue',
    priority: 'P2', status: 'Waiting for Technician',
    assignedAgent: 'Kiran B.', assignedTechnician: 'Prakash Yadav',
    area: 'Nariman Point',
    createdAt: new Date(NOW - 14 * H).toISOString(), updatedAt: new Date(NOW - 2 * H).toISOString(),
    firstResponseAt: new Date(NOW - 13 * H).toISOString(),
    outageLinked: false, reopened: false,
    description: 'Fiber patch cord needs replacement at the customer premises. Technician visit scheduled.',
    customerAddress: 'Nariman Point', plan: 'P2P 1Gbps', billingStatus: 'Paid up to date', connectionStatus: 'Connected',
    technicianVisit: {
      technician: 'Prakash Yadav',
      visitDate: new Date(NOW + 24 * H).toISOString().slice(0, 10),
      visitTime: '10:00',
      visitStatus: 'Visit Scheduled',
      notes: 'Customer confirmed availability for tomorrow morning slot.',
      diagnosis: '',
      photos: [],
      materialsUsed: ['Patch cord (LC-LC, 5m)'],
      completionDetails: '',
    },
    communicationLog: [
      { time: new Date(NOW - 11 * H).toISOString(), actor: 'Kiran B.', channel: 'Call', text: 'Call duration: 4m 30s — Confirmed fiber patch cord replacement needed; technician visit scheduled.' },
      { time: new Date(NOW - 4 * H).toISOString(), actor: 'Kiran B.', channel: 'Call', text: 'Call duration: 2m 15s — Called to confirm technician visit slot for tomorrow morning between 10-12 PM.' },
    ],
  },
  {
    id: 'TKT-2026-000106',
    subject: 'Area-wide Outage After Storm',
    customerName: 'Kavita Mehta', phone: '9001234567', accountNumber: 'ACC-100944',
    networkStatus: 'Offline', opticalPower: -31.4, lastOutageAt: null,
    planExpireDate: new Date(NOW + 30 * 24 * H).toISOString(), nasPortId: 'OLT-ANW-02/PON-3/Port-12',
    officeTeam: 'Team A', branch: 'Mahim Branch', customerType: 'Residential',
    category: 'Network', subcategory: 'Outage',
    priority: 'P1', status: 'Waiting for NOC',
    assignedAgent: 'Arjun P.', assignedTechnician: null,
    area: 'Mahim',
    createdAt: new Date(NOW - 3 * H).toISOString(), updatedAt: new Date(NOW - 0.3 * H).toISOString(),
    firstResponseAt: new Date(NOW - 2.75 * H).toISOString(),
    outageLinked: true, outageId: 'OUT-2026-000005', reopened: false,
    description: 'Area-wide outage suspected after last night\'s storm — escalated to NOC for backbone check.',
    customerAddress: 'Mahim', plan: 'Wireless 25Mbps', billingStatus: 'Paid up to date', connectionStatus: 'Connected',
    communicationLog: [
      { time: new Date(NOW - 2 * H).toISOString(), actor: 'Arjun P.', channel: 'Call', text: 'Call duration: 3m 15s — Customer reported area-wide outage after last night\'s storm; escalated to NOC.' },
      { time: new Date(NOW - 1 * H).toISOString(), actor: 'Arjun P.', channel: 'Call', text: 'Call duration: 1m 30s — Follow-up call; informed customer NOC is investigating a backbone fault, ETA pending.' },
    ],
  },
  {
    id: 'TKT-2026-000107',
    subject: 'UPI Payment Not Reflected',
    customerName: 'Sanjay Bhat', phone: '9912345678', accountNumber: 'ACC-101022',
    networkStatus: 'Online', opticalPower: -16.8, lastOutageAt: new Date(NOW - 600 * H).toISOString(),
    planExpireDate: new Date(NOW + 5 * 24 * H).toISOString(), nasPortId: 'OLT-BE-01/PON-1/Port-09',
    officeTeam: 'Team A', branch: 'Bandra Branch', customerType: 'Residential',
    category: 'Billing', subcategory: 'Payment Not Reflected',
    priority: 'P4', status: 'Waiting for Billing',
    assignedAgent: 'Neha M.', assignedTechnician: null,
    area: 'Bandra East',
    createdAt: new Date(NOW - 40 * H).toISOString(), updatedAt: new Date(NOW - 20 * H).toISOString(),
    firstResponseAt: new Date(NOW - 38 * H).toISOString(),
    outageLinked: false, reopened: false,
    description: 'Customer paid via UPI but payment has not reflected on the account. Forwarded to billing team.',
    customerAddress: 'Bandra East', plan: 'FTTH 100Mbps', billingStatus: 'Overdue', connectionStatus: 'Connected',
    communicationLog: [
      { time: new Date(NOW - 38 * H).toISOString(), actor: 'Neha M.', channel: 'Call', text: 'Call duration: 3m 40s — Customer followed up on payment status; informed billing team is verifying the UPI transaction.' },
      { time: new Date(NOW - 20 * H).toISOString(), actor: 'Neha M.', channel: 'Call', text: 'Call duration: 2m 20s — Follow-up call; confirmed payment reference forwarded, awaiting bank reconciliation.' },
    ],
  },
  {
    id: 'TKT-2026-000108',
    subject: 'OTT Buffering Resolved via DNS Fix',
    customerName: 'Rajan Mehta', phone: '9876543210', accountNumber: 'ACC-100112',
    networkStatus: 'Online', opticalPower: -18.9, lastOutageAt: new Date(NOW - 800 * H).toISOString(),
    planExpireDate: new Date(NOW + 60 * 24 * H).toISOString(), nasPortId: 'OLT-ANW-01/PON-2/Port-11',
    officeTeam: 'Team A', branch: 'Andheri Branch', customerType: 'Residential',
    category: 'Performance', subcategory: 'OTT Buffering',
    priority: 'P3', status: 'Resolved',
    assignedAgent: 'Neha M.', assignedTechnician: null,
    area: 'Andheri West',
    createdAt: new Date(NOW - 72 * H).toISOString(), updatedAt: new Date(NOW - 12 * H).toISOString(),
    firstResponseAt: new Date(NOW - 71 * H).toISOString(),
    outageLinked: false, reopened: false,
    description: 'Buffering on OTT platforms resolved after switching customer DNS to public resolvers.',
    customerAddress: 'Andheri West', plan: 'FTTH 100Mbps', billingStatus: 'Paid up to date', connectionStatus: 'Connected',
    csatScore: 5,
    resolution: {
      rootCause: 'DNS resolution latency to OTT CDN edge nodes.',
      resolutionDetails: 'Switched customer DNS to public resolvers (1.1.1.1 / 8.8.8.8) and confirmed buffering stopped on retest.',
      resolutionType: 'Fixed Remotely',
      customerUpdate: 'Your OTT buffering issue has been resolved by updating your router DNS settings.',
      resolvedAt: new Date(NOW - 12 * H).toISOString(),
      resolvedBy: 'Neha M.',
    },
    communicationLog: [
      { time: new Date(NOW - 70 * H).toISOString(), actor: 'Neha M.', channel: 'Call', text: 'Call duration: 4m 05s — Suggested switching DNS to public resolvers to fix OTT buffering.' },
      { time: new Date(NOW - 12 * H).toISOString(), actor: 'Neha M.', channel: 'Call', text: 'Call duration: 1m 50s — Follow-up call; customer confirmed buffering resolved after the DNS change.' },
    ],
  },
  {
    id: 'TKT-2026-000109',
    subject: 'Relocation Completed',
    customerName: 'Meena Krishnan', phone: '9812334455', accountNumber: 'ACC-100367',
    networkStatus: 'Online', opticalPower: -15.4, lastOutageAt: new Date(NOW - 1000 * H).toISOString(),
    planExpireDate: new Date(NOW + 150 * 24 * H).toISOString(), nasPortId: 'OLT-CHB-01/PON-1/Port-04',
    officeTeam: 'Team C', branch: 'Chembur Branch', customerType: 'Corporate',
    category: 'Installation', subcategory: 'Relocation',
    priority: 'P4', status: 'Closed',
    assignedAgent: 'Kiran B.', assignedTechnician: 'Manoj Verma',
    area: 'Chembur',
    createdAt: new Date(NOW - 96 * H).toISOString(), updatedAt: new Date(NOW - 36 * H).toISOString(),
    firstResponseAt: new Date(NOW - 95 * H).toISOString(),
    outageLinked: false, reopened: false,
    description: 'Relocation to new address completed and closed after customer confirmation.',
    customerAddress: 'Chembur', plan: 'FTTB 100Mbps', billingStatus: 'Paid up to date', connectionStatus: 'Connected',
    csatScore: 4,
    technicianVisit: {
      technician: 'Manoj Verma',
      visitDate: new Date(NOW - 40 * H).toISOString().slice(0, 10),
      visitTime: '14:00',
      visitStatus: 'Work Completed',
      notes: 'New fiber pulled to relocated address and ONU reinstalled.',
      diagnosis: 'N/A — planned relocation, not a fault.',
      photos: ['new_address_install.jpg', 'onu_signal_check.jpg'],
      materialsUsed: ['Fiber cable (40m)', 'ONU unit', 'Patch cord'],
      completionDetails: 'Connection verified active at new address. Customer confirmed speeds as expected.',
    },
    resolution: {
      rootCause: 'Customer relocated to a new address.',
      resolutionDetails: 'New fiber pull and installation completed at the Chembur address; service verified active.',
      resolutionType: 'Technician Visit',
      customerUpdate: 'Your relocation request has been completed and the new connection is active.',
      resolvedAt: new Date(NOW - 38 * H).toISOString(),
      resolvedBy: 'Kiran B.',
    },
    communicationLog: [
      { time: new Date(NOW - 72 * H).toISOString(), actor: 'Kiran B.', channel: 'Call', text: 'Call duration: 5m 50s — Confirmed relocation address and scheduled fiber pull with technician.' },
      { time: new Date(NOW - 45 * H).toISOString(), actor: 'Kiran B.', channel: 'Call', text: 'Call duration: 2m 30s — Called to confirm technician visit timing for the new address.' },
      { time: new Date(NOW - 38 * H).toISOString(), actor: 'Kiran B.', channel: 'Call', text: 'Call duration: 2m 05s — Follow-up call; customer confirmed new connection active and speeds as expected.' },
    ],
  },
  {
    id: 'TKT-2026-000110',
    subject: 'Intermittent Drops Resumed',
    customerName: 'Priya Iyer', phone: '9845098450', accountNumber: 'ACC-101155',
    networkStatus: 'Offline', opticalPower: -28.7, lastOutageAt: new Date(NOW - 48 * H).toISOString(),
    planExpireDate: new Date(NOW + 20 * 24 * H).toISOString(), nasPortId: 'OLT-COL-01/PON-1/Port-06',
    officeTeam: 'Team B', branch: 'Colaba Branch', customerType: 'Residential',
    category: 'Connectivity', subcategory: 'Intermittent Connection',
    priority: 'P2', status: 'Reopened',
    assignedAgent: 'Ravi T.', assignedTechnician: 'Vikram Singh',
    area: 'Colaba',
    createdAt: new Date(NOW - 60 * H).toISOString(), updatedAt: new Date(NOW - 1.5 * H).toISOString(),
    firstResponseAt: new Date(NOW - 59.25 * H).toISOString(),
    outageLinked: false, reopened: true,
    description: 'Customer reopened the ticket — intermittent drops resumed two days after the ticket was closed.',
    customerAddress: 'Colaba', plan: 'FTTH 200Mbps', billingStatus: 'Paid up to date', connectionStatus: 'Connected',
    reopenReason: 'Intermittent drops resumed two days after the ticket was closed.',
    resolution: {
      rootCause: 'Loose fiber connector at the ONU.',
      resolutionDetails: 'Reseated the fiber connector at the customer ONU; signal stabilized on the day of the visit.',
      resolutionType: 'Technician Visit',
      customerUpdate: 'Your connection issue was resolved by reseating the fiber connection at your ONU.',
      resolvedAt: new Date(NOW - 50 * H).toISOString(),
      resolvedBy: 'Ravi T.',
    },
    communicationLog: [
      { time: new Date(NOW - 55 * H).toISOString(), actor: 'Ravi T.', channel: 'Call', text: 'Call duration: 3m 30s — Technician visit arranged to reseat the fiber connector at the ONU.' },
      { time: new Date(NOW - 50 * H).toISOString(), actor: 'Ravi T.', channel: 'Call', text: 'Call duration: 1m 40s — Follow-up call; customer confirmed connection stable after the technician visit.' },
      { time: new Date(NOW - 1.6 * H).toISOString(), actor: 'Ravi T.', channel: 'Call', text: 'Call duration: 2m 50s — Customer called again reporting drops resumed; ticket reopened and technician re-dispatched.' },
    ],
  },
  // Auto-created disconnection ticket for RES-2026-0030 (Ramesh Iyengar,
  // customersData.js's 'Pending Disconnection' seed customer) — matches the
  // shape CustomerDetail.jsx's Terminate action itself builds (see its
  // handleStatusConfirm 'terminate' branch): category 'Disconnection',
  // subcategory CATEGORY_SUBCATEGORIES.Disconnection[0], priority 'P3',
  // status 'New', billingStatus/connectionStatus left as '—' placeholders,
  // and customerId set (unlike the earlier seed tickets above, which predate
  // that field) so it's picked up by both the Ticket List and this
  // customer's own Tickets tab (CustomerDetail.jsx filters on t.customerId).
  {
    id: 'TKT-2026-000111',
    subject: 'Disconnection Request',
    customerName: 'Ramesh Iyengar', phone: '9445012378', accountNumber: 'RES-2026-0030',
    networkStatus: 'Online', opticalPower: null, lastOutageAt: null,
    planExpireDate: new Date('2026-05-15').toISOString(), nasPortId: null,
    officeTeam: 'Team A', branch: 'Andheri Branch', customerType: 'Residential',
    customerId: 'RES-2026-0030',
    category: 'Disconnection', subcategory: 'Disconnection Request',
    priority: 'P3', status: 'New',
    assignedAgent: null, assignedTechnician: null,
    area: 'Andheri East',
    createdAt: new Date(NOW - 48 * H).toISOString(), updatedAt: new Date(NOW - 48 * H).toISOString(),
    outageLinked: false, outageId: null, reopened: false, duplicateOf: null,
    description: "Disconnection requested for Ramesh Iyengar (RES-2026-0030). Reason: Relocation. Account moved to 'Pending Disconnection' pending hardware recovery and billing settlement.",
    customerAddress: 'Andheri East', plan: 'FTTH 100Mbps', billingStatus: '—', connectionStatus: '—',
    contactMethod: 'Portal',
    activityLog: [
      { time: new Date(NOW - 48 * H).toISOString(), actor: 'Admin User', action: 'Ticket created' },
      { time: new Date(NOW - 48 * H).toISOString(), actor: 'System', action: 'Auto-created from Terminate action on customer RES-2026-0030' },
    ],
    communicationLog: [
      { time: new Date(NOW - 48 * H).toISOString(), actor: 'System', channel: 'Portal', text: 'Disconnection request ticket auto-created.' },
    ],
  },

  // ── Engineer incentive demo tickets (Batch 2D) ─────────────────────────
  // Manoj Verma — 2 eligible Nov 2026, 1 reopened Nov 2026, 1 eligible Dec 2026
  {
    id: 'TKT-2026-000112', subject: 'Fiber Cut – No Service',
    customerName: 'Arun Nambiar', phone: '9100100001', accountNumber: 'ACC-200001',
    officeTeam: 'Team A', branch: 'Andheri Branch', customerType: 'Residential',
    category: 'Connectivity', subcategory: 'Fiber Cut', priority: 'P2', status: 'Closed',
    assignedAgent: 'Ravi T.', assignedTechnician: 'Manoj Verma', area: 'Andheri West',
    createdAt: '2026-11-01T08:00:00.000Z', updatedAt: '2026-11-04T16:00:00.000Z',
    outageLinked: false, reopened: false,
    description: 'Fiber cut near junction box.', customerAddress: 'Andheri West',
    plan: 'FTTH 100Mbps', billingStatus: 'Paid up to date', connectionStatus: 'Connected',
    resolution: { rootCause: 'Fiber cut at junction box.', resolutionDetails: 'Spliced and restored fiber.', resolutionType: 'Technician Visit', customerUpdate: 'Your connection has been restored.', resolvedAt: '2026-11-04T16:00:00.000Z', resolvedBy: 'Manoj Verma' },
  },
  {
    id: 'TKT-2026-000113', subject: 'ONU Hardware Fault',
    customerName: 'Bhavna Kulkarni', phone: '9100100002', accountNumber: 'ACC-200002',
    officeTeam: 'Team A', branch: 'Andheri Branch', customerType: 'Residential',
    category: 'Hardware', subcategory: 'ONU/CPE Fault', priority: 'P2', status: 'Closed',
    assignedAgent: 'Ravi T.', assignedTechnician: 'Manoj Verma', area: 'Andheri East',
    createdAt: '2026-11-12T09:00:00.000Z', updatedAt: '2026-11-15T13:00:00.000Z',
    outageLinked: false, reopened: false,
    description: 'ONU device faulty, needs replacement.', customerAddress: 'Andheri East',
    plan: 'FTTH 100Mbps', billingStatus: 'Paid up to date', connectionStatus: 'Connected',
    resolution: { rootCause: 'ONU hardware failure.', resolutionDetails: 'Replaced faulty ONU with new unit.', resolutionType: 'Technician Visit', customerUpdate: 'Your ONU has been replaced.', resolvedAt: '2026-11-15T13:00:00.000Z', resolvedBy: 'Manoj Verma' },
  },
  {
    id: 'TKT-2026-000114', subject: 'Intermittent Drops – Reopened',
    customerName: 'Chetan Sharma', phone: '9100100003', accountNumber: 'ACC-200003',
    officeTeam: 'Team A', branch: 'Andheri Branch', customerType: 'Residential',
    category: 'Connectivity', subcategory: 'Intermittent Connection', priority: 'P2', status: 'Reopened',
    assignedAgent: 'Ravi T.', assignedTechnician: 'Manoj Verma', area: 'Andheri West',
    createdAt: '2026-11-20T10:00:00.000Z', updatedAt: '2026-11-28T10:00:00.000Z',
    outageLinked: false, reopened: true,
    description: 'Customer reopened — drops resumed.', customerAddress: 'Andheri West',
    plan: 'FTTH 100Mbps', billingStatus: 'Paid up to date', connectionStatus: 'Connected',
    resolution: { rootCause: 'Loose fiber connector.', resolutionDetails: 'Reseated connector at ONU.', resolutionType: 'Technician Visit', customerUpdate: 'Intermittent issue resolved.', resolvedAt: '2026-11-24T14:00:00.000Z', resolvedBy: 'Manoj Verma' },
  },
  // Prakash Yadav — 1 eligible + 1 follow-up ineligible Nov 2026, 1 eligible Dec 2026
  {
    id: 'TKT-2026-000115', subject: 'Cabling Issue at Premises',
    customerName: 'Deepika Rao', phone: '9100100004', accountNumber: 'ACC-200004',
    officeTeam: 'Team B', branch: 'Colaba Branch', customerType: 'Residential',
    category: 'Hardware', subcategory: 'Cabling Issue', priority: 'P3', status: 'Closed',
    assignedAgent: 'Kiran B.', assignedTechnician: 'Prakash Yadav', area: 'Colaba',
    createdAt: '2026-11-05T08:00:00.000Z', updatedAt: '2026-11-07T15:00:00.000Z',
    outageLinked: false, reopened: false,
    description: 'Faulty patch cable at customer premises.', customerAddress: 'Colaba',
    plan: 'FTTH 100Mbps', billingStatus: 'Paid up to date', connectionStatus: 'Connected',
    resolution: { rootCause: 'Faulty patch cable.', resolutionDetails: 'Replaced damaged patch cable.', resolutionType: 'Technician Visit', customerUpdate: 'Your connectivity issue has been fixed.', resolvedAt: '2026-11-07T15:00:00.000Z', resolvedBy: 'Prakash Yadav' },
  },
  {
    // TKT-116 resolved Nov 10; TKT-117 (same customerId) created Nov 14 → TKT-116 not eligible
    id: 'TKT-2026-000116', subject: 'Router Config After Power Surge',
    customerName: 'Esha Menon', phone: '9100100005', accountNumber: 'ACC-200005',
    officeTeam: 'Team B', branch: 'Colaba Branch', customerType: 'Residential',
    category: 'Hardware', subcategory: 'Router Issue', priority: 'P3', status: 'Closed',
    assignedAgent: 'Kiran B.', assignedTechnician: 'Prakash Yadav', area: 'Nariman Point',
    customerId: 'RES-ENG-001',
    createdAt: '2026-11-08T09:00:00.000Z', updatedAt: '2026-11-10T14:00:00.000Z',
    outageLinked: false, reopened: false,
    description: 'Router not connecting after power outage.', customerAddress: 'Nariman Point',
    plan: 'FTTH 100Mbps', billingStatus: 'Paid up to date', connectionStatus: 'Connected',
    resolution: { rootCause: 'Router factory-reset after power surge.', resolutionDetails: 'Reconfigured router settings.', resolutionType: 'Technician Visit', customerUpdate: 'Your router has been reconfigured.', resolvedAt: '2026-11-10T14:00:00.000Z', resolvedBy: 'Prakash Yadav' },
  },
  {
    id: 'TKT-2026-000117', subject: 'Router Drops Again',
    customerName: 'Esha Menon', phone: '9100100005', accountNumber: 'ACC-200005',
    officeTeam: 'Team B', branch: 'Colaba Branch', customerType: 'Residential',
    category: 'Hardware', subcategory: 'Router Issue', priority: 'P3', status: 'In Progress',
    assignedAgent: 'Kiran B.', assignedTechnician: 'Prakash Yadav', area: 'Nariman Point',
    customerId: 'RES-ENG-001',
    createdAt: '2026-11-14T08:00:00.000Z', updatedAt: '2026-11-14T10:00:00.000Z',
    outageLinked: false, reopened: false,
    description: 'Router dropping connection again 4 days after fix.', customerAddress: 'Nariman Point',
    plan: 'FTTH 100Mbps', billingStatus: 'Paid up to date', connectionStatus: 'Connected',
  },
  // Suresh Iyer — 2 eligible Nov 2026, 1 eligible Dec 2026
  {
    id: 'TKT-2026-000118', subject: 'OLT Port Down',
    customerName: 'Farooq Ahmed', phone: '9100100006', accountNumber: 'ACC-200006',
    officeTeam: 'Team A', branch: 'Andheri Branch', customerType: 'Residential',
    category: 'Network', subcategory: 'OLT Port Down', priority: 'P1', status: 'Closed',
    assignedAgent: 'Ravi T.', assignedTechnician: 'Suresh Iyer', area: 'Andheri East',
    createdAt: '2026-11-03T07:00:00.000Z', updatedAt: '2026-11-06T12:00:00.000Z',
    outageLinked: false, reopened: false,
    description: 'OLT port down causing service outage.', customerAddress: 'Andheri East',
    plan: 'FTTH 200Mbps', billingStatus: 'Paid up to date', connectionStatus: 'Connected',
    resolution: { rootCause: 'OLT port fault.', resolutionDetails: 'Replaced SFP module on OLT port.', resolutionType: 'Technician Visit', customerUpdate: 'OLT port fault resolved.', resolvedAt: '2026-11-06T12:00:00.000Z', resolvedBy: 'Suresh Iyer' },
  },
  {
    id: 'TKT-2026-000119', subject: 'Fiber Splice Required',
    customerName: 'Gita Krishnan', phone: '9100100007', accountNumber: 'ACC-200007',
    officeTeam: 'Team A', branch: 'Andheri Branch', customerType: 'Corporate',
    category: 'Connectivity', subcategory: 'Fiber Cut', priority: 'P1', status: 'Closed',
    assignedAgent: 'Ravi T.', assignedTechnician: 'Suresh Iyer', area: 'MIDC Andheri',
    createdAt: '2026-11-18T08:00:00.000Z', updatedAt: '2026-11-20T16:00:00.000Z',
    outageLinked: false, reopened: false,
    description: 'Fiber cable damaged at splitter cabinet.', customerAddress: 'MIDC Andheri',
    plan: 'P2P 1Gbps', billingStatus: 'Paid up to date', connectionStatus: 'Connected',
    resolution: { rootCause: 'Fiber cable damaged at splitter.', resolutionDetails: 'Performed fiber splice at splitter cabinet.', resolutionType: 'Technician Visit', customerUpdate: 'Fiber splice completed and service restored.', resolvedAt: '2026-11-20T16:00:00.000Z', resolvedBy: 'Suresh Iyer' },
  },
  // Vikram Singh — 1 eligible Nov 2026, 1 eligible Dec 2026
  {
    id: 'TKT-2026-000120', subject: 'Slow Speed – Splitter Fault',
    customerName: 'Hari Pillai', phone: '9100100008', accountNumber: 'ACC-200008',
    officeTeam: 'Team B', branch: 'Colaba Branch', customerType: 'Residential',
    category: 'Performance', subcategory: 'Slow Speed', priority: 'P3', status: 'Closed',
    assignedAgent: 'Kiran B.', assignedTechnician: 'Vikram Singh', area: 'Colaba',
    createdAt: '2026-11-10T09:00:00.000Z', updatedAt: '2026-11-12T13:00:00.000Z',
    outageLinked: false, reopened: false,
    description: 'Customer experiencing very slow speeds.', customerAddress: 'Colaba',
    plan: 'FTTH 100Mbps', billingStatus: 'Paid up to date', connectionStatus: 'Connected',
    resolution: { rootCause: 'Faulty splitter causing signal degradation.', resolutionDetails: 'Replaced faulty splitter; speeds restored.', resolutionType: 'Technician Visit', customerUpdate: 'Speed issue resolved.', resolvedAt: '2026-11-12T13:00:00.000Z', resolvedBy: 'Vikram Singh' },
  },
  // Dec 2026 — one per technician
  {
    id: 'TKT-2026-000121', subject: 'ONU Signal Loss',
    customerName: 'Irfan Khan', phone: '9100100009', accountNumber: 'ACC-200009',
    officeTeam: 'Team A', branch: 'Andheri Branch', customerType: 'Residential',
    category: 'Hardware', subcategory: 'ONU/CPE Fault', priority: 'P2', status: 'Closed',
    assignedAgent: 'Ravi T.', assignedTechnician: 'Manoj Verma', area: 'Andheri West',
    createdAt: '2026-12-01T08:00:00.000Z', updatedAt: '2026-12-02T10:00:00.000Z',
    outageLinked: false, reopened: false,
    description: 'ONU showing no signal light.', customerAddress: 'Andheri West',
    plan: 'FTTH 100Mbps', billingStatus: 'Paid up to date', connectionStatus: 'Connected',
    resolution: { rootCause: 'ONU SFP module failed.', resolutionDetails: 'Replaced SFP module in ONU.', resolutionType: 'Technician Visit', customerUpdate: 'ONU signal restored.', resolvedAt: '2026-12-02T10:00:00.000Z', resolvedBy: 'Manoj Verma' },
  },
  {
    id: 'TKT-2026-000122', subject: 'Patch Cord Replacement',
    customerName: 'Jaya Nair', phone: '9100100010', accountNumber: 'ACC-200010',
    officeTeam: 'Team B', branch: 'Colaba Branch', customerType: 'Residential',
    category: 'Hardware', subcategory: 'Cabling Issue', priority: 'P3', status: 'Closed',
    assignedAgent: 'Kiran B.', assignedTechnician: 'Prakash Yadav', area: 'Nariman Point',
    createdAt: '2026-12-01T09:00:00.000Z', updatedAt: '2026-12-02T11:00:00.000Z',
    outageLinked: false, reopened: false,
    description: 'Patch cord damaged at customer office.', customerAddress: 'Nariman Point',
    plan: 'P2P 1Gbps', billingStatus: 'Paid up to date', connectionStatus: 'Connected',
    resolution: { rootCause: 'Damaged patch cord.', resolutionDetails: 'Replaced patch cord (LC-LC).', resolutionType: 'Technician Visit', customerUpdate: 'Patch cord replaced and service restored.', resolvedAt: '2026-12-02T11:00:00.000Z', resolvedBy: 'Prakash Yadav' },
  },
  {
    id: 'TKT-2026-000123', subject: 'Backbone Transceiver Fault',
    customerName: 'Kavitha Reddy', phone: '9100100011', accountNumber: 'ACC-200011',
    officeTeam: 'Team A', branch: 'Andheri Branch', customerType: 'Corporate',
    category: 'Network', subcategory: 'Backbone Issue', priority: 'P1', status: 'Closed',
    assignedAgent: 'Ravi T.', assignedTechnician: 'Suresh Iyer', area: 'BKC',
    createdAt: '2026-12-01T07:00:00.000Z', updatedAt: '2026-12-02T09:00:00.000Z',
    outageLinked: false, reopened: false,
    description: 'Backbone link showing high latency.', customerAddress: 'BKC',
    plan: 'ILL 500Mbps', billingStatus: 'Paid up to date', connectionStatus: 'Connected',
    resolution: { rootCause: 'Faulty transceiver on backbone ring.', resolutionDetails: 'Replaced transceiver; link restored.', resolutionType: 'Technician Visit', customerUpdate: 'Backbone link fault resolved.', resolvedAt: '2026-12-02T09:00:00.000Z', resolvedBy: 'Suresh Iyer' },
  },
  {
    id: 'TKT-2026-000124', subject: 'Router Firmware Update',
    customerName: 'Laxman Pillai', phone: '9100100012', accountNumber: 'ACC-200012',
    officeTeam: 'Team B', branch: 'Colaba Branch', customerType: 'Residential',
    category: 'Hardware', subcategory: 'Router Issue', priority: 'P4', status: 'Closed',
    assignedAgent: 'Kiran B.', assignedTechnician: 'Vikram Singh', area: 'Colaba',
    createdAt: '2026-12-01T10:00:00.000Z', updatedAt: '2026-12-02T12:00:00.000Z',
    outageLinked: false, reopened: false,
    description: 'Router needs firmware update.', customerAddress: 'Colaba',
    plan: 'FTTH 100Mbps', billingStatus: 'Paid up to date', connectionStatus: 'Connected',
    resolution: { rootCause: 'Outdated firmware causing instability.', resolutionDetails: 'Updated router firmware to latest version.', resolutionType: 'Technician Visit', customerUpdate: 'Router firmware updated.', resolvedAt: '2026-12-02T12:00:00.000Z', resolvedBy: 'Vikram Singh' },
  },
].concat(FTTH_SEED_TICKETS, FTTH_FIELD_TICKETS).map(t => ({
  ...t,
  slaDeadline: slaDeadlineFor(t.createdAt, t.priority, subcategoryHoursFor(t)),
  activityLog: t.activityLog ?? [{ time: t.createdAt, actor: 'System', action: 'Ticket created' }],
  communicationLog: t.communicationLog ?? [{ time: t.createdAt, actor: 'System', channel: 'Portal', text: 'Ticket created — notification sent to customer.' }],
  internalNotesLog: t.internalNotesLog ?? [],
  technicianVisit: t.technicianVisit ?? null,
  resolution: t.resolution ?? null,
  attachments: t.attachments ?? [],
  firstResponseAt: t.firstResponseAt ?? null,
  csatScore: t.csatScore ?? null,
  subject: t.subject ?? `${t.category} — ${t.subcategory}`,
  networkStatus: t.networkStatus ?? 'Online',
  opticalPower: t.opticalPower ?? null,
  lastOutageAt: t.lastOutageAt ?? null,
  planExpireDate: t.planExpireDate ?? null,
  nasPortId: t.nasPortId ?? null,
  officeTeam: t.officeTeam ?? null,
  branch: t.branch ?? null,
  customerType: t.customerType ?? 'Residential',
  assignedAgents: t.assignedAgents ?? (t.assignedAgent ? [t.assignedAgent] : []),
  assignedTeams: t.assignedTeams ?? (t.officeTeam ? [t.officeTeam] : []),
}))

// ─── Store ──────────────────────────────────────────────────────────────────

let _tickets = [...SEED]
const _listeners = []

function notify() { _listeners.forEach(fn => fn([..._tickets])) }

export function nextTicketNumber() {
  const year = new Date().getFullYear()
  const nums = _tickets
    .map(t => t.id.match(/^TKT-(\d{4})-(\d+)$/))
    .filter(Boolean)
    .map(m => Number(m[2]))
  const next = (nums.length ? Math.max(...nums) : 0) + 1
  return `TKT-${year}-${String(next).padStart(6, '0')}`
}

export function getTickets() { return [..._tickets] }

export function getTicket(id) { return _tickets.find(t => t.id === id) ?? null }

export function subscribeTickets(fn) {
  _listeners.push(fn)
  return () => {
    const i = _listeners.indexOf(fn)
    if (i !== -1) _listeners.splice(i, 1)
  }
}

export function saveTicket(ticket) {
  const exists = _tickets.find(t => t.id === ticket.id)
  _tickets = exists ? _tickets.map(t => t.id === ticket.id ? ticket : t) : [ticket, ..._tickets]
  notify()
  return ticket
}

function updateTickets(ids, patch) {
  const idSet = new Set(ids)
  _tickets = _tickets.map(t => idSet.has(t.id) ? { ...t, ...patch, updatedAt: new Date().toISOString() } : t)
  notify()
}

// Assigning an agent counts as a first response if none has been recorded yet.
export function assignAgent(ids, agent) {
  const idSet = new Set(ids)
  const now = new Date().toISOString()
  _tickets = _tickets.map(t => idSet.has(t.id)
    ? { ...t, assignedAgent: agent, firstResponseAt: t.firstResponseAt ?? now, updatedAt: now }
    : t)
  notify()
}

export function linkTicketsToOutage(ids, outageId) { updateTickets(ids, { outageId, outageLinked: true }) }

// Open (not Resolved/Closed/Cancelled/Duplicate) tickets in the given areas whose
// category suggests a network-level issue, created around/after the outage's start
// time — candidates for auto-linking to a newly confirmed outage. A 6-hour lookback
// is included since customers usually report the issue before an outage is formally
// confirmed.
export function findTicketsForOutage(areas, sinceIso) {
  const since = new Date(sinceIso).getTime() - 6 * H
  return _tickets.filter(t =>
    areas.includes(t.area) &&
    ['Network', 'Connectivity'].includes(t.category) &&
    !CLOSED_STATUSES.includes(t.status) &&
    new Date(t.createdAt).getTime() >= since
  )
}

export function assignTechnician(ids, technician) { updateTickets(ids, { assignedTechnician: technician }) }

// Multi-select "Assign Team" — sets the full list of assigned individuals/teams.
// assignedAgent/officeTeam (the older single-value fields still read elsewhere,
// e.g. the Assignment Overview card's fallback) are kept in sync to the first
// selection so existing single-value displays stay meaningful.
export function assignTeamMembers(ids, { agents = [], teams = [] }, actor = 'Admin User') {
  const idSet = new Set(ids)
  const now = new Date().toISOString()
  const hasAssignment = agents.length > 0 || teams.length > 0
  _tickets = _tickets.map(t => {
    if (!idSet.has(t.id)) return t
    return {
      ...t,
      assignedAgents: agents,
      assignedTeams: teams,
      assignedAgent: agents[0] ?? null,
      officeTeam: teams[0] ?? null,
      firstResponseAt: hasAssignment ? (t.firstResponseAt ?? now) : t.firstResponseAt,
      updatedAt: now,
      activityLog: appendActivity(t, `Assigned to ${[...agents, ...teams].join(', ') || 'nobody'}`, actor),
    }
  })
  notify()
}

export function changePriority(ids, priority) {
  const idSet = new Set(ids)
  _tickets = _tickets.map(t => {
    if (!idSet.has(t.id)) return t
    const subHours = subcategoryHoursFor(t)
    return { ...t, priority, slaDeadline: slaDeadlineFor(t.createdAt, priority, subHours), updatedAt: new Date().toISOString() }
  })
  notify()
}

function appendActivity(ticket, action, actor) {
  return [...(ticket.activityLog ?? []), { time: new Date().toISOString(), actor, action }]
}

// Plain status-dropdown transition. Resolved/Closed/Reopened are gated behind their
// dedicated actions below and can never be reached through this function.
export function updateTicketStatus(id, status, actor = 'Admin User') {
  if (GATED_STATUSES.includes(status)) return null
  const t = getTicket(id)
  if (!t) return null
  const now = new Date().toISOString()
  return saveTicket({
    ...t, status, updatedAt: now,
    firstResponseAt: t.firstResponseAt ?? (status !== 'New' ? now : null),
    activityLog: appendActivity(t, `Status changed to ${status}`, actor),
  })
}

export function addCommunication(id, { channel, text }, actor = 'Admin User') {
  const t = getTicket(id)
  if (!t) return null
  const now = new Date().toISOString()
  const entry = { time: now, actor, channel, text }
  return saveTicket({
    ...t, communicationLog: [...(t.communicationLog ?? []), entry],
    firstResponseAt: t.firstResponseAt ?? now,
    updatedAt: now,
    activityLog: appendActivity(t, `${channel} message sent to customer`, actor),
  })
}

// Documents tab — separate from `attachments` (Overview tab's Attachments/Screenshots).
export function addTicketDocument(id, { name, size }, actor = 'Admin User') {
  const t = getTicket(id)
  if (!t) return null
  const now = new Date().toISOString()
  const entry = { name, size, uploadedAt: now, uploadedBy: actor }
  return saveTicket({
    ...t, documents: [...(t.documents ?? []), entry],
    updatedAt: now,
  })
}

export function removeTicketDocument(id, docIndex) {
  const t = getTicket(id)
  if (!t) return null
  return saveTicket({
    ...t, documents: (t.documents ?? []).filter((_, i) => i !== docIndex),
    updatedAt: new Date().toISOString(),
  })
}

export function addInternalNote(id, text, actor = 'Admin User') {
  const t = getTicket(id)
  if (!t) return null
  const now = new Date().toISOString()
  const entry = { time: now, actor, text }
  return saveTicket({
    ...t, internalNotesLog: [...(t.internalNotesLog ?? []), entry],
    firstResponseAt: t.firstResponseAt ?? now,
    updatedAt: now,
  })
}

export function resolveTicket(id, { rootCause, resolutionDetails, resolutionType, customerUpdate }, actor = 'Admin User') {
  const t = getTicket(id)
  if (!t) return null
  const now = new Date().toISOString()
  const resolution = { rootCause, resolutionDetails, resolutionType, customerUpdate, resolvedAt: now, resolvedBy: actor }
  const communicationLog = customerUpdate?.trim()
    ? [...(t.communicationLog ?? []), { time: now, actor, channel: 'Portal', text: customerUpdate.trim() }]
    : (t.communicationLog ?? [])
  return saveTicket({
    ...t, status: 'Resolved', resolution, communicationLog, updatedAt: now,
    firstResponseAt: t.firstResponseAt ?? now,
    activityLog: appendActivity(t, `Ticket resolved (${resolutionType})`, actor),
  })
}

export function addTicketActivity(id, action, actor = 'Admin User') {
  const t = getTicket(id)
  if (!t) return null
  return saveTicket({ ...t, activityLog: appendActivity(t, action, actor) })
}

export function closeTicket(id, actor = 'Admin User') {
  const t = getTicket(id)
  if (!t || t.status !== 'Resolved') return null
  return saveTicket({
    ...t, status: 'Closed', updatedAt: new Date().toISOString(),
    activityLog: appendActivity(t, 'Ticket closed', actor),
  })
}

export function reopenTicket(id, reason, actor = 'Admin User') {
  const t = getTicket(id)
  if (!t || !['Resolved', 'Closed'].includes(t.status)) return null
  return saveTicket({
    ...t, status: 'Reopened', reopened: true, reopenReason: reason, updatedAt: new Date().toISOString(),
    activityLog: appendActivity(t, `Ticket reopened — reason: ${reason}`, actor),
  })
}

// Other open tickets sharing the same NAS port — used to correlate outage-style
// complaints on the Ticket Detail page's NAS Port card.
export function findTicketsOnSamePort(nasPortId, excludeId) {
  if (!nasPortId) return []
  return _tickets.filter(t =>
    t.nasPortId === nasPortId && t.id !== excludeId && !CLOSED_STATUSES.includes(t.status)
  )
}

// Open tickets whose NAS Port ID matches an outage's (free-text) Affected Equipment
// field — same equality check as findTicketsOnSamePort, loosened to a substring test
// since Affected Equipment is a human-typed description (e.g. "OLT-AW-02, Junction Box #23")
// rather than a single clean port ID.
export function findTicketsForEquipment(affectedEquipment) {
  if (!affectedEquipment?.trim()) return []
  const eq = affectedEquipment.toLowerCase()
  return _tickets.filter(t =>
    t.nasPortId && !CLOSED_STATUSES.includes(t.status) && eq.includes(t.nasPortId.toLowerCase())
  )
}

// Count of this technician's currently open (not Resolved/Closed/Cancelled/Duplicate) tickets.
export function technicianWorkload(name) {
  return _tickets.filter(t => t.assignedTechnician === name && !CLOSED_STATUSES.includes(t.status)).length
}

// Technician visits can't be scheduled once a ticket is Closed or Cancelled.
// Accepts multiple technicians (possibly across different skills) for a single visit —
// technicianVisit.technicians is the source of truth; .technician (first pick) and
// assignedTechnician are kept in sync for older single-technician display surfaces.
export function scheduleTechnicianVisit(id, { technicians, visitDate, visitTime, alternatePhone, specialInstructions }, actor = 'Admin User') {
  const t = getTicket(id)
  if (!t || ['Closed', 'Cancelled'].includes(t.status)) return null
  const validTechnicians = (technicians ?? []).filter(name => {
    const profile = TECHNICIAN_PROFILES.find(p => p.name === name)
    return profile && profile.active
  })
  if (validTechnicians.length === 0) return null

  const now = new Date().toISOString()
  const technicianVisit = {
    technicians: validTechnicians, technician: validTechnicians[0],
    visitDate, visitTime, visitStatus: 'Visit Scheduled',
    alternatePhone: alternatePhone || '',
    specialInstructions,
    notes: '', diagnosis: '', photos: [], materialsUsed: [], completionDetails: '',
  }
  const communicationLog = [
    ...(t.communicationLog ?? []),
    { time: now, actor: 'System', channel: 'Portal', text: `Visit confirmation sent to customer for ${visitDate} at ${visitTime}.` },
  ]

  return saveTicket({
    ...t, technicianVisit, communicationLog,
    assignedTechnician: validTechnicians[0],
    firstResponseAt: t.firstResponseAt ?? now,
    updatedAt: now,
    activityLog: appendActivity(t, `Technician visit scheduled with ${validTechnicians.join(', ')} for ${visitDate} ${visitTime}`, actor),
  })
}
