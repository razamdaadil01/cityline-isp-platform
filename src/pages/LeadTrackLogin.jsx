import { useState, useEffect, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { Phone, ArrowRight, RefreshCw, CheckCircle2, AlertCircle, ChevronRight } from 'lucide-react'
import { getLeads } from '../data/leadsStore'
import { getAllCustomers } from '../data/customersData'
import { createOtp, verifyOtp, canResendOtp, getOtpSession } from '../data/leadTrackStore'
import { createPortalSession } from '../data/leadTrackStore'
import { logMessage } from '../data/messageLogStore'
import { logAudit } from '../data/auditLogStore'

const SUPPORT_PHONE = '1800-209-0987'

function maskPhone(phone) {
  const d = String(phone).replace(/\D/g, '')
  if (d.length >= 4) return '•'.repeat(d.length - 4) + d.slice(-4)
  return '•'.repeat(d.length)
}

const OPEN_STAGES = ['New Inquiry', 'Contacted', 'Follow-up', 'Feasibility', 'Site Survey',
  'Quotation Sent', 'Installation Visit', 'New Inquiry Filed', 'Discussion', 'Proposal']

function findLeadsByPhone(phone) {
  const clean = phone.replace(/\D/g, '')
  return getLeads().filter(l => {
    const lp = String(l.phone ?? '').replace(/\D/g, '')
    const la = String(l.alternateMobile ?? '').replace(/\D/g, '')
    return lp === clean || la === clean
  })
}

function findCustomerByPhone(phone) {
  const clean = phone.replace(/\D/g, '')
  return getAllCustomers().find(c => {
    const cp = String(c.phone ?? '').replace(/\D/g, '')
    const cm = String(c.mobile ?? '').replace(/\D/g, '')
    return cp === clean || cm === clean
  })
}

export default function LeadTrackLogin() {
  const navigate = useNavigate()
  const [step, setStep] = useState('phone') // phone | otp | pick | no_leads | is_customer
  const [phone, setPhone] = useState('')
  const [phoneError, setPhoneError] = useState('')
  const [otp, setOtp] = useState('')
  const [demoOtp, setDemoOtp] = useState('')
  const [otpError, setOtpError] = useState('')
  const [resendSeconds, setResendSeconds] = useState(0)
  const [leads, setLeads] = useState([])
  const timerRef = useRef(null)

  useEffect(() => () => clearInterval(timerRef.current), [])

  function startResendTimer() {
    setResendSeconds(30)
    clearInterval(timerRef.current)
    timerRef.current = setInterval(() => {
      setResendSeconds(s => {
        if (s <= 1) { clearInterval(timerRef.current); return 0 }
        return s - 1
      })
    }, 1000)
  }

  function handleSendOtp(e) {
    e.preventDefault()
    const clean = phone.replace(/\D/g, '')
    if (clean.length < 10) { setPhoneError('Enter a valid 10-digit mobile number.'); return }
    setPhoneError('')

    // Check if existing customer
    const customer = findCustomerByPhone(clean)
    if (customer) {
      setStep('is_customer')
      return
    }

    // Find leads
    const found = findLeadsByPhone(clean)
    if (found.length === 0) {
      setStep('no_leads')
      return
    }

    // Send OTP
    const code = createOtp(clean)
    setDemoOtp(code)
    logMessage({
      type: 'SMS',
      direction: 'outbound',
      to: clean,
      body: `Your Cityline tracking OTP is ${code}. Valid for 5 minutes.`,
      status: 'Demo',
      timestamp: new Date().toISOString(),
      module: 'Portal',
    })
    logAudit({ module: 'Sales', action: 'View', details: `Lead tracking portal OTP sent to ${maskPhone(clean)}` })
    setStep('otp')
    startResendTimer()
  }

  function handleResend() {
    const clean = phone.replace(/\D/g, '')
    if (!canResendOtp(clean)) return
    const code = createOtp(clean)
    setDemoOtp(code)
    setOtp('')
    setOtpError('')
    logMessage({
      type: 'SMS', direction: 'outbound', to: clean,
      body: `Your Cityline tracking OTP is ${code}. Valid for 5 minutes.`,
      status: 'Demo', timestamp: new Date().toISOString(), module: 'Portal',
    })
    startResendTimer()
  }

  function handleVerifyOtp(e) {
    e.preventDefault()
    const clean = phone.replace(/\D/g, '')
    const result = verifyOtp(clean, otp)
    if (!result.ok) {
      if (result.reason === 'expired') setOtpError('OTP expired. Please request a new one.')
      else if (result.reason === 'too_many_attempts') setOtpError('Too many incorrect attempts. Please try again later.')
      else setOtpError('Incorrect OTP. Please check and try again.')
      return
    }
    setOtpError('')
    const found = findLeadsByPhone(clean)
    setLeads(found)
    if (found.length === 1) {
      const sid = createPortalSession(found[0].id, clean)
      sessionStorage.setItem(`portal_session_${found[0].id}`, sid)
      navigate(`/track/${found[0].id}`)
    } else {
      setStep('pick')
    }
  }

  function handlePickLead(lead) {
    const clean = phone.replace(/\D/g, '')
    const sid = createPortalSession(lead.id, clean)
    sessionStorage.setItem(`portal_session_${lead.id}`, sid)
    navigate(`/track/${lead.id}`)
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-navy to-brand-blue flex items-center justify-center p-4">
      <div className="w-full max-w-sm">
        {/* Logo */}
        <div className="text-center mb-8">
          <div className="inline-flex items-center gap-2 bg-white/10 backdrop-blur border border-white/20 rounded-2xl px-5 py-3">
            <div className="w-8 h-8 rounded-lg bg-brand-orange flex items-center justify-center">
              <span className="text-white font-black text-xs">C</span>
            </div>
            <span className="text-white font-black tracking-tight text-lg">CITYLINE</span>
          </div>
          <p className="text-white/60 text-sm mt-3">Track your connection request</p>
        </div>

        {/* Card */}
        <div className="bg-white rounded-2xl shadow-2xl overflow-hidden">

          {/* Phone step */}
          {step === 'phone' && (
            <div className="p-6">
              <h2 className="text-lg font-bold text-gray-900 mb-1">Enter your mobile number</h2>
              <p className="text-sm text-gray-500 mb-5">We'll send a one-time password to verify your identity.</p>
              <form onSubmit={handleSendOtp} className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-gray-600 mb-1.5 uppercase tracking-wide">Mobile Number</label>
                  <div className="flex items-center gap-2 border-2 border-surface-border rounded-xl px-3 py-2.5 focus-within:border-brand-blue transition-colors">
                    <Phone size={15} className="text-gray-400 shrink-0" />
                    <input
                      type="tel"
                      value={phone}
                      onChange={e => { setPhone(e.target.value); setPhoneError('') }}
                      placeholder="10-digit mobile number"
                      maxLength={12}
                      className="flex-1 text-sm outline-none bg-transparent"
                      autoFocus
                    />
                  </div>
                  {phoneError && <p className="text-xs text-red-500 mt-1.5">{phoneError}</p>}
                </div>
                <button
                  type="submit"
                  className="w-full py-2.5 bg-brand-blue text-white rounded-xl font-semibold text-sm flex items-center justify-center gap-2 hover:bg-opacity-90 transition-colors"
                >
                  Send OTP <ArrowRight size={15} />
                </button>
              </form>
            </div>
          )}

          {/* OTP step */}
          {step === 'otp' && (
            <div className="p-6">
              <button onClick={() => { setStep('phone'); setOtp(''); setOtpError('') }} className="text-xs text-brand-blue hover:underline mb-4 flex items-center gap-1">
                ← Change number
              </button>
              <h2 className="text-lg font-bold text-gray-900 mb-1">Enter verification code</h2>
              <p className="text-sm text-gray-500 mb-2">
                Sent to {maskPhone(phone)}
              </p>
              {demoOtp && (
                <div className="mb-4 px-3 py-2 bg-amber-50 border border-amber-200 rounded-lg flex items-start gap-2">
                  <AlertCircle size={14} className="text-amber-500 mt-0.5 shrink-0" />
                  <p className="text-xs text-amber-700">
                    <strong>Demo mode:</strong> Your OTP is <span className="font-mono font-bold tracking-widest">{demoOtp}</span>
                  </p>
                </div>
              )}
              <form onSubmit={handleVerifyOtp} className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-gray-600 mb-1.5 uppercase tracking-wide">6-digit OTP</label>
                  <input
                    type="text"
                    value={otp}
                    onChange={e => { setOtp(e.target.value.replace(/\D/g, '').slice(0, 6)); setOtpError('') }}
                    placeholder="• • • • • •"
                    maxLength={6}
                    className="w-full text-center text-2xl font-mono tracking-[0.5em] px-4 py-3 border-2 border-surface-border rounded-xl focus:outline-none focus:ring-2 focus:ring-brand-blue/30 focus:border-brand-blue bg-gray-50"
                    autoFocus
                  />
                  {otpError && <p className="text-xs text-red-500 mt-1.5">{otpError}</p>}
                </div>
                <button
                  type="submit"
                  disabled={otp.length !== 6}
                  className="w-full py-2.5 bg-brand-blue text-white rounded-xl font-semibold text-sm flex items-center justify-center gap-2 hover:bg-opacity-90 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <CheckCircle2 size={15} /> Verify & Continue
                </button>
              </form>
              <div className="mt-4 text-center">
                {resendSeconds > 0 ? (
                  <p className="text-xs text-gray-400">Resend OTP in {resendSeconds}s</p>
                ) : (
                  <button onClick={handleResend} className="text-xs text-brand-blue hover:underline flex items-center gap-1 mx-auto">
                    <RefreshCw size={11} /> Resend OTP
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Multiple leads — pick one */}
          {step === 'pick' && (
            <div className="p-6">
              <h2 className="text-lg font-bold text-gray-900 mb-1">Multiple requests found</h2>
              <p className="text-sm text-gray-500 mb-4">Select the request you'd like to track:</p>
              <div className="space-y-2">
                {leads.map(lead => (
                  <button
                    key={lead.id}
                    onClick={() => handlePickLead(lead)}
                    className="w-full flex items-center justify-between gap-3 px-4 py-3 border-2 border-surface-border rounded-xl hover:border-brand-blue hover:bg-brand-blue/5 transition-colors text-left group"
                  >
                    <div>
                      <p className="text-sm font-semibold text-gray-800 group-hover:text-brand-blue">{lead.id}</p>
                      <p className="text-xs text-gray-500 mt-0.5">{lead.plan} · {lead.area || lead.city}</p>
                      <p className="text-xs text-gray-400 mt-0.5">{lead.stage}</p>
                    </div>
                    <ChevronRight size={16} className="text-gray-400 group-hover:text-brand-blue shrink-0" />
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* No leads found */}
          {step === 'no_leads' && (
            <div className="p-6 text-center">
              <div className="w-14 h-14 bg-amber-50 rounded-2xl flex items-center justify-center mx-auto mb-3">
                <AlertCircle size={28} className="text-amber-500" />
              </div>
              <h2 className="text-base font-bold text-gray-900 mb-1">No request found</h2>
              <p className="text-sm text-gray-500 mb-5">
                We couldn't find a service request linked to this number. If you've recently submitted a request, please allow a few hours for it to reflect.
              </p>
              <p className="text-sm text-gray-500 mb-4">
                Need help? Call us at{' '}
                <a href={`tel:${SUPPORT_PHONE}`} className="font-semibold text-brand-blue hover:underline">{SUPPORT_PHONE}</a>
              </p>
              <button onClick={() => setStep('phone')} className="text-sm text-brand-blue hover:underline">
                ← Try a different number
              </button>
            </div>
          )}

          {/* Existing customer */}
          {step === 'is_customer' && (
            <div className="p-6 text-center">
              <div className="w-14 h-14 bg-emerald-50 rounded-2xl flex items-center justify-center mx-auto mb-3">
                <CheckCircle2 size={28} className="text-emerald-500" />
              </div>
              <h2 className="text-base font-bold text-gray-900 mb-1">You're already a customer!</h2>
              <p className="text-sm text-gray-500 mb-4">
                Your connection is already active. For account information, bills, and support, please contact us directly.
              </p>
              <p className="text-sm text-gray-500 mb-4">
                Call us at{' '}
                <a href={`tel:${SUPPORT_PHONE}`} className="font-semibold text-brand-blue hover:underline">{SUPPORT_PHONE}</a>
                {' '}or WhatsApp{' '}
                <a href={`https://wa.me/91${SUPPORT_PHONE.replace(/\D/g, '')}`} className="font-semibold text-emerald-600 hover:underline" target="_blank" rel="noopener noreferrer">chat with us</a>.
              </p>
              <button onClick={() => setStep('phone')} className="text-sm text-brand-blue hover:underline">
                ← Try a different number
              </button>
            </div>
          )}

        </div>

        <p className="text-center text-white/40 text-xs mt-6">
          © Cityline Broadband · Customer Portal
        </p>
      </div>
    </div>
  )
}
