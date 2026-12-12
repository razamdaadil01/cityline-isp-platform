import { useState, useEffect } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import {
  CheckCircle2, Clock, Circle, ChevronLeft, Phone, MessageCircle,
  Upload, FileText, Trash2, AlertCircle, User, MapPin, Wifi, Zap,
} from 'lucide-react'
import { getLeads, saveLead } from '../data/leadsStore'
import { getPortalSession } from '../data/leadTrackStore'
import { logAudit } from '../data/auditLogStore'

const SUPPORT_PHONE = '1800-209-0987'
const SUPPORT_WHATSAPP = '919000000000'

function maskPhone(phone) {
  const d = String(phone ?? '').replace(/\D/g, '')
  if (d.length >= 4) return '•'.repeat(Math.max(d.length - 4, 0)) + d.slice(-4)
  return '•'.repeat(d.length)
}

// Map lead stage to progress steps
const B2C_STEPS = [
  { key: 'enquiry',      label: 'Enquiry Received',     stages: ['New Inquiry'] },
  { key: 'review',       label: 'Under Review',         stages: ['Contacted', 'Follow-up', 'Discussion'] },
  { key: 'feasibility',  label: 'Feasibility Check',    stages: ['Feasibility', 'Site Survey', 'Proposal', 'Quotation', 'Quotation Sent'] },
  { key: 'install',      label: 'Installation Scheduled', stages: ['Installation Visit'] },
  { key: 'active',       label: 'Connection Active',    stages: ['Won'] },
]

const ENT_STEPS = [
  { key: 'enquiry',     label: 'Enquiry Received',   stages: ['New Inquiry Filed'] },
  { key: 'review',      label: 'Under Review',        stages: ['Discussion', 'Follow-up'] },
  { key: 'proposal',    label: 'Proposal Stage',      stages: ['Proposal'] },
  { key: 'active',      label: 'Connection Active',   stages: ['Won'] },
]

function getStepStatus(steps, currentStage) {
  if (currentStage === 'Lost') {
    return steps.map((s, i) => ({ ...s, status: i === 0 ? 'done' : 'cancelled' }))
  }
  const wonIdx = steps.findIndex(s => s.stages.includes('Won'))
  const currentIdx = steps.findIndex(s => s.stages.includes(currentStage))
  return steps.map((s, i) => {
    if (currentStage === 'Won') return { ...s, status: 'done' }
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

          return (
            <div key={step.key} className="flex gap-4">
              {/* Icon + line */}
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
              {/* Label */}
              <div className={`pb-5 ${isLast ? '' : ''}`}>
                <p className={`text-sm font-semibold leading-tight ${
                  isDone ? 'text-emerald-700'
                  : isCurrent ? 'text-brand-blue'
                  : isCancelled ? 'text-gray-300'
                  : 'text-gray-400'
                }`}>
                  {step.label}
                </p>
                {isCurrent && (
                  <p className="text-xs text-gray-400 mt-0.5">In progress</p>
                )}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

function DetailsCard({ lead }) {
  return (
    <div className="bg-white rounded-2xl border border-surface-border shadow-sm p-5">
      <h3 className="text-sm font-bold text-gray-700 uppercase tracking-wide mb-4">Your Request Details</h3>
      <div className="space-y-3">
        <div className="flex items-start gap-3">
          <User size={15} className="text-gray-400 mt-0.5 shrink-0" />
          <div>
            <p className="text-xs text-gray-400">Name</p>
            <p className="text-sm font-semibold text-gray-800">{lead.name}</p>
          </div>
        </div>
        <div className="flex items-start gap-3">
          <Phone size={15} className="text-gray-400 mt-0.5 shrink-0" />
          <div>
            <p className="text-xs text-gray-400">Mobile</p>
            <p className="text-sm font-semibold text-gray-800 font-mono">{maskPhone(lead.phone)}</p>
          </div>
        </div>
        {(lead.area || lead.city) && (
          <div className="flex items-start gap-3">
            <MapPin size={15} className="text-gray-400 mt-0.5 shrink-0" />
            <div>
              <p className="text-xs text-gray-400">Area</p>
              <p className="text-sm font-semibold text-gray-800">
                {[lead.locality, lead.area, lead.city, lead.state].filter(Boolean).join(', ')}
              </p>
            </div>
          </div>
        )}
        {lead.plan && (
          <div className="flex items-start gap-3">
            <Wifi size={15} className="text-gray-400 mt-0.5 shrink-0" />
            <div>
              <p className="text-xs text-gray-400">Plan Enquired</p>
              <p className="text-sm font-semibold text-gray-800">{lead.plan}</p>
            </div>
          </div>
        )}
        {lead.id && (
          <div className="flex items-start gap-3">
            <Zap size={15} className="text-gray-400 mt-0.5 shrink-0" />
            <div>
              <p className="text-xs text-gray-400">Request ID</p>
              <p className="text-sm font-mono font-bold text-brand-blue">{lead.id}</p>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

function ContactCard() {
  return (
    <div className="bg-white rounded-2xl border border-surface-border shadow-sm p-5">
      <h3 className="text-sm font-bold text-gray-700 uppercase tracking-wide mb-4">Need Help?</h3>
      <div className="space-y-3">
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

function DocumentsCard({ lead, onUpload, onDelete }) {
  const docs = lead.documents ?? []
  const kyc = lead.ekycStatus ?? 'Not Started'
  const kycColor = kyc === 'Completed' ? 'text-emerald-600 bg-emerald-50 border-emerald-200'
    : kyc === 'Sent' ? 'text-amber-600 bg-amber-50 border-amber-200'
    : 'text-gray-500 bg-gray-50 border-gray-200'

  return (
    <div className="bg-white rounded-2xl border border-surface-border shadow-sm p-5">
      <div className="flex items-center justify-between mb-4">
        <h3 className="text-sm font-bold text-gray-700 uppercase tracking-wide">Documents & KYC</h3>
        <span className={`text-xs font-semibold px-2 py-0.5 rounded-full border ${kycColor}`}>{kyc}</span>
      </div>

      {docs.length === 0 ? (
        <p className="text-sm text-gray-400 mb-4">No documents uploaded yet.</p>
      ) : (
        <div className="space-y-2 mb-4">
          {docs.map(doc => (
            <div key={doc.id} className="flex items-center gap-2 px-3 py-2 bg-gray-50 rounded-lg border border-surface-border">
              <FileText size={14} className="text-gray-400 shrink-0" />
              <span className="text-xs text-gray-700 flex-1 truncate">{doc.name}</span>
              <span className="text-[10px] text-gray-400">{doc.type}</span>
              <button
                onClick={() => onDelete(doc.id)}
                className="text-gray-300 hover:text-red-500 transition-colors ml-1"
                title="Remove"
              >
                <Trash2 size={12} />
              </button>
            </div>
          ))}
        </div>
      )}

      <label className="flex items-center gap-2 cursor-pointer px-4 py-2.5 border-2 border-dashed border-surface-border rounded-xl hover:border-brand-blue hover:bg-brand-blue/5 transition-colors group">
        <Upload size={15} className="text-gray-400 group-hover:text-brand-blue transition-colors" />
        <span className="text-sm text-gray-500 group-hover:text-brand-blue transition-colors">Upload a document</span>
        <input
          type="file"
          accept="image/*,.pdf"
          className="hidden"
          onChange={onUpload}
        />
      </label>
      <p className="text-xs text-gray-400 mt-2">Accepted: images, PDF. Max 10 MB.</p>
    </div>
  )
}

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

  function handleUpload(e) {
    const file = e.target.files[0]
    if (!file || !lead) return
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
      }
      const updated = { ...lead, documents: [...(lead.documents ?? []), docEntry] }
      saveLead(updated)
      setLead(updated)
      logAudit({ module: 'Sales', action: 'Edit', details: `Document uploaded via portal for lead ${lead.id}: ${file.name}` })
    }
    reader.readAsDataURL(file)
  }

  function handleDelete(docId) {
    if (!lead) return
    const updated = { ...lead, documents: (lead.documents ?? []).filter(d => d.id !== docId) }
    saveLead(updated)
    setLead(updated)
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
      {/* Header */}
      <div className="px-4 pt-6 pb-4 flex items-center gap-3">
        <button
          onClick={() => navigate('/track')}
          className="w-8 h-8 rounded-lg bg-white/10 flex items-center justify-center text-white hover:bg-white/20 transition-colors"
        >
          <ChevronLeft size={16} />
        </button>
        <div className="flex items-center gap-2">
          <div className="w-6 h-6 rounded-md bg-brand-orange flex items-center justify-center">
            <span className="text-white font-black text-[10px]">C</span>
          </div>
          <span className="text-white font-bold tracking-tight">CITYLINE</span>
        </div>
        <span className="text-white/50 text-sm ml-auto font-mono">{lead.id}</span>
      </div>

      {/* Content */}
      <div className="px-4 pb-10 max-w-lg mx-auto space-y-4">
        <ProgressTimeline lead={lead} />
        <DetailsCard lead={lead} />
        <DocumentsCard lead={lead} onUpload={handleUpload} onDelete={handleDelete} />
        <ContactCard />
      </div>
    </div>
  )
}
