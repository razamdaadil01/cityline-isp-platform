// In-memory store for lead tracking portal OTPs and sessions.
// No persistence — data lives only for the current page session.

const _otpSessions = new Map()   // phone -> { otp, expiresAt, attempts, sentAt }
const _portalSessions = new Map()  // sessionId -> { leadId, phone, createdAt }
const _leadPortalInfo = new Map()  // leadId -> { lastLogin, loginCount }

export function createOtp(phone) {
  const otp = String(Math.floor(100000 + Math.random() * 900000))
  const sentAt = new Date().toISOString()
  const expiresAt = new Date(Date.now() + 5 * 60 * 1000).toISOString()
  _otpSessions.set(phone, { otp, expiresAt, attempts: 0, sentAt })
  return otp
}

export function getOtpSession(phone) {
  return _otpSessions.get(phone) ?? null
}

export function canResendOtp(phone) {
  const session = _otpSessions.get(phone)
  if (!session) return true
  return Date.now() - new Date(session.sentAt).getTime() >= 30_000
}

export function verifyOtp(phone, code) {
  const session = _otpSessions.get(phone)
  if (!session) return { ok: false, reason: 'no_session' }
  if (new Date() > new Date(session.expiresAt)) {
    _otpSessions.delete(phone)
    return { ok: false, reason: 'expired' }
  }
  if (session.attempts >= 3) return { ok: false, reason: 'too_many_attempts' }
  session.attempts += 1
  if (session.otp !== code.trim()) return { ok: false, reason: 'wrong_otp' }
  _otpSessions.delete(phone)
  return { ok: true }
}

export function createPortalSession(leadId, phone) {
  const sessionId = `ps-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
  _portalSessions.set(sessionId, { leadId, phone, createdAt: new Date().toISOString() })
  const existing = _leadPortalInfo.get(leadId) ?? { loginCount: 0 }
  _leadPortalInfo.set(leadId, {
    lastLogin: new Date().toISOString(),
    loginCount: existing.loginCount + 1,
  })
  return sessionId
}

export function getPortalSession(sessionId) {
  if (!sessionId) return null
  return _portalSessions.get(sessionId) ?? null
}

export function getLeadPortalInfo(leadId) {
  return _leadPortalInfo.get(leadId) ?? null
}

export function clearPortalSession(sessionId) {
  _portalSessions.delete(sessionId)
}
