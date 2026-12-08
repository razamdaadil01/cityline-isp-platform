import { useState, useEffect } from 'react'
import { Search, X, Plus } from 'lucide-react'
import Modal from '../ui/Modal'
import Button from '../ui/Button'
import { saveTask, updateTask, getLinkLabel, TASK_TYPES, TASK_PRIORITIES } from '../../data/tasksStore'
import { getActiveUsers } from '../../data/userStore'
import { getAllCustomers } from '../../data/customersData'
import { getLeads } from '../../data/leadsStore'
import { getTickets } from '../../data/ticketsStore'

const CURRENT_USER = 'Admin User'

function minDt() {
  const d = new Date()
  d.setSeconds(0, 0)
  return d.toISOString().slice(0, 16)
}

function userRole(u) {
  if (u.role === 'engineer') return 'Field Engineer'
  if (u.role === 'admin' || u.role === 'super_admin') return 'Admin'
  if (u.role === 'support') return 'Support'
  if (u.role === 'billing') return 'Billing'
  return u.role ?? '—'
}

export default function TaskModal({ isOpen, task, onClose, onCreated, defaultLink, defaultLocation }) {
  const isEdit = !!task
  const users = getActiveUsers()
  const engineers = users.filter(u => u.role === 'engineer')
  const others = users.filter(u => u.role !== 'engineer')
  const sortedUsers = [...engineers, ...others]

  const initLinkType = task?.link?.type ?? defaultLink?.type ?? ''
  const initLinkId   = task?.link?.id   ?? defaultLink?.id   ?? ''

  const [title, setTitle] = useState(task?.title ?? '')
  const [type, setType] = useState(task?.type ?? 'Collection')
  const [priority, setPriority] = useState(task?.priority ?? 'Medium')
  const [assigneeId, setAssigneeId] = useState(task?.assigneeId ?? '')
  const [dueAt, setDueAt] = useState(task?.dueAt ? new Date(task.dueAt).toISOString().slice(0, 16) : '')
  const [linkType, setLinkType] = useState(initLinkType)
  const [linkId, setLinkId] = useState(initLinkId)
  const [linkSearch, setLinkSearch] = useState(
    task?.link ? (getLinkLabel(task.link) ?? '') :
    defaultLink ? (getLinkLabel(defaultLink) ?? '') : ''
  )
  const [location, setLocation] = useState(task?.location ?? defaultLocation ?? '')
  const [description, setDescription] = useState(task?.description ?? '')
  const [attachments, setAttachments] = useState(task?.attachments ?? [])
  const [attInput, setAttInput] = useState('')
  const [errors, setErrors] = useState({})

  useEffect(() => {
    if (!isEdit) return
    setTitle(task.title ?? '')
    setType(task.type ?? 'Collection')
    setPriority(task.priority ?? 'Medium')
    setAssigneeId(task.assigneeId ?? '')
    setDueAt(task.dueAt ? new Date(task.dueAt).toISOString().slice(0, 16) : '')
    setLinkType(task.link?.type ?? '')
    setLinkId(task.link?.id ?? '')
    setLinkSearch(task.link ? (getLinkLabel(task.link) ?? '') : '')
    setLocation(task.location ?? '')
    setDescription(task.description ?? '')
    setAttachments(task.attachments ?? [])
  }, [task, isEdit])

  // Auto-prefill location from customer when linked
  useEffect(() => {
    if (linkType === 'customer' && linkId && !location) {
      const c = getAllCustomers().find(x => x.id === linkId)
      if (c) setLocation([c.area, c.city].filter(Boolean).join(', '))
    }
  }, [linkType, linkId])

  // Link picker options
  const linkOptions = (() => {
    if (linkType === 'customer') return getAllCustomers().map(c => ({ id: c.id, label: `${c.name} (${c.id})` }))
    if (linkType === 'lead') return getLeads().map(l => ({ id: l.id, label: `${l.name}${l.companyName ? ' – ' + l.companyName : ''} (${l.id})` }))
    if (linkType === 'ticket') return getTickets().map(t => ({ id: t.id, label: `${t.id}${t.subject || t.customerName ? ' – ' + (t.subject || t.customerName) : ''}` }))
    return []
  })()

  const filteredLinkOptions = linkOptions.filter(o =>
    !linkSearch || o.label.toLowerCase().includes(linkSearch.toLowerCase())
  ).slice(0, 20)

  function validate() {
    const e = {}
    if (!title.trim()) e.title = 'Title is required'
    if (!type) e.type = 'Type is required'
    if (!assigneeId) e.assigneeId = 'Assignee is required'
    if (!dueAt) e.dueAt = 'Due date/time is required'
    else if (!isEdit && dueAt < minDt()) e.dueAt = 'Due date/time cannot be in the past'
    return e
  }

  function handleSave() {
    const e = validate()
    setErrors(e)
    if (Object.keys(e).length > 0) return

    const assignee = sortedUsers.find(u => u.id === assigneeId)
    const selectedLink = linkType && linkId
      ? { type: linkType, id: linkId, label: linkOptions.find(o => o.id === linkId)?.label ?? linkId }
      : null

    const payload = {
      title: title.trim(),
      type,
      priority,
      assigneeId,
      assigneeName: assignee?.name ?? assigneeId,
      dueAt: new Date(dueAt).toISOString(),
      link: selectedLink,
      location: location.trim() || null,
      description: description.trim(),
      attachments,
      createdBy: CURRENT_USER,
      updatedBy: CURRENT_USER,
    }

    if (isEdit) {
      updateTask(task.id, payload)
    } else {
      const created = saveTask(payload)
      onCreated?.(created)
    }
    onClose()
  }

  function addAttachment() {
    const name = attInput.trim()
    if (!name) return
    setAttachments(a => [...a, { name, size: 0 }])
    setAttInput('')
  }

  function removeAttachment(i) {
    setAttachments(a => a.filter((_, idx) => idx !== i))
  }

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={isEdit ? `Edit Task – ${task.id}` : 'Create Task'} size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button onClick={handleSave}>{isEdit ? 'Save Changes' : 'Create Task'}</Button>
        </>
      }>
      <div className="space-y-4 py-1">
        {/* Title */}
        <div>
          <label className="block text-xs font-semibold text-gray-600 mb-1">Title <span className="text-red-500">*</span></label>
          <input value={title} onChange={e => setTitle(e.target.value)}
            className={`w-full text-sm border rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-brand-blue/30 ${errors.title ? 'border-red-400' : 'border-surface-border'}`} />
          {errors.title && <p className="text-xs text-red-500 mt-0.5">{errors.title}</p>}
        </div>

        <div className="grid grid-cols-2 gap-4">
          {/* Type */}
          <div>
            <label className="block text-xs font-semibold text-gray-600 mb-1">Type <span className="text-red-500">*</span></label>
            <select value={type} onChange={e => setType(e.target.value)}
              className={`w-full text-sm border rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-brand-blue/30 bg-white ${errors.type ? 'border-red-400' : 'border-surface-border'}`}>
              {TASK_TYPES.map(t => <option key={t}>{t}</option>)}
            </select>
          </div>
          {/* Priority */}
          <div>
            <label className="block text-xs font-semibold text-gray-600 mb-1">Priority</label>
            <select value={priority} onChange={e => setPriority(e.target.value)}
              className="w-full text-sm border border-surface-border rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-brand-blue/30 bg-white">
              {TASK_PRIORITIES.map(p => <option key={p}>{p}</option>)}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-4">
          {/* Assignee */}
          <div>
            <label className="block text-xs font-semibold text-gray-600 mb-1">Assign To <span className="text-red-500">*</span></label>
            <select value={assigneeId} onChange={e => setAssigneeId(e.target.value)}
              className={`w-full text-sm border rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-brand-blue/30 bg-white ${errors.assigneeId ? 'border-red-400' : 'border-surface-border'}`}>
              <option value="">Select assignee…</option>
              <optgroup label="Field Engineers">
                {engineers.map(u => <option key={u.id} value={u.id}>{u.name} · {userRole(u)}</option>)}
              </optgroup>
              <optgroup label="Other Staff">
                {others.map(u => <option key={u.id} value={u.id}>{u.name} · {userRole(u)}</option>)}
              </optgroup>
            </select>
            {errors.assigneeId && <p className="text-xs text-red-500 mt-0.5">{errors.assigneeId}</p>}
          </div>
          {/* Due date/time */}
          <div>
            <label className="block text-xs font-semibold text-gray-600 mb-1">Due Date & Time <span className="text-red-500">*</span></label>
            <input type="datetime-local" value={dueAt} onChange={e => setDueAt(e.target.value)}
              min={!isEdit ? minDt() : undefined}
              className={`w-full text-sm border rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-brand-blue/30 bg-white ${errors.dueAt ? 'border-red-400' : 'border-surface-border'}`} />
            {errors.dueAt && <p className="text-xs text-red-500 mt-0.5">{errors.dueAt}</p>}
          </div>
        </div>

        {/* Link to */}
        <div>
          <label className="block text-xs font-semibold text-gray-600 mb-1">Link To (optional)</label>
          <div className="flex gap-2">
            <select value={linkType} onChange={e => { setLinkType(e.target.value); setLinkId(''); setLinkSearch('') }}
              className="w-36 text-sm border border-surface-border rounded-lg px-2 py-2 focus:outline-none focus:ring-2 focus:ring-brand-blue/30 bg-white shrink-0">
              <option value="">None</option>
              <option value="customer">Customer</option>
              <option value="lead">Lead</option>
              <option value="ticket">Ticket</option>
            </select>
            {linkType && (
              <div className="relative flex-1">
                <input value={linkSearch} onChange={e => { setLinkSearch(e.target.value); setLinkId('') }}
                  placeholder={`Search ${linkType}…`}
                  className="w-full text-sm border border-surface-border rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-brand-blue/30" />
                {linkSearch && !linkId && filteredLinkOptions.length > 0 && (
                  <div className="absolute top-full left-0 right-0 mt-1 bg-white border border-gray-200 rounded-lg shadow-lg z-30 max-h-48 overflow-y-auto">
                    {filteredLinkOptions.map(o => (
                      <button key={o.id} className="w-full text-left px-3 py-2 text-sm hover:bg-gray-50 truncate"
                        onClick={() => { setLinkId(o.id); setLinkSearch(o.label) }}>
                        {o.label}
                      </button>
                    ))}
                  </div>
                )}
                {linkId && (
                  <button onClick={() => { setLinkId(''); setLinkSearch('') }}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600">
                    <X size={14} />
                  </button>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Location */}
        <div>
          <label className="block text-xs font-semibold text-gray-600 mb-1">Location</label>
          <input value={location} onChange={e => setLocation(e.target.value)} placeholder="e.g. Koramangala, Bangalore"
            className="w-full text-sm border border-surface-border rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-brand-blue/30" />
        </div>

        {/* Description */}
        <div>
          <label className="block text-xs font-semibold text-gray-600 mb-1">Description</label>
          <textarea rows={3} value={description} onChange={e => setDescription(e.target.value)}
            className="w-full text-sm border border-surface-border rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-brand-blue/30 resize-none" />
        </div>

        {/* Attachments */}
        <div>
          <label className="block text-xs font-semibold text-gray-600 mb-1">Attachments (file names)</label>
          <div className="flex gap-2">
            <input value={attInput} onChange={e => setAttInput(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && (e.preventDefault(), addAttachment())}
              placeholder="filename.pdf"
              className="flex-1 text-sm border border-surface-border rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-brand-blue/30" />
            <button onClick={addAttachment}
              className="px-3 py-2 bg-gray-100 hover:bg-gray-200 rounded-lg text-gray-600 text-sm flex items-center gap-1">
              <Plus size={14} /> Add
            </button>
          </div>
          {attachments.length > 0 && (
            <div className="mt-2 space-y-1">
              {attachments.map((a, i) => (
                <div key={i} className="flex items-center gap-2 text-sm bg-gray-50 rounded-lg px-3 py-1.5">
                  <span className="flex-1 text-gray-700">{a.name}</span>
                  <button onClick={() => removeAttachment(i)} className="text-gray-400 hover:text-red-500">
                    <X size={13} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </Modal>
  )
}
