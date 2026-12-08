import { useState, useEffect } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { CheckCircle2, AlertCircle } from 'lucide-react'
import { getFormModules, subscribeFormModules } from '../data/customFormStore'
import { saveTicket, nextTicketNumber, computeSlaDeadline } from '../data/ticketsStore'
import { saveLead, nextSalesLeadId, getLeads } from '../data/leadsStore'
import { getAllCustomers } from '../data/customersData'
import { dispatchNotification } from '../utils/notificationDispatch'
import { logAudit } from '../data/auditLogStore'
import { getStates, getDistricts, getAreasList, getLocalities, getLocalityInfo } from '../data/areaMappingStore'
import { getPlans } from '../data/packagesStore'
import { getSalesExecutivesByBranch, getUsers } from '../data/userStore'

function InstallationRequestForm({ mod }) {
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [email, setEmail] = useState('')
  const [address, setAddress] = useState('')
  const [notes, setNotes] = useState('')
  const [connType, setConnType] = useState('')
  const [selState, setSelState] = useState('')
  const [selDistrict, setSelDistrict] = useState('')
  const [selArea, setSelArea] = useState('')
  const [selLocality, setSelLocality] = useState('')
  const [selPlan, setSelPlan] = useState('')
  const [consent, setConsent] = useState(false)
  const [errors, setErrors] = useState({})
  const [submitted, setSubmitted] = useState(false)
  const [result, setResult] = useState(null)

  const states = getStates()
  const districts = selState ? getDistricts(selState) : []
  const areas = selState && selDistrict ? getAreasList(selState, selDistrict) : []
  const localities = selState && selDistrict && selArea ? getLocalities(selState, selDistrict, selArea) : []
  const localityInfo = selLocality ? getLocalityInfo(selState, selDistrict, selArea, selLocality) : null

  const allPlans = getPlans()
  const filteredPlans = connType
    ? allPlans.filter(p => p.status === 'Active' && (connType === 'Business' ? p.zone === 'Enterprise' : p.zone === 'Residential'))
    : []

  function validate() {
    const errs = {}
    if (!name.trim()) errs.name = 'Name is required'
    if (!phone.trim() || !/^\d{10}$/.test(phone.trim())) errs.phone = 'Valid 10-digit mobile number is required'
    if (!connType) errs.connType = 'Connection type is required'
    if (!selState) errs.selState = 'State is required'
    if (!selDistrict) errs.selDistrict = 'District is required'
    if (!selArea) errs.selArea = 'Area is required'
    if (!selLocality) errs.selLocality = 'Locality is required'
    if (!selPlan) errs.selPlan = 'Please select a plan'
    if (!consent) errs.consent = 'Please accept the consent checkbox to submit'
    return errs
  }

  function handleSubmit(e) {
    e.preventDefault()
    const errs = validate()
    if (Object.keys(errs).length > 0) { setErrors(errs); return }

    const now = new Date().toISOString()
    const cleanPhone = phone.trim()

    // Duplicate open lead check — merge note instead of creating duplicate
    const openLead = getLeads().find(l => l.phone === cleanPhone && !['Won', 'Lost'].includes(l.stage))
    if (openLead) {
      const noteEntry = {
        id: Date.now(),
        icon: '🌐',
        text: `New website enquiry: ${connType} connection — ${selPlan}, ${selLocality}, ${selArea}.`,
        user: 'Website',
        time: 'just now',
      }
      saveLead({ ...openLead, activityLog: [noteEntry, ...(openLead.activityLog ?? [])] })
      logAudit({ module: 'Sales', action: 'Edit', details: `Website enquiry merged into existing open lead ${openLead.id} (${openLead.name}) — phone ${cleanPhone}` })
      setResult({ type: 'duplicate', leadId: openLead.id })
      setSubmitted(true)
      return
    }

    // Existing customer detection
    const existingCustomer = getAllCustomers().find(c => c.phone === cleanPhone || c.mobile === cleanPhone)

    // Auto-assign sales exec — round-robin across website leads so far.
    // Primary: exact branchCode match. Fallback: any active user covering another
    // branch in the same area (same state/district/area locality siblings).
    const execList = (() => {
      if (localityInfo?.branchCode) {
        const primary = getSalesExecutivesByBranch(localityInfo.branchCode)
        if (primary.length > 0) return primary
      }
      if (selState && selDistrict && selArea) {
        const siblingBranches = new Set(
          getLocalities(selState, selDistrict, selArea)
            .map(loc => getLocalityInfo(selState, selDistrict, selArea, loc)?.branchCode)
            .filter(Boolean)
        )
        if (siblingBranches.size > 0) {
          const fallback = getUsers().filter(u =>
            u.status === 'active' && u.salesBranches?.some(b => siblingBranches.has(b))
          )
          if (fallback.length > 0) return fallback
        }
      }
      return []
    })()
    const websiteLeadCount = getLeads().filter(l => l.source === 'Website').length
    const assignedExec = execList.length > 0 ? execList[websiteLeadCount % execList.length] : null

    const pipeline = connType === 'Business' ? 'Enterprise' : 'B2C'
    const stage = connType === 'Business' ? 'New Inquiry Filed' : 'New Inquiry'
    const leadId = nextSalesLeadId()

    const lead = {
      id: leadId,
      name: existingCustomer ? `${name.trim()} (Existing customer – ${existingCustomer.id})` : name.trim(),
      phone: cleanPhone,
      email: email.trim(),
      address: address.trim(),
      area: selArea,
      city: '',
      state: selState,
      district: selDistrict,
      locality: selLocality,
      plan: selPlan,
      connectionType: connType,
      source: 'Website',
      createdBy: 'Website',
      stage,
      pipeline,
      pipelineId: pipeline,
      serviceAvailable: (localityInfo && localityInfo.branchCode) ? true : null,
      consentAt: now,
      createdAt: now.split('T')[0],
      notes: notes.trim(),
      assigned: assignedExec?.name ?? null,
      salesExecutive: assignedExec?.name ?? null,
      assignedInitials: assignedExec
        ? assignedExec.name.split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase()
        : null,
      assignedColor: assignedExec?.color ?? 'bg-brand-blue',
      daysInStage: 0,
      lastActivity: 'Website enquiry submitted',
      priority: 'medium',
      ekycStatus: null,
      hwAssigned: null,
      siteType: localityInfo?.siteType ?? null,
      branchCode: localityInfo?.branchCode ?? null,
      ...(existingCustomer ? { existingCustomerId: existingCustomer.id } : {}),
    }
    saveLead(lead)
    logAudit({ module: 'Sales', action: 'Create', details: `Lead ${leadId} created via website form — ${name.trim()} (${cleanPhone}) ${pipeline}${existingCustomer ? ' [existing customer]' : ''}` })
    setResult({ type: 'success', leadId, pipeline, name: name.trim(), serviceAvailable: lead.serviceAvailable })
    setSubmitted(true)
  }

  if (submitted && result) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50 p-6">
        <div className="bg-white rounded-2xl shadow-lg border border-gray-200 p-8 max-w-md w-full text-center">
          <CheckCircle2 size={48} className="text-emerald-500 mx-auto mb-4" />
          <h2 className="text-xl font-bold text-gray-900 mb-2">
            {result.type === 'duplicate' ? 'Request Received' : 'Request Submitted!'}
          </h2>
          {result.type === 'duplicate' ? (
            <p className="text-sm text-gray-600">
              We already have an open enquiry for your number. Our team will follow up shortly.
              <br />
              <span className="font-mono text-brand-blue font-semibold mt-2 inline-block">Ref: {result.leadId}</span>
            </p>
          ) : (
            <p className="text-sm text-gray-600">
              Thank you, {result.name}! Your request ID is{' '}
              <span className="font-mono text-brand-blue font-semibold">{result.leadId}</span>.
              {' '}Our team will call you within 24 hours.
              {result.serviceAvailable !== true && (
                <><br /><span className="mt-1.5 inline-block text-amber-600">We'll confirm feasibility for your address.</span></>
              )}
            </p>
          )}
          <button
            onClick={() => { setSubmitted(false); setResult(null); setErrors({}) }}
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

            {/* Connection Type */}
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1.5">
                Connection Type <span className="text-red-500">*</span>
              </label>
              <div className="flex gap-3">
                {['Home', 'Business'].map(type => (
                  <button
                    key={type}
                    type="button"
                    onClick={() => { setConnType(type); setSelPlan('') }}
                    className={`flex-1 py-2.5 rounded-lg border text-sm font-medium transition-all ${
                      connType === type
                        ? 'bg-brand-blue text-white border-brand-blue shadow-sm'
                        : 'border-gray-200 text-gray-700 hover:border-brand-blue/50 hover:bg-blue-50/60'
                    }`}
                  >
                    {type === 'Home' ? '🏠 Home' : '🏢 Business'}
                  </button>
                ))}
              </div>
              {errors.connType && <p className="text-xs text-red-500 mt-1">{errors.connType}</p>}
            </div>

            {/* Name */}
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Full Name <span className="text-red-500">*</span>
              </label>
              <input
                type="text" value={name} onChange={e => setName(e.target.value)}
                placeholder="Enter your full name"
                className="w-full border border-gray-200 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#0A8DCD]/30"
              />
              {errors.name && <p className="text-xs text-red-500 mt-1">{errors.name}</p>}
            </div>

            {/* Phone */}
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Mobile Number <span className="text-red-500">*</span>
              </label>
              <input
                type="tel" value={phone} onChange={e => setPhone(e.target.value)}
                placeholder="10-digit mobile number"
                className="w-full border border-gray-200 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#0A8DCD]/30"
              />
              {errors.phone && <p className="text-xs text-red-500 mt-1">{errors.phone}</p>}
            </div>

            {/* Email */}
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Email Address</label>
              <input
                type="email" value={email} onChange={e => setEmail(e.target.value)}
                placeholder="your@email.com"
                className="w-full border border-gray-200 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#0A8DCD]/30"
              />
            </div>

            {/* State */}
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                State <span className="text-red-500">*</span>
              </label>
              <select
                value={selState}
                onChange={e => { setSelState(e.target.value); setSelDistrict(''); setSelArea(''); setSelLocality('') }}
                className="w-full border border-gray-200 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#0A8DCD]/30"
              >
                <option value="">Select State…</option>
                {states.map(s => <option key={s} value={s}>{s}</option>)}
              </select>
              {errors.selState && <p className="text-xs text-red-500 mt-1">{errors.selState}</p>}
            </div>

            {/* District */}
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                District <span className="text-red-500">*</span>
              </label>
              <select
                value={selDistrict}
                onChange={e => { setSelDistrict(e.target.value); setSelArea(''); setSelLocality('') }}
                disabled={!selState}
                className="w-full border border-gray-200 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#0A8DCD]/30 disabled:bg-gray-50 disabled:text-gray-400"
              >
                <option value="">Select District…</option>
                {districts.map(d => <option key={d} value={d}>{d}</option>)}
              </select>
              {errors.selDistrict && <p className="text-xs text-red-500 mt-1">{errors.selDistrict}</p>}
            </div>

            {/* Area */}
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Area <span className="text-red-500">*</span>
              </label>
              <select
                value={selArea}
                onChange={e => { setSelArea(e.target.value); setSelLocality('') }}
                disabled={!selDistrict}
                className="w-full border border-gray-200 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#0A8DCD]/30 disabled:bg-gray-50 disabled:text-gray-400"
              >
                <option value="">Select Area…</option>
                {areas.map(a => <option key={a} value={a}>{a}</option>)}
              </select>
              {errors.selArea && <p className="text-xs text-red-500 mt-1">{errors.selArea}</p>}
            </div>

            {/* Locality */}
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Locality <span className="text-red-500">*</span>
              </label>
              <select
                value={selLocality}
                onChange={e => setSelLocality(e.target.value)}
                disabled={!selArea}
                className="w-full border border-gray-200 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#0A8DCD]/30 disabled:bg-gray-50 disabled:text-gray-400"
              >
                <option value="">Select Locality…</option>
                {localities.map(l => <option key={l} value={l}>{l}</option>)}
              </select>
              {errors.selLocality && <p className="text-xs text-red-500 mt-1">{errors.selLocality}</p>}
              {selLocality && (
                <p className={`text-xs mt-1.5 font-medium ${(localityInfo && localityInfo.branchCode) ? 'text-emerald-600' : 'text-amber-600'}`}>
                  {(localityInfo && localityInfo.branchCode)
                    ? `✓ Service available in ${selLocality} (${localityInfo.siteType || 'FTTH'})`
                    : "⚠ We'll check feasibility for your address and call you back"}
                </p>
              )}
            </div>

            {/* Full Address */}
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Full Address</label>
              <textarea
                value={address} onChange={e => setAddress(e.target.value)}
                placeholder="House/flat no., street, landmark…"
                rows={2}
                className="w-full border border-gray-200 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#0A8DCD]/30 resize-none"
              />
            </div>

            {/* Plan Selection */}
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Interested Plan <span className="text-red-500">*</span>
              </label>
              {!connType ? (
                <p className="text-xs text-gray-400 italic py-1">Select a connection type above to see available plans</p>
              ) : filteredPlans.length === 0 ? (
                <p className="text-xs text-gray-400 italic py-1">No plans available</p>
              ) : (
                <select
                  value={selPlan}
                  onChange={e => setSelPlan(e.target.value)}
                  className="w-full border border-gray-200 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#0A8DCD]/30"
                >
                  <option value="">Select a plan…</option>
                  {filteredPlans.map(p => (
                    <option key={p.id ?? p.name} value={p.name}>
                      {p.name} — {p.speed} · ₹{p.price}/mo
                    </option>
                  ))}
                </select>
              )}
              {errors.selPlan && <p className="text-xs text-red-500 mt-1">{errors.selPlan}</p>}
            </div>

            {/* Notes */}
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Additional Notes</label>
              <textarea
                value={notes} onChange={e => setNotes(e.target.value)}
                placeholder="Any specific requirements or questions…"
                rows={2}
                className="w-full border border-gray-200 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#0A8DCD]/30 resize-none"
              />
            </div>

            {/* Consent */}
            <div className="bg-gray-50 rounded-lg p-3 border border-gray-200">
              <label className="flex items-start gap-2.5 cursor-pointer">
                <input
                  type="checkbox" checked={consent} onChange={e => setConsent(e.target.checked)}
                  className="mt-0.5 rounded border-gray-300 accent-brand-blue"
                />
                <span className="text-xs text-gray-600 leading-relaxed">
                  I consent to being contacted by the sales team regarding my new connection request and agree to the processing of my personal information for this purpose.
                </span>
              </label>
              {errors.consent && <p className="text-xs text-red-500 mt-1.5">{errors.consent}</p>}
            </div>

            <button
              type="submit"
              className="w-full bg-brand-blue text-white rounded-lg py-2.5 text-sm font-semibold hover:bg-opacity-90 transition-colors"
            >
              Submit Request
            </button>
          </form>
        </div>
      </div>
    </div>
  )
}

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

  if (moduleKey === 'installationRequest') {
    return <InstallationRequestForm mod={mod} />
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
