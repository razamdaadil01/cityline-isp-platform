import { useState, useEffect } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { CheckCircle2, AlertCircle } from 'lucide-react'
import { getFormModules, subscribeFormModules } from '../data/customFormStore'
import { saveTicket, nextTicketNumber, computeSlaDeadline } from '../data/ticketsStore'
import { saveLead, nextSalesLeadId } from '../data/leadsStore'
import { getAllCustomers } from '../data/customersData'
import { dispatchNotification } from '../utils/notificationDispatch'
import { logAudit } from '../data/auditLogStore'

const FIELD_TYPE_ICON = {}

export default function FormSubmit() {
  const { moduleKey } = useParams()
  const navigate = useNavigate()
  const [modules, setModules] = useState(getFormModules)
  const [values, setValues] = useState({})
  const [submitted, setSubmitted] = useState(false)
  const [result, setResult] = useState(null)
  const [errors, setErrors] = useState({})

  useEffect(() => subscribeFormModules(setModules), [])

  const mod = modules[moduleKey]

  if (!mod) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <div className="text-center">
          <AlertCircle size={48} className="text-gray-300 mx-auto mb-3" />
          <h2 className="text-lg font-semibold text-gray-700">Form not found</h2>
          <p className="text-sm text-gray-500 mt-1">The form <span className="font-mono">{moduleKey}</span> does not exist.</p>
        </div>
      </div>
    )
  }

  function validate() {
    const errs = {}
    mod.fields.forEach(field => {
      if (field.required && !values[field.id]?.trim()) {
        errs[field.id] = `${field.label} is required`
      }
    })
    return errs
  }

  function handleSubmit(e) {
    e.preventDefault()
    const errs = validate()
    if (Object.keys(errs).length > 0) { setErrors(errs); return }

    const now = new Date().toISOString()
    const istNow = new Date(Date.now() + 5.5 * 60 * 60 * 1000).toISOString().replace('T', ' ').slice(0, 19)

    if (moduleKey === 'complaint') {
      const customerId = values['cf-1']?.trim() ?? ''
      const name = values['cf-2']?.trim() ?? 'Unknown'
      const phone = values['cf-3']?.trim() ?? ''
      const category = values['cf-4'] ?? 'Other'
      const description = values['cf-5']?.trim() ?? ''

      const ticketId = nextTicketNumber()
      const ticket = {
        id: ticketId,
        customerName: name,
        phone,
        accountNumber: customerId,
        customerId,
        category,
        subcategory: '',
        priority: 'P3',
        status: 'New',
        assignedAgent: null,
        assignedTechnician: null,
        createdAt: now,
        updatedAt: now,
        slaDeadline: computeSlaDeadline(now, 'P3', null),
        description,
        contactMethod: values['cf-6'] ?? 'Portal',
        activityLog: [{ time: now, actor: 'Customer', action: 'Ticket submitted via web form' }],
        communicationLog: [{ time: now, actor: 'System', channel: 'Portal', text: 'Ticket submitted via complaint form.' }],
        internalNotesLog: [],
        attachments: [],
        resolution: null,
        duplicateOf: null,
        reopened: false,
      }
      saveTicket(ticket)

      const customer = getAllCustomers().find(c => c.id === customerId)
      if (customer) {
        dispatchNotification('ticketCreated', customer, { ticket_id: ticketId, category, description }, 'Trigger')
      }

      logAudit({ module: 'Support', action: 'Create', details: `Ticket ${ticketId} created via complaint form — ${name} (${customerId})`, customerId })
      setResult({ type: 'success', title: 'Complaint Submitted', message: `Your ticket ID is ${ticketId}. Our team will contact you shortly.` })

    } else if (moduleKey === 'installationRequest') {
      const name = values['ir-1']?.trim() ?? 'Unknown'
      const phone = values['ir-2']?.trim() ?? ''
      const email = values['ir-3']?.trim() ?? ''
      const area = values['ir-4']?.trim() ?? ''
      const plan = values['ir-6'] ?? ''

      const leadId = nextSalesLeadId()
      const lead = {
        id: leadId,
        name,
        phone,
        email,
        area,
        address: values['ir-5']?.trim() ?? '',
        plan,
        source: 'Web Form',
        status: 'New',
        createdAt: now,
        notes: values['ir-8']?.trim() ?? '',
        preferredDate: values['ir-7'] ?? '',
        stage: 'New',
        pipelineId: 'B2C',
      }
      saveLead(lead)

      logAudit({ module: 'Sales', action: 'Create', details: `Lead ${leadId} created via installation request form — ${name} (${phone})` })
      setResult({ type: 'success', title: 'Request Submitted', message: `Thank you! Your installation request has been received. Our team will reach out to you at ${phone}.` })
    }

    setSubmitted(true)
  }

  if (submitted && result) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50 p-6">
        <div className="bg-white rounded-2xl shadow-lg border border-gray-200 p-8 max-w-md w-full text-center">
          <CheckCircle2 size={48} className="text-emerald-500 mx-auto mb-4" />
          <h2 className="text-xl font-bold text-gray-900 mb-2">{result.title}</h2>
          <p className="text-sm text-gray-600">{result.message}</p>
          <button
            onClick={() => { setSubmitted(false); setValues({}); setResult(null); setErrors({}) }}
            className="mt-6 px-4 py-2 bg-brand-blue text-white rounded-lg text-sm font-medium hover:bg-opacity-90 transition-colors"
          >
            Submit Another
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-gray-50 py-10 px-4">
      <div className="max-w-lg mx-auto">
        <div className="bg-white rounded-2xl shadow-sm border border-gray-200 overflow-hidden">
          <div className="bg-brand-blue px-6 py-5">
            <h1 className="text-lg font-bold text-white">{mod.name}</h1>
            <p className="text-sm text-blue-200 mt-0.5">Please fill in all required fields</p>
          </div>
          <form onSubmit={handleSubmit} className="p-6 space-y-4">
            {mod.fields.map(field => (
              <div key={field.id}>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  {field.label}
                  {field.required && <span className="text-red-500 ml-0.5">*</span>}
                </label>
                {field.type === 'Textarea' ? (
                  <textarea
                    value={values[field.id] ?? ''}
                    onChange={e => setValues(v => ({ ...v, [field.id]: e.target.value }))}
                    placeholder={field.placeholder}
                    rows={3}
                    className="w-full border border-gray-200 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#0A8DCD]/30 resize-none"
                  />
                ) : field.type === 'Dropdown' ? (
                  <select
                    value={values[field.id] ?? ''}
                    onChange={e => setValues(v => ({ ...v, [field.id]: e.target.value }))}
                    className="w-full border border-gray-200 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#0A8DCD]/30"
                  >
                    <option value="">Select…</option>
                    {(field.options ?? []).map(opt => <option key={opt} value={opt}>{opt}</option>)}
                  </select>
                ) : field.type === 'Yes/No Toggle' ? (
                  <div className="flex items-center gap-3">
                    {['Yes', 'No'].map(opt => (
                      <label key={opt} className="flex items-center gap-2 text-sm cursor-pointer">
                        <input type="radio" name={field.id} value={opt} checked={values[field.id] === opt}
                          onChange={() => setValues(v => ({ ...v, [field.id]: opt }))} />
                        {opt}
                      </label>
                    ))}
                  </div>
                ) : field.type === 'File Upload' ? (
                  <input type="file" onChange={e => setValues(v => ({ ...v, [field.id]: e.target.files[0]?.name ?? '' }))}
                    className="w-full text-sm text-gray-500 file:mr-3 file:py-2 file:px-3 file:rounded-lg file:border-0 file:text-sm file:font-medium file:bg-brand-blue/10 file:text-brand-blue hover:file:bg-brand-blue/20" />
                ) : (
                  <input
                    type={field.type === 'Email' ? 'email' : field.type === 'Number' ? 'number' : field.type === 'Date' ? 'date' : 'text'}
                    value={values[field.id] ?? ''}
                    onChange={e => setValues(v => ({ ...v, [field.id]: e.target.value }))}
                    placeholder={field.placeholder}
                    className="w-full border border-gray-200 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#0A8DCD]/30"
                  />
                )}
                {errors[field.id] && <p className="text-xs text-red-500 mt-1">{errors[field.id]}</p>}
              </div>
            ))}
            <button
              type="submit"
              className="w-full bg-brand-blue text-white rounded-lg py-2.5 text-sm font-semibold hover:bg-opacity-90 transition-colors mt-2"
            >
              Submit
            </button>
          </form>
        </div>
      </div>
    </div>
  )
}
