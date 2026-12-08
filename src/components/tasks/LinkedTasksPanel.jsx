import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { ListChecks, Plus, ChevronDown, ChevronUp } from 'lucide-react'
import Badge from '../ui/Badge'
import TaskModal from './TaskModal'
import { getTasks, subscribeTasks, isOverdue, OPEN_TASK_STATUSES, CLOSED_TASK_STATUSES } from '../../data/tasksStore'

const STATUS_BADGE = {
  'New': 'blue',
  'In Progress': 'orange',
  'On Hold': 'yellow',
  'Completed': 'green',
  'Cancelled': 'gray',
}
const TYPE_BADGE = {
  'Collection': 'red',
  'Recovery': 'purple',
  'Follow-up': 'blue',
  'Site Visit': 'orange',
  'Installation Support': 'green',
  'Other': 'gray',
}

function fmtDueShort(isoStr, overdue) {
  if (!isoStr) return null
  const now = new Date()
  const due = new Date(isoStr)
  const diffMs = due - now
  const absD = Math.abs(diffMs) / 86400000
  const absH = Math.abs(diffMs) / 3600000
  if (overdue) {
    if (absD >= 1) return { label: `${Math.floor(absD)}d overdue`, red: true }
    if (absH >= 1) return { label: `${Math.floor(absH)}h overdue`, red: true }
    return { label: 'Overdue', red: true }
  }
  if (diffMs < 3600000) return { label: 'Due soon', red: false }
  if (diffMs < 86400000) return { label: `${Math.floor(absH)}h`, red: false }
  return { label: `${Math.ceil(absD)}d`, red: false }
}

export default function LinkedTasksPanel({ linkType, linkId, linkLabel, defaultLocation }) {
  const navigate = useNavigate()
  const [tasks, setTasks] = useState(() => getTasks())
  const [createOpen, setCreateOpen] = useState(false)
  const [completedOpen, setCompletedOpen] = useState(false)

  useEffect(() => subscribeTasks(setTasks), [])

  const linked = tasks.filter(t => t.link?.type === linkType && t.link?.id === linkId)

  const open = linked.filter(t => OPEN_TASK_STATUSES.includes(t.status))
  const closed = linked.filter(t => CLOSED_TASK_STATUSES.includes(t.status))

  // Overdue first within open tasks
  const sortedOpen = [...open].sort((a, b) => {
    const ao = isOverdue(a) ? 1 : 0
    const bo = isOverdue(b) ? 1 : 0
    return bo - ao
  })

  const openCount = open.length

  return (
    <div className="bg-white rounded-xl border border-surface-border shadow-card overflow-hidden">
      <div className="flex items-center justify-between px-5 py-3.5 border-b border-surface-border">
        <div className="flex items-center gap-2">
          <ListChecks size={15} className="text-brand-blue" />
          <h3 className="text-sm font-bold text-gray-900">Tasks</h3>
          {openCount > 0 && (
            <span className="inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full bg-brand-blue/10 text-brand-blue text-xs font-semibold">
              {openCount}
            </span>
          )}
        </div>
        <button
          onClick={() => setCreateOpen(true)}
          className="flex items-center gap-1 text-xs font-semibold text-brand-blue hover:text-brand-blue/80 transition-colors"
        >
          <Plus size={13} /> Create Task
        </button>
      </div>

      <div className="divide-y divide-surface-border">
        {sortedOpen.length === 0 && closed.length === 0 && (
          <div className="px-5 py-6 text-center">
            <p className="text-xs text-gray-400">No tasks linked to this record.</p>
            <button onClick={() => setCreateOpen(true)}
              className="mt-2 text-xs text-brand-blue hover:underline font-medium">
              + Create first task
            </button>
          </div>
        )}

        {sortedOpen.map(task => {
          const overdue = isOverdue(task)
          const due = fmtDueShort(task.dueAt, overdue)
          return (
            <div key={task.id} className="px-5 py-3 hover:bg-gray-50/50 transition-colors">
              <div className="flex items-start gap-2.5">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-1.5 mb-1 flex-wrap">
                    <button
                      onClick={() => navigate(`/tasks/${task.id}`)}
                      className="font-mono text-xs text-brand-blue hover:underline font-semibold shrink-0"
                    >
                      {task.id}
                    </button>
                    <Badge color={TYPE_BADGE[task.type] ?? 'gray'} size="sm">{task.type}</Badge>
                  </div>
                  <p className="text-xs text-gray-800 font-medium truncate">{task.title}</p>
                  <div className="flex items-center gap-2 mt-1 flex-wrap">
                    <span className="text-[11px] text-gray-500 truncate">{task.assigneeName ?? '—'}</span>
                    {due && (
                      <span className={`text-[11px] font-semibold ${due.red ? 'text-red-600' : 'text-amber-600'}`}>
                        · {due.label}
                      </span>
                    )}
                  </div>
                </div>
                <Badge color={STATUS_BADGE[task.status] ?? 'gray'} size="sm">{task.status}</Badge>
              </div>
            </div>
          )
        })}

        {closed.length > 0 && (
          <div>
            <button
              onClick={() => setCompletedOpen(v => !v)}
              className="w-full flex items-center justify-between px-5 py-2.5 text-xs text-gray-500 hover:bg-gray-50 transition-colors"
            >
              <span>Show completed / cancelled ({closed.length})</span>
              {completedOpen ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
            </button>
            {completedOpen && closed.map(task => (
              <div key={task.id} className="px-5 py-3 bg-gray-50/50 border-t border-surface-border">
                <div className="flex items-start gap-2.5 opacity-70">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-1.5 mb-1 flex-wrap">
                      <button
                        onClick={() => navigate(`/tasks/${task.id}`)}
                        className="font-mono text-xs text-brand-blue hover:underline font-semibold shrink-0"
                      >
                        {task.id}
                      </button>
                      <Badge color={TYPE_BADGE[task.type] ?? 'gray'} size="sm">{task.type}</Badge>
                    </div>
                    <p className="text-xs text-gray-700 font-medium truncate">{task.title}</p>
                    <span className="text-[11px] text-gray-500">{task.assigneeName ?? '—'}</span>
                  </div>
                  <Badge color={STATUS_BADGE[task.status] ?? 'gray'} size="sm">{task.status}</Badge>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {createOpen && (
        <TaskModal
          isOpen={createOpen}
          task={null}
          defaultLink={{ type: linkType, id: linkId }}
          defaultLocation={defaultLocation}
          onClose={() => setCreateOpen(false)}
          onCreated={() => setCreateOpen(false)}
        />
      )}
    </div>
  )
}
