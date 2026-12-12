import { useState, useEffect, useRef } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import {
  CheckCircle2, Clock, Circle, Phone, MessageCircle,
  Upload, FileText, AlertCircle, User, MapPin, Wifi, Zap,
  LogOut, ChevronRight, XCircle, RefreshCw,
} from 'lucide-react'
import { getLeads, saveLead } from '../data/leadsStore'
import { getPortalSession, clearPortalSession } from '../data/leadTrackStore'
import { getUsers } from '../data/userStore'
import { logAudit } from '../data/auditLogStore'

const SUPPORT_PHONE = '1800-209-0987'
const SUPPORT_WHATSAPP = '919000000000'

const KYC_DOC_TYPES = [
  { key: 'ID Proof',       label: 'ID Proof',       hint: 'Aadhaar, Passport, Voter ID, Driving Licence' },
  { key: 'Address Proof',  label: 'Address Proof',  hint: 'Utility bill, Bank statement, Aadhaar' },
  { key: 'Photo',          label: 'Customer Photo', hint: 'Recent passport-size or selfie (JPG/PNG)' },
]

function formatDate(iso) {
  if (!iso) return ''
  const d = new Date(iso.includes('T') ? iso : iso + 'T00:00:00')
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
}

function maskPhone(phone) {
  const d = String(phone ?? '').replace(/\D/g, '')
  if (d.length >= 4) return '•'.repeat(Math.max(d.length - 4, 0)) + d.slice(-4)
  return '•'.repeat(d.length)
}

function firstName(name) {
  return String(name ?? '').split(/[\s,–-]/)[0] || name
}

// ── Progress timeline ─────────────────────────────────────────────────────────

const B2C_STEPS = [
  {
    key: 'enquiry',
    label: 'Enquiry Received',
    stages: ['New Inquiry'],
    getDate: (lead) => lead.createdAt,
  },
  {
    key: 'review',
    label: 'Under Review',
    stages: ['Contacted', 'Follow-up', 'Discussion'],
    getDate: (lead) => {
      const h = (lead.stageHistory ?? []).find(s => ['Contacted', 'Follow-up', 'Discussion'].includes(s.stage))
      return h?.date ?? null
    },
  },
  {
    key: 'feasibility',
    label: 'Feasibility Check',
    stages: ['Feasibility', 'Site Survey', 'Proposal', 'Quotation', 'Quotation Sent'],
    getDate: (lead) => {
      const h = (lead.stageHistory ?? []).find(s =>
        ['Feasibility', 'Site Survey', 'Proposal', 'Quotation', 'Quotation Sent'].includes(s.stage)
      )
      return h?.date ?? null
    },
  },
  {
    key: 'install',
    label: 'Installation Scheduled',
    stages: ['Installation Visit'],
    getDate: (lead) => {
      const h = (lead.stageHistory ?? []).find(s => s.stage === 'Installation Visit')
      return h?.date ?? null
    },
    getExpected: (lead) => {
      const h = (lead.stageHistory ?? []).find(s => s.stage === 'Installation Visit')
      // Visit date is stored in first date-type field of the Installation Visit step
      if (!h?.fields) return null
      const dateVal = Object.values(h.fields).find(v => /^\d{4}-\d{2}-\d{2}$/.test(String(v)))
      return dateVal ?? null
    },
  },
  {
    key: 'active',
    label: 'Connection Active',
    stages: ['Won'],
    getDate: (lead) => {
      const h = (lead.stageHistory ?? []).find(s => s.stage === 'Won')
      return h?.date ?? null
    },
  },
]

const ENT_STEPS = [
  {
    key: 'enquiry',
    label: 'Enquiry Received',
    stages: ['New Inquiry Filed'],
    getDate: (lead) => lead.createdAt,
  },
  {
    key: 'review',
    label: 'Under Review',
    stages: ['Discussion', 'Follow-up'],
    getDate: (lead) => {
      const h = (lead.stageHistory ?? []).find(s => ['Discussion', 'Follow-up'].includes(s.stage))
      return h?.date ?? null
    },
  },
  {
    key: 'proposal',
    label: 'Proposal Stage',
    stages: ['Proposal'],
    getDate: (lead) => {
      const h = (lead.stageHistory ?? []).find(s => s.stage === 'Proposal')
      return h?.date ?? null
    },
  },
  {
    key: 'active',
    label: 'Connection Active',
    stages: ['Won'],
    getDate: (lead) => {
      const h = (lead.stageHistory ?? []).find(s => s.stage === 'Won')
      return h?.date ?? null
    },
  },
]

function getStepStatus(steps, currentStage) {
  if (currentStage === 'Lost') {
    return steps.map((s, i) => ({ ...s, status: i === 0 ? 'done' : 'cancelled' }))
  }
  const currentIdx = steps.findIndex(s => s.stages.includes(currentStage))
  return steps.map((s, i) => {
    if (currentStage === 'Won') return { ...s, status: 'done' }
    if (currentIdx === -1) return { ...s, status: i === 0 ? 'done' : 'upcoming' }
    if (i < currentIdx) return { ...s, status: 'done' }
    if (i === currentIdx) return { ...s, status: 'current' }
    return { ...s, status: 'upcoming' }
  })
}

function ProgressTimeline({ lead }) {
  const steps = lead.pipeline === 'Enterprise' ? ENT_STEPS : B2C_STEPS
  const statusSteps = getStepStatus(steps, lead.stage)
  const isLost = lead.stage === 'Lost'

  return (
    <div className="bg-white rounded-2xl border border-surface-border shadow-sm p-5">
      <h3 className="text-sm font-bold text-gray-700 uppercase tracking-wide mb-5">Your Request Status</h3>
      {isLost && (
        <div className="mb-4 px-3 py-2 bg-red-50 border border-red-200 rounded-lg flex items-start gap-2">
          <AlertCircle size={14} className="text-red-500 mt-0.5 shrink-0" />
          <p className="text-xs text-red-700">
            This request was not progressed. Please contact us if you'd like to re-enquire.
          </p>
        </div>
      )}
      <div className="relative">
        {statusSteps.map((step, i) => {
          const isLast = i === statusSteps.length - 1
          const isDone = step.status === 'done'
          const isCurrent = step.status === 'current'
          const isCancelled = step.status === 'cancelled'
          const stepDate = (isDone || isCurrent) ? step.getDate?.(lead) : null
          const expectedDate = isCurrent ? step.getExpected?.(lead) : null

          return (
            <div key={step.key} className="flex gap-4">
              <div className="flex flex-col items-center">
                <div className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 border-2 transition-colors ${
                  isDone ? 'bg-emerald-500 border-emerald-500 text-white'
                  : isCurrent ? 'bg-brand-blue border-brand-blue text-white'
                  : isCancelled ? 'bg-gray-100 border-gray-200 text-gray-300'
                  : 'bg-white border-gray-200 text-gray-300'
                }`}>
                  {isDone ? <CheckCircle2 size={16} /> : isCurrent ? <Clock size={14} /> : <Circle size={14} />}
                </div>
                {!isLast && (
                  <div className={`w-0.5 flex-1 mt-1 mb-1 min-h-[24px] ${isDone ? 'bg-emerald-300' : 'bg-gray-100'}`} />
                )}
              </div>
              <div className="pb-5">
                <p className={`text-sm font-semibold leading-tight ${
                  isDone ? 'text-emerald-700'
                  : isCurrent ? 'text-brand-blue'
                  : isCancelled ? 'text-gray-300'
                  : 'text-gray-400'
                }`}>
                  {step.label}
                </p>
                {stepDate && (
                  <p className="text-xs text-gray-400 mt-0.5">{formatDate(stepDate)}</p>
                )}
                {!stepDate && isCurrent && !expectedDate && (
                  <p className="text-xs text-gray-400 mt-0.5">In progress</p>
                )}
                {expectedDate && (
                  <p className="text-xs text-amber-600 mt-0.5 font-medium">
                    Expected: {formatDate(expectedDate)}
                  </p>
                )}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

// ── Contact card ──────────────────────────────────────────────────────────────

function ContactCard({ lead }) {
  const exec = lead.salesExecutive
    ? getUsers().find(u => u.name === lead.salesExecutive) ?? { name: lead.salesExecutive }
    : null

  return (
    <div className="bg-white rounded-2xl border border-surface-border shadow-sm p-5">
      <h3 className="text-sm font-bold text-gray-700 uppercase tracking-wide mb-4">Your Cityline Contact</h3>
      {exec ? (
        <div className="flex items-center gap-3 mb-4 px-3 py-2.5 bg-gray-50 rounded-xl border border-surface-border">
          <div className={`w-9 h-9 rounded-full flex items-center justify-center text-white text-xs font-bold shrink-0 ${lead.assignedColor ?? 'bg-brand-blue'}`}>
            {lead.assignedInitials ?? exec.name.split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase()}
          </div>
          <div>
            <p className="text-sm font-semibold text-gray-800">{exec.name}</p>
            <p className="text-xs text-gray-500">Sales Executive</p>
          </div>
        </div>
      ) : (
        <p className="text-sm text-gray-500 mb-4">Our team will be in touch shortly.</p>
      )}
      <div className="space-y-2.5">
        <a
          href={`tel:${SUPPORT_PHONE}`}
          className="flex items-center gap-3 px-4 py-3 bg-brand-blue/5 border border-brand-blue/20 rounded-xl hover:bg-brand-blue/10 transition-colors"
        >
          <div className="w-8 h-8 bg-brand-blue rounded-lg flex items-center justify-center shrink-0">
            <Phone size={14} className="text-white" />
          </div>
          <div>
            <p className="text-xs text-gray-500">Call Support</p>
            <p className="text-sm font-bold text-brand-blue">{SUPPORT_PHONE}</p>
          </div>
        </a>
        <a
          href={`https://wa.me/${SUPPORT_WHATSAPP}?text=Hi+Cityline%2C+I+need+help+with+my+service+request`}
          target="_blank"
          rel="noopener noreferrer"
          className="flex items-center gap-3 px-4 py-3 bg-emerald-50 border border-emerald-200 rounded-xl hover:bg-emerald-100 transition-colors"
        >
          <div className="w-8 h-8 bg-emerald-500 rounded-lg flex items-center justify-center shrink-0">
            <MessageCircle size={14} className="text-white" />
          </div>
          <div>
            <p className="text-xs text-gray-500">WhatsApp</p>
            <p className="text-sm font-bold text-emerald-700">Chat with us</p>
          </div>
        </a>
      </div>
    </div>
  )
}

// ── Documents / KYC card ──────────────────────────────────────────────────────

function docStatusFor(documents, docType) {
  // Find the most recently uploaded doc for this type
  const matches = (documents ?? []).filter(d => d.docType === docType)
  if (matches.length === 0) return { status: 'not_uploaded', doc: null }
  const doc = matches.sort((a, b) => (b.uploadedAt ?? '').localeCompare(a.uploadedAt ?? ''))[0]
  if (doc.adminStatus === 'Verified') return { status: 'verified', doc }
  if (doc.adminStatus === 'Rejected') return { status: 'rejected', doc, reason: doc.rejectionReason }
  return { status: 'under_review', doc }
}

function DocRow({ docTypeDef, documents, onUpload }) {
  const fileRef = useRef(null)
  const { status, doc, reason } = docStatusFor(documents, docTypeDef.key)

  const statusConfig = {
    not_uploaded:  { label: 'Not uploaded',          color: 'text-gray-400 bg-gray-50 border-gray-200' },
    under_review:  { label: 'Uploaded – under review', color: 'text-amber-700 bg-amber-50 border-amber-200' },
    verified:      { label: 'Verified',               color: 'text-emerald-700 bg-emerald-50 border-emerald-200' },
    rejected:      { label: 'Rejected',               color: 'text-red-700 bg-red-50 border-red-200' },
  }
  const { label, color } = statusConfig[status]

  return (
    <div className={`rounded-xl border p-3 ${status === 'verified' ? 'border-emerald-200 bg-emerald-50/40' : status === 'rejected' ? 'border-red-200 bg-red-50/30' : 'border-surface-border bg-white'}`}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 mb-0.5">
            <FileText size={13} className={status === 'verified' ? 'text-emerald-500' : status === 'rejected' ? 'text-red-400' : 'text-gray-400'} />
            <p className="text-sm font-semibold text-gray-800">{docTypeDef.label}</p>
          </div>
          <p className="text-xs text-gray-400 ml-5">{docTypeDef.hint}</p>
          {doc?.name && (
            <p className="text-xs text-gray-500 ml-5 mt-0.5 truncate font-mono">{doc.name}</p>
          )}
          {status === 'rejected' && reason && (
            <p className="text-xs text-red-600 ml-5 mt-1">Reason: {reason}</p>
          )}
        </div>
        <div className="flex flex-col items-end gap-1.5 shrink-0">
          <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border whitespace-nowrap ${color}`}>
            {status === 'verified' ? '✓ ' : ''}{label}
          </span>
          {status !== 'verified' && (
            <>
              <button
                onClick={() => fileRef.current?.click()}
                className="flex items-center gap-1 text-xs font-semibold text-brand-blue hover:underline"
              >
                {status === 'not_uploaded' ? (
                  <><Upload size={11} /> Upload</>
                ) : (
                  <><RefreshCw size={11} /> Re-upload</>
                )}
              </button>
              <input
                ref={fileRef}
                type="file"
                accept="image/*,.pdf"
                className="hidden"
                onChange={e => {
                  const f = e.target.files[0]
                  if (f) onUpload(docTypeDef.key, f)
                  e.target.value = ''
                }}
              />
            </>
          )}
        </div>
      </div>
    </div>
  )
}

function DocumentsCard({ lead, onUpload }) {
  const docs = lead.documents ?? []
  const uploadedCount = KYC_DOC_TYPES.filter(dt => docStatusFor(docs, dt.key).status !== 'not_uploaded').length
  const allVerified = KYC_DOC_TYPES.every(dt => docStatusFor(docs, dt.key).status === 'verified')

  return (
    <div className="bg-white rounded-2xl border border-surface-border shadow-sm p-5">
      <div className="flex items-center justify-between mb-4">
        <h3 className="text-sm font-bold text-gray-700 uppercase tracking-wide">Documents & KYC</h3>
        <span className={`text-xs font-semibold px-2 py-0.5 rounded-full border ${
          allVerified
            ? 'text-emerald-700 bg-emerald-50 border-emerald-200'
            : uploadedCount > 0
            ? 'text-amber-700 bg-amber-50 border-amber-200'
            : 'text-gray-500 bg-gray-50 border-gray-200'
        }`}>
          {allVerified ? '✓ All verified' : `${uploadedCount} of ${KYC_DOC_TYPES.length} uploaded`}
        </span>
      </div>
      <div className="space-y-2.5">
        {KYC_DOC_TYPES.map(dt => (
          <DocRow
            key={dt.key}
            docTypeDef={dt}
            documents={docs}
            onUpload={onUpload}
          />
        ))}
      </div>
      <p className="text-xs text-gray-400 mt-3">Accepted: images, PDF. Max 10 MB.</p>
    </div>
  )
}

// ── Main page ─────────────────────────────────────────────────────────────────

export default function LeadTrackStatus() {
  const { leadId } = useParams()
  const navigate = useNavigate()
  const [lead, setLead] = useState(null)
  const [authorized, setAuthorized] = useState(false)
  const [checking, setChecking] = useState(true)

  useEffect(() => {
    const sid = sessionStorage.getItem(`portal_session_${leadId}`)
    const session = getPortalSession(sid)
    if (!session || session.leadId !== leadId) {
      setChecking(false)
      setAuthorized(false)
      return
    }
    const found = getLeads().find(l => l.id === leadId)
    if (!found) {
      setChecking(false)
      setAuthorized(false)
      return
    }
    setLead(found)
    setAuthorized(true)
    setChecking(false)
  }, [leadId])

  function handleLogout() {
    const sid = sessionStorage.getItem(`portal_session_${leadId}`)
    if (sid) clearPortalSession(sid)
    sessionStorage.removeItem(`portal_session_${leadId}`)
    navigate('/track')
  }

  function handleUpload(docType, file) {
    if (!lead) return
    if (file.size > 10 * 1024 * 1024) { alert('File too large (max 10 MB).'); return }
    const reader = new FileReader()
    reader.onload = ev => {
      const docEntry = {
        id: Date.now(),
        name: file.name,
        type: file.type,
        size: file.size,
        dataUrl: ev.target.result,
        uploadedAt: new Date().toISOString(),
        uploadedBy: 'Portal',
        signed: false,
        docType,
        adminStatus: null,
        rejectionReason: null,
      }
      const activityEntry = {
        id: Date.now() + 1,
        icon: '📄',
        text: `Customer uploaded ${docType} via portal: ${file.name}`,
        user: 'Portal',
        time: 'just now',
      }
      const updated = {
        ...lead,
        documents: [...(lead.documents ?? []), docEntry],
        activityLog: [activityEntry, ...(lead.activityLog ?? [])],
      }
      saveLead(updated)
      setLead(updated)
      logAudit({ module: 'Sales', action: 'Edit', details: `Customer uploaded ${docType} via portal for lead ${lead.id}: ${file.name}` })
    }
    reader.readAsDataURL(file)
  }

  if (checking) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-slate-900 via-navy to-brand-blue flex items-center justify-center">
        <div className="w-8 h-8 border-2 border-white/30 border-t-white rounded-full animate-spin" />
      </div>
    )
  }

  if (!authorized) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-slate-900 via-navy to-brand-blue flex items-center justify-center p-4">
        <div className="bg-white rounded-2xl shadow-xl p-8 max-w-sm w-full text-center">
          <AlertCircle size={40} className="text-amber-500 mx-auto mb-4" />
          <h2 className="text-lg font-bold text-gray-900 mb-2">Session expired</h2>
          <p className="text-sm text-gray-500 mb-6">Please verify your mobile number again to view your request status.</p>
          <button
            onClick={() => navigate('/track')}
            className="px-5 py-2.5 bg-brand-blue text-white rounded-xl font-semibold text-sm hover:bg-opacity-90 transition-colors"
          >
            Go to Login
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-navy to-brand-blue">
      {/* Header bar */}
      <div className="px-4 pt-5 pb-4 max-w-lg mx-auto flex items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <div className="w-5 h-5 rounded-md bg-brand-orange flex items-center justify-center shrink-0">
              <span className="text-white font-black text-[9px]">C</span>
            </div>
            <span className="text-white/70 font-bold tracking-tight text-sm">CITYLINE</span>
          </div>
          <h1 className="text-white font-bold text-lg leading-tight">
            Hi {firstName(lead.name)} 👋
          </h1>
          <p className="text-white/60 text-xs mt-0.5 font-mono">
            {lead.id} · Submitted {formatDate(lead.createdAt)}
          </p>
        </div>
        <button
          onClick={handleLogout}
          className="mt-1 flex items-center gap-1.5 text-xs text-white/60 hover:text-white bg-white/10 hover:bg-white/20 px-3 py-1.5 rounded-lg transition-colors shrink-0"
          title="Logout"
        >
          <LogOut size={13} /> Logout
        </button>
      </div>

      {/* Content */}
      <div className="px-4 pb-10 max-w-lg mx-auto space-y-4">
        <ProgressTimeline lead={lead} />
        <ContactCard lead={lead} />
        <DocumentsCard lead={lead} onUpload={handleUpload} />
      </div>
    </div>
  )
}
