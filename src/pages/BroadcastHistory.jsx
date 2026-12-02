import { useState, useEffect } from 'react'
import { ChevronRight } from 'lucide-react'
import Modal from '../components/ui/Modal'
import { getBroadcasts, subscribeBroadcasts } from '../data/broadcastsStore'

const CHANNEL_COLOR = {
  SMS:      'bg-blue-100 text-blue-700',
  WhatsApp: 'bg-green-100 text-green-700',
  Email:    'bg-purple-100 text-purple-700',
}
const TYPE_COLOR = {
  Promotional:   'bg-orange-100 text-orange-700',
  Transactional: 'bg-teal-100 text-teal-700',
}

export default function BroadcastHistory() {
  const [broadcasts, setBroadcasts] = useState(getBroadcasts)
  const [filterChannel, setFilterChannel] = useState('')
  const [filterFrom, setFilterFrom]       = useState('')
  const [filterTo, setFilterTo]           = useState('')
  const [selected, setSelected]           = useState(null)

  useEffect(() => subscribeBroadcasts(setBroadcasts), [])

  const filtered = broadcasts
    .filter(b => {
      if (filterChannel && b.channel !== filterChannel) return false
      if (filterFrom && b.date < filterFrom) return false
      if (filterTo   && b.date > filterTo + ' 23:59:59') return false
      return true
    })
    .sort((a, b) => b.date.localeCompare(a.date))

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      <h1 className="text-xl font-semibold text-gray-900">Broadcast History</h1>

      {/* Filter bar */}
      <div className="bg-white rounded-xl border border-surface-border p-4 flex flex-wrap gap-3 items-end">
        <div>
          <label className="block text-xs font-medium text-gray-500 mb-1">Channel</label>
          <select
            value={filterChannel}
            onChange={e => setFilterChannel(e.target.value)}
            className="border border-gray-200 rounded-lg px-3 py-1.5 text-sm text-gray-700 focus:outline-none focus:ring-1 focus:ring-brand-blue"
          >
            <option value="">All channels</option>
            <option>SMS</option>
            <option>WhatsApp</option>
            <option>Email</option>
          </select>
        </div>
        <div>
          <label className="block text-xs font-medium text-gray-500 mb-1">From</label>
          <input
            type="date" value={filterFrom} onChange={e => setFilterFrom(e.target.value)}
            className="border border-gray-200 rounded-lg px-3 py-1.5 text-sm text-gray-700 focus:outline-none focus:ring-1 focus:ring-brand-blue"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-gray-500 mb-1">To</label>
          <input
            type="date" value={filterTo} onChange={e => setFilterTo(e.target.value)}
            className="border border-gray-200 rounded-lg px-3 py-1.5 text-sm text-gray-700 focus:outline-none focus:ring-1 focus:ring-brand-blue"
          />
        </div>
        {(filterChannel || filterFrom || filterTo) && (
          <button
            onClick={() => { setFilterChannel(''); setFilterFrom(''); setFilterTo('') }}
            className="text-sm text-brand-blue hover:underline pb-1.5"
          >
            Clear
          </button>
        )}
      </div>

      {/* Table */}
      <div className="bg-white rounded-xl border border-surface-border overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 border-b border-gray-100">
            <tr>
              <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider">Date / Time</th>
              <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider">Channel</th>
              <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider">Template</th>
              <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider">Type</th>
              <th className="px-4 py-3 text-right text-xs font-semibold text-gray-500 uppercase tracking-wider">Sent</th>
              <th className="px-4 py-3 text-right text-xs font-semibold text-gray-500 uppercase tracking-wider">Skipped (DND)</th>
              <th className="px-4 py-3 text-right text-xs font-semibold text-gray-500 uppercase tracking-wider">Skipped (No Email)</th>
              <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider">Sent By</th>
              <th className="px-4 py-3 w-8"></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-50">
            {filtered.length === 0 && (
              <tr>
                <td colSpan={9} className="px-4 py-10 text-center text-gray-400 text-sm">
                  No broadcasts found.
                </td>
              </tr>
            )}
            {filtered.map(b => (
              <tr
                key={b.id}
                onClick={() => setSelected(b)}
                className="hover:bg-gray-50 cursor-pointer transition-colors"
              >
                <td className="px-4 py-3 text-gray-700 whitespace-nowrap font-mono text-xs">{b.date}</td>
                <td className="px-4 py-3">
                  <span className={`inline-flex px-2 py-0.5 rounded-full text-xs font-medium ${CHANNEL_COLOR[b.channel] ?? 'bg-gray-100 text-gray-600'}`}>
                    {b.channel}
                  </span>
                </td>
                <td className="px-4 py-3 text-gray-800 font-medium">{b.templateName}</td>
                <td className="px-4 py-3">
                  {b.messageType ? (
                    <span className={`inline-flex px-2 py-0.5 rounded-full text-xs font-medium ${TYPE_COLOR[b.messageType] ?? 'bg-gray-100 text-gray-600'}`}>
                      {b.messageType}
                    </span>
                  ) : <span className="text-gray-400">—</span>}
                </td>
                <td className="px-4 py-3 text-right text-green-700 font-semibold">{b.sentCount}</td>
                <td className="px-4 py-3 text-right">
                  {b.skippedDnd > 0
                    ? <span className="text-red-500 font-medium">{b.skippedDnd}</span>
                    : <span className="text-gray-300">—</span>}
                </td>
                <td className="px-4 py-3 text-right">
                  {b.skippedNoEmail > 0
                    ? <span className="text-amber-600 font-medium">{b.skippedNoEmail}</span>
                    : <span className="text-gray-300">—</span>}
                </td>
                <td className="px-4 py-3 text-gray-500 text-xs">{b.sentBy}</td>
                <td className="px-4 py-3 text-gray-300"><ChevronRight size={16} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <BroadcastDetailModal broadcast={selected} onClose={() => setSelected(null)} />
    </div>
  )
}

function BroadcastDetailModal({ broadcast, onClose }) {
  if (!broadcast) return null
  const { id, date, channel, templateName, messageType, message, sentCount, skippedDnd, skippedNoEmail, sentBy, recipients = [] } = broadcast
  const sent         = recipients.filter(r => !r.skipped)
  const dndSkipped   = recipients.filter(r => r.skipped && r.skipReason === 'DND')
  const emailSkipped = recipients.filter(r => r.skipped && r.skipReason === 'No email')

  return (
    <Modal isOpen onClose={onClose} title={`${templateName} — ${date}`} size="xl">
      <div className="space-y-5">
        {/* Meta grid */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-sm">
          <div>
            <p className="text-gray-400 text-xs uppercase tracking-wide mb-0.5">Channel</p>
            <span className={`inline-flex px-2 py-0.5 rounded-full text-xs font-medium ${CHANNEL_COLOR[channel] ?? 'bg-gray-100 text-gray-600'}`}>{channel}</span>
          </div>
          <div>
            <p className="text-gray-400 text-xs uppercase tracking-wide mb-0.5">Type</p>
            {messageType
              ? <span className={`inline-flex px-2 py-0.5 rounded-full text-xs font-medium ${TYPE_COLOR[messageType] ?? 'bg-gray-100 text-gray-600'}`}>{messageType}</span>
              : <p className="font-medium text-gray-400">—</p>}
          </div>
          <div>
            <p className="text-gray-400 text-xs uppercase tracking-wide mb-0.5">Sent By</p>
            <p className="font-medium text-gray-800">{sentBy}</p>
          </div>
          <div>
            <p className="text-gray-400 text-xs uppercase tracking-wide mb-0.5">Broadcast ID</p>
            <p className="font-mono text-xs text-gray-600">{id}</p>
          </div>
        </div>

        {/* Message */}
        <div>
          <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">Message</p>
          <pre className="bg-gray-50 rounded-lg p-4 text-sm text-gray-800 whitespace-pre-wrap font-sans border border-gray-100 leading-relaxed">{message}</pre>
        </div>

        {/* Summary tiles */}
        <div className="grid grid-cols-3 gap-3">
          <div className="bg-green-50 rounded-xl p-3 text-center">
            <p className="text-2xl font-bold text-green-700">{sentCount}</p>
            <p className="text-xs text-green-600 mt-0.5">Sent</p>
          </div>
          <div className="bg-red-50 rounded-xl p-3 text-center">
            <p className="text-2xl font-bold text-red-500">{skippedDnd}</p>
            <p className="text-xs text-red-400 mt-0.5">Skipped – DND</p>
          </div>
          <div className="bg-amber-50 rounded-xl p-3 text-center">
            <p className="text-2xl font-bold text-amber-600">{skippedNoEmail}</p>
            <p className="text-xs text-amber-500 mt-0.5">Skipped – No Email</p>
          </div>
        </div>

        {/* Recipient list */}
        {recipients.length > 0 && (
          <div>
            <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">
              Recipients ({recipients.length})
            </p>
            <div className="border border-gray-100 rounded-xl overflow-hidden">
              <table className="w-full text-xs">
                <thead className="bg-gray-50 border-b border-gray-100">
                  <tr>
                    <th className="px-3 py-2 text-left text-gray-500 font-semibold">Customer</th>
                    <th className="px-3 py-2 text-left text-gray-500 font-semibold">ID</th>
                    <th className="px-3 py-2 text-left text-gray-500 font-semibold">Contact</th>
                    <th className="px-3 py-2 text-left text-gray-500 font-semibold">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-50">
                  {sent.map(r => (
                    <tr key={r.customerId}>
                      <td className="px-3 py-2 font-medium text-gray-800">{r.name}</td>
                      <td className="px-3 py-2 text-gray-400 font-mono">{r.customerId}</td>
                      <td className="px-3 py-2 text-gray-500">{r.email || r.phone}</td>
                      <td className="px-3 py-2">
                        <span className="inline-flex px-2 py-0.5 rounded-full bg-green-100 text-green-700 font-medium">Sent</span>
                      </td>
                    </tr>
                  ))}
                  {dndSkipped.map(r => (
                    <tr key={r.customerId} className="bg-red-50/40">
                      <td className="px-3 py-2 font-medium text-gray-700">{r.name}</td>
                      <td className="px-3 py-2 text-gray-400 font-mono">{r.customerId}</td>
                      <td className="px-3 py-2 text-gray-400">{r.phone}</td>
                      <td className="px-3 py-2">
                        <span className="inline-flex px-2 py-0.5 rounded-full bg-red-100 text-red-600 font-medium">Skipped – DND</span>
                      </td>
                    </tr>
                  ))}
                  {emailSkipped.map(r => (
                    <tr key={r.customerId} className="bg-amber-50/40">
                      <td className="px-3 py-2 font-medium text-gray-700">{r.name}</td>
                      <td className="px-3 py-2 text-gray-400 font-mono">{r.customerId}</td>
                      <td className="px-3 py-2 text-gray-400">{r.phone}</td>
                      <td className="px-3 py-2">
                        <span className="inline-flex px-2 py-0.5 rounded-full bg-amber-100 text-amber-700 font-medium">Skipped – No email</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </Modal>
  )
}
