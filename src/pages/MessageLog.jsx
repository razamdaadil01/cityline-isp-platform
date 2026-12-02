import { useState, useEffect } from 'react'
import { MessageSquare, X, Search } from 'lucide-react'
import Modal from '../components/ui/Modal'
import { getMessageLog, subscribeMessageLog } from '../data/messageLogStore'
import { EVENT_LABELS, eventLabel } from '../data/eventLabels'

const CHANNEL_COLOR = {
  SMS: 'bg-blue-100 text-blue-700',
  WhatsApp: 'bg-green-100 text-green-700',
  Email: 'bg-purple-100 text-purple-700',
}

const STATUS_COLOR = {
  'Sent': 'bg-emerald-100 text-emerald-700',
  'Skipped – DND': 'bg-amber-100 text-amber-700',
  'Skipped – no email': 'bg-orange-100 text-orange-700',
  'Skipped – channel off': 'bg-gray-100 text-gray-500',
}

const SOURCE_COLOR = {
  Trigger: 'bg-cyan-100 text-cyan-700',
  Automation: 'bg-indigo-100 text-indigo-700',
  Manual: 'bg-gray-100 text-gray-700',
  Broadcast: 'bg-pink-100 text-pink-700',
}

export default function MessageLog() {
  const [log, setLog] = useState(getMessageLog)
  const [selected, setSelected] = useState(null)
  const [filters, setFilters] = useState({ event: '', channel: '', source: '', status: '', from: '', to: '' })

  useEffect(() => subscribeMessageLog(setLog), [])

  const filtered = log.filter(m => {
    if (filters.event && m.eventKey !== filters.event) return false
    if (filters.channel && m.channel !== filters.channel) return false
    if (filters.source && m.source !== filters.source) return false
    if (filters.status && m.status !== filters.status) return false
    if (filters.from && m.time < filters.from) return false
    if (filters.to && m.time > filters.to + ' 23:59:59') return false
    return true
  })

  return (
    <div className="p-6 space-y-5 max-w-6xl mx-auto">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-gray-900">Message Log</h1>
          <p className="text-sm text-gray-500 mt-0.5">All dispatched notifications — triggers, automations, broadcasts</p>
        </div>
        <span className="text-sm text-gray-400">{filtered.length} of {log.length} entries</span>
      </div>

      {/* Filters */}
      <div className="bg-white rounded-xl border border-gray-200 p-4">
        <div className="grid grid-cols-3 gap-3 mb-3">
          <select
            value={filters.event}
            onChange={e => setFilters(f => ({ ...f, event: e.target.value }))}
            className="border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#0A8DCD]/30"
          >
            <option value="">All Events</option>
            {Object.entries(EVENT_LABELS).map(([k, v]) => (
              <option key={k} value={k}>{v}</option>
            ))}
          </select>
          <select
            value={filters.channel}
            onChange={e => setFilters(f => ({ ...f, channel: e.target.value }))}
            className="border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#0A8DCD]/30"
          >
            <option value="">All Channels</option>
            <option>SMS</option>
            <option>WhatsApp</option>
            <option>Email</option>
          </select>
          <select
            value={filters.source}
            onChange={e => setFilters(f => ({ ...f, source: e.target.value }))}
            className="border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#0A8DCD]/30"
          >
            <option value="">All Sources</option>
            <option>Trigger</option>
            <option>Automation</option>
            <option>Manual</option>
            <option>Broadcast</option>
          </select>
          <select
            value={filters.status}
            onChange={e => setFilters(f => ({ ...f, status: e.target.value }))}
            className="border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#0A8DCD]/30"
          >
            <option value="">All Statuses</option>
            <option>Sent</option>
            <option value="Skipped – DND">Skipped – DND</option>
            <option value="Skipped – no email">Skipped – no email</option>
            <option value="Skipped – channel off">Skipped – channel off</option>
          </select>
          <input
            type="date"
            value={filters.from}
            onChange={e => setFilters(f => ({ ...f, from: e.target.value }))}
            className="border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#0A8DCD]/30"
          />
          <input
            type="date"
            value={filters.to}
            onChange={e => setFilters(f => ({ ...f, to: e.target.value }))}
            className="border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#0A8DCD]/30"
          />
        </div>
      </div>

      {/* Table */}
      <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-gray-100 bg-gray-50">
              <th className="px-4 py-3 text-left font-semibold text-gray-600">Time (IST)</th>
              <th className="px-4 py-3 text-left font-semibold text-gray-600">Customer</th>
              <th className="px-4 py-3 text-left font-semibold text-gray-600">Event</th>
              <th className="px-4 py-3 text-left font-semibold text-gray-600">Channel</th>
              <th className="px-4 py-3 text-left font-semibold text-gray-600">Source</th>
              <th className="px-4 py-3 text-left font-semibold text-gray-600">Status</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map(m => (
              <tr
                key={m.id}
                className="border-b border-gray-100 hover:bg-gray-50 cursor-pointer"
                onClick={() => setSelected(m)}
              >
                <td className="px-4 py-3 font-mono text-xs text-gray-500">{m.time}</td>
                <td className="px-4 py-3">
                  <div className="font-medium text-gray-900">{m.customerName}</div>
                  <div className="text-xs text-gray-400 font-mono">{m.customerId}</div>
                </td>
                <td className="px-4 py-3 text-gray-600 text-xs">{eventLabel(m.eventKey)}</td>
                <td className="px-4 py-3">
                  <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium ${CHANNEL_COLOR[m.channel] ?? 'bg-gray-100 text-gray-700'}`}>
                    {m.channel}
                  </span>
                </td>
                <td className="px-4 py-3">
                  <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium ${SOURCE_COLOR[m.source] ?? 'bg-gray-100 text-gray-700'}`}>
                    {m.source}
                  </span>
                </td>
                <td className="px-4 py-3">
                  <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium ${STATUS_COLOR[m.status] ?? 'bg-gray-100 text-gray-700'}`}>
                    {m.status}
                  </span>
                </td>
              </tr>
            ))}
            {filtered.length === 0 && (
              <tr><td colSpan={6} className="px-4 py-10 text-center text-gray-400">No messages found.</td></tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Detail Modal */}
      <Modal isOpen={!!selected} onClose={() => setSelected(null)} title="Message Detail" size="md">
        {selected && (
          <div className="space-y-4 p-1">
            <div className="grid grid-cols-2 gap-3 text-sm">
              <div><span className="text-gray-500">Time (IST):</span> <span className="font-mono">{selected.time}</span></div>
              <div><span className="text-gray-500">ID:</span> <span className="font-mono">{selected.id}</span></div>
              <div><span className="text-gray-500">Customer:</span> {selected.customerName} <span className="text-gray-400 font-mono text-xs">({selected.customerId})</span></div>
              <div><span className="text-gray-500">Event:</span> {eventLabel(selected.eventKey)}</div>
              <div>
                <span className="text-gray-500">Channel:</span>{' '}
                <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium ${CHANNEL_COLOR[selected.channel] ?? 'bg-gray-100 text-gray-700'}`}>{selected.channel}</span>
              </div>
              <div>
                <span className="text-gray-500">Status:</span>{' '}
                <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium ${STATUS_COLOR[selected.status] ?? 'bg-gray-100 text-gray-700'}`}>{selected.status}</span>
              </div>
              <div>
                <span className="text-gray-500">Source:</span>{' '}
                <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium ${SOURCE_COLOR[selected.source] ?? 'bg-gray-100 text-gray-700'}`}>{selected.source}</span>
              </div>
            </div>
            {selected.subject && (
              <div>
                <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1">Subject</p>
                <p className="text-sm text-gray-800 bg-gray-50 rounded-lg px-3 py-2">{selected.subject}</p>
              </div>
            )}
            <div>
              <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1">Message Body</p>
              <pre className="text-sm text-gray-800 whitespace-pre-wrap font-sans bg-gray-50 rounded-lg px-3 py-2 max-h-60 overflow-y-auto">
                {selected.body || <span className="text-gray-400 italic">No body (skipped)</span>}
              </pre>
            </div>
          </div>
        )}
      </Modal>
    </div>
  )
}
