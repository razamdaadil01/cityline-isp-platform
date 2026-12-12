import { useState, useEffect } from 'react'
import { useParams } from 'react-router-dom'
import { CheckCircle2, AlertCircle } from 'lucide-react'
import { getFormModules, subscribeFormModules } from '../data/customFormStore'
import { saveTicket, nextTicketNumber, computeSlaDeadline } from '../data/ticketsStore'
import { saveLead, nextSalesLeadId, getLeads } from '../data/leadsStore'
import { getAllCustomers } from '../data/customersData'
import { dispatchNotification } from '../utils/notificationDispatch'
import { logAudit } from '../data/auditLogStore'
import { getLocalities, getLocalityInfo } from '../data/areaMappingStore'
import { getSalesExecutivesByBranch, getUsers } from '../data/userStore'
import { FormRenderer } from '../components/forms/FormRenderer'

function SuccessScreen({ result, onReset }) {
  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50 p-6">
      <div className="bg-white rounded-2xl shadow-lg border border-gray-200 p-8 max-w-md w-full text-center">
        <CheckCircle2 size={48} className="text-emerald-500 mx-auto mb-4" />
        <h2 className="text-xl font-bold text-gray-900 mb-2">
          {result.type === 'duplicate' ? 'Request Received' : (result.title ?? 'Request Submitted!')}
        </h2>
        {result.type === 'duplicate' ? (
          <p className="text-sm text-gray-600">
            We already have an open enquiry for your number. Our team will follow up shortly.
            <br />
            <span className="font-mono text-brand-blue font-semibold mt-2 inline-block">Ref: {result.leadId}</span>
          </p>
        ) : result.message ? (
          <p className="text-sm text-gray-600">{result.message}</p>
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
        {result.leadId && result.type !== 'duplicate' && (
          <a
            href={`/track`}
            className="mt-4 inline-flex items-center gap-1.5 text-sm text-brand-blue hover:underline font-medium"
          >
            Track your request status →
          </a>
        )}
        <button
          onClick={onReset}
          className="mt-4 px-4 py-2 bg-brand-blue text-white rounded-lg text-sm font-medium hover:bg-opacity-90 transition-colors"
        >
          Submit Another
        </button>
      </div>
    </div>
  )
}

function InstallationRequestPage({ mod }) {
  const [submitted, setSubmitted] = useState(false)
  const [result, setResult] = useState(null)
  const [formKey, setFormKey] = useState(0)

  function handleSubmit(data) {
    const { name, phone, email, address, notes, connType, selState, selDistrict, selArea, selLocality, selPlan, localityInfo } = data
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

    // Auto-assign sales exec — round-robin. Fallback: sibling branches in same area.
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
    return <SuccessScreen result={result} onReset={() => { setSubmitted(false); setResult(null); setFormKey(k => k + 1) }} />
  }

  return (
    <div className="min-h-screen bg-gray-50 py-10 px-4">
      <div className="max-w-lg mx-auto">
        <FormRenderer
          key={formKey}
          moduleKey="installationRequest"
          formName={mod.name}
          mode="live"
          onSubmit={handleSubmit}
        />
      </div>
    </div>
  )
}

function GenericPage({ mod, moduleKey }) {
  const [submitted, setSubmitted] = useState(false)
  const [result, setResult] = useState(null)
  const [formKey, setFormKey] = useState(0)

  function handleSubmit(data) {
    const { values } = data
    const now = new Date().toISOString()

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
    } else {
      setResult({ type: 'success', title: 'Submitted!', message: 'Thank you, your form has been submitted.' })
    }

    setSubmitted(true)
  }

  if (submitted && result) {
    return <SuccessScreen result={result} onReset={() => { setSubmitted(false); setResult(null); setFormKey(k => k + 1) }} />
  }

  return (
    <div className="min-h-screen bg-gray-50 py-10 px-4">
      <div className="max-w-lg mx-auto">
        <FormRenderer
          key={formKey}
          moduleKey={moduleKey}
          fields={mod.fields}
          formName={mod.name}
          mode="live"
          onSubmit={handleSubmit}
        />
      </div>
    </div>
  )
}

export default function FormSubmit() {
  const { moduleKey } = useParams()
  const [modules, setModules] = useState(getFormModules)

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
    return <InstallationRequestPage mod={mod} />
  }

  return <GenericPage mod={mod} moduleKey={moduleKey} />
}
