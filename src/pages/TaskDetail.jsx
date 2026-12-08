import { useState, useEffect } from 'react'
import { useParams, useNavigate, Link } from 'react-router-dom'
import {
  ArrowLeft, AlertTriangle, MapPin, Paperclip, MessageSquare, Clock, User, Edit2, XCircle,
  CheckCircle2, PauseCircle, Play, ChevronDown, UserCog,
} from 'lucide-react'
import Button from '../components/ui/Button'
import Badge from '../components/ui/Badge'
import Modal from '../components/ui/Modal'
import { getTask, subscribeTasks, isOverdue, changeTaskStatus, addTaskComment, updateTask, getLinkLabel } from '../data/tasksStore'
import { getActiveUsers } from '../data/userStore'
import TaskModal from '../components/tasks/TaskModal'
import { useMicroPermission } from '../data/rolesStore'

const STATUS_BADGE = { 'New': 'blue', 'In Progress': 'orange', 'On Hold': 'yellow', 'Completed': 'green', 'Cancelled': 'gray' }
const PRIORITY_BADGE = { High: 'red', Medium: 'orange', Low: 'gray' }
const CURRENT_USER = 'Admin User'

function fmtDatetime(iso) {
  if (!iso) return '—'
  return new Date(iso).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: true })
}

function InfoRow({ label, children }) {
  return (
    <div className="flex gap-2">
      <span className="w-32 shrink-0 text-xs text-gray-500 pt-0.5">{label}</span>
      <span className="flex-1 text-sm text-gray-800">{children}</span>
    </div>
  )
}

function mapsUrl(location) {
  return `https://www.google.com/maps/search/${encodeURIComponent(location ?? '')}`
}

function CountdownBadge({ dueAt, over }) {
  if (!dueAt) return null
  const now = new Date()
  const due = new Date(dueAt)
  const diffMs = Math.abs(due - now)
  const h = Math.floor(diffMs / 3600000)
  const d = Math.floor(diffMs / 86400000)
  if (over) {
    const label = d >= 1 ? `Overdue by ${d}d` : h >= 1 ? `Overdue by ${h}h` : 'Overdue'
    return <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-red-100 text-red-700 border border-red-200"><AlertTriangle size={10} />{label}</span>
  }
  return null
}

export default function TaskDetail() {
  const { taskId } = useParams()
  const navigate = useNavigate()
  const [task, setTask] = useState(() => getTask(taskId))
  const [comment, setComment] = useState('')

  // Status change modals
  const [completeOpen, setCompleteOpen] = useState(false)
  const [completeRemark, setCompleteRemark] = useState('')
  const [completePhoto, setCompletePhoto] = useState('')
  const [holdOpen, setHoldOpen] = useState(false)
  const [holdReason, setHoldReason] = useState('')
  const [cancelOpen, setCancelOpen] = useState(false)
  const [cancelReason, setCancelReason] = useState('')
  const [editOpen, setEditOpen] = useState(false)
  const [reassignOpen, setReassignOpen] = useState(false)
  const [reassignId, setReassignId] = useState('')
  const [reassignNote, setReassignNote] = useState('')
  const [toast, setToast] = useState('')

  useEffect(() => {
    return subscribeTasks(tasks => {
      const updated = tasks.find(t => t.id === taskId)
      if (updated) setTask(updated)
    })
  }, [taskId])

  if (!task) return (
    <div className="p-6 text-center text-gray-500">
      <p>Task not found.</p>
      <button onClick={() => navigate('/tasks')} className="mt-2 text-brand-blue hover:underline text-sm">← Back to Tasks</button>
    </div>
  )

  const over = isOverdue(task)
  const users = getActiveUsers()
  const assigneeUser = users.find(u => u.id === task.assigneeId)

  const canEdit = useMicroPermission('Tasks', 'editTask')
  const canCancel = useMicroPermission('Tasks', 'cancelTask')
  const canChangeStatus = useMicroPermission('Tasks', 'changeTaskStatus')

  function handleStart() {
    changeTaskStatus(task.id, 'In Progress', { by: CURRENT_USER })
  }
  function handleResume() {
    changeTaskStatus(task.id, 'In Progress', { by: CURRENT_USER })
  }
  function handleComplete() {
    if (!completeRemark.trim()) return
    changeTaskStatus(task.id, 'Completed', { remark: completeRemark.trim(), photoName: completePhoto.trim() || null, by: CURRENT_USER })
    setCompleteOpen(false); setCompleteRemark(''); setCompletePhoto('')
  }
  function handleHold() {
    if (!holdReason.trim()) return
    changeTaskStatus(task.id, 'On Hold', { reason: holdReason.trim(), by: CURRENT_USER })
    setHoldOpen(false); setHoldReason('')
  }
  function handleCancel() {
    changeTaskStatus(task.id, 'Cancelled', { reason: cancelReason.trim(), by: CURRENT_USER })
    setCancelOpen(false); setCancelReason('')
  }
  function handleAddComment() {
    if (!comment.trim()) return
    addTaskComment(task.id, { by: CURRENT_USER, text: comment.trim() })
    setComment('')
  }
  function handleReassign() {
    if (!reassignId || reassignId === task.assigneeId) { setReassignOpen(false); return }
    const newAssignee = users.find(u => u.id === reassignId)
    const newName = newAssignee?.name ?? reassignId
    updateTask(task.id, { assigneeId: reassignId, assigneeName: newName, updatedBy: CURRENT_USER })
    setReassignOpen(false)
    setToast(`Task ${task.id} reassigned to ${newName}`)
    setTimeout(() => setToast(''), 3000)
  }

  const linkTo = task.link
    ? (task.link.type === 'customer' ? `/customers/${task.link.id}` :
       task.link.type === 'lead' ? `/sales/leads/${task.link.id}` :
       `/support/tickets/${task.link.id}`)
    : null

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-5">
      {/* Back */}
      <button onClick={() => navigate('/tasks')} className="flex items-center gap-1.5 text-sm text-gray-500 hover:text-gray-800">
        <ArrowLeft size={15} /> Back to Tasks
      </button>

      {/* Header */}
      <div className="bg-white rounded-xl border border-gray-200 p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-sm font-semibold text-gray-500">{task.id}</span>
              <span className="text-xs bg-gray-100 text-gray-600 px-2 py-0.5 rounded font-medium">{task.type}</span>
              <Badge color={PRIORITY_BADGE[task.priority] ?? 'gray'}>{task.priority}</Badge>
              <Badge color={STATUS_BADGE[task.status] ?? 'gray'}>{task.status}</Badge>
              {over && <CountdownBadge dueAt={task.dueAt} over={over} />}
            </div>
            <h1 className="text-lg font-bold text-gray-900">{task.title}</h1>
          </div>
          {/* Header actions */}
          <div className="flex flex-wrap gap-2">
            {canChangeStatus && task.status === 'New' && (
              <Button icon={<Play size={14} />} onClick={handleStart}>Start</Button>
            )}
            {canChangeStatus && task.status === 'In Progress' && (
              <>
                <Button icon={<CheckCircle2 size={14} />} onClick={() => setCompleteOpen(true)}>Mark Complete</Button>
                <Button variant="secondary" icon={<PauseCircle size={14} />} onClick={() => setHoldOpen(true)}>Put On Hold</Button>
              </>
            )}
            {canChangeStatus && task.status === 'On Hold' && (
              <Button icon={<Play size={14} />} onClick={handleResume}>Resume</Button>
            )}
            {!['Completed', 'Cancelled'].includes(task.status) && (
              <>
                {canEdit && (
                  <Button variant="secondary" icon={<Edit2 size={14} />} onClick={() => setEditOpen(true)}>Edit</Button>
                )}
                {canEdit && (
                  <Button variant="secondary" icon={<UserCog size={14} />}
                    onClick={() => { setReassignId(task.assigneeId); setReassignNote(''); setReassignOpen(true) }}>Reassign</Button>
                )}
                {canCancel && (
                  <Button variant="secondary" icon={<XCircle size={14} />} onClick={() => { setCancelReason(''); setCancelOpen(true) }}
                    className="text-red-600 hover:bg-red-50 border-red-200">Cancel Task</Button>
                )}
              </>
            )}
          </div>
        </div>
      </div>

      {/* Body: two columns */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Left column */}
        <div className="lg:col-span-2 space-y-5">
          {/* Details card */}
          <div className="bg-white rounded-xl border border-gray-200 p-5 space-y-3">
            <h2 className="text-sm font-semibold text-gray-700">Details</h2>
            {task.description ? (
              <p className="text-sm text-gray-700 leading-relaxed">{task.description}</p>
            ) : (
              <p className="text-sm text-gray-400 italic">No description.</p>
            )}
            {task.link && (
              <InfoRow label="Linked Record">
                <Link to={linkTo} className="text-brand-blue hover:underline">{getLinkLabel(task.link)}</Link>
              </InfoRow>
            )}
            {task.location && (
              <InfoRow label="Location">
                <span>{task.location}</span>
                <a href={mapsUrl(task.location)} target="_blank" rel="noopener noreferrer"
                  className="ml-2 text-xs text-brand-blue hover:underline inline-flex items-center gap-0.5">
                  <MapPin size={11} /> Open in Maps
                </a>
              </InfoRow>
            )}
            {task.attachments?.length > 0 && (
              <div className="space-y-1 mt-2">
                <p className="text-xs font-medium text-gray-500 flex items-center gap-1"><Paperclip size={12} /> Attachments</p>
                {task.attachments.map((a, i) => (
                  <span key={i} className="inline-flex items-center gap-1 text-xs bg-gray-100 text-gray-700 px-2 py-1 rounded mr-1.5">{a.name}</span>
                ))}
              </div>
            )}
          </div>

          {/* Completion card */}
          {task.status === 'Completed' && task.completion && (
            <div className="bg-green-50 border border-green-200 rounded-xl p-5 space-y-2">
              <h2 className="text-sm font-semibold text-green-800 flex items-center gap-1.5"><CheckCircle2 size={14} /> Completion</h2>
              <InfoRow label="Remark">{task.completion.remark}</InfoRow>
              {task.completion.photoName && <InfoRow label="Photo">{task.completion.photoName}</InfoRow>}
              <InfoRow label="Completed by">{task.completion.completedBy}</InfoRow>
              <InfoRow label="Completed at">{fmtDatetime(task.completion.completedAt)}</InfoRow>
            </div>
          )}

          {/* On Hold reason */}
          {task.status === 'On Hold' && task.onHoldReason && (
            <div className="bg-yellow-50 border border-yellow-200 rounded-xl p-4">
              <p className="text-xs font-semibold text-yellow-800 mb-1">On Hold Reason</p>
              <p className="text-sm text-yellow-900">{task.onHoldReason}</p>
            </div>
          )}

          {/* Comments */}
          <div className="bg-white rounded-xl border border-gray-200 p-5 space-y-4">
            <h2 className="text-sm font-semibold text-gray-700 flex items-center gap-1.5"><MessageSquare size={14} /> Comments ({task.comments?.length ?? 0})</h2>
            {(task.comments ?? []).length === 0 ? (
              <p className="text-sm text-gray-400 italic">No comments yet.</p>
            ) : (
              <div className="space-y-3">
                {task.comments.map((c, i) => (
                  <div key={i} className="bg-gray-50 rounded-lg p-3">
                    <div className="flex items-center gap-2 mb-1">
                      <span className="text-xs font-semibold text-gray-700">{c.by}</span>
                      <span className="text-[10px] text-gray-400">{fmtDatetime(c.at)}</span>
                    </div>
                    <p className="text-sm text-gray-700">{c.text}</p>
                  </div>
                ))}
              </div>
            )}
            {!['Completed', 'Cancelled'].includes(task.status) && (
              <div className="flex gap-2 pt-2">
                <input value={comment} onChange={e => setComment(e.target.value)}
                  onKeyDown={e => e.key === 'Enter' && handleAddComment()}
                  placeholder="Add a comment…"
                  className="flex-1 text-sm border border-surface-border rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-brand-blue/30" />
                <Button onClick={handleAddComment} disabled={!comment.trim()}>Post</Button>
              </div>
            )}
          </div>
        </div>

        {/* Right column */}
        <div className="space-y-5">
          {/* Assignment card */}
          <div className="bg-white rounded-xl border border-gray-200 p-5 space-y-3">
            <h2 className="text-sm font-semibold text-gray-700 flex items-center gap-1.5"><User size={14} /> Assignment</h2>
            <InfoRow label="Assignee">
              <span className="font-medium">{task.assigneeName}</span>
              {assigneeUser?.role && <span className="ml-1 text-xs text-gray-400">({assigneeUser.role})</span>}
            </InfoRow>
            {assigneeUser?.phone && <InfoRow label="Phone">{assigneeUser.phone}</InfoRow>}
            <InfoRow label="Created by">{task.createdBy}</InfoRow>
            <InfoRow label="Created at">{fmtDatetime(task.createdAt)}</InfoRow>
            <InfoRow label="Due">
              <span className={over ? 'text-red-600 font-semibold' : ''}>{fmtDatetime(task.dueAt)}</span>
              {over && <span className="ml-1 text-xs font-semibold text-red-500">⚠ Overdue</span>}
            </InfoRow>
          </div>

          {/* History timeline */}
          <div className="bg-white rounded-xl border border-gray-200 p-5 space-y-3">
            <h2 className="text-sm font-semibold text-gray-700 flex items-center gap-1.5"><Clock size={14} /> History</h2>
            {(task.history ?? []).length === 0 ? (
              <p className="text-sm text-gray-400 italic">No history.</p>
            ) : (
              <div className="relative pl-5 space-y-3">
                <div className="absolute left-1.5 top-0 bottom-0 w-px bg-gray-100" />
                {[...(task.history ?? [])].reverse().map((h, i) => (
                  <div key={i} className="relative">
                    <div className="absolute -left-4 top-1.5 w-2 h-2 rounded-full bg-brand-blue/60" />
                    <p className="text-xs text-gray-700">{h.action}</p>
                    <p className="text-[10px] text-gray-400 mt-0.5">{h.by} · {fmtDatetime(h.at)}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Edit modal */}
      <TaskModal isOpen={editOpen} task={task} onClose={() => setEditOpen(false)} />

      {/* Mark Complete modal */}
      <Modal isOpen={completeOpen} onClose={() => setCompleteOpen(false)} title="Mark Task Complete" size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setCompleteOpen(false)}>Cancel</Button>
            <Button onClick={handleComplete} disabled={!completeRemark.trim()}>Mark Complete</Button>
          </>
        }>
        <div className="space-y-3">
          <div>
            <label className="block text-xs font-semibold text-gray-600 mb-1">Completion Remark <span className="text-red-500">*</span></label>
            <textarea rows={3} value={completeRemark} onChange={e => setCompleteRemark(e.target.value)}
              className="w-full text-sm border border-surface-border rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-brand-blue/30 resize-none" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-gray-600 mb-1">Photo (optional – file name)</label>
            <input value={completePhoto} onChange={e => setCompletePhoto(e.target.value)}
              placeholder="e.g. site_photo.jpg"
              className="w-full text-sm border border-surface-border rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-brand-blue/30" />
          </div>
        </div>
      </Modal>

      {/* On Hold modal */}
      <Modal isOpen={holdOpen} onClose={() => setHoldOpen(false)} title="Put Task On Hold" size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setHoldOpen(false)}>Cancel</Button>
            <Button onClick={handleHold} disabled={!holdReason.trim()}>Confirm</Button>
          </>
        }>
        <div>
          <label className="block text-xs font-semibold text-gray-600 mb-1">Reason <span className="text-red-500">*</span></label>
          <textarea rows={3} value={holdReason} onChange={e => setHoldReason(e.target.value)}
            className="w-full text-sm border border-surface-border rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-brand-blue/30 resize-none" />
        </div>
      </Modal>

      {/* Cancel modal */}
      <Modal isOpen={cancelOpen} onClose={() => setCancelOpen(false)} title="Cancel Task" size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setCancelOpen(false)}>Back</Button>
            <Button onClick={handleCancel} className="bg-red-600 hover:bg-red-700">Confirm Cancel</Button>
          </>
        }>
        <div className="space-y-3">
          <p className="text-sm text-gray-600">This will cancel task <span className="font-semibold">{task.id}</span>. This action cannot be undone.</p>
          <div>
            <label className="block text-xs font-semibold text-gray-600 mb-1">Reason (optional)</label>
            <textarea rows={2} value={cancelReason} onChange={e => setCancelReason(e.target.value)}
              className="w-full text-sm border border-surface-border rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-brand-blue/30 resize-none" />
          </div>
        </div>
      </Modal>

      {/* Reassign modal */}
      <Modal isOpen={reassignOpen} onClose={() => setReassignOpen(false)} title="Reassign Task" size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setReassignOpen(false)}>Cancel</Button>
            <Button onClick={handleReassign} disabled={!reassignId || reassignId === task.assigneeId}>Reassign</Button>
          </>
        }>
        <div className="space-y-3">
          <div>
            <label className="block text-xs font-semibold text-gray-600 mb-1">New Assignee <span className="text-red-500">*</span></label>
            <select value={reassignId} onChange={e => setReassignId(e.target.value)}
              className="w-full text-sm border border-surface-border rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-brand-blue/30 bg-white">
              <option value="">Select assignee…</option>
              <optgroup label="Engineers">
                {users.filter(u => u.role === 'engineer').map(u => (
                  <option key={u.id} value={u.id}>{u.name}</option>
                ))}
              </optgroup>
              <optgroup label="Other staff">
                {users.filter(u => u.role !== 'engineer').map(u => (
                  <option key={u.id} value={u.id}>{u.name}</option>
                ))}
              </optgroup>
            </select>
            {reassignId && reassignId !== task.assigneeId && (
              <p className="text-xs text-gray-400 mt-1">Currently assigned to <span className="font-medium">{task.assigneeName}</span></p>
            )}
          </div>
          <div>
            <label className="block text-xs font-semibold text-gray-600 mb-1">Note (optional)</label>
            <textarea rows={2} value={reassignNote} onChange={e => setReassignNote(e.target.value)}
              placeholder="Reason for reassignment…"
              className="w-full text-sm border border-surface-border rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-brand-blue/30 resize-none" />
          </div>
        </div>
      </Modal>

      {/* Toast */}
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 bg-gray-900 text-white text-sm px-4 py-2.5 rounded-xl shadow-lg">
          {toast}
        </div>
      )}
    </div>
  )
}
