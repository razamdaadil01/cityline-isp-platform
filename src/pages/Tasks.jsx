import { useState, useEffect, useMemo } from 'react'
import { useNavigate, useSearchParams, Link } from 'react-router-dom'
import {
  Plus, Search, Filter, X, Download, MoreVertical, ChevronDown, AlertTriangle, Clock,
} from 'lucide-react'
import Button from '../components/ui/Button'
import Badge from '../components/ui/Badge'
import Modal from '../components/ui/Modal'
import {
  getTasks, subscribeTasks, isOverdue, getLinkLabel,
  TASK_TYPES, TASK_PRIORITIES, TASK_STATUSES, CLOSED_TASK_STATUSES,
  changeTaskStatus, updateTask,
} from '../data/tasksStore'
import { getActiveUsers } from '../data/userStore'
import { exportCsv } from '../utils/csvExport'
import TaskModal from '../components/tasks/TaskModal'
import { useMicroPermission } from '../data/rolesStore'
import { useSession } from '../data/sessionStore'

const STATUS_BADGE = {
  'New': 'blue',
  'In Progress': 'orange',
  'On Hold': 'yellow',
  'Completed': 'green',
  'Cancelled': 'gray',
}
const PRIORITY_BADGE = { High: 'red', Medium: 'orange', Low: 'gray' }

function fmtDue(isoStr, overdue) {
  if (!isoStr) return '—'
  const now = new Date()
  const due = new Date(isoStr)
  const diffMs = due - now
  const absH = Math.abs(diffMs) / 3600000
  const absD = Math.abs(diffMs) / 86400000

  const dateStr = due.toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: true })

  if (overdue) {
    if (absD >= 1) return { date: dateStr, relative: `Overdue by ${Math.floor(absD)}d`, red: true }
    if (absH >= 1) return { date: dateStr, relative: `Overdue by ${Math.floor(absH)}h`, red: true }
    return { date: dateStr, relative: 'Overdue', red: true }
  }
  if (diffMs < 24 * 3600000) {
    if (absH < 1) return { date: dateStr, relative: 'Due soon', red: false }
    return { date: dateStr, relative: `Due in ${Math.floor(absH)}h`, red: false }
  }
  if (absD < 7) return { date: dateStr, relative: `Due in ${Math.floor(absD)}d`, red: false }
  return { date: dateStr, relative: null, red: false }
}

function isToday(isoStr) {
  if (!isoStr) return false
  const d = new Date(isoStr)
  const n = new Date()
  return d.getFullYear() === n.getFullYear() && d.getMonth() === n.getMonth() && d.getDate() === n.getDate()
}

function startOfWeek() {
  const d = new Date(); d.setHours(0, 0, 0, 0)
  d.setDate(d.getDate() - d.getDay())
  return d
}

const CURRENT_USER = 'Admin User'

export default function Tasks() {
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const tab = searchParams.get('tab') || 'today'

  const canCreate = useMicroPermission('Tasks', 'createTask')
  const canEdit = useMicroPermission('Tasks', 'editTask')
  const canCancel = useMicroPermission('Tasks', 'cancelTask')
  const myTasksOnly = useMicroPermission('Tasks', 'myTasksOnly')
  const session = useSession()

  const [tasks, setTasks] = useState(getTasks)
  const [search, setSearch] = useState('')
  const [filterOpen, setFilterOpen] = useState(false)
  const [filterAssignee, setFilterAssignee] = useState('')
  const [filterType, setFilterType] = useState('')
  const [filterPriority, setFilterPriority] = useState('')
  const [filterStatus, setFilterStatus] = useState('')
  const [filterDueFrom, setFilterDueFrom] = useState('')
  const [filterDueTo, setFilterDueTo] = useState('')
  const [createOpen, setCreateOpen] = useState(false)
  const [editTask, setEditTask] = useState(null)
  const [cancelModal, setCancelModal] = useState(null)
  const [toast, setToast] = useState('')
  const [cancelReason, setCancelReason] = useState('')
  const [openMenuId, setOpenMenuId] = useState(null)
  const users = getActiveUsers()
  const assigneeUser = filterAssignee ? users.find(u => u.id === filterAssignee) : null

  useEffect(() => subscribeTasks(setTasks), [])
  useEffect(() => {
    const assigneeParam = searchParams.get('assignee')
    setFilterAssignee(assigneeParam ?? '')
  }, [searchParams])
  useEffect(() => {
    const close = () => setOpenMenuId(null)
    document.addEventListener('click', close)
    return () => document.removeEventListener('click', close)
  }, [])

  function setTab(t) { setSearchParams({ tab: t }, { replace: true }) }

  // When myTasksOnly is set, scope everything to the current user's tasks
  const scopedTasks = useMemo(() => {
    if (!myTasksOnly || !session?.id) return tasks
    return tasks.filter(t => t.assigneeId === session.id)
  }, [tasks, myTasksOnly, session])

  // ── KPI counts ────────────────────────────────────────────────────────────
  const kpi = useMemo(() => {
    const now = new Date()
    const sow = startOfWeek()
    return {
      open: scopedTasks.filter(t => !CLOSED_TASK_STATUSES.includes(t.status)).length,
      dueToday: scopedTasks.filter(t => isToday(t.dueAt) && !CLOSED_TASK_STATUSES.includes(t.status)).length,
      overdue: scopedTasks.filter(t => isOverdue(t)).length,
      completedThisWeek: scopedTasks.filter(t => t.status === 'Completed' && t.completion?.completedAt && new Date(t.completion.completedAt) >= sow).length,
    }
  }, [scopedTasks])

  // ── Tab filtering ─────────────────────────────────────────────────────────
  const tabFiltered = useMemo(() => {
    const now = new Date()
    switch (tab) {
      case 'today':
        return scopedTasks.filter(t => isToday(t.dueAt) && !CLOSED_TASK_STATUSES.includes(t.status))
      case 'upcoming':
        return scopedTasks.filter(t => t.dueAt && new Date(t.dueAt) > now && !isToday(t.dueAt) && !CLOSED_TASK_STATUSES.includes(t.status))
      case 'overdue':
        return scopedTasks.filter(isOverdue)
      case 'onhold':
        return scopedTasks.filter(t => t.status === 'On Hold')
      case 'completed':
        return scopedTasks.filter(t => t.status === 'Completed')
      case 'open':
        return scopedTasks.filter(t => !CLOSED_TASK_STATUSES.includes(t.status))
      default:
        return [...scopedTasks]
    }
  }, [scopedTasks, tab])

  // ── Search + drawer filters ───────────────────────────────────────────────
  const filtered = useMemo(() => {
    let r = tabFiltered
    if (search.trim()) {
      const q = search.toLowerCase()
      r = r.filter(t =>
        t.id.toLowerCase().includes(q) ||
        t.title.toLowerCase().includes(q) ||
        (getLinkLabel(t.link) ?? '').toLowerCase().includes(q)
      )
    }
    if (filterAssignee) r = r.filter(t => t.assigneeId === filterAssignee)
    if (filterType) r = r.filter(t => t.type === filterType)
    if (filterPriority) r = r.filter(t => t.priority === filterPriority)
    if (filterStatus) r = r.filter(t => t.status === filterStatus)
    if (filterDueFrom) r = r.filter(t => t.dueAt && t.dueAt >= filterDueFrom)
    if (filterDueTo) r = r.filter(t => t.dueAt && t.dueAt <= filterDueTo + 'T23:59:59')
    return r
  }, [tabFiltered, search, filterAssignee, filterType, filterPriority, filterStatus, filterDueFrom, filterDueTo])

  const activeFilters = [filterAssignee, filterType, filterPriority, filterStatus, filterDueFrom, filterDueTo].filter(Boolean).length

  function clearFilters() {
    setFilterAssignee(''); setFilterType(''); setFilterPriority('')
    setFilterStatus(''); setFilterDueFrom(''); setFilterDueTo('')
  }

  // ── Tab counts ────────────────────────────────────────────────────────────
  const now = new Date()
  const tabCounts = useMemo(() => ({
    today: scopedTasks.filter(t => isToday(t.dueAt) && !CLOSED_TASK_STATUSES.includes(t.status)).length,
    upcoming: scopedTasks.filter(t => t.dueAt && new Date(t.dueAt) > now && !isToday(t.dueAt) && !CLOSED_TASK_STATUSES.includes(t.status)).length,
    overdue: scopedTasks.filter(isOverdue).length,
    onhold: scopedTasks.filter(t => t.status === 'On Hold').length,
    completed: scopedTasks.filter(t => t.status === 'Completed').length,
    all: scopedTasks.length,
  }), [scopedTasks])

  function handleExport() {
    exportCsv('tasks.csv', filtered.map(t => ({
      'Task ID': t.id,
      'Title': t.title,
      'Type': t.type,
      'Priority': t.priority,
      'Status': t.status,
      'Assignee': t.assigneeName,
      'Due': t.dueAt ? new Date(t.dueAt).toLocaleString('en-IN') : '',
      'Linked To': getLinkLabel(t.link) ?? '',
      'Location': t.location ?? '',
    })))
  }

  function handleCancel() {
    if (!cancelModal) return
    changeTaskStatus(cancelModal.id, 'Cancelled', { reason: cancelReason, by: CURRENT_USER })
    setCancelModal(null); setCancelReason('')
  }

  const TABS = [
    { key: 'today', label: 'Today' },
    { key: 'upcoming', label: 'Upcoming' },
    { key: 'overdue', label: 'Overdue' },
    { key: 'onhold', label: 'On Hold' },
    { key: 'completed', label: 'Completed' },
    { key: 'all', label: 'All' },
  ]

  return (
    <div className="p-6 space-y-5 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-gray-900">Tasks</h1>
          <p className="text-sm text-gray-500 mt-0.5">Ad-hoc field and sales work assigned to engineers and staff</p>
        </div>
        {canCreate && <Button icon={<Plus size={15} />} onClick={() => setCreateOpen(true)}>Create Task</Button>}
      </div>

      {/* KPI cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        {[
          { label: 'Open', value: kpi.open, color: 'text-blue-700', bg: 'bg-blue-50', tab: 'all' },
          { label: 'Due Today', value: kpi.dueToday, color: 'text-orange-700', bg: 'bg-orange-50', tab: 'today' },
          { label: 'Overdue', value: kpi.overdue, color: 'text-red-700', bg: 'bg-red-50', tab: 'overdue' },
          { label: 'Completed This Week', value: kpi.completedThisWeek, color: 'text-green-700', bg: 'bg-green-50', tab: 'completed' },
        ].map(c => (
          <button key={c.label} onClick={() => setTab(c.tab)}
            className={`${c.bg} rounded-xl p-4 text-left hover:shadow-sm transition-shadow border border-transparent hover:border-gray-100`}>
            <p className="text-xs font-medium text-gray-500">{c.label}</p>
            <p className={`text-2xl font-bold mt-1 ${c.color}`}>{c.value}</p>
          </button>
        ))}
      </div>

      {/* Tabs */}
      <div className="flex gap-1 border-b border-gray-200">
        {TABS.map(t => (
          <button key={t.key}
            onClick={() => setTab(t.key)}
            className={`px-4 py-2 text-sm font-medium rounded-t-lg transition-colors whitespace-nowrap
              ${tab === t.key ? 'text-brand-blue border-b-2 border-brand-blue -mb-px bg-white' : 'text-gray-500 hover:text-gray-700'}`}>
            {t.label}
            <span className={`ml-1.5 text-xs px-1.5 py-0.5 rounded-full font-semibold
              ${tab === t.key ? 'bg-brand-blue/10 text-brand-blue' : 'bg-gray-100 text-gray-500'}`}>
              {tabCounts[t.key]}
            </span>
          </button>
        ))}
      </div>

      {/* Search + actions */}
      <div className="flex flex-wrap gap-3 items-center">
        <div className="relative flex-1 min-w-48">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search by task ID, title, or linked record…"
            className="w-full pl-9 pr-4 py-2 text-sm border border-surface-border rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-blue/30 focus:border-brand-blue bg-white" />
        </div>
        <button onClick={() => setFilterOpen(o => !o)}
          className={`flex items-center gap-2 px-3 py-2 text-sm rounded-lg border transition-colors
            ${filterOpen || activeFilters > 0 ? 'bg-brand-blue/10 text-brand-blue border-brand-blue/20' : 'bg-white text-gray-600 border-surface-border hover:bg-gray-50'}`}>
          <Filter size={15} />
          Filters {activeFilters > 0 && <span className="bg-brand-blue text-white text-xs rounded-full w-4 h-4 flex items-center justify-center">{activeFilters}</span>}
        </button>
        <Button variant="secondary" icon={<Download size={15} />} onClick={handleExport}>Export CSV</Button>
      </div>

      {/* Filter drawer */}
      {filterOpen && (
        <div className="bg-white border border-surface-border rounded-xl p-4 grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1">Assignee</label>
            <select value={filterAssignee} onChange={e => setFilterAssignee(e.target.value)}
              className="w-full text-sm border border-surface-border rounded-lg px-2 py-1.5 focus:outline-none focus:ring-2 focus:ring-brand-blue/30 bg-white">
              <option value="">All</option>
              {users.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1">Type</label>
            <select value={filterType} onChange={e => setFilterType(e.target.value)}
              className="w-full text-sm border border-surface-border rounded-lg px-2 py-1.5 focus:outline-none focus:ring-2 focus:ring-brand-blue/30 bg-white">
              <option value="">All</option>
              {TASK_TYPES.map(t => <option key={t}>{t}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1">Priority</label>
            <select value={filterPriority} onChange={e => setFilterPriority(e.target.value)}
              className="w-full text-sm border border-surface-border rounded-lg px-2 py-1.5 focus:outline-none focus:ring-2 focus:ring-brand-blue/30 bg-white">
              <option value="">All</option>
              {TASK_PRIORITIES.map(p => <option key={p}>{p}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1">Status</label>
            <select value={filterStatus} onChange={e => setFilterStatus(e.target.value)}
              className="w-full text-sm border border-surface-border rounded-lg px-2 py-1.5 focus:outline-none focus:ring-2 focus:ring-brand-blue/30 bg-white">
              <option value="">All</option>
              {TASK_STATUSES.map(s => <option key={s}>{s}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1">Due from</label>
            <input type="date" value={filterDueFrom} onChange={e => setFilterDueFrom(e.target.value)}
              className="w-full text-sm border border-surface-border rounded-lg px-2 py-1.5 focus:outline-none focus:ring-2 focus:ring-brand-blue/30 bg-white" />
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1">Due to</label>
            <input type="date" value={filterDueTo} onChange={e => setFilterDueTo(e.target.value)}
              className="w-full text-sm border border-surface-border rounded-lg px-2 py-1.5 focus:outline-none focus:ring-2 focus:ring-brand-blue/30 bg-white" />
          </div>
          {activeFilters > 0 && (
            <div className="col-span-full flex justify-end">
              <button onClick={clearFilters} className="text-xs text-brand-blue hover:underline flex items-center gap-1">
                <X size={12} /> Clear all
              </button>
            </div>
          )}
        </div>
      )}

      {/* Active filter chips */}
      {filterAssignee && (
        <div className="flex flex-wrap gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs bg-brand-blue/10 text-brand-blue border border-brand-blue/20 px-2.5 py-1 rounded-full">
            Assignee: <span className="font-medium">{assigneeUser?.name ?? filterAssignee}</span>
            <button onClick={() => setFilterAssignee('')} className="ml-0.5 hover:text-brand-blue/70 leading-none">
              <X size={11} />
            </button>
          </span>
        </div>
      )}

      {/* Table */}
      <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-gray-100 bg-gray-50">
              <th className="px-4 py-3 text-left font-semibold text-gray-600 whitespace-nowrap">Task ID</th>
              <th className="px-4 py-3 text-left font-semibold text-gray-600">Title</th>
              <th className="px-4 py-3 text-left font-semibold text-gray-600 whitespace-nowrap">Linked To</th>
              <th className="px-4 py-3 text-left font-semibold text-gray-600 whitespace-nowrap">Assignee</th>
              <th className="px-4 py-3 text-left font-semibold text-gray-600">Priority</th>
              <th className="px-4 py-3 text-left font-semibold text-gray-600 whitespace-nowrap">Due</th>
              <th className="px-4 py-3 text-left font-semibold text-gray-600">Status</th>
              <th className="px-4 py-3 text-right font-semibold text-gray-600">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-50">
            {filtered.length === 0 ? (
              <tr><td colSpan={8} className="px-4 py-10 text-center text-gray-400 text-sm">No tasks match the current filters.</td></tr>
            ) : filtered.map(t => {
              const over = isOverdue(t)
              const dueInfo = fmtDue(t.dueAt, over)
              return (
                <tr key={t.id}
                  className={`hover:bg-gray-50 transition-colors ${over ? 'border-l-4 border-l-red-400' : ''}`}>
                  <td className="px-4 py-3 font-mono text-xs text-gray-700 whitespace-nowrap">
                    <button onClick={() => navigate(`/tasks/${t.id}`)} className="text-brand-blue hover:underline">{t.id}</button>
                  </td>
                  <td className="px-4 py-3 max-w-xs">
                    <button onClick={() => navigate(`/tasks/${t.id}`)} className="text-left hover:text-brand-blue font-medium text-gray-900 line-clamp-1">{t.title}</button>
                    <span className="mt-0.5 inline-block text-[10px] font-medium bg-gray-100 text-gray-500 px-1.5 py-0.5 rounded">{t.type}</span>
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap">
                    {t.link ? (
                      <Link
                        to={t.link.type === 'customer' ? `/customers/${t.link.id}` : t.link.type === 'lead' ? `/sales/leads/${t.link.id}` : `/support/tickets/${t.link.id}`}
                        className="text-brand-blue hover:underline text-xs truncate max-w-[140px] block">
                        {getLinkLabel(t.link)}
                      </Link>
                    ) : <span className="text-gray-400 text-xs">—</span>}
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap text-sm text-gray-700">{t.assigneeName}</td>
                  <td className="px-4 py-3">
                    <Badge color={PRIORITY_BADGE[t.priority] ?? 'gray'}>{t.priority}</Badge>
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap">
                    {typeof dueInfo === 'object' ? (
                      <div>
                        <p className="text-xs text-gray-600">{dueInfo.date}</p>
                        {dueInfo.relative && (
                          <p className={`text-[10px] font-semibold mt-0.5 ${dueInfo.red ? 'text-red-600' : 'text-orange-500'}`}>
                            {dueInfo.red && <AlertTriangle size={9} className="inline mr-0.5" />}{dueInfo.relative}
                          </p>
                        )}
                      </div>
                    ) : <span className="text-gray-400 text-xs">{dueInfo}</span>}
                  </td>
                  <td className="px-4 py-3">
                    <Badge color={STATUS_BADGE[t.status] ?? 'gray'}>{t.status}</Badge>
                    {over && (
                      <span className="block mt-0.5 text-[10px] font-semibold text-red-600">Overdue</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="relative inline-block">
                      <button
                        onClick={e => { e.stopPropagation(); setOpenMenuId(id => id === t.id ? null : t.id) }}
                        className="w-7 h-7 flex items-center justify-center rounded-lg hover:bg-gray-100 text-gray-400 hover:text-gray-600">
                        <MoreVertical size={15} />
                      </button>
                      {openMenuId === t.id && (
                        <div onClick={e => e.stopPropagation()}
                          className="absolute right-0 mt-1 w-44 bg-white border border-gray-200 rounded-xl shadow-lg z-20 py-1 text-sm text-gray-700">
                          <button className="w-full text-left px-4 py-2 hover:bg-gray-50"
                            onClick={() => { navigate(`/tasks/${t.id}`); setOpenMenuId(null) }}>View</button>
                          {canEdit && (
                            <button className="w-full text-left px-4 py-2 hover:bg-gray-50"
                              onClick={() => { setEditTask(t); setOpenMenuId(null) }}>Edit</button>
                          )}
                          {canCancel && !CLOSED_TASK_STATUSES.includes(t.status) && (
                            <button className="w-full text-left px-4 py-2 hover:bg-gray-50 text-red-600"
                              onClick={() => { setCancelModal(t); setCancelReason(''); setOpenMenuId(null) }}>Cancel Task</button>
                          )}
                        </div>
                      )}
                    </div>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      {/* Create / Edit modal */}
      {(createOpen || editTask) && (
        <TaskModal
          isOpen
          task={editTask}
          onClose={() => { setCreateOpen(false); setEditTask(null) }}
          onCreated={t => { setToast(`Task ${t.id} assigned to ${t.assigneeName}`); setTimeout(() => setToast(''), 3000) }}
        />
      )}

      {/* Toast */}
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 bg-gray-900 text-white text-sm px-4 py-2.5 rounded-xl shadow-lg">
          {toast}
        </div>
      )}

      {/* Cancel confirmation */}
      <Modal isOpen={!!cancelModal} onClose={() => setCancelModal(null)} title="Cancel Task" size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setCancelModal(null)}>Back</Button>
            <Button onClick={handleCancel} className="bg-red-600 hover:bg-red-700">Confirm Cancel</Button>
          </>
        }>
        <div className="space-y-3">
          <p className="text-sm text-gray-600">Cancel task <span className="font-semibold">{cancelModal?.id}</span>?</p>
          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1">Reason (optional)</label>
            <textarea rows={3} value={cancelReason} onChange={e => setCancelReason(e.target.value)}
              className="w-full text-sm border border-surface-border rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-brand-blue/30 resize-none" />
          </div>
        </div>
      </Modal>
    </div>
  )
}
