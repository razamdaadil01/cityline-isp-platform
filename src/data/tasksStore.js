import { logAudit } from './auditLogStore'
import { logMessage } from './messageLogStore'
import { getGeneralSettings } from './generalSettingsStore'
import { getAllCustomers } from './customersData'
import { getLeads } from './leadsStore'
import { getTickets } from './ticketsStore'

export const TASK_TYPES = ['Collection', 'Recovery', 'Follow-up', 'Site Visit', 'Installation Support', 'Other']
export const TASK_PRIORITIES = ['High', 'Medium', 'Low']
export const TASK_STATUSES = ['New', 'In Progress', 'On Hold', 'Completed', 'Cancelled']
export const OPEN_TASK_STATUSES = ['New', 'In Progress', 'On Hold']
export const CLOSED_TASK_STATUSES = ['Completed', 'Cancelled']

const H = 3600000
const D = 86400000

// Relative-to-now helper so seed dates stay fresh across sessions.
function _rel(offsetMs) {
  return new Date(Date.now() + offsetMs).toISOString()
}

// Returns an ISO string for a "due today" time, relative to now.
// offsetH: 1–4 → try to be that many hours in the future today.
// If that would go past 23:30, falls back to 10/20/30/40 min from now.
function _dueToday(offsetH) {
  const eod = new Date(); eod.setHours(23, 30, 0, 0)
  const candidate = new Date(Date.now() + offsetH * H)
  if (candidate <= eod) return candidate.toISOString()
  const fallback = new Date(Date.now() + offsetH * 10 * 60000)
  return (fallback <= eod ? fallback : eod).toISOString()
}

// Resolves the display label for a task link by looking up the real store.
export function getLinkLabel(link) {
  if (!link) return null
  if (link.type === 'customer') {
    const c = getAllCustomers().find(x => x.id === link.id)
    if (c) return `${c.name} (${link.id})`
  }
  if (link.type === 'lead') {
    const l = getLeads().find(x => x.id === link.id)
    if (l) return `${l.companyName || l.name} (${link.id})`
  }
  if (link.type === 'ticket') return link.id
  return link.label ?? link.id
}

// ── Seed data ──────────────────────────────────────────────────────────────
// 14 tasks: 3 overdue, 4 due today, 3 upcoming, 3 completed, 1 on hold.
// Assignees: u3/u5/u8/u9/u11 (engineers), u2/u4 (admin/support acting as sales).
// Links use real IDs — labels are resolved at render time via getLinkLabel().
function _buildSeed() {
  return [
  // ── 3 overdue (status not Completed/Cancelled, dueAt in the past) ─────
  {
    id: 'TSK-2026-0001',
    title: 'Collect pending payment – Rajan Mehta',
    description: 'Customer has not paid the last 2 invoices. Visit and collect cash/UPI payment.',
    type: 'Collection',
    priority: 'High',
    status: 'In Progress',
    assigneeId: 'u3',
    assigneeName: 'Arjun Kumar',
    dueAt: _rel(-3 * H),
    link: { type: 'customer', id: 'RES-2026-0001' },
    location: 'Koramangala, Bangalore',
    attachments: [],
    createdBy: 'Admin User',
    createdAt: _rel(-5 * D),
    updatedAt: _rel(-3 * D),
    onHoldReason: null,
    completion: null,
    comments: [{ by: 'Admin User', text: 'Customer called – will be home tomorrow.', at: _rel(-3 * D) }],
    history: [
      { at: _rel(-5 * D), by: 'Admin User', action: 'Task created and assigned to Arjun Kumar' },
      { at: _rel(-3 * D), by: 'Arjun Kumar', action: 'Status changed to In Progress' },
    ],
  },
  {
    id: 'TSK-2026-0002',
    title: 'Router recovery – follow up on TKT-2026-000101',
    description: 'Customer downgraded plan. Retrieve the loaned TP-Link router from the premises.',
    type: 'Recovery',
    priority: 'Medium',
    status: 'New',
    assigneeId: 'u5',
    assigneeName: 'Suresh Babu',
    dueAt: _rel(-D),
    link: { type: 'ticket', id: 'TKT-2026-000101' },
    location: 'Electronic City, Bangalore',
    attachments: [{ name: 'router_photo.jpg', size: 240000 }],
    createdBy: 'Admin User',
    createdAt: _rel(-4 * D),
    updatedAt: _rel(-4 * D),
    onHoldReason: null,
    completion: null,
    comments: [],
    history: [
      { at: _rel(-4 * D), by: 'Admin User', action: 'Task created and assigned to Suresh Babu' },
    ],
  },
  {
    id: 'TSK-2026-0003',
    title: 'Follow up corporate lead – Meridian Infosystems',
    description: 'High-value enterprise lead in proposal stage. Call MD and push for contract signing.',
    type: 'Follow-up',
    priority: 'High',
    status: 'In Progress',
    assigneeId: 'u2',
    assigneeName: 'Anita Sharma',
    dueAt: _rel(-2 * D),
    link: { type: 'lead', id: 'LD-302' },
    location: 'Marathahalli, Bangalore',
    attachments: [],
    createdBy: 'Admin User',
    createdAt: _rel(-6 * D),
    updatedAt: _rel(-4 * D),
    onHoldReason: null,
    completion: null,
    comments: [{ by: 'Anita Sharma', text: 'MD was travelling last week – will call tomorrow.', at: _rel(-4 * D) }],
    history: [
      { at: _rel(-6 * D), by: 'Admin User', action: 'Task created and assigned to Anita Sharma' },
      { at: _rel(-4 * D), by: 'Anita Sharma', action: 'Status changed to In Progress' },
    ],
  },

  // ── 4 due today ──────────────────────────────────────────────────────────
  {
    id: 'TSK-2026-0004',
    title: 'Site survey – Priya Sharma premises',
    description: 'Conduct on-site survey for new FTTH connection feasibility. Check cable route.',
    type: 'Site Visit',
    priority: 'Medium',
    status: 'New',
    assigneeId: 'u8',
    assigneeName: 'Karan Mehta',
    dueAt: _dueToday(1),
    link: { type: 'customer', id: 'RES-2026-0002' },
    location: 'Andheri West, Mumbai',
    attachments: [],
    createdBy: 'Admin User',
    createdAt: _rel(-1 * D),
    updatedAt: _rel(-1 * D),
    onHoldReason: null,
    completion: null,
    comments: [],
    history: [
      { at: _rel(-1 * D), by: 'Admin User', action: 'Task created and assigned to Karan Mehta' },
    ],
  },
  {
    id: 'TSK-2026-0005',
    title: 'Installation support – 3 new connections BTM',
    description: 'Assist the installation team at BTM Layout. Verify ONT config and test speeds after splicing.',
    type: 'Installation Support',
    priority: 'High',
    status: 'In Progress',
    assigneeId: 'u9',
    assigneeName: 'Divya Nambiar',
    dueAt: _dueToday(2),
    link: null,
    location: 'BTM Layout 2nd Stage, Bangalore',
    attachments: [{ name: 'installation_plan.pdf', size: 320000 }],
    createdBy: 'Admin User',
    createdAt: _rel(-2 * D),
    updatedAt: _rel(-1 * D),
    onHoldReason: null,
    completion: null,
    comments: [],
    history: [
      { at: _rel(-2 * D), by: 'Admin User', action: 'Task created and assigned to Divya Nambiar' },
      { at: _rel(-1 * D), by: 'Divya Nambiar', action: 'Status changed to In Progress' },
    ],
  },
  {
    id: 'TSK-2026-0006',
    title: 'Collect overdue balance – Suresh Kumar',
    description: 'Two months outstanding. Last payment bounced. Collect cash or demand draft.',
    type: 'Collection',
    priority: 'Medium',
    status: 'New',
    assigneeId: 'u11',
    assigneeName: 'Suresh Iyer',
    dueAt: _dueToday(3),
    link: { type: 'customer', id: 'RES-2026-0003' },
    location: 'Andheri West, Mumbai',
    attachments: [],
    createdBy: 'Admin User',
    createdAt: _rel(-1 * D),
    updatedAt: _rel(-1 * D),
    onHoldReason: null,
    completion: null,
    comments: [],
    history: [
      { at: _rel(-1 * D), by: 'Admin User', action: 'Task created and assigned to Suresh Iyer' },
    ],
  },
  {
    id: 'TSK-2026-0007',
    title: 'Follow up lead – Ramesh Nair site visit',
    description: 'Confirm appointment for installation visit. Ensure lead does not drop out.',
    type: 'Follow-up',
    priority: 'Low',
    status: 'New',
    assigneeId: 'u4',
    assigneeName: 'Preethi Nair',
    dueAt: _dueToday(4),
    link: { type: 'lead', id: 'LD-301' },
    location: 'Whitefield, Bangalore',
    attachments: [],
    createdBy: 'Admin User',
    createdAt: _rel(-1 * D),
    updatedAt: _rel(-1 * D),
    onHoldReason: null,
    completion: null,
    comments: [],
    history: [
      { at: _rel(-1 * D), by: 'Admin User', action: 'Task created and assigned to Preethi Nair' },
    ],
  },

  // ── 3 upcoming ───────────────────────────────────────────────────────────
  {
    id: 'TSK-2026-0008',
    title: 'Router recovery – Rajan Mehta plan downgrade',
    description: 'Customer downgraded to a plan without bundled device. Collect the TP-Link AX1800 router.',
    type: 'Recovery',
    priority: 'High',
    status: 'New',
    assigneeId: 'u3',
    assigneeName: 'Arjun Kumar',
    dueAt: _rel(2 * D + 10 * H),
    link: { type: 'customer', id: 'RES-2026-0001' },
    location: 'Koramangala, Bangalore',
    attachments: [],
    createdBy: 'Admin User',
    createdAt: _rel(-1 * D),
    updatedAt: _rel(-1 * D),
    onHoldReason: null,
    completion: null,
    comments: [],
    history: [
      { at: _rel(-1 * D), by: 'Admin User', action: 'Task created and assigned to Arjun Kumar' },
    ],
  },
  {
    id: 'TSK-2026-0009',
    title: 'Visit enterprise client – Cityline ILL review',
    description: 'Quarterly review meeting with enterprise customer. Bring SLA report and renewal proposal.',
    type: 'Other',
    priority: 'Low',
    status: 'New',
    assigneeId: 'u5',
    assigneeName: 'Suresh Babu',
    dueAt: _rel(5 * D + 11 * H),
    link: { type: 'customer', id: 'ENT-2026-0001' },
    location: 'Whitefield Tech Park, Bangalore',
    attachments: [],
    createdBy: 'Admin User',
    createdAt: _rel(-2 * D),
    updatedAt: _rel(-2 * D),
    onHoldReason: null,
    completion: null,
    comments: [],
    history: [
      { at: _rel(-2 * D), by: 'Admin User', action: 'Task created and assigned to Suresh Babu' },
    ],
  },
  {
    id: 'TSK-2026-0010',
    title: 'POP inspection – Indiranagar node',
    description: 'Routine monthly inspection of Indiranagar POP. Check battery, cabling and equipment cleanliness.',
    type: 'Site Visit',
    priority: 'Medium',
    status: 'New',
    assigneeId: 'u8',
    assigneeName: 'Karan Mehta',
    dueAt: _rel(7 * D + 9 * H),
    link: null,
    location: 'Indiranagar, Bangalore',
    attachments: [],
    createdBy: 'Admin User',
    createdAt: _rel(-1 * D),
    updatedAt: _rel(-1 * D),
    onHoldReason: null,
    completion: null,
    comments: [],
    history: [
      { at: _rel(-1 * D), by: 'Admin User', action: 'Task created and assigned to Karan Mehta' },
    ],
  },

  // ── 3 completed ──────────────────────────────────────────────────────────
  {
    id: 'TSK-2026-0011',
    title: 'Collect payment – Suresh Nair overdue',
    description: 'Collected outstanding balance of ₹2,998 (2 months) from customer.',
    type: 'Collection',
    priority: 'High',
    status: 'Completed',
    assigneeId: 'u11',
    assigneeName: 'Suresh Iyer',
    dueAt: _rel(-D - 3 * H),
    link: null,
    location: 'Versova, Mumbai',
    attachments: [],
    createdBy: 'Admin User',
    createdAt: _rel(-8 * D),
    updatedAt: _rel(-D - 2 * H),
    onHoldReason: null,
    completion: {
      remark: 'Collected ₹2,998 via UPI. Customer paid both invoices. Receipt handed over.',
      photoName: 'receipt_suresh_nair.jpg',
      completedAt: _rel(-D - 2 * H),
      completedBy: 'Suresh Iyer',
    },
    comments: [],
    history: [
      { at: _rel(-8 * D), by: 'Admin User', action: 'Task created and assigned to Suresh Iyer' },
      { at: _rel(-6 * D), by: 'Suresh Iyer', action: 'Status changed to In Progress' },
      { at: _rel(-D - 2 * H), by: 'Suresh Iyer', action: 'Task marked Completed' },
    ],
  },
  {
    id: 'TSK-2026-0012',
    title: 'Router recovery – Deepa Kulkarni',
    description: 'Recovered TP-Link Archer router from customer premises after service termination.',
    type: 'Recovery',
    priority: 'Medium',
    status: 'Completed',
    assigneeId: 'u9',
    assigneeName: 'Divya Nambiar',
    dueAt: _rel(-10 * D + 10 * H),
    link: null,
    location: 'Noida Sector 18',
    attachments: [],
    createdBy: 'Admin User',
    createdAt: _rel(-13 * D),
    updatedAt: _rel(-10 * D + 11 * H),
    onHoldReason: null,
    completion: {
      remark: 'Router recovered and brought to warehouse. Device in good condition, minor scratches.',
      photoName: 'router_deepa_recovered.jpg',
      completedAt: _rel(-10 * D + 11 * H),
      completedBy: 'Divya Nambiar',
    },
    comments: [],
    history: [
      { at: _rel(-13 * D), by: 'Admin User', action: 'Task created and assigned to Divya Nambiar' },
      { at: _rel(-11 * D), by: 'Divya Nambiar', action: 'Status changed to In Progress' },
      { at: _rel(-10 * D + 11 * H), by: 'Divya Nambiar', action: 'Task marked Completed' },
    ],
  },
  {
    id: 'TSK-2026-0013',
    title: 'Follow up – Pooja Nair proposal renewal',
    description: 'Called and confirmed renewal intent. Customer will visit office to sign the renewal contract.',
    type: 'Follow-up',
    priority: 'Low',
    status: 'Completed',
    assigneeId: 'u4',
    assigneeName: 'Preethi Nair',
    dueAt: _rel(-8 * H),
    link: null,
    location: null,
    attachments: [],
    createdBy: 'Admin User',
    createdAt: _rel(-5 * D),
    updatedAt: _rel(-6 * H),
    onHoldReason: null,
    completion: {
      remark: 'Customer confirmed renewal. Office visit scheduled for next week.',
      photoName: null,
      completedAt: _rel(-6 * H),
      completedBy: 'Preethi Nair',
    },
    comments: [],
    history: [
      { at: _rel(-5 * D), by: 'Admin User', action: 'Task created and assigned to Preethi Nair' },
      { at: _rel(-6 * H), by: 'Preethi Nair', action: 'Task marked Completed' },
    ],
  },

  // ── 1 on hold ─────────────────────────────────────────────────────────────
  {
    id: 'TSK-2026-0014',
    title: 'POP visit – power backup check Whitefield',
    description: 'Check battery backup capacity after last outage report. Coordinate with power team.',
    type: 'Site Visit',
    priority: 'Medium',
    status: 'On Hold',
    assigneeId: 'u3',
    assigneeName: 'Arjun Kumar',
    dueAt: _rel(1 * D + 10 * H),
    link: null,
    location: 'Whitefield, Bangalore',
    attachments: [],
    createdBy: 'Admin User',
    createdAt: _rel(-3 * D),
    updatedAt: _rel(-1 * D),
    onHoldReason: 'Waiting for power team to confirm access slot.',
    completion: null,
    comments: [{ by: 'Arjun Kumar', text: 'Power team unavailable this week – pushed to after the weekend.', at: _rel(-1 * D) }],
    history: [
      { at: _rel(-3 * D), by: 'Admin User', action: 'Task created and assigned to Arjun Kumar' },
      { at: _rel(-1 * D), by: 'Arjun Kumar', action: 'Status changed to On Hold – Waiting for power team to confirm access slot.' },
    ],
  },
  ]
}

let _tasks = null
let _seq = 15
const _listeners = []

function notify() { _listeners.forEach(fn => fn([..._tasks])) }

function _nextId() {
  const year = new Date().getFullYear()
  return `TSK-${year}-${String(_seq++).padStart(4, '0')}`
}

export function getTasks() {
  if (!_tasks) _tasks = _buildSeed()
  return _tasks
}
export function getTask(id) { return getTasks().find(t => t.id === id) ?? null }

export function isOverdue(task) {
  if (!task.dueAt) return false
  if (CLOSED_TASK_STATUSES.includes(task.status)) return false
  return new Date(task.dueAt) < new Date()
}

export function getTasksForLink(type, id) {
  return getTasks().filter(t => t.link?.type === type && t.link?.id === id)
}

export function getTaskCountsForUser(userId) {
  const userTasks = getTasks().filter(t => t.assigneeId === userId && !CLOSED_TASK_STATUSES.includes(t.status))
  return {
    open: userTasks.length,
    overdue: userTasks.filter(isOverdue).length,
  }
}

// ── Notification helper ───────────────────────────────────────────────────
// Logs a messageLogStore entry per channel enabled for engineerTaskAssigned.
// Falls back to 'Push' when no channel is configured.
export function notifyTaskAssigned(task) {
  const settings = getGeneralSettings()
  const toggles = settings.notifications?.engineerTaskAssigned ?? {}
  const dueStr = task.dueAt
    ? new Date(task.dueAt).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: true })
    : '—'
  const body = `New task ${task.id}: ${task.title}, due ${dueStr}`

  const channels = [
    toggles.sms && 'SMS',
    toggles.whatsapp && 'WhatsApp',
    toggles.email && 'Email',
  ].filter(Boolean)

  const toLog = channels.length > 0 ? channels : ['Push']
  toLog.forEach(channel => {
    logMessage({
      eventKey: 'engineerTaskAssigned',
      channel,
      customerId: null,
      customerName: task.assigneeName ?? '',
      body,
      subject: channel === 'Email' ? `Task assigned: ${task.id} – ${task.title}` : '',
      status: 'Sent',
      source: 'Tasks',
    })
  })
}

export function saveTask(data) {
  const now = new Date().toISOString()
  const id = _nextId()
  const task = {
    attachments: [],
    comments: [],
    history: [],
    link: null,
    location: null,
    description: '',
    onHoldReason: null,
    completion: null,
    ...data,
    id,
    status: data.status ?? 'New',
    createdAt: now,
    updatedAt: now,
    history: [{ at: now, by: data.createdBy ?? 'Admin User', action: `Task created and assigned to ${data.assigneeName}` }],
  }
  _tasks = [task, ...getTasks()]
  notify()
  logAudit({ module: 'Tasks', action: 'Create', details: `Created task ${id}: ${task.title} → ${task.assigneeName}` })
  notifyTaskAssigned(task)
  return task
}

export function updateTask(id, patch) {
  const prev = getTask(id)
  if (!prev) return null
  const now = new Date().toISOString()
  const historyEntries = []

  if (patch.assigneeId && patch.assigneeId !== prev.assigneeId) {
    historyEntries.push({ at: now, by: patch.updatedBy ?? 'Admin User', action: `Reassigned from ${prev.assigneeName} to ${patch.assigneeName}` })
  }
  if (patch.dueAt && patch.dueAt !== prev.dueAt) {
    const dueFmt = new Date(patch.dueAt).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: true })
    historyEntries.push({ at: now, by: patch.updatedBy ?? 'Admin User', action: `Due date changed to ${dueFmt}` })
  }
  if (historyEntries.length === 0) {
    historyEntries.push({ at: now, by: patch.updatedBy ?? 'Admin User', action: 'Task edited' })
  }

  const updated = { ...prev, ...patch, updatedAt: now, history: [...prev.history, ...historyEntries] }
  _tasks = _tasks.map(t => t.id === id ? updated : t)
  notify()
  logAudit({ module: 'Tasks', action: 'Edit', details: `Updated task ${id}: ${updated.title}` })

  if (patch.assigneeId && patch.assigneeId !== prev.assigneeId) {
    notifyTaskAssigned(updated)
  }
  return updated
}

export function addTaskComment(id, { by, text }) {
  const task = getTask(id)
  if (!task) return null
  const now = new Date().toISOString()
  const comment = { by, text, at: now }
  const updated = {
    ...task,
    updatedAt: now,
    comments: [...task.comments, comment],
    history: [...task.history, { at: now, by, action: 'Comment added' }],
  }
  _tasks = _tasks.map(t => t.id === id ? updated : t)
  notify()
  return updated
}

export function changeTaskStatus(id, status, { reason, remark, photoName, by } = {}) {
  const task = getTask(id)
  if (!task) return null
  const now = new Date().toISOString()
  let historyAction = `Status changed to ${status}`
  if (status === 'On Hold' && reason) historyAction += ` – ${reason}`

  const patch = {
    status,
    updatedAt: now,
    history: [...task.history, { at: now, by: by ?? 'Admin User', action: historyAction }],
    ...(status === 'On Hold' ? { onHoldReason: reason ?? null } : {}),
    ...(status === 'Completed' ? {
      completion: {
        remark: remark ?? '',
        photoName: photoName ?? null,
        completedAt: now,
        completedBy: by ?? 'Admin User',
      },
    } : {}),
  }
  const updated = { ...task, ...patch }
  _tasks = _tasks.map(t => t.id === id ? updated : t)
  notify()
  logAudit({ module: 'Tasks', action: 'Edit', details: `Task ${id} status changed to ${status}` })
  return updated
}

export function subscribeTasks(fn) {
  _listeners.push(fn)
  return () => { const i = _listeners.indexOf(fn); if (i >= 0) _listeners.splice(i, 1) }
}
