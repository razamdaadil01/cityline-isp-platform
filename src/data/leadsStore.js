import { getCustomerType, formatLeadId, getNextLeadIdSequence, peekNextLeadIdSequence } from './customerTypes'
import { logAudit } from './auditLogStore'

const INIT_LEADS = [
  { id: 'LD-201', pipeline: 'B2C', name: 'Ramesh Nair', phone: '9876001122', email: '', area: 'Koramangala', source: 'Website', stage: 'New Inquiry', plan: '100 Mbps Home', assigned: 'Arjun Kumar', salesExecutive: 'Arjun Kumar', assignedInitials: 'AK', assignedColor: 'bg-brand-blue', daysInStage: 2, lastActivity: 'Form submitted', followUp: '2026-05-08', priority: 'high', ekycStatus: null, hwAssigned: null, createdAt: '2026-05-17', address: '12, Brigade Road', city: 'Bangalore', pincode: '560001', state: 'Karnataka', district: 'Bangalore Urban', locality: 'Koramangala', subLocality: '4th Block', siteType: 'FTTH', branchCode: 'CNPL-KOR-01', alternateMobile: '', createdBy: 'Arjun Kumar' },
  { id: 'LD-202', pipeline: 'B2C', name: 'Sunita Bose', phone: '9765443322', email: 'sunita@email.com', area: 'Indiranagar', source: 'Referral', stage: 'Follow-up', plan: '200 Mbps Pro', assigned: 'Preethi Nair', salesExecutive: 'Preethi Nair', assignedInitials: 'PN', assignedColor: 'bg-purple-500', daysInStage: 1, lastActivity: 'Called – Interested', followUp: '2026-05-09', priority: 'high', ekycStatus: null, hwAssigned: null, createdAt: '2026-05-18', address: '45, 5th Main, Indiranagar', city: 'Bangalore', pincode: '560038', state: 'Karnataka', district: 'Bangalore Urban', locality: 'Indiranagar', subLocality: '5th Main', siteType: 'FTTH', branchCode: 'CNPL-IND-01', alternateMobile: '9876000111', createdBy: 'Preethi Nair' },
  { id: 'LD-203', pipeline: 'B2C', name: 'Harish Kulkarni', phone: '9988001133', email: '', area: 'Whitefield', source: 'Walk-in', stage: 'Feasibility', plan: '50 Mbps Starter', assigned: 'Arjun Kumar', salesExecutive: 'Arjun Kumar', assignedInitials: 'AK', assignedColor: 'bg-brand-blue', daysInStage: 4, lastActivity: 'Survey scheduled', followUp: '2026-05-10', priority: 'medium', ekycStatus: 'Sent', hwAssigned: null, createdAt: '2026-05-15', address: '78, Whitefield Main Road', city: 'Bangalore', pincode: '560066', state: 'Karnataka', district: 'Bangalore Urban', locality: 'Whitefield', subLocality: 'ITPL Road', siteType: 'FTTH', branchCode: 'CNPL-WHI-01', alternateMobile: '', createdBy: 'Arjun Kumar' },
  { id: 'LD-205', pipeline: 'B2C', name: 'Deepak Joshi', phone: '9011556677', email: '', area: 'Electronic City', source: 'Cold Call', stage: 'Follow-up', plan: '100 Mbps Home', assigned: 'Suresh Babu', salesExecutive: 'Suresh Babu', assignedInitials: 'SB', assignedColor: 'bg-emerald-500', daysInStage: 6, lastActivity: 'No answer – retry', followUp: '2026-05-07', priority: 'medium', ekycStatus: null, hwAssigned: null, createdAt: '2026-05-13', address: '23, EC Phase II', city: 'Bangalore', pincode: '560100', state: 'Karnataka', district: 'Bangalore Urban', locality: 'Electronic City', subLocality: 'Phase II', siteType: 'FTTH', branchCode: 'CNPL-ELC-01', alternateMobile: '', createdBy: 'Suresh Babu' },
  { id: 'LD-206', pipeline: 'B2C', name: 'Kavita Sharma', phone: '9876543210', email: 'kavita@email.com', area: 'BTM Layout', source: 'Referral', stage: 'Follow-up', plan: '200 Mbps Pro', assigned: 'Anita Sharma', salesExecutive: 'Anita Sharma', assignedInitials: 'AS', assignedColor: 'bg-brand-orange', daysInStage: 2, lastActivity: 'Quote emailed', followUp: '2026-05-11', priority: 'medium', ekycStatus: null, hwAssigned: null, createdAt: '2026-05-17', address: '34, BTM 2nd Stage', city: 'Bangalore', pincode: '560076', state: 'Karnataka', district: 'Bangalore Urban', locality: 'BTM Layout', subLocality: '2nd Stage', siteType: 'FTTH', branchCode: 'CNPL-002', alternateMobile: '9123456789', createdBy: 'Anita Sharma', selectedPackage: { packageId: 'BWP-002' } },
  { id: 'LD-208', pipeline: 'B2C', name: 'Lakshmi Devi', phone: '9123456780', email: '', area: 'Koramangala', source: 'Walk-in', stage: 'Lost', plan: '50 Mbps Starter', assigned: 'Preethi Nair', salesExecutive: 'Preethi Nair', assignedInitials: 'PN', assignedColor: 'bg-purple-500', daysInStage: 12, lastActivity: 'Not interested', followUp: '', priority: 'low', ekycStatus: null, hwAssigned: null, createdAt: '2026-05-07', address: '56, Koramangala 4th Block', city: 'Bangalore', pincode: '560034', state: 'Karnataka', district: 'Bangalore Urban', locality: 'Koramangala', subLocality: '4th Block', siteType: 'FTTH', branchCode: 'CNPL-KOR-01', alternateMobile: '', createdBy: 'Preethi Nair' },
  { id: 'LD-210', pipeline: 'B2C', name: 'Rekha Menon', phone: '9871234560', email: '', area: 'HSR Layout', source: 'Referral', stage: 'Follow-up', plan: '500 Mbps Ultra', assigned: 'Anita Sharma', salesExecutive: 'Anita Sharma', assignedInitials: 'AS', assignedColor: 'bg-brand-orange', daysInStage: 2, lastActivity: 'WhatsApp sent', followUp: '2026-05-09', priority: 'high', ekycStatus: null, hwAssigned: null, createdAt: '2026-05-18', address: '11, HSR Sector 1', city: 'Bangalore', pincode: '560102', state: 'Karnataka', district: 'Bangalore Urban', locality: 'HSR Layout', subLocality: 'Sector 1', siteType: 'FTTH', branchCode: 'CNPL-HSR-01', alternateMobile: '', createdBy: 'Admin' },
  { id: 'LD-212', pipeline: 'B2C', name: 'Pooja Nair', phone: '9432109876', email: '', area: 'Electronic City', source: 'Social Media', stage: 'Follow-up', plan: '100 Mbps Home', assigned: 'Preethi Nair', salesExecutive: 'Preethi Nair', assignedInitials: 'PN', assignedColor: 'bg-purple-500', daysInStage: 5, lastActivity: 'Missed call returned', followUp: '2026-05-07', priority: 'medium', ekycStatus: null, hwAssigned: null, createdAt: '2026-05-14', address: '89, EC Phase I', city: 'Bangalore', pincode: '560100', state: 'Karnataka', district: 'Bangalore Urban', locality: 'Electronic City', subLocality: 'Phase I', siteType: 'FTTH', branchCode: 'CNPL-ELC-01', alternateMobile: '', createdBy: 'Preethi Nair' },
  { id: 'LD-213', pipeline: 'B2C', name: 'Mohan Das', phone: '9345678901', email: 'mohan@email.com', area: 'BTM Layout', source: 'Walk-in', stage: 'New Inquiry', plan: '50 Mbps Starter', assigned: 'Suresh Babu', salesExecutive: 'Suresh Babu', assignedInitials: 'SB', assignedColor: 'bg-emerald-500', daysInStage: 0, lastActivity: 'Walked in today', followUp: '2026-05-09', priority: 'medium', ekycStatus: null, hwAssigned: null, createdAt: '2026-05-19', address: '45, BTM Layout', city: 'Bangalore', pincode: '560076', state: 'Uttar Pradesh', district: 'Gautam Buddha Nagar', locality: 'Sector 62', subLocality: 'Block A', siteType: 'Sector', branchCode: 'CNPL-003', alternateMobile: '', createdBy: 'Suresh Babu' },
  { id: 'LD-215', pipeline: 'B2C', leadName: 'Ramesh Nair — 100 Mbps Home', name: 'Ramesh Nair', phone: '9876001890', email: 'ramesh.nair@email.com', area: 'Koramangala', source: 'Website', stage: 'Installation Visit', plan: '100 Mbps Home', assigned: 'Arjun Kumar', salesExecutive: 'Arjun Kumar', assignedInitials: 'AK', assignedColor: 'bg-brand-blue', daysInStage: 1, lastActivity: 'Moved to Installation Visit', followUp: '', priority: 'high', ekycStatus: 'Completed', hwAssigned: null, createdAt: '2026-05-21', address: '12, Brigade Road', city: 'Bangalore', pincode: '560001', state: 'Karnataka', district: 'Bangalore Urban', locality: 'Koramangala', subLocality: 'Block 5', siteType: 'FTTH', branchCode: 'CNPL-001', alternateMobile: '9812345678', createdBy: 'Arjun Kumar', selectedPackage: { packageId: 'BWP-001' }, bandwidthPackage: { packageId: 'BWP-001', customPrice: null }, kycDocs: { aadhaar: 'aadhaar_ramesh.pdf', panCard: 'pan_ramesh.pdf', customerPhoto: 'photo_ramesh.jpg' }, stageHistory: [
    { stage: 'New Inquiry',        date: '2026-05-19', movedBy: 'Arjun Kumar', fields: { 's1-f1': 'Website', 's1-f2': '100 Mbps' } },
    { stage: 'Contacted',          date: '2026-05-20', movedBy: 'Arjun Kumar', fields: { 's2-f1': 'Call', 's2-f2': 'Yes' } },
    { stage: 'Site Survey',        date: '2026-05-20', movedBy: 'Arjun Kumar', fields: { 's4-f1': 'Feasible' } },
    { stage: 'Quotation Sent',     date: '2026-05-21', movedBy: 'Arjun Kumar', fields: { 's5-f1': '3500', 's5-f2': '100 Mbps' } },
    { stage: 'Installation Visit', date: '2026-05-22', movedBy: 'Arjun Kumar', fields: { 's5d-f1': '2026-05-23', 's5d-f2': '10:30', 's5d-f3': 'Ravi Technician (ENG-001)' } },
  ] },
  { id: 'LD-220', pipeline: 'B2C', name: 'Ananya Krishnan', phone: '9087654321', email: 'ananya.k@email.com', area: 'Koramangala', source: 'Website', stage: 'New Inquiry', plan: '100 Mbps Home', assigned: 'Arjun Kumar', salesExecutive: 'Arjun Kumar', assignedInitials: 'AK', assignedColor: 'bg-brand-blue', daysInStage: 1, lastActivity: 'Website enquiry submitted', followUp: '', priority: 'medium', ekycStatus: null, hwAssigned: null, createdAt: '2026-11-15', address: '34, 4th Block, Koramangala', city: 'Bangalore', pincode: '560034', state: 'Karnataka', district: 'Bangalore Urban', locality: 'Koramangala', subLocality: '4th Block', siteType: 'FTTH', branchCode: 'CNPL-KOR-01', alternateMobile: '', connectionType: 'Home', serviceAvailable: true, consentAt: '2026-11-15T09:30:00.000Z', createdBy: 'Website' },
  { id: 'LD-221', pipeline: 'Enterprise', name: 'Dhruv Kapoor', companyName: 'Kapoor Tech Solutions', contactPerson: 'Dhruv Kapoor', phone: '9034567890', email: 'dhruv@kapoortech.com', area: 'Sector 18', source: 'Website', stage: 'New Inquiry Filed', plan: 'ILL 100 Mbps Monthly', assigned: null, salesExecutive: null, assignedInitials: null, assignedColor: 'bg-gray-400', daysInStage: 0, lastActivity: 'Website enquiry submitted', followUp: '', priority: 'medium', ekycStatus: null, hwAssigned: null, createdAt: '2026-11-20', address: 'Sector 18, Noida', city: 'Noida', pincode: '201301', state: 'Uttar Pradesh', district: 'Gautam Buddha Nagar', locality: 'Sector 18', subLocality: '', siteType: null, branchCode: null, alternateMobile: '', connectionType: 'Business', serviceAvailable: null, consentAt: '2026-11-20T14:00:00.000Z', createdBy: 'Website', gstRegistered: false, gstNumber: '', companyAddress: 'Sector 18, Noida, Uttar Pradesh - 201301', bandwidthPackage: null },
  { id: 'LD-209', pipeline: 'Custom', name: 'Vinod Kumar', phone: '9988776655', email: 'vinod@email.com', area: 'Indiranagar', source: 'Cold Call', stage: 'Quotation', plan: '200 Mbps Pro', assigned: 'Suresh Babu', salesExecutive: 'Suresh Babu', assignedInitials: 'SB', assignedColor: 'bg-emerald-500', daysInStage: 0, lastActivity: 'Quotation sent', followUp: '2026-05-08', priority: 'low', ekycStatus: null, hwAssigned: null, createdAt: '2026-05-19', address: '23, Indiranagar 12th Main', city: 'Bangalore', pincode: '560038', state: 'Karnataka', district: 'Bangalore Urban', locality: 'Indiranagar', subLocality: '12th Main', siteType: 'FTTH', branchCode: 'CNPL-IND-02', alternateMobile: '', createdBy: 'Suresh Babu' },
  // Enterprise — 4 leads
  { id: 'LD-301', pipeline: 'Enterprise', name: 'Sunil Mehta',     companyName: 'TechSpark Solutions Pvt Ltd', contactPerson: 'Sunil Mehta',     phone: '9812340001', email: 'sunil@techspark.in',     area: 'Whitefield',      source: 'Website',   stage: 'New Inquiry Filed', plan: '500 Mbps Ultra', assigned: 'Arjun Kumar', salesExecutive: 'Arjun Kumar',  assignedInitials: 'AK', assignedColor: 'bg-brand-blue',   daysInStage: 1, lastActivity: 'Lead filed',              followUp: '2026-05-25', priority: 'high',   ekycStatus: null, hwAssigned: null, createdAt: '2026-05-22', address: 'Plot 12, Whitefield Tech Park',      city: 'Bangalore', pincode: '560066', state: 'Karnataka', district: 'Bangalore Urban', locality: 'Whitefield',      subLocality: 'ITPL Road',  siteType: 'FTTH', branchCode: 'CNPL-WHI-01', alternateMobile: '',          createdBy: 'Arjun Kumar',  gstRegistered: true,  gstNumber: '29AABCT1332L1ZB', companyAddress: 'Plot 12, Whitefield Tech Park, ITPL Road, Bangalore - 560066', bandwidthPackage: { packageId: 'BWP-003', customPrice: null, approvalStatus: 'Approved', requestedBy: 'Arjun Kumar', requestedAt: '2026-05-22', approver: 'Regional Manager', resolvedBy: 'Regional Manager', resolvedAt: '2026-05-23', notes: 'Standard ILL enterprise rate' } },
  { id: 'LD-302', pipeline: 'Enterprise', name: 'Priya Venkatesh', companyName: 'Meridian Infosystems Ltd',    contactPerson: 'Priya Venkatesh', phone: '9812340002', email: 'priya@meridian.co.in',   area: 'Marathahalli',    source: 'Referral',  stage: 'Discussion',        plan: '200 Mbps Pro',   assigned: 'Preethi Nair', salesExecutive: 'Preethi Nair', assignedInitials: 'PN', assignedColor: 'bg-purple-500',   daysInStage: 3, lastActivity: 'Initial discussion done', followUp: '2026-05-26', priority: 'high',   ekycStatus: null, hwAssigned: null, createdAt: '2026-05-20', address: '5th Floor, Tower B, Marathahalli',   city: 'Bangalore', pincode: '560037', state: 'Karnataka', district: 'Bangalore Urban', locality: 'Marathahalli',    subLocality: 'Bridge Area', siteType: 'FTTH', branchCode: 'CNPL-MAR-01', alternateMobile: '9812340099', createdBy: 'Preethi Nair', gstRegistered: true,  gstNumber: '29AADCM1234M1Z5', companyAddress: '5th Floor, Tower B, Kalyan Nagar, Marathahalli, Bangalore - 560037', bandwidthPackage: { packageId: 'BWP-002', customPrice: null, approvalStatus: 'Pending', requestedBy: 'Preethi Nair', requestedAt: '2026-05-21', approver: 'Regional Manager', resolvedBy: null, resolvedAt: null, notes: '' } },
  { id: 'LD-303', pipeline: 'Enterprise', name: 'Rajesh Bhatt',    companyName: 'GreenLeaf Exports',           contactPerson: 'Rajesh Bhatt',    phone: '9812340003', email: '',                        area: 'Electronic City', source: 'Cold Call', stage: 'Follow-up',         plan: '100 Mbps Home',  assigned: 'Anita Sharma', salesExecutive: 'Anita Sharma', assignedInitials: 'AS', assignedColor: 'bg-brand-orange', daysInStage: 2, lastActivity: 'Follow-up scheduled',    followUp: '2026-05-27', priority: 'medium', ekycStatus: null, hwAssigned: null, createdAt: '2026-05-21', address: '23, EC Industrial Area',             city: 'Bangalore', pincode: '560100', state: 'Karnataka', district: 'Bangalore Urban', locality: 'Electronic City', subLocality: 'Phase II',   siteType: 'FTTH', branchCode: 'CNPL-ELC-01', alternateMobile: '',          createdBy: 'Anita Sharma', gstRegistered: false, gstNumber: '',                companyAddress: '', bandwidthPackage: null },
  { id: 'LD-304', pipeline: 'Enterprise', name: 'Nandini Kapur',   companyName: 'Kapur & Associates LLP',      contactPerson: 'Nandini Kapur',   phone: '9812340004', email: 'nandini@kapurassoc.com', area: 'Indiranagar',     source: 'Referral',  stage: 'Proposal',          plan: '200 Mbps Pro',   assigned: 'Suresh Babu',  salesExecutive: 'Suresh Babu', assignedInitials: 'SB', assignedColor: 'bg-emerald-500',  daysInStage: 1, lastActivity: 'Proposal sent',           followUp: '2026-05-28', priority: 'high',   ekycStatus: null, hwAssigned: null, createdAt: '2026-05-22', address: '34, 12th Main, Indiranagar',          city: 'Bangalore', pincode: '560038', state: 'Karnataka', district: 'Bangalore Urban', locality: 'Indiranagar',     subLocality: '12th Main',  siteType: 'FTTH', branchCode: 'CNPL-IND-01', alternateMobile: '9812340005', createdBy: 'Suresh Babu',  gstRegistered: true,  gstNumber: '29AAFCK1234K1Z8', companyAddress: '34, 12th Main, Indiranagar, Bangalore - 560038', bandwidthPackage: { packageId: 'BWP-002', customPrice: 14000, approvalStatus: 'Approved', requestedBy: 'Suresh Babu', requestedAt: '2026-05-22', approver: 'Regional Manager', resolvedBy: 'Regional Manager', resolvedAt: '2026-05-23', notes: 'Negotiated rate for 2-year contract' } },
  { id: 'LD-305', pipeline: 'Enterprise', name: 'Vikram Enterprises', companyName: 'Vikram Enterprises',          contactPerson: 'Vikram Enterprises', phone: '9900112233', email: '',                        area: 'Noida',           source: 'Referral',  stage: 'Proposal',          plan: 'ILL 100 Mbps Monthly', assigned: 'Preethi Nair', salesExecutive: 'Preethi Nair', assignedInitials: 'PN', assignedColor: 'bg-purple-500',   daysInStage: 2, lastActivity: 'Proposal sent',           followUp: '2026-06-02', priority: 'high',   ekycStatus: null, hwAssigned: null, createdAt: '2026-05-28', address: 'Sector 62, Noida',                   city: 'Noida',     pincode: '201309', state: 'Uttar Pradesh', district: 'Gautam Buddha Nagar', locality: 'Sector 62',       subLocality: '',           siteType: 'FTTH', branchCode: 'CNPL-NOI-01', alternateMobile: '',          createdBy: 'Preethi Nair', gstRegistered: true,  gstNumber: '',                companyAddress: 'Sector 62, Noida, Uttar Pradesh - 201309', bandwidthPackage: { packageId: 'BWP-001', customPrice: null } },
]

let _leads = [...INIT_LEADS]
console.log('LEADS LOADED:', _leads.length, _leads.map(l => l.id))
const _listeners = []

export function getLeads() {
  return _leads
}

export function saveLead(lead) {
  const exists = _leads.find(l => l.id === lead.id)
  if (exists) {
    _leads = _leads.map(l => l.id === lead.id ? lead : l)
    if (exists.stage !== lead.stage && lead.stage) {
      if (lead.stage === 'Lost') {
        const reason = lead.stageFields?.Lost?.['lost-reason'] || lead.stageFields?.Lost?.reason || ''
        logAudit({ module: 'Sales', action: 'Edit', details: `Lead ${lead.id} (${lead.name}) marked Lost${reason ? ` — ${reason}` : ''}` })
      } else {
        logAudit({ module: 'Sales', action: 'Edit', details: `Lead ${lead.id} (${lead.name}) stage: ${exists.stage} → ${lead.stage}` })
      }
    }
  } else {
    _leads = [lead, ..._leads]
  }
  _listeners.forEach(fn => fn([..._leads]))
}

export function canMoveLeadToStage(lead, targetStage, opts = {}) {
  const { feasibilityRequests } = opts
  if (lead.pipeline === 'B2C' && targetStage === 'Won') {
    return { allowed: false, reason: 'Won is set automatically when installation is completed.' }
  }
  if (lead.pipeline === 'B2C' && targetStage === 'Installation Visit') {
    const feasApproved = lead.feasibilityStatus === 'Approved' ||
      feasibilityRequests?.find(r => r.leadId === lead.id)?.feasibilityStatus === 'Approved'
    if (!feasApproved) {
      return { allowed: false, reason: 'Feasibility must be approved first.' }
    }
  }
  if (lead.pipeline === 'Enterprise' && targetStage === 'Won' && lead.stage !== 'Proposal') {
    return { allowed: false, reason: 'Mark as Won is only available from the Proposal stage.' }
  }
  return { allowed: true, reason: '' }
}

export function subscribeLeads(fn) {
  _listeners.push(fn)
  return () => {
    const i = _listeners.indexOf(fn)
    if (i > -1) _listeners.splice(i, 1)
  }
}

// TODO: existing leads still show old LD-XXX format; only new leads use configured format
export function nextSalesLeadId(customerTypeId = 'resident') {
  const type = getCustomerType(customerTypeId)
  if (!type) {
    // Unknown/invalid customerTypeId — fall back to the old scheme rather
    // than hard-failing lead creation.
    const nums = _leads.map(l => l.id.match(/^LD-(\d+)$/)).filter(Boolean).map(m => Number(m[1]))
    return `LD-${(nums.length ? Math.max(...nums) : 0) + 1}`
  }
  const seq = getNextLeadIdSequence(customerTypeId)
  return formatLeadId(type, seq)
}

// Non-mutating: returns the ID nextSalesLeadId() would issue next without
// advancing the sequence. Use only for display-only ID previews in forms.
export function peekNextLeadId(customerTypeId = 'resident') {
  const type = getCustomerType(customerTypeId)
  if (!type) {
    const nums = _leads.map(l => l.id.match(/^LD-(\d+)$/)).filter(Boolean).map(m => Number(m[1]))
    return `LD-${(nums.length ? Math.max(...nums) : 0) + 1}`
  }
  const seq = peekNextLeadIdSequence(customerTypeId)
  return formatLeadId(type, seq)
}
