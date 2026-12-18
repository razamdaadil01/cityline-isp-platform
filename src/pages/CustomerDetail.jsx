import { useState, useEffect, useRef, useMemo } from 'react'
import { useParams, useNavigate, Navigate } from 'react-router-dom'
import {
  ArrowLeft, Wifi, WifiOff, Phone, Mail, MapPin, Eye, EyeOff,
  Ticket, MessageSquare, Smartphone, Ban, AlertTriangle, FileText, Download,
  CheckCircle, XCircle, Clock, Cpu, Activity, Radio,
  ChevronRight, Edit2, Plus, Signal, Network, Server, Copy,
  LayoutGrid, List, RotateCcw, AlertOctagon, Zap, RefreshCw, MoreVertical, X, Search,
  PackageSearch, Receipt, Lock, UserX, Upload,
  ClipboardList, Users, CheckCircle2, CreditCard, Send, BookOpen,
  Landmark, ArrowDownLeft, ArrowRightLeft, BellOff,
  CalendarClock, CreditCard as CreditCardIcon, Award,
} from 'lucide-react'
import Badge from '../components/ui/Badge'
import Button from '../components/ui/Button'
import Card, { CardHeader } from '../components/ui/Card'
import Modal from '../components/ui/Modal'
import { FormField, Input, Select, Textarea } from '../components/ui/FormInputs'
import { getAllCustomers, subscribeCustomers, updateCustomer, effectiveStatus, getConnectionStatus, getKycValidity } from '../data/customersData'
import { getBadgesForCustomer, subscribeLoyaltyBadges, getLoyaltyBadges, colorFor } from '../data/loyaltyBadgesStore'
import { exportCsv } from '../utils/csvExport'
import { computeExpiry, getCustomerSubscription, computeGst } from '../utils/customerUtils'
import { getPPPoEId, getAppPassword, getCustomerType } from '../data/customerTypes'
import { logAudit, getAuditLogsByCustomer, subscribeAuditLogs } from '../data/auditLogStore'
import { getBillingSettings, subscribeBillingSettings } from '../data/billingSettingsStore'
import {
  getDeposit, getDepositHeldAmount, subscribeDeposits, recordDeposit,
  refundDeposit, adjustDeposit, DEPOSIT_MODES,
} from '../data/securityDepositStore'
import {
  getTickets, saveTicket, nextTicketNumber, computeSlaDeadline,
  subscribeTickets, CATEGORY_SUBCATEGORIES, TECHNICIANS,
} from '../data/ticketsStore'
import {
  getRecoveries, subscribeRecoveries, addRecovery, nextRecoveryId,
  RECOVERY_REASONS, RECOVERY_STATUS_CFG, RECOVERY_TERMINAL_STATUSES,
} from '../data/customerRecoveryStore'
import {
  getActiveUserAssignmentsForCustomer, subscribeUserAssignments, linkToRecovery,
  getUserAssignments,
} from '../data/userAssignmentStore'
import { getProduct } from '../data/productStore'
import {
  getSettlementByCustomerId, subscribeSettlements, addSettlement, nextSettlementId,
} from '../data/settlementStore'
import { computeCustomerLedger } from '../utils/ledgerUtils'
import {
  getInvoices, subscribeInvoices, getOutstandingTotal, updateInvoice, addInvoice, cancelInvoice, issueCreditNote,
} from '../data/invoicesStore'
import { getPaymentsForCustomer, subscribePayments, recordPayment } from '../data/paymentsStore'
import { getPlans } from '../data/packagesStore'
import { getCompanyEntity, getEntityState } from '../data/companyEntities'
import { getGeneralSettings } from '../data/generalSettingsStore'
import { canSend } from '../utils/dndUtils'
import { getTemplatesForChannel } from '../data/notificationTemplatesStore'
import { render as renderTemplate } from '../utils/templateRender'
import { renewSubscription, changePlan } from '../utils/subscriptionUtils'
import { dispatchNotification } from '../utils/notificationDispatch'
import { getTr069DeviceByCustomerId } from '../data/tr069Store'
import LinkedTasksPanel from '../components/tasks/LinkedTasksPanel'
import CustomerFtthPath from '../components/ftth/CustomerFtthPath'
import { syncPortToCustomerStatus } from '../utils/ftthFlow'
import { getCurrentUser } from '../data/sessionStore'

import { getCustomerNetworkPath, getCustomerIllPath } from '../data/ftthStore'
import {
  LineChart, Line, XAxis, YAxis, ResponsiveContainer, ReferenceLine, Tooltip as RechartTooltip,
} from 'recharts'

// ── Mock customer dataset ────────────────────────────────────────────────────

// Build a customer record from base data
const actorName = () => getCurrentUser()?.name ?? 'System'

function makeCustomerFromBase(id) {
  const base = getAllCustomers().find(c => c.id === id)
  if (!base) {
    return {
      id, name: 'Unknown Customer', phone: '—', altPhone: '—', telephone: '—', email: '—',
      dob: '—', gender: '—', status: 'inactive', online: false,
      services: [], packages: [], expiry: null, outstandingDues: 0, ekyc: 'pending', accountManager: '—',
      createdOn: '—',
      address: { area: '—', subArea: '—', box: '—', street: '—', building: '—', zone: '—' },
      payment: { mode: '—', advanceDeposit: 0, creditLimit: 0, billingCycle: '—' },
      radius: { jazeUserId: '—', pppoeUsername: '—', pppoePassword: '—', appPassword: '—', nas: '—', interface: '—', ipAddress: '—', macAddress: '—' },
      kyc: { aadhaar: 'pending', pan: 'pending', photo: 'pending', agreementSigned: false, documents: {} },
      notes: '',
    }
  }
  const idSlug = base.id.replace('-', '').toLowerCase()
  // ENT- customers are Corporate accounts and carry a GST No. + verification
  // status (customersData.js); Residential (RES-) customers have neither, so
  // customerType/gstNo/gstVerified are left unset for them — unchanged from
  // today's behavior (Customer Type/GST No. fields render as "—"). Customers
  // converted from a Won lead (leadConversion.js) carry their own
  // customerType ('Residential'/'Corporate') directly on the base record.
  const isCorporate = base.id.startsWith('ENT') || base.customerType === 'Corporate'
  return {
    id: base.id,
    name: base.name,
    phone: base.phone.replace(/(\d{5})(\d{5})/, '$1 $2'),
    altPhone: base.altPhone ?? '—',
    // Was silently fabricating a fake "<name-slug>@email.com" when the
    // record had no real email — the 29 static RES- seed records never
    // set one, so every one of them showed a made-up address as if it
    // were real. Falls back to "—" now, consistent with every other
    // missing field on this page.
    email: base.email ?? '—',
    telephone: base.telephone ?? '—',
    dob: base.dob ?? '—',
    gender: base.gender ?? '—',
    sonOf: base.sonOf,
    panCard: base.panCard,
    profilePicture: base.profilePicture,
    sourceLeadId: base.sourceLeadId ?? null,
    ...(isCorporate
      ? {
          customerType: 'Corporate',
          gstNo: base.gstNo ?? '—',
          gstVerified: !!base.gstVerified,
          // Legal Company Name/Contact Person/GST Type/Accounts & Technical
          // Contact — only ever present on customers converted from a Won
          // Corporate lead (leadConversion.js) or a base record that's had
          // them added directly; passed through as-is like address/
          // connection/sales below, since InfoField already renders a
          // missing value as "—".
          companyName: base.companyName,
          contactPersonName: base.contactPersonName,
          contactPersonEmail: base.contactPersonEmail,
          gstType: base.gstType,
          accountsContact: base.accountsContact,
          technicalContact: base.technicalContact,
        }
      : (base.customerType ? { customerType: base.customerType } : {})),
    status: base.status,
    online: getConnectionStatus(base).online,
    connectionStatus: getConnectionStatus(base),
    services: base.services ?? [],
    // Package Details' per-package subscription records (plan/speed/
    // validity/amount/dates) — null until Add Service (PackagesTab)
    // actually persists a real customer-specific list; the tab itself
    // falls back to the shared PACKAGES mock display when this is null.
    packages: base.packages ?? null,
    // Plan renewal date — customersData.js's existing flat field (already
    // shown and date-range-filterable on the Customers List); surfaced here
    // too so effectiveStatus() can derive an Expired display for a lapsed
    // Active customer on this page as well.
    expiry: base.expiry ?? null,
    circuit: base.circuit ?? null,
    outstandingDues: 0,
    ekyc: base.status === 'active' ? 'verified' : 'pending',
    accountManager: base.accountManager ?? 'Admin User',
    createdOn: base.createdOn ?? '01 Jan 2023',
    // Customers converted from a lead (leadConversion.js) carry a real
    // address object — pass it through as-is; base-only customersData.js
    // rows never have one, so the placeholder defaults below are unchanged
    // for them. `zone` is handled separately: the raw record's top-level
    // `zone` (customersData.js, e.g. used by the Customers List table) was
    // never actually read onto the returned customer object here, so it
    // silently went unused on this page even though it's real, non-fake
    // data — and buildCustomerFromLead sets a top-level `zone` on converted
    // customers too, but never an `address.zone`. Chosen fix: fall back to
    // it explicitly (base.address?.zone, then base.zone, then "—") rather
    // than leave it dead — low risk since it only affects this one field,
    // and an explicit address.zone (if one's ever set) still wins.
    address: {
      area: '—', subArea: '—', box: '—', street: '—', building: '—',
      ...base.address,
      zone: base.address?.zone ?? base.zone ?? '—',
    },
    connection: base.connection ?? {},
    ownership: base.ownership ?? {},
    sales: base.sales ?? {},
    payment: base.payment ?? { mode: 'UPI', advanceDeposit: 1000, creditLimit: 3000, billingCycle: '1st of every month' },
    // jazeUserId/pppoePassword/appPassword prefer a persisted base.radius.*
    // value (Connection Details' Edit form writes one via updateCustomer())
    // over the deterministic getPPPoEId()/getAppPassword() default — the
    // same "override wins, else compute/default" pattern connection/sales/
    // address already use above. pppoeUsername prefers the value stored on
    // the customer (written at conversion time by installationsStore.js
    // convertLeadToCustomer), falling back to recomputing — so manually
    // created customers and any record missing the stored value still work.
    radius: {
      jazeUserId: base.radius?.jazeUserId ?? idSlug,
      pppoeUsername: base.pppoeUsername ?? base.radius?.pppoeUsername ?? getPPPoEId({ name: base.name, id: base.id }, isCorporate ? 'corporate' : 'resident'),
      pppoePassword: base.radius?.pppoePassword ?? '—',
      appPassword: base.radius?.appPassword ?? '—',
      nas: base.radius?.nas ?? 'NAS-01',
      interface: base.radius?.interface ?? '—',
      ipAddress: base.radius?.ipAddress ?? '—',
      macAddress: base.radius?.macAddress ?? '—',
    },
    // aadhaar/pan/photo prefer real upload presence (kyc.documents, written
    // by ProfileTab's KYC Documents card via updateCustomer()) over the
    // status-derived default below — same "override wins, else compute/
    // default" pattern radius above uses. 'pan' is Address Proof's status
    // field despite the name (pre-existing naming on this object, kept as
    // -is). idProofType/addressProofType/signatureUploaded/docVerified/
    // docComment previously had no read path here at all — always undefined
    // for every customer except the one hardcoded MOCK_CUSTOMERS literal —
    // now read through from a persisted edit the same way connection/sales
    // already do.
    kyc: {
      aadhaar: (base.kyc?.documents?.aadhaarFront || base.kyc?.documents?.aadhaarBack)
        ? 'uploaded' : (base.status === 'active' ? 'verified' : 'pending'),
      pan: base.kyc?.documents?.addressProof
        ? 'uploaded' : (base.status === 'active' ? 'verified' : 'pending'),
      photo: base.kyc?.documents?.photo
        ? 'uploaded' : (base.status === 'active' ? 'uploaded' : 'pending'),
      agreementSigned: base.status === 'active',
      idProofType: base.kyc?.idProofType,
      addressProofType: base.kyc?.addressProofType,
      signatureUploaded: base.kyc?.signatureUploaded ?? false,
      docVerified: base.kyc?.docVerified ?? false,
      docComment: base.kyc?.docComment ?? '',
      documents: base.kyc?.documents ?? {},
      verifiedOn: base.kyc?.verifiedOn ?? null,
    },
    dnd: base.dnd ?? null,
    billingType: base.billingType ?? 'Prepaid',
    advanceMonths: base.advanceMonths ?? null,
    advancePaidUntil: base.advancePaidUntil ?? null,
    autoRenew: base.autoRenew ?? (base.billingType !== 'Postpaid'),
    creditBalance: base.creditBalance ?? 0,
    notes: base.notes ?? '',
    notesArray: base.notesArray ?? [],
    selectedPackage: base.selectedPackage ?? null,
    bandwidthPackage: base.bandwidthPackage ?? null,
    subscription: base.subscription ?? null,
    activationDate: base.activationDate ?? null,
    ftth: base.ftth ?? null,
  }
}

// ── Per-tab mock data ────────────────────────────────────────────────────────

// ── Phase 4 — Final Settlement calculation helpers ──────────────────────────
function computeProRataCharge(customer, today = new Date()) {
  const sub = getCustomerSubscription(customer)
  const monthlyAmount = sub?.price ?? 0
  const daysInMonth = new Date(today.getFullYear(), today.getMonth() + 1, 0).getDate()
  const dayOfMonth = today.getDate()
  return Math.round((monthlyAmount / daysInMonth) * dayOfMonth * 100) / 100
}

// Real per-item cost basis: productStore.js's HARDWARE_CATALOG-backed
// sellingPrice (ONT Device ₹1800, WiFi Router ₹1500, etc.) and its
// `chargeable` flag — the same fields Ticket Detail's Add Hardware modal
// already uses for its Chargeable/Non-Chargeable split. Phase 3's recovery
// work order only records ONE outcome for the whole order, not a
// per-item flag, so for 'partial_recovery' this can't know exactly which
// item(s) were the problem — it estimates half the linked hardware's total
// value rather than guessing which specific item. Either way this is only
// ever a *default*: GenerateSettlementModal renders it in an editable
// field so the admin can correct it before generating the settlement.
function computeHardwarePenaltyDefault(recovery) {
  if (!recovery) return 0
  const linkedItems = getUserAssignments()
    .filter(a => a.recoveryWorkOrderId === recovery.id)
    .flatMap(a => a.items)
  const totalValue = linkedItems.reduce((sum, it) => {
    const product = getProduct(it.productId)
    if (!product?.chargeable) return sum
    const qty = it.serials.length || it.macs.length || it.qty || 1
    return sum + (product.sellingPrice ?? 0) * qty
  }, 0)

  if (recovery.status === 'missing_hardware' || recovery.status === 'damaged_hardware') return totalValue
  if (recovery.status === 'partial_recovery') return Math.round(totalValue / 2)
  return 0 // 'completed' — nothing missing or damaged
}

const INVENTORY = [
  { type: 'ONU / ONT', model: 'ZTE F670L',   serial: 'ZTEGCB3A12F4', mac: 'A4:C3:F0:11:22:33', signalRx: -18.4, signalTx: 2.1, port: 'OLT-AW-01 / PON-3 / Port-12', status: 'online' },
  { type: 'Router',    model: 'TP-Link C6',   serial: 'TPL2024WR0091', mac: 'D4:AD:BD:00:11:22', signalRx: null,  signalTx: null, port: 'LAN port of ONU',             status: 'online' },
]


// ── Helpers ──────────────────────────────────────────────────────────────────

const STATUS_CFG = {
  active:    { variant: 'green',  label: 'Active' },
  suspended: { variant: 'yellow', label: 'Suspended' },
  inactive:  { variant: 'gray',   label: 'Inactive' },
  expired:   { variant: 'red',    label: 'Expired' },
  // Phase 1 Customer Disconnection flow — kept visually distinct from
  // 'suspended' (yellow/amber) and from each other: amber/orange while the
  // request is still in flight, black for the final closed state.
  'Pending Disconnection': { variant: 'orange', label: 'Pending Disconnection' },
  'Disconnected':          { variant: 'black',  label: 'Disconnected' },
  'Pending Activation':    { variant: 'blue',   label: 'Pending Activation' },
}

const SUSPEND_REASONS = ['Non-payment', 'Customer request', 'Other']
const TERMINATE_REASONS = ['Customer request', 'Relocation', 'Service dissatisfaction', 'Non-payment', 'Other']
const INACTIVE_REASONS = ['Customer request', 'Non-renewal', 'Line dormant', 'Other']

function formatAuditTimestamp(ts) {
  if (!ts) return ''
  const d = new Date(ts.replace(' ', 'T'))
  return isNaN(d.getTime()) ? ts.slice(0, 16) : formatActivityTime(d)
}

function formatActivityTime(d) {
  const day = String(d.getDate()).padStart(2, '0')
  const month = d.toLocaleString('en-US', { month: 'short' })
  const hh = String(d.getHours()).padStart(2, '0')
  const mm = String(d.getMinutes()).padStart(2, '0')
  return `${day} ${month} ${d.getFullYear()} ${hh}:${mm}`
}

const SERVICE_STYLE = {
  'Broadband':   'bg-brand-blue/10 text-brand-blue',
  'Landline':    'bg-navy/10 text-navy',
  'OTT':         'bg-purple-100 text-purple-700',
  'ILL':         'bg-brand-orange/10 text-brand-orange',
  'Intercom':    'bg-cyan-100 text-cyan-700',
  'Business BB': 'bg-emerald-100 text-emerald-700',
}

const PRIORITY_CFG = {
  P1: 'bg-red-100 text-red-700',
  P2: 'bg-amber-100 text-amber-700',
  P3: 'bg-gray-100 text-gray-600',
  P4: 'bg-gray-100 text-gray-500',
}

// Matches ticketsStore.js's TICKET_STATUSES / TicketCreate.jsx's
// TICKET_STATUS_BADGE — this tab used to render its own hardcoded
// open/resolved/closed mock tickets, disconnected from the real store.
const TICKET_STATUS_CFG = {
  'New':                    { variant: 'blue',   label: 'New' },
  'Assigned':               { variant: 'cyan',   label: 'Assigned' },
  'In Progress':            { variant: 'orange', label: 'In Progress' },
  'Waiting for Customer':   { variant: 'purple', label: 'Waiting for Customer' },
  'Waiting for Technician': { variant: 'yellow', label: 'Waiting for Technician' },
  'Waiting for NOC':        { variant: 'navy',   label: 'Waiting for NOC' },
  'Waiting for Billing':    { variant: 'purple', label: 'Waiting for Billing' },
  'Resolved':               { variant: 'green',  label: 'Resolved' },
  'Closed':                 { variant: 'gray',   label: 'Closed' },
  'Reopened':               { variant: 'red',    label: 'Reopened' },
  'Cancelled':              { variant: 'gray',   label: 'Cancelled' },
  'Duplicate':              { variant: 'gray',   label: 'Duplicate' },
}

function formatTicketDate(iso) {
  return new Date(iso).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
}

const KYC_STATUS = {
  verified: { icon: CheckCircle, color: 'text-emerald-600', label: 'Verified' },
  pending:  { icon: Clock,       color: 'text-amber-500',   label: 'Pending' },
  uploaded: { icon: CheckCircle, color: 'text-brand-blue',  label: 'Uploaded' },
}

const TABS = ['Profile', 'Package Details', 'Finance', 'Tickets', 'Tasks', 'Inventory', 'Network Map', 'TR-069', 'Recordings', 'Activity Logs']

const TAB_SLUGS = {
  'Profile':         'profile',
  'Package Details': 'packages',
  'Finance':         'finance',
  'Tickets':         'tickets',
  'Tasks':           'tasks',
  'Inventory':       'inventory',
  'Network Map':     'network-map',
  'TR-069':          'tr-069',
  'Circuit Details': 'circuit-details',
  'Recordings':      'recordings',
  'Activity Logs':   'activity-logs',
}
const SLUG_TO_TAB = Object.fromEntries(Object.entries(TAB_SLUGS).map(([k, v]) => [v, k]))

// ── Inline edit helpers ──────────────────────────────────────────────────────

const ALL_SERVICES = ['Broadband', 'Landline', 'OTT', 'ILL', 'Intercom', 'Business BB']

function EF({ label, value, onChange, type = 'text', mono, wide }) {
  return (
    <div className={wide ? 'col-span-full' : ''}>
      <p className="text-xs text-gray-400 font-medium uppercase tracking-wide mb-1">{label}</p>
      <input
        type={type}
        value={value ?? ''}
        onChange={e => onChange(e.target.value)}
        className={`w-full text-sm border border-surface-border rounded-lg px-3 py-1.5 focus:outline-none focus:ring-2 focus:ring-brand-blue/30 focus:border-brand-blue bg-white ${mono ? 'font-mono' : ''}`}
      />
    </div>
  )
}

function ESelect({ label, value, onChange, options }) {
  return (
    <div>
      <p className="text-xs text-gray-400 font-medium uppercase tracking-wide mb-1">{label}</p>
      <select
        value={value ?? ''}
        onChange={e => onChange(e.target.value)}
        className="w-full text-sm border border-surface-border rounded-lg px-3 py-1.5 focus:outline-none focus:ring-2 focus:ring-brand-blue/30 focus:border-brand-blue bg-white"
      >
        {options.map(o => <option key={o} value={o}>{o}</option>)}
      </select>
    </div>
  )
}

function ETextarea({ label, value, onChange }) {
  return (
    <div className="col-span-full">
      <p className="text-xs text-gray-400 font-medium uppercase tracking-wide mb-1">{label}</p>
      <textarea
        value={value ?? ''}
        onChange={e => onChange(e.target.value)}
        rows={2}
        className="w-full text-sm border border-surface-border rounded-lg px-3 py-1.5 focus:outline-none focus:ring-2 focus:ring-brand-blue/30 focus:border-brand-blue bg-white resize-none"
      />
    </div>
  )
}

function EditActions({ onSave, onCancel }) {
  return (
    <div className="flex gap-2 mt-4 pt-3 border-t border-surface-border">
      <button onClick={onSave} className="px-3 py-1.5 text-xs font-semibold bg-brand-blue text-white rounded-lg hover:bg-brand-blue/90 transition-colors">Save</button>
      <button onClick={onCancel} className="px-3 py-1.5 text-xs font-semibold border border-surface-border text-gray-600 rounded-lg hover:bg-gray-50 transition-colors">Cancel</button>
    </div>
  )
}

// ── Tab: Profile ─────────────────────────────────────────────────────────────

function InfoField({ label, value, mono, children }) {
  return (
    <div>
      <p className="text-xs text-gray-400 font-medium uppercase tracking-wide">{label}</p>
      <p className={`text-sm text-gray-800 font-medium mt-0.5 ${mono ? 'font-mono' : ''}`}>{value ?? '—'}</p>
      {children}
    </div>
  )
}

// ── KYC document upload/view controls ────────────────────────────────────────
// No backend/file storage exists in this app — documents uploaded here are
// stored as base64 data URLs directly on the customer record (via
// updateCustomer(), same as every other Profile persistence fix), unlike the
// Add Customer wizard's KYC step, which only keeps File objects in local
// state and persists metadata only. A data URL is what "View" actually needs
// to display something real, not just a filename.

function KycDocControl({ doc, viewLabel, onUpload, onView }) {
  const inputRef = useRef()
  return (
    <span className="inline-flex items-center gap-1">
      <input
        ref={inputRef}
        type="file"
        accept="image/*,application/pdf"
        className="hidden"
        onChange={e => {
          const file = e.target.files[0]
          if (file) onUpload(file)
          e.target.value = ''
        }}
      />
      <button
        type="button"
        onClick={() => (doc ? onView() : inputRef.current?.click())}
        className="px-2 py-0.5 rounded text-xs bg-blue-50 text-blue-600 border border-blue-200 hover:bg-blue-100 transition-colors"
      >
        {doc ? viewLabel : 'Upload'}
      </button>
      {doc && (
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          title="Replace document"
          className="w-5 h-5 flex items-center justify-center rounded text-gray-400 hover:text-gray-600 hover:bg-gray-100 transition-colors"
        >
          <Upload size={11} />
        </button>
      )}
    </span>
  )
}

function DocumentViewModal({ doc, onClose }) {
  return (
    <Modal isOpen={!!doc} onClose={onClose} title={doc?.title ?? 'Document'} size="lg">
      {doc?.type?.startsWith('image/') ? (
        <img src={doc.dataUrl} alt={doc.name} className="max-w-full max-h-[70vh] mx-auto rounded-lg block" />
      ) : (
        <div className="text-center py-8 space-y-3">
          <FileText size={32} className="text-gray-300 mx-auto" />
          <p className="text-sm text-gray-600">{doc?.name}</p>
          <a href={doc?.dataUrl} target="_blank" rel="noreferrer" className="inline-block text-sm text-brand-blue hover:underline font-medium">
            Open in new tab
          </a>
        </div>
      )}
    </Modal>
  )
}

function ProfileTab({ customer: initCustomer, notes, setNotes, onSendMessage }) {
  const navigate = useNavigate()
  const [cust, setCust] = useState(initCustomer)
  const [showPass, setShowPass] = useState(false)
  const [showAppPass, setShowAppPass] = useState(false)

  const [p1, setP1] = useState({ editing: false, draft: null })
  const [p2, setP2] = useState({ editing: false, draft: null })
  const [p3, setP3] = useState({ editing: false, draft: null })
  const [p4, setP4] = useState({ editing: false, draft: null })
  const [p5, setP5] = useState({ editing: false, draft: null })
  const [p7, setP7] = useState({ editing: false, draft: null })
  const [viewDoc, setViewDoc] = useState(null)
  const [savedNotes, setSavedNotes] = useState(() => Array.isArray(cust.notesArray) ? cust.notesArray : [])
  const [profileToast, setProfileToast] = useState(null)
  const [loyaltyTick, setLoyaltyTick] = useState(0)
  useEffect(() => subscribeLoyaltyBadges(() => setLoyaltyTick(t => t + 1)), [])
  const custBadges = useMemo(() => getBadgesForCustomer(cust), [cust, loyaltyTick])

  const [assignModalOpen, setAssignModalOpen] = useState(false)
  const [assignForm, setAssignForm] = useState({ badgeId: '', reason: '' })
  const [removeTarget, setRemoveTarget] = useState(null)

  function handleAssignBadge() {
    const today = new Date().toISOString().slice(0, 10)
    const mb = { badgeId: assignForm.badgeId, reason: assignForm.reason.trim(), assignedBy: 'Admin', date: today }
    const updated = [...(cust.manualBadges ?? []), mb]
    updateCustomer(cust.id, { manualBadges: updated })
    setCust(c => ({ ...c, manualBadges: updated }))
    logAudit({ module: 'Customers', action: 'Edit', details: `Manual badge assigned to ${cust.id}`, customerId: cust.id })
    setAssignModalOpen(false)
    setAssignForm({ badgeId: '', reason: '' })
    showProfileToast('Badge assigned')
  }

  function handleRemoveBadge() {
    let found = false
    const updated = (cust.manualBadges ?? []).filter(mb => {
      if (!found && mb.badgeId === removeTarget.id && mb.date === removeTarget.date) { found = true; return false }
      return true
    })
    updateCustomer(cust.id, { manualBadges: updated })
    setCust(c => ({ ...c, manualBadges: updated }))
    logAudit({ module: 'Customers', action: 'Edit', details: `Manual badge "${removeTarget.name}" removed from ${cust.id}`, customerId: cust.id })
    setRemoveTarget(null)
    showProfileToast('Badge removed')
  }

  function showProfileToast(msg, type = 'success') {
    setProfileToast({ msg, type })
    setTimeout(() => setProfileToast(null), 2800)
  }

  function startEdit(setter, draft) { setter({ editing: true, draft }) }
  function cancelEdit(setter) { setter({ editing: false, draft: null }) }

  const conn  = cust.connection ?? {}
  const sales = cust.sales ?? {}
  const kyc   = cust.kyc ?? {}
  // Lead's Own/Partner ownership/billing-party data (leadConversion.js) —
  // distinct from Connection Details' Connection Type above (physical
  // provisioning technology); see the note near that field.
  const ownership = cust.ownership ?? {}
  const isCorporate = cust.customerType === 'Corporate'

  /* ── Save helpers ──
     Each persists via the same updateCustomer() Suspend/Terminate/Schedule
     Recovery already use (customersData.js), not just local setCust() —
     otherwise edits looked saved but vanished on the next navigation.
     Nested objects (connection/radius/address/sales/ownership) are persisted
     as a full merged object, since updateCustomer()'s override is a shallow
     merge that would otherwise wipe out any sibling field not in this
     section's draft. */
  function saveP1() {
    updateCustomer(cust.id, p1.draft)
    setCust(c => ({ ...c, ...p1.draft }))
    cancelEdit(setP1)
  }
  function saveP2() {
    // makeCustomerFromBase() displays phone reformatted with a space
    // ("98765 43210"); p2.draft.phone starts from that display value since
    // the Edit form seeds itself from cust.phone — re-derive the plain
    // digit string customersData.js actually stores before persisting.
    const phoneDigits = p2.draft.phone.replace(/\D/g, '')
    updateCustomer(cust.id, { ...p2.draft, phone: phoneDigits })
    setCust(c => ({ ...c, ...p2.draft, phone: phoneDigits.replace(/(\d{5})(\d{5})/, '$1 $2') }))
    cancelEdit(setP2)
  }
  function saveP3() {
    const connection = { ...cust.connection, ...p3.draft.conn }
    const radius = { ...cust.radius, ...p3.draft.radius }
    updateCustomer(cust.id, { connection, radius, services: p3.draft.services })
    setCust(c => ({ ...c, connection, radius, services: p3.draft.services }))
    cancelEdit(setP3)
  }
  function saveP4() {
    const address = { ...cust.address, ...p4.draft }
    // Customers List reads flat zone/area fields (not address.zone/area),
    // so keep them in sync with whatever this section just saved.
    updateCustomer(cust.id, { address, zone: address.zone, area: address.area })
    setCust(c => ({ ...c, address }))
    cancelEdit(setP4)
  }
  function saveP5() {
    const { ownershipType, ownershipEntity, ownershipPartner, ownershipBillingTo, ...salesDraft } = p5.draft
    const sales = { ...cust.sales, ...salesDraft }
    const ownership = { ...cust.ownership, type: ownershipType, entity: ownershipEntity, partner: ownershipPartner, billingTo: ownershipBillingTo }
    updateCustomer(cust.id, { sales, ownership })
    setCust(c => ({ ...c, sales, ownership }))
    cancelEdit(setP5)
  }
  // Now wired to updateCustomer() — makeCustomerFromBase() was extended (as
  // part of adding real KYC document upload/view below) to actually read
  // base.kyc.docVerified/docComment back, closing the gap the previous
  // Profile persistence fix had to leave open.
  function saveP7() {
    const kyc = { ...cust.kyc, ...p7.draft }
    updateCustomer(cust.id, { kyc })
    setCust(c => ({ ...c, kyc }))
    cancelEdit(setP7)
  }

  function saveNote() {
    if (!notes.trim()) return
    const note = { text: notes.trim(), author: 'Admin', timestamp: new Date().toISOString() }
    const updated = [note, ...savedNotes]
    updateCustomer(cust.id, { notesArray: updated })
    setSavedNotes(updated)
    setNotes('')
    logAudit({ action: 'Update', module: 'CRM', details: `Internal note added for ${cust.name}`, customerId: cust.id })
    showProfileToast('Note saved')
  }

  // Documents are stored as base64 data URLs directly on the customer record
  // — this app has no file-storage backend, and "View" needs real image data
  // to show, not just a filename. statusField moves from pending/verified to
  // 'uploaded' on any upload (including replacing an existing file, since a
  // swapped document genuinely does need re-verification) — never straight
  // to 'verified', which stays the separate, explicit "Doc Verified" toggle
  // above rather than something an upload fabricates on its own.
  function handleDocUpload(slot, statusField, file) {
    const reader = new FileReader()
    reader.onload = () => {
      const kyc = {
        ...cust.kyc,
        documents: { ...(cust.kyc?.documents ?? {}), [slot]: { dataUrl: reader.result, name: file.name, type: file.type } },
        [statusField]: 'uploaded',
      }
      updateCustomer(cust.id, { kyc })
      setCust(c => ({ ...c, kyc }))
    }
    reader.readAsDataURL(file)
  }

  /* ── Reusable edit button row ── */
  function editBtn(onClick) {
    return <Button variant="ghost" size="xs" icon={<Edit2 size={12} />} onClick={onClick}>Edit</Button>
  }

  return (
    <div className="grid grid-cols-1 xl:grid-cols-3 gap-5">

      {/* ── Left / Main col ── */}
      <div className="xl:col-span-2 space-y-5">

        {/* SECTION 1 — Personal Details */}
        <Card>
          <CardHeader title="Personal Details" action={
            !p1.editing
              ? editBtn(() => startEdit(setP1, {
                  name: cust.name, sonOf: cust.sonOf, dob: cust.dob, gender: cust.gender,
                  customerType: cust.customerType, gstNo: cust.gstNo, panCard: cust.panCard, createdOn: cust.createdOn,
                  companyName: cust.companyName, contactPersonName: cust.contactPersonName,
                  contactPersonEmail: cust.contactPersonEmail, gstType: cust.gstType,
                }))
              : null
          } />
          {!p1.editing ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-y-4 gap-x-6">
              {isCorporate ? (
                <>
                  <InfoField label="Legal Company Name" value={cust.companyName} />
                  <InfoField label="Contact Person Name"  value={cust.contactPersonName} />
                  <InfoField label="Contact Person Email" value={cust.contactPersonEmail} />
                </>
              ) : (
                <>
                  <InfoField label="Full Name"      value={cust.name} />
                  <InfoField label="S/o (Son of)"   value={cust.sonOf} />
                  <InfoField label="Date of Birth"  value={cust.dob} />
                  <InfoField label="Gender"         value={cust.gender} />
                </>
              )}
              <InfoField label="Customer Type"  value={cust.customerType} />
              {isCorporate && (
                <InfoField label="GST No." value={cust.gstNo} mono>
                  <span className={`mt-1 inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium ${
                    cust.gstVerified ? 'bg-green-50 text-green-600' : 'bg-amber-50 text-amber-600'
                  }`}>
                    {cust.gstVerified ? <CheckCircle size={12} /> : <AlertTriangle size={12} />}
                    {cust.gstVerified ? 'GST Verified' : 'GST Not Verified'}
                  </span>
                </InfoField>
              )}
              {isCorporate && <InfoField label="GST Type" value={cust.gstType} />}
              <InfoField label="PAN Card"       value={cust.panCard} mono />
              <InfoField label="Customer Since" value={cust.createdOn} />
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-y-3 gap-x-4">
                {isCorporate ? (
                  <>
                    <EF label="Legal Company Name"    value={p1.draft.companyName}         onChange={v => setP1(s => ({ ...s, draft: { ...s.draft, companyName: v } }))} />
                    <EF label="Contact Person Name"    value={p1.draft.contactPersonName}   onChange={v => setP1(s => ({ ...s, draft: { ...s.draft, contactPersonName: v } }))} />
                    <EF label="Contact Person Email"   value={p1.draft.contactPersonEmail}  onChange={v => setP1(s => ({ ...s, draft: { ...s.draft, contactPersonEmail: v } }))} type="email" />
                  </>
                ) : (
                  <>
                    <EF label="Full Name"     value={p1.draft.name}         onChange={v => setP1(s => ({ ...s, draft: { ...s.draft, name: v } }))} />
                    <EF label="S/o (Son of)" value={p1.draft.sonOf}        onChange={v => setP1(s => ({ ...s, draft: { ...s.draft, sonOf: v } }))} />
                    <EF label="Date of Birth" value={p1.draft.dob}         onChange={v => setP1(s => ({ ...s, draft: { ...s.draft, dob: v } }))} />
                    <ESelect label="Gender"   value={p1.draft.gender}       onChange={v => setP1(s => ({ ...s, draft: { ...s.draft, gender: v } }))} options={['Male', 'Female', 'Other']} />
                  </>
                )}
                <ESelect label="Customer Type" value={p1.draft.customerType} onChange={v => setP1(s => ({ ...s, draft: { ...s.draft, customerType: v } }))} options={['Residential', 'Corporate']} />
                {isCorporate && (
                  <EF label="GST No."       value={p1.draft.gstNo}        onChange={v => setP1(s => ({ ...s, draft: { ...s.draft, gstNo: v } }))} mono />
                )}
                {isCorporate && (
                  <ESelect label="GST Type" value={p1.draft.gstType} onChange={v => setP1(s => ({ ...s, draft: { ...s.draft, gstType: v } }))} options={['Regular', 'Composition']} />
                )}
                <EF label="PAN Card"      value={p1.draft.panCard}      onChange={v => setP1(s => ({ ...s, draft: { ...s.draft, panCard: v } }))} mono />
                <EF label="Customer Since" value={p1.draft.createdOn}   onChange={v => setP1(s => ({ ...s, draft: { ...s.draft, createdOn: v } }))} />
              </div>
              <EditActions onSave={saveP1} onCancel={() => cancelEdit(setP1)} />
            </>
          )}
        </Card>

        {/* SECTION 2 — Contact Details */}
        <Card>
          <CardHeader title="Contact Details" action={
            !p2.editing
              ? editBtn(() => startEdit(setP2, { phone: cust.phone, altPhone: cust.altPhone, telephone: cust.telephone, email: cust.email }))
              : null
          } />
          {!p2.editing ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-y-4 gap-x-6">
              <InfoField label="Mobile (Primary)"  value={cust.phone} />
              <InfoField label="Alternate Mobile"  value={cust.altPhone} />
              <InfoField label="Telephone"         value={cust.telephone} />
              <InfoField label="Email"             value={cust.email} />
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-y-3 gap-x-4">
                <EF label="Mobile (Primary)"  value={p2.draft.phone}     onChange={v => setP2(s => ({ ...s, draft: { ...s.draft, phone: v } }))} />
                <EF label="Alternate Mobile"  value={p2.draft.altPhone}  onChange={v => setP2(s => ({ ...s, draft: { ...s.draft, altPhone: v } }))} />
                <EF label="Telephone"         value={p2.draft.telephone} onChange={v => setP2(s => ({ ...s, draft: { ...s.draft, telephone: v } }))} />
                <EF label="Email"             value={p2.draft.email}     onChange={v => setP2(s => ({ ...s, draft: { ...s.draft, email: v } }))} type="email" />
              </div>
              <EditActions onSave={saveP2} onCancel={() => cancelEdit(setP2)} />
            </>
          )}
        </Card>

        {/* Business Contacts — Corporate customers only */}
        {isCorporate && (
          <Card>
            <CardHeader title="Business Contacts" />
            <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-3">Accounts Contact</p>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-y-4 gap-x-6 mb-5">
              <InfoField label="Name"  value={cust.accountsContact?.name} />
              <InfoField label="Email" value={cust.accountsContact?.email} />
              <InfoField label="Phone" value={cust.accountsContact?.phone} />
            </div>
            <div className="border-t border-surface-border my-4" />
            <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-3">Technical Contact</p>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-y-4 gap-x-6">
              <InfoField label="Name"  value={cust.technicalContact?.name} />
              <InfoField label="Email" value={cust.technicalContact?.email} />
              <InfoField label="Phone" value={cust.technicalContact?.phone} />
            </div>
          </Card>
        )}

        {/* SECTION 3 — Connection Details */}
        <Card>
          <CardHeader title="Connection Details" action={
            !p3.editing
              ? editBtn(() => startEdit(setP3, {
                  conn: { ...conn },
                  radius: { jazeUserId: cust.radius.jazeUserId, pppoePassword: cust.radius.pppoePassword, appPassword: cust.radius.appPassword },
                  services: [...(cust.services ?? [])],
                }))
              : null
          } />
          {!p3.editing ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-y-4 gap-x-6">
              {/* Note: this is physical provisioning type (FTTH/Sector/Village) —
                  not to be confused with the Lead's Own/Partner ownership type,
                  see "Ownership Type" in Sales & Account Info below. No current
                  Lead form field maps to this one; it's filled in manually here,
                  post-conversion (installation-stage), like the rest of this card. */}
              <InfoField label="Connection Type" value={conn.type} />
              <div>
                <p className="text-xs text-gray-400 font-medium uppercase tracking-wide mb-1.5">Service Opted</p>
                <div className="flex flex-wrap gap-1.5">
                  {(cust.services ?? []).map(s => (
                    <span key={s} className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-brand-blue/10 text-brand-blue border border-brand-blue/20">{s}</span>
                  ))}
                </div>
              </div>
              <InfoField label="Server Type"   value={conn.serverType} mono />
              <InfoField label="IPACCT ID"     value={conn.ipacctId} mono />
              <InfoField label="Jaze User ID"  value={cust.radius.jazeUserId} mono />
              <InfoField label="NAS/Interface" value={conn.nasInterface} mono />
              <div className="col-span-full">
                <p className="text-xs text-gray-400 font-medium uppercase tracking-wide mb-0.5">PPPoE Password</p>
                <div className="flex items-center gap-2">
                  <span className="text-sm font-mono text-gray-800">{showPass ? cust.radius.pppoePassword : '••••••••'}</span>
                  <button onClick={() => setShowPass(v => !v)} className="text-gray-400 hover:text-gray-600 transition-colors">
                    {showPass ? <EyeOff size={14} /> : <Eye size={14} />}
                  </button>
                  <button onClick={() => navigator.clipboard?.writeText(cust.radius.pppoePassword)} className="text-gray-400 hover:text-gray-600 transition-colors">
                    <Copy size={13} />
                  </button>
                </div>
              </div>
              <div className="col-span-full">
                <p className="text-xs text-gray-400 font-medium uppercase tracking-wide mb-0.5">App Password</p>
                <div className="flex items-center gap-2">
                  <span className="text-sm font-mono text-gray-800">{showAppPass ? cust.radius.appPassword : '••••••••'}</span>
                  <button onClick={() => setShowAppPass(v => !v)} className="text-gray-400 hover:text-gray-600 transition-colors">
                    {showAppPass ? <EyeOff size={14} /> : <Eye size={14} />}
                  </button>
                  <button onClick={() => navigator.clipboard?.writeText(cust.radius.appPassword)} className="text-gray-400 hover:text-gray-600 transition-colors">
                    <Copy size={13} />
                  </button>
                </div>
              </div>
              <div>
                <p className="text-xs text-gray-400 font-medium uppercase tracking-wide mb-0.5">URL</p>
                {conn.url ? <a href={conn.url} target="_blank" rel="noreferrer" className="text-sm text-brand-blue hover:underline font-medium">View URL</a> : <p className="text-sm text-gray-800">—</p>}
              </div>
              <InfoField label="SBT No."    value={conn.sbtNo} mono />
              <InfoField label="Circuit ID" value={conn.circuitId} mono />
              <InfoField label="VC No."     value={conn.vcNo} mono />
              <InfoField label="MAC ID"     value={conn.macId} mono />
              <InfoField label="Serial No." value={conn.serialNo} mono />
              <InfoField label="A End"      value={conn.aEnd} />
              <InfoField label="B End"      value={conn.bEnd} />
              <InfoField label="Prorata Billing" value={conn.prorataBilling} />
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-y-3 gap-x-4">
                {/* Physical provisioning type — see the display-mode note above */}
                <ESelect label="Connection Type" value={p3.draft.conn.type} onChange={v => setP3(s => ({ ...s, draft: { ...s.draft, conn: { ...s.draft.conn, type: v } } }))} options={['FTTH', 'Sector', 'Village']} />
                <div>
                  <p className="text-xs text-gray-400 font-medium uppercase tracking-wide mb-1.5">Service Opted</p>
                  <div className="flex flex-wrap gap-2">
                    {ALL_SERVICES.map(svc => (
                      <label key={svc} className="flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={p3.draft.services.includes(svc)}
                          onChange={e => setP3(s => ({
                            ...s,
                            draft: { ...s.draft, services: e.target.checked ? [...s.draft.services, svc] : s.draft.services.filter(x => x !== svc) }
                          }))}
                          className="w-3.5 h-3.5 accent-brand-blue"
                        />
                        <span className="text-xs text-gray-700">{svc}</span>
                      </label>
                    ))}
                  </div>
                </div>
                <EF label="Server Type"   value={p3.draft.conn.serverType} onChange={v => setP3(s => ({ ...s, draft: { ...s.draft, conn: { ...s.draft.conn, serverType: v } } }))} mono />
                <EF label="IPACCT ID"     value={p3.draft.conn.ipacctId}   onChange={v => setP3(s => ({ ...s, draft: { ...s.draft, conn: { ...s.draft.conn, ipacctId: v } } }))} mono />
                <EF label="Jaze User ID"  value={p3.draft.radius.jazeUserId} onChange={v => setP3(s => ({ ...s, draft: { ...s.draft, radius: { ...s.draft.radius, jazeUserId: v } } }))} mono />
                <EF label="NAS/Interface" value={p3.draft.conn.nasInterface} onChange={v => setP3(s => ({ ...s, draft: { ...s.draft, conn: { ...s.draft.conn, nasInterface: v } } }))} mono />
                <EF label="PPPoE Password" value={p3.draft.radius.pppoePassword} onChange={v => setP3(s => ({ ...s, draft: { ...s.draft, radius: { ...s.draft.radius, pppoePassword: v } } }))} mono type="password" />
                <EF label="App Password" value={p3.draft.radius.appPassword} onChange={v => setP3(s => ({ ...s, draft: { ...s.draft, radius: { ...s.draft.radius, appPassword: v } } }))} mono type="password" />
                <EF label="SBT No."    value={p3.draft.conn.sbtNo}     onChange={v => setP3(s => ({ ...s, draft: { ...s.draft, conn: { ...s.draft.conn, sbtNo: v } } }))} mono />
                <EF label="Circuit ID" value={p3.draft.conn.circuitId} onChange={v => setP3(s => ({ ...s, draft: { ...s.draft, conn: { ...s.draft.conn, circuitId: v } } }))} mono />
                <EF label="VC No."     value={p3.draft.conn.vcNo}      onChange={v => setP3(s => ({ ...s, draft: { ...s.draft, conn: { ...s.draft.conn, vcNo: v } } }))} mono />
                <EF label="MAC ID"     value={p3.draft.conn.macId}     onChange={v => setP3(s => ({ ...s, draft: { ...s.draft, conn: { ...s.draft.conn, macId: v } } }))} mono />
                <EF label="Serial No." value={p3.draft.conn.serialNo}  onChange={v => setP3(s => ({ ...s, draft: { ...s.draft, conn: { ...s.draft.conn, serialNo: v } } }))} mono />
                <EF label="A End"      value={p3.draft.conn.aEnd}      onChange={v => setP3(s => ({ ...s, draft: { ...s.draft, conn: { ...s.draft.conn, aEnd: v } } }))} />
                <EF label="B End"      value={p3.draft.conn.bEnd}      onChange={v => setP3(s => ({ ...s, draft: { ...s.draft, conn: { ...s.draft.conn, bEnd: v } } }))} />
                <ESelect label="Prorata Billing" value={p3.draft.conn.prorataBilling} onChange={v => setP3(s => ({ ...s, draft: { ...s.draft, conn: { ...s.draft.conn, prorataBilling: v } } }))} options={['Yes', 'No']} />
              </div>
              <EditActions onSave={saveP3} onCancel={() => cancelEdit(setP3)} />
            </>
          )}
        </Card>

        {/* SECTION 4 — Address Details */}
        <Card>
          <CardHeader title="Address Details" action={
            !p4.editing
              ? editBtn(() => startEdit(setP4, { ...cust.address }))
              : null
          } />
          {!p4.editing ? (
            <>
              <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-3">Billing Address</p>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-y-4 gap-x-6 mb-5">
                <InfoField label="State"    value={cust.address.billingState} />
                <InfoField label="City"     value={cust.address.billingCity} />
                <InfoField label="Pincode"  value={cust.address.billingPincode} mono />
                <InfoField label="Landmark" value={cust.address.billingLandmark} />
                <div className="col-span-2"><InfoField label="Address" value={cust.address.billingAddress} /></div>
              </div>
              <div className="border-t border-surface-border my-4" />
              <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-3">Installation Address</p>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-y-4 gap-x-6 mb-5">
                <InfoField label="State"    value={cust.address.installState} />
                <InfoField label="City"     value={cust.address.installCity} />
                <InfoField label="Pincode"  value={cust.address.installPincode} mono />
                <InfoField label="Landmark" value={cust.address.installLandmark} />
                <div className="col-span-2"><InfoField label="Address" value={cust.address.installAddress} /></div>
              </div>
              <div className="border-t border-surface-border my-4" />
              <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-3">Area Address</p>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-y-4 gap-x-6">
                <InfoField label="Area"        value={cust.address.area} />
                <InfoField label="Sub Area"    value={cust.address.subArea} />
                <InfoField label="Locality"    value={cust.address.locality} />
                <InfoField label="District"    value={cust.address.district} />
                <InfoField label="Box"         value={cust.address.box} mono />
                <InfoField label="Street"      value={cust.address.street} />
                <InfoField label="OLT"         value={cust.address.olt} mono />
                <InfoField label="Splitter"    value={cust.address.splitter} mono />
                <InfoField label="Port"        value={cust.address.port} />
                <InfoField label="Building"    value={cust.address.building} />
                <InfoField label="Radius"      value={cust.address.zone} />
                <InfoField label="Branch Code" value={cust.address.branchCode} mono />
              </div>
            </>
          ) : (
            <>
              <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-3">Billing Address</p>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-y-3 gap-x-4 mb-4">
                <EF label="State"    value={p4.draft.billingState}    onChange={v => setP4(s => ({ ...s, draft: { ...s.draft, billingState: v } }))} />
                <EF label="City"     value={p4.draft.billingCity}     onChange={v => setP4(s => ({ ...s, draft: { ...s.draft, billingCity: v } }))} />
                <EF label="Pincode"  value={p4.draft.billingPincode}  onChange={v => setP4(s => ({ ...s, draft: { ...s.draft, billingPincode: v } }))} mono />
                <EF label="Landmark" value={p4.draft.billingLandmark} onChange={v => setP4(s => ({ ...s, draft: { ...s.draft, billingLandmark: v } }))} />
                <div className="col-span-2">
                  <EF label="Address" value={p4.draft.billingAddress} onChange={v => setP4(s => ({ ...s, draft: { ...s.draft, billingAddress: v } }))} />
                </div>
              </div>
              <div className="border-t border-surface-border my-4" />
              <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-3">Installation Address</p>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-y-3 gap-x-4 mb-4">
                <EF label="State"    value={p4.draft.installState}    onChange={v => setP4(s => ({ ...s, draft: { ...s.draft, installState: v } }))} />
                <EF label="City"     value={p4.draft.installCity}     onChange={v => setP4(s => ({ ...s, draft: { ...s.draft, installCity: v } }))} />
                <EF label="Pincode"  value={p4.draft.installPincode}  onChange={v => setP4(s => ({ ...s, draft: { ...s.draft, installPincode: v } }))} mono />
                <EF label="Landmark" value={p4.draft.installLandmark} onChange={v => setP4(s => ({ ...s, draft: { ...s.draft, installLandmark: v } }))} />
                <div className="col-span-2">
                  <EF label="Address" value={p4.draft.installAddress} onChange={v => setP4(s => ({ ...s, draft: { ...s.draft, installAddress: v } }))} />
                </div>
              </div>
              <div className="border-t border-surface-border my-4" />
              <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-3">Area Address</p>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-y-3 gap-x-4">
                <EF label="Area"        value={p4.draft.area}       onChange={v => setP4(s => ({ ...s, draft: { ...s.draft, area: v } }))} />
                <EF label="Sub Area"    value={p4.draft.subArea}    onChange={v => setP4(s => ({ ...s, draft: { ...s.draft, subArea: v } }))} />
                <EF label="Locality"    value={p4.draft.locality}   onChange={v => setP4(s => ({ ...s, draft: { ...s.draft, locality: v } }))} />
                <EF label="District"    value={p4.draft.district}   onChange={v => setP4(s => ({ ...s, draft: { ...s.draft, district: v } }))} />
                <EF label="Box"         value={p4.draft.box}        onChange={v => setP4(s => ({ ...s, draft: { ...s.draft, box: v } }))} mono />
                <EF label="Street"      value={p4.draft.street}     onChange={v => setP4(s => ({ ...s, draft: { ...s.draft, street: v } }))} />
                <EF label="OLT"         value={p4.draft.olt}        onChange={v => setP4(s => ({ ...s, draft: { ...s.draft, olt: v } }))} mono />
                <EF label="Splitter"    value={p4.draft.splitter}   onChange={v => setP4(s => ({ ...s, draft: { ...s.draft, splitter: v } }))} mono />
                <EF label="Port"        value={p4.draft.port}       onChange={v => setP4(s => ({ ...s, draft: { ...s.draft, port: v } }))} />
                <EF label="Building"    value={p4.draft.building}   onChange={v => setP4(s => ({ ...s, draft: { ...s.draft, building: v } }))} />
                <EF label="Radius"      value={p4.draft.zone}       onChange={v => setP4(s => ({ ...s, draft: { ...s.draft, zone: v } }))} />
                <EF label="Branch Code" value={p4.draft.branchCode} onChange={v => setP4(s => ({ ...s, draft: { ...s.draft, branchCode: v } }))} mono />
              </div>
              <EditActions onSave={saveP4} onCancel={() => cancelEdit(setP4)} />
            </>
          )}
        </Card>

        {/* SECTION 5 — Sales & Account Info */}
        <Card>
          <CardHeader title="Sales & Account Info" action={
            !p5.editing
              ? editBtn(() => startEdit(setP5, {
                  ...sales,
                  ownershipType: ownership.type, ownershipEntity: ownership.entity,
                  ownershipPartner: ownership.partner, ownershipBillingTo: ownership.billingTo,
                }))
              : null
          } />
          {!p5.editing ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-y-4 gap-x-6">
              <InfoField label="Sales Executive"         value={sales.executive} />
              <InfoField label="Area Sales Manager"      value={sales.areaSalesManager} />
              <InfoField label="Billing Account Manager" value={sales.billingAccountManager} />
              <InfoField label="Installation By"         value={sales.installationBy} />
              <InfoField label="Registration Date/Time"  value={sales.registrationDate} />
              <InfoField label="Activation Date"         value={cust.activationDate ?? '—'} />
              <InfoField label="Expiry Date"             value={cust.expiry ?? '—'} />
              <InfoField label="Due Days"                value={sales.dueDays != null ? `${sales.dueDays} day${sales.dueDays !== 1 ? 's' : ''}` : '—'} />
              <InfoField label="Lead Source"             value={sales.leadSource} />
              {/* Note: this is the Lead's Own/Partner ownership & billing-party
                  data (leadConversion.js) — not to be confused with Connection
                  Details' "Connection Type" above (FTTH/Sector/Village physical
                  provisioning technology). */}
              <InfoField label="Ownership Type" value={ownership.type} />
              {ownership.type === 'Own' && <InfoField label="Entity" value={ownership.entity} />}
              {ownership.type === 'Partner' && (
                <>
                  <InfoField label="Partner"     value={ownership.partner} />
                  <InfoField label="Billing To"  value={ownership.billingTo} />
                </>
              )}
              <div className="col-span-full"><InfoField label="Remark" value={sales.remark} /></div>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-y-3 gap-x-4">
                <EF label="Sales Executive"         value={p5.draft.executive}            onChange={v => setP5(s => ({ ...s, draft: { ...s.draft, executive: v } }))} />
                <EF label="Area Sales Manager"      value={p5.draft.areaSalesManager}     onChange={v => setP5(s => ({ ...s, draft: { ...s.draft, areaSalesManager: v } }))} />
                <EF label="Billing Account Manager" value={p5.draft.billingAccountManager} onChange={v => setP5(s => ({ ...s, draft: { ...s.draft, billingAccountManager: v } }))} />
                <EF label="Installation By"         value={p5.draft.installationBy}       onChange={v => setP5(s => ({ ...s, draft: { ...s.draft, installationBy: v } }))} />
                <EF label="Registration Date/Time"  value={p5.draft.registrationDate}     onChange={v => setP5(s => ({ ...s, draft: { ...s.draft, registrationDate: v } }))} />
                <EF label="Due Days"                value={p5.draft.dueDays}              onChange={v => setP5(s => ({ ...s, draft: { ...s.draft, dueDays: v } }))} type="number" />
                <EF label="Lead Source"             value={p5.draft.leadSource}           onChange={v => setP5(s => ({ ...s, draft: { ...s.draft, leadSource: v } }))} />
                {/* Ownership type — see the display-mode note above */}
                <ESelect label="Ownership Type" value={p5.draft.ownershipType} onChange={v => setP5(s => ({ ...s, draft: { ...s.draft, ownershipType: v } }))} options={['Own', 'Partner']} />
                {p5.draft.ownershipType === 'Own' && (
                  <EF label="Entity" value={p5.draft.ownershipEntity} onChange={v => setP5(s => ({ ...s, draft: { ...s.draft, ownershipEntity: v } }))} />
                )}
                {p5.draft.ownershipType === 'Partner' && (
                  <>
                    <EF label="Partner"    value={p5.draft.ownershipPartner}    onChange={v => setP5(s => ({ ...s, draft: { ...s.draft, ownershipPartner: v } }))} />
                    <EF label="Billing To" value={p5.draft.ownershipBillingTo} onChange={v => setP5(s => ({ ...s, draft: { ...s.draft, ownershipBillingTo: v } }))} />
                  </>
                )}
                <ETextarea label="Remark"           value={p5.draft.remark}               onChange={v => setP5(s => ({ ...s, draft: { ...s.draft, remark: v } }))} />
              </div>
              <EditActions onSave={saveP5} onCancel={() => cancelEdit(setP5)} />
            </>
          )}
        </Card>

      </div>

      {/* ── Right col ── */}
      <div className="space-y-5">

        {/* SECTION 7 — KYC Documents */}
        <Card>
          <CardHeader title="KYC Documents" action={
            !p7.editing
              ? editBtn(() => startEdit(setP7, { docVerified: kyc.docVerified, docComment: kyc.docComment }))
              : null
          } />
          {/* KYC validity row */}
          {(() => {
            const kv = getKycValidity(cust)
            const KYC_STATE_BADGE = {
              valid:        { cls: 'bg-emerald-50 text-emerald-700 border-emerald-200', label: 'Valid' },
              expiring:     { cls: 'bg-orange-50 text-orange-700 border-orange-200',   label: kv.daysLeft === 0 ? 'Expires today' : `Expires in ${kv.daysLeft} day${kv.daysLeft !== 1 ? 's' : ''}` },
              expired:      { cls: 'bg-red-50 text-red-700 border-red-200',            label: 'Expired' },
              not_verified: { cls: 'bg-gray-100 text-gray-500 border-gray-200',        label: 'Not Verified' },
            }
            const cfg = KYC_STATE_BADGE[kv.state]
            return (
              <div className="mb-3 pb-3 border-b border-surface-border flex flex-wrap items-center gap-4 text-sm">
                <div>
                  <span className="text-xs text-gray-400 uppercase tracking-wide font-medium mr-1.5">Verified on</span>
                  <span className="text-gray-700 font-medium">{kv.verifiedOn ?? '—'}</span>
                </div>
                <div>
                  <span className="text-xs text-gray-400 uppercase tracking-wide font-medium mr-1.5">Valid till</span>
                  <span className="text-gray-700 font-medium">{kv.validTill ?? '—'}</span>
                </div>
                <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold border ${cfg.cls}`}>
                  {cfg.label}
                </span>
              </div>
            )
          })()}
          <div className="space-y-3">
            {/* ID Proof */}
            <div className="py-2 border-b border-surface-border">
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-sm text-gray-700">ID Proof — {kyc.idProofType ?? 'Aadhaar Card'}</span>
                <div className="flex gap-1.5">
                  <KycDocControl
                    doc={cust.kyc?.documents?.aadhaarFront}
                    viewLabel="Front"
                    onUpload={file => handleDocUpload('aadhaarFront', 'aadhaar', file)}
                    onView={() => setViewDoc({ ...cust.kyc.documents.aadhaarFront, title: 'ID Proof — Front' })}
                  />
                  <KycDocControl
                    doc={cust.kyc?.documents?.aadhaarBack}
                    viewLabel="Back"
                    onUpload={file => handleDocUpload('aadhaarBack', 'aadhaar', file)}
                    onView={() => setViewDoc({ ...cust.kyc.documents.aadhaarBack, title: 'ID Proof — Back' })}
                  />
                </div>
              </div>
              {(() => { const cfg = KYC_STATUS[cust.kyc.aadhaar] ?? KYC_STATUS.pending; const Icon = cfg.icon; return (
                <span className={`flex items-center gap-1 text-xs font-medium ${cfg.color}`}><Icon size={12} />{cfg.label}</span>
              ) })()}
            </div>
            {/* Address Proof */}
            <div className="py-2 border-b border-surface-border">
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-sm text-gray-700">Address Proof — {kyc.addressProofType ?? 'Utility Bill'}</span>
                <KycDocControl
                  doc={cust.kyc?.documents?.addressProof}
                  viewLabel="View"
                  onUpload={file => handleDocUpload('addressProof', 'pan', file)}
                  onView={() => setViewDoc({ ...cust.kyc.documents.addressProof, title: 'Address Proof' })}
                />
              </div>
              {(() => { const cfg = KYC_STATUS[cust.kyc.pan] ?? KYC_STATUS.pending; const Icon = cfg.icon; return (
                <span className={`flex items-center gap-1 text-xs font-medium ${cfg.color}`}><Icon size={12} />{cfg.label}</span>
              ) })()}
            </div>
            {/* Photo */}
            <div className="flex items-center justify-between py-2 border-b border-surface-border">
              <span className="text-sm text-gray-700">Customer Photo</span>
              <div className="flex items-center gap-2">
                <KycDocControl
                  doc={cust.kyc?.documents?.photo}
                  viewLabel="View"
                  onUpload={file => handleDocUpload('photo', 'photo', file)}
                  onView={() => setViewDoc({ ...cust.kyc.documents.photo, title: 'Customer Photo' })}
                />
                {(() => { const cfg = KYC_STATUS[cust.kyc.photo] ?? KYC_STATUS.pending; const Icon = cfg.icon; return (
                  <span className={`flex items-center gap-1 text-xs font-medium ${cfg.color}`}><Icon size={13} />{cfg.label}</span>
                ) })()}
              </div>
            </div>
            {/* Signature */}
            <div className="flex items-center justify-between py-2 border-b border-surface-border">
              <span className="text-sm text-gray-700">Signature</span>
              {(() => { const s = kyc.signatureUploaded ? 'uploaded' : 'pending'; const cfg = KYC_STATUS[s] ?? KYC_STATUS.pending; const Icon = cfg.icon; return (
                <span className={`flex items-center gap-1 text-xs font-medium ${cfg.color}`}><Icon size={13} />{cfg.label}</span>
              ) })()}
            </div>
            {/* Agreement */}
            <div className="flex items-center justify-between py-2 border-b border-surface-border">
              <span className="text-sm text-gray-700">Agreement Signed</span>
              {(() => { const cfg = KYC_STATUS[cust.kyc.agreementSigned ? 'verified' : 'pending']; const Icon = cfg.icon; return (
                <span className={`flex items-center gap-1 text-xs font-medium ${cfg.color}`}><Icon size={13} />{cfg.label}</span>
              ) })()}
            </div>
            {/* Doc Verified — editable */}
            <div className="flex items-center justify-between py-2 border-b border-surface-border">
              <span className="text-sm text-gray-700">Doc Verified</span>
              {!p7.editing ? (
                <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${kyc.docVerified ? 'bg-green-100 text-green-700' : 'bg-yellow-100 text-yellow-700'}`}>
                  {kyc.docVerified ? 'Yes' : 'No'}
                </span>
              ) : (
                <button
                  onClick={() => setP7(s => ({ ...s, draft: { ...s.draft, docVerified: !s.draft.docVerified } }))}
                  className={`relative w-10 h-5 rounded-full transition-colors duration-200 ${p7.draft.docVerified ? 'bg-brand-blue' : 'bg-gray-200'}`}>
                  <span className={`absolute top-0.5 w-4 h-4 bg-white rounded-full shadow transition-transform duration-200 ${p7.draft.docVerified ? 'translate-x-5' : 'translate-x-0.5'}`} />
                </button>
              )}
            </div>
            {/* Comment */}
            {!p7.editing ? (
              kyc.docComment && (
                <div className="pt-1">
                  <p className="text-xs text-gray-400 font-medium uppercase tracking-wide mb-1">Comment</p>
                  <p className="text-xs text-gray-600">{kyc.docComment}</p>
                </div>
              )
            ) : (
              <div className="pt-2">
                <p className="text-xs text-gray-400 font-medium uppercase tracking-wide mb-1">Comment</p>
                <textarea
                  value={p7.draft.docComment ?? ''}
                  onChange={e => setP7(s => ({ ...s, draft: { ...s.draft, docComment: e.target.value } }))}
                  rows={3}
                  className="w-full text-sm border border-surface-border rounded-lg px-3 py-1.5 focus:outline-none focus:ring-2 focus:ring-brand-blue/30 resize-none"
                />
                <EditActions onSave={saveP7} onCancel={() => cancelEdit(setP7)} />
              </div>
            )}
          </div>
          <div className="mt-4 pt-3 border-t border-surface-border">
            <Button
              variant="secondary" size="sm"
              className="w-full justify-center"
              onClick={() => navigate(`/customers/${cust.id}/caf`)}
            >
              View CAF
            </Button>
          </div>
        </Card>

        {/* Quick actions */}
        <Card>
          <CardHeader title="Quick Actions" />
          <div className="grid grid-cols-2 gap-2">
            <Button
              variant="secondary" size="sm" icon={<Ticket size={13} />} className="w-full justify-start"
              onClick={() => navigate(`/support/tickets/new?customerId=${cust.id}`)}
            >
              Raise Ticket
            </Button>
            <Button variant="secondary" size="sm" icon={<MessageSquare size={13} />} className="w-full justify-start" onClick={onSendMessage}>
              Send Message
            </Button>
            <Button variant="secondary" size="sm" icon={<FileText size={13} />} className="w-full justify-start"
              onClick={() => {
                const inv = getInvoices().filter(i => i.customerId === cust.id)[0]
                if (inv) navigate(`/billing/invoice/${encodeURIComponent(inv.no)}`)
                else showProfileToast('No invoices found for this customer', 'warn')
              }}>View Invoice</Button>
            <Button variant="secondary" size="sm" icon={<Edit2 size={13} />} className="w-full justify-start"
              onClick={() => startEdit(setP1, {
                name: cust.name, sonOf: cust.sonOf, dob: cust.dob, gender: cust.gender,
                customerType: cust.customerType, gstNo: cust.gstNo, panCard: cust.panCard, createdOn: cust.createdOn,
                companyName: cust.companyName, contactPersonName: cust.contactPersonName,
                contactPersonEmail: cust.contactPersonEmail, gstType: cust.gstType,
              })}>Edit Profile</Button>
          </div>
        </Card>

        {/* Loyalty Badges */}
        <Card>
          <CardHeader title="Loyalty Badges" action={
            <Button variant="ghost" size="xs" icon={<Award size={12} />} onClick={() => setAssignModalOpen(true)}>
              Assign
            </Button>
          } />
          {custBadges.length === 0 ? (
            <p className="text-xs text-gray-400 mt-1">No badges assigned.</p>
          ) : (
            <div className="space-y-2 mt-1">
              {custBadges.map((badge, i) => {
                const style = colorFor(badge.color)
                return (
                  <div key={i} className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium ${style.bg} ${style.text}`}>
                        <Award size={10} /> {badge.name}
                      </span>
                      <span className={`ml-1.5 text-xs ${badge.source === 'auto' ? 'text-gray-400' : 'text-blue-500'}`}>
                        {badge.source === 'auto' ? '(auto)' : '(manual)'}
                      </span>
                      {badge.source === 'manual' && badge.reason && (
                        <p className="text-xs text-gray-400 mt-0.5 truncate">{badge.reason}</p>
                      )}
                    </div>
                    {badge.source === 'manual' && (
                      <button onClick={() => setRemoveTarget(badge)} className="text-xs text-red-400 hover:text-red-600 shrink-0 transition-colors">
                        Remove
                      </button>
                    )}
                  </div>
                )
              })}
            </div>
          )}
        </Card>

        {/* Internal notes */}
        <Card>
          <CardHeader title="Internal Notes" subtitle="Only visible to staff" />
          {savedNotes.length > 0 && (
            <div className="space-y-2 mb-3">
              {savedNotes.map((n, i) => (
                <div key={i} className="bg-gray-50 rounded-lg px-3 py-2.5">
                  <p className="text-sm text-gray-700 whitespace-pre-wrap">{n.text}</p>
                  <p className="text-xs text-gray-400 mt-1">
                    {n.author}{n.timestamp ? ` · ${new Date(n.timestamp).toLocaleString('en-IN', { dateStyle: 'short', timeStyle: 'short' })}` : ''}
                  </p>
                </div>
              ))}
            </div>
          )}
          <textarea
            value={notes}
            onChange={e => setNotes(e.target.value)}
            rows={3}
            placeholder="Add a note…"
            className="w-full text-sm text-gray-700 bg-surface border border-surface-border rounded-lg p-3 resize-none focus:outline-none focus:ring-2 focus:ring-brand-blue/30"
          />
          <div className="flex justify-end mt-2">
            <Button size="xs" onClick={saveNote} disabled={!notes.trim()}>Save Note</Button>
          </div>
        </Card>
      </div>
      <DocumentViewModal doc={viewDoc} onClose={() => setViewDoc(null)} />

      {assignModalOpen && (
        <Modal
          isOpen={assignModalOpen}
          title="Assign Badge Manually"
          onClose={() => { setAssignModalOpen(false); setAssignForm({ badgeId: '', reason: '' }) }}
          footer={
            <>
              <Button variant="ghost" size="sm" onClick={() => { setAssignModalOpen(false); setAssignForm({ badgeId: '', reason: '' }) }}>Cancel</Button>
              <Button variant="primary" size="sm" onClick={handleAssignBadge} disabled={!assignForm.badgeId || !assignForm.reason.trim()}>Assign</Button>
            </>
          }
        >
          <div className="space-y-4">
            <FormField label="Badge" required>
              <Select value={assignForm.badgeId} onChange={e => setAssignForm(f => ({ ...f, badgeId: e.target.value }))}>
                <option value="">Select badge…</option>
                {getLoyaltyBadges().filter(b => b.active).map(b => (
                  <option key={b.id} value={b.id}>{b.name}</option>
                ))}
              </Select>
            </FormField>
            <FormField label="Reason" required>
              <Textarea value={assignForm.reason} onChange={e => setAssignForm(f => ({ ...f, reason: e.target.value }))} placeholder="Why is this badge being assigned?" rows={3} />
            </FormField>
          </div>
        </Modal>
      )}

      {removeTarget && (
        <Modal
          isOpen={!!removeTarget}
          title="Remove Badge"
          onClose={() => setRemoveTarget(null)}
          footer={
            <>
              <Button variant="ghost" size="sm" onClick={() => setRemoveTarget(null)}>Cancel</Button>
              <Button variant="danger" size="sm" onClick={handleRemoveBadge}>Remove</Button>
            </>
          }
        >
          <p className="text-sm text-gray-700">Remove the <strong>{removeTarget.name}</strong> badge from {cust.name}?</p>
          {removeTarget.reason && <p className="text-xs text-gray-400 mt-2">Reason: {removeTarget.reason}</p>}
        </Modal>
      )}

      {profileToast && (
        <div className={`fixed top-6 right-6 z-50 flex items-center gap-2.5 ${profileToast.type === 'warn' ? 'bg-amber-500' : 'bg-emerald-600'} text-white px-4 py-3 rounded-xl shadow-lg text-sm font-medium pointer-events-none`}>
          {profileToast.type === 'warn'
            ? <AlertTriangle size={16} className="shrink-0" />
            : <CheckCircle size={16} className="shrink-0" />}
          {profileToast.msg}
        </div>
      )}
    </div>
  )
}

// ── Tab: Package Details ─────────────────────────────────────────────────────

// Builds Add Service modal options from packagesStore + static fallback lists.
// Bandwidth plans in packagesStore drive Broadband/ILL; Landline/OTT/Intercom
// are static because those service types are not in packagesStore yet.
function _buildServicePackages() {
  const bwPlans = getPlans().filter(p => p.serviceType === 'Bandwidth' && p.status === 'Active')
  const toEntry = p => ({ label: p.name, amount: p.tenures?.[0]?.price ?? p.price ?? 0, planId: p.id })
  const resPlans = bwPlans.filter(p => p.zone !== 'Enterprise' && !/\bill\b/i.test(p.name))
  const illPlans = bwPlans.filter(p => p.zone === 'Enterprise' || /\bill\b/i.test(p.name))
  return {
    Broadband: resPlans.length ? resPlans.map(toEntry)
      : [{ label: 'FTTH 100Mbps', amount: 899 }, { label: 'FTTH 200Mbps', amount: 1499 }, { label: 'FTTH 500Mbps', amount: 3999 }, { label: 'Wireless 25Mbps', amount: 499 }],
    Landline:  [{ label: 'Unlimited Local + STD', amount: 299 }, { label: 'Local Only', amount: 149 }, { label: 'Premium Voice Bundle', amount: 399 }],
    OTT:       [{ label: 'OTT Premium (Netflix + Prime)', amount: 199 }, { label: 'Basic OTT', amount: 99 }, { label: 'Sports Pack', amount: 149 }],
    ILL: illPlans.length ? illPlans.map(toEntry)
      : [{ label: 'ILL 10Mbps', amount: 4999 }, { label: 'ILL 50Mbps', amount: 9999 }, { label: 'ILL 100Mbps', amount: 14999 }],
    Intercom:     [{ label: 'Intercom Basic', amount: 199 }, { label: 'Intercom Unlimited', amount: 349 }],
    'Business BB': [{ label: 'Business 100Mbps', amount: 1499 }, { label: 'Business 200Mbps', amount: 2499 }, { label: 'Business 500Mbps', amount: 3999 }],
  }
}
const SERVICE_PACKAGES = _buildServicePackages()

const SERVICE_ICONS = { Broadband: Wifi, Landline: Phone, OTT: Activity, ILL: Activity, Intercom: Phone, 'Business BB': Wifi }
const SERVICE_STYLES = {
  Broadband:    { iconBg: 'bg-brand-blue/10', iconColor: 'text-brand-blue' },
  Landline:     { iconBg: 'bg-navy/10',        iconColor: 'text-navy' },
  OTT:          { iconBg: 'bg-purple-100',     iconColor: 'text-purple-700' },
  ILL:          { iconBg: 'bg-orange-100',     iconColor: 'text-orange-600' },
  Intercom:     { iconBg: 'bg-cyan-100',       iconColor: 'text-cyan-700' },
  'Business BB':{ iconBg: 'bg-emerald-100',    iconColor: 'text-emerald-700' },
}

const TODAY = new Date().toISOString().slice(0, 10)

const EMPTY_SVC_FORM = { serviceType: 'Broadband', packageLabel: '', amount: '', startDate: TODAY, notes: '' }

function PackagesTab({ customer }) {
  const [view, setView] = useState('table')
  const [billingSettings, setBillingSettings] = useState(() => getBillingSettings())
  const [billingTypeModalOpen, setBillingTypeModalOpen] = useState(false)
  const [billingTypeDraft, setBillingTypeDraft] = useState({
    type: customer.billingType ?? 'Prepaid',
    effectiveDate: new Date().toISOString().slice(0, 10),
    reason: '',
  })
  const [billingTypeToast, setBillingTypeToast] = useState(null)
  const [localBillingType, setLocalBillingType] = useState(customer.billingType ?? 'Prepaid')
  const [localAdvanceMonths, setLocalAdvanceMonths] = useState(customer.advanceMonths ?? null)
  const [localAdvancePaidUntil, setLocalAdvancePaidUntil] = useState(customer.advancePaidUntil ?? null)
  const [localAutoRenew, setLocalAutoRenew] = useState(customer.autoRenew ?? (customer.billingType !== 'Postpaid'))

  useEffect(() => subscribeBillingSettings(setBillingSettings), [])

  useEffect(() => {
    setLocalBillingType(customer.billingType ?? 'Prepaid')
    setLocalAdvanceMonths(customer.advanceMonths ?? null)
    setLocalAdvancePaidUntil(customer.advancePaidUntil ?? null)
    setLocalAutoRenew(customer.autoRenew ?? (customer.billingType !== 'Postpaid'))
    setBillingTypeDraft({ type: customer.billingType ?? 'Prepaid', effectiveDate: new Date().toISOString().slice(0, 10), reason: '' })
  }, [customer.id])

  function handleSaveBillingType() {
    if (!billingTypeDraft.reason.trim()) return
    const patch = {
      billingType: billingTypeDraft.type,
      advanceMonths: billingTypeDraft.type === 'Advance' ? (localAdvanceMonths ?? 6) : null,
      advancePaidUntil: billingTypeDraft.type === 'Advance' ? (localAdvancePaidUntil ?? null) : null,
    }
    updateCustomer(customer.id, patch)
    setLocalBillingType(billingTypeDraft.type)
    if (billingTypeDraft.type === 'Advance') {
      setLocalAdvanceMonths(patch.advanceMonths)
    } else {
      setLocalAdvanceMonths(null)
      setLocalAdvancePaidUntil(null)
    }
    logAudit({
      module: 'Customers', action: 'Edit',
      details: `Billing type changed to ${billingTypeDraft.type} for customer ${customer.id} — effective ${billingTypeDraft.effectiveDate} — reason: ${billingTypeDraft.reason.trim()}`,
      customerId: customer.id,
    })
    setBillingTypeModalOpen(false)
    setBillingTypeToast(`Billing type updated to ${billingTypeDraft.type}.`)
    setTimeout(() => setBillingTypeToast(null), 3000)
  }

  function handleToggleAutoRenew() {
    const newVal = !localAutoRenew
    setLocalAutoRenew(newVal)
    updateCustomer(customer.id, { autoRenew: newVal })
    logAudit({
      module: 'Customers', action: 'Edit',
      details: `Auto-renew ${newVal ? 'enabled' : 'disabled'} for customer ${customer.id}`,
      customerId: customer.id,
    })
    setBillingTypeToast(`Auto-renew ${newVal ? 'enabled' : 'disabled'}.`)
    setTimeout(() => setBillingTypeToast(null), 3000)
  }

  // ── Grace period / suspend-on computation ──────────────────────────────────
  const graceDays = billingSettings.gracePeriodDays ?? 2
  const today = new Date().toISOString().slice(0, 10)

  function addDays(dateStr, n) {
    const d = new Date(dateStr)
    d.setDate(d.getDate() + n)
    return d.toISOString().slice(0, 10)
  }

  function daysBetween(a, b) {
    return Math.round((new Date(b) - new Date(a)) / 86400000)
  }

  // ── Postpaid: latest invoice from the shared store ────────────────────────
  const customerInvoices = localBillingType === 'Postpaid'
    ? getInvoices().filter(i => i.customerId === customer.id).sort((a, b) => (b.issueDate ?? '').localeCompare(a.issueDate ?? ''))
    : []
  const latestInvoice = customerInvoices[0] ?? null
  const generalDueDays = getGeneralSettings().dueDays ?? 7

  let billingRefDate = null   // expiry / due date depending on type
  let suspendsOn = null
  let graceStatus = null      // null | 'in-grace' | 'past-grace'

  if (localBillingType === 'Prepaid') {
    billingRefDate = customer.expiry ?? null
    if (billingRefDate) {
      suspendsOn = addDays(billingRefDate, graceDays)
      if (today > billingRefDate && today <= suspendsOn) graceStatus = 'in-grace'
      else if (today > suspendsOn) graceStatus = 'past-grace'
    }
  } else if (localBillingType === 'Postpaid') {
    if (latestInvoice && latestInvoice.status !== 'paid') {
      billingRefDate = latestInvoice.dueDate ?? (latestInvoice.issueDate ? addDays(latestInvoice.issueDate, generalDueDays) : null)
      if (billingRefDate) {
        suspendsOn = addDays(billingRefDate, graceDays)
        if (today > billingRefDate && today <= suspendsOn) graceStatus = 'in-grace'
        else if (today > suspendsOn) graceStatus = 'past-grace'
      }
    }
  } else if (localBillingType === 'Advance') {
    billingRefDate = localAdvancePaidUntil ?? customer.advancePaidUntil ?? null
    if (billingRefDate) {
      suspendsOn = addDays(billingRefDate, graceDays)
      if (today > billingRefDate && today <= suspendsOn) graceStatus = 'in-grace'
      else if (today > suspendsOn) graceStatus = 'past-grace'
    }
  }

  // ── Billing type badge colour ──────────────────────────────────────────────
  const billingTypeBadge = {
    Prepaid:  'bg-blue-100 text-blue-700',
    Postpaid: 'bg-purple-100 text-purple-700',
    Advance:  'bg-amber-100 text-amber-700',
  }[localBillingType] ?? 'bg-gray-100 text-gray-700'

  // customer.packages is null until handleAddService() persists a real per-customer list.
  // Pre-activation info (selectedPackage/bandwidthPackage) is shown in a separate
  // section below for converted leads awaiting activation.
  const [packages, setPackages] = useState(customer.packages ?? [])
  const [pkgMenu, setPkgMenu] = useState(null)
  const pkgMenuRef = useRef(null)
  const [showAddModal, setShowAddModal] = useState(false)
  const [form, setForm] = useState(EMPTY_SVC_FORM)
  const [toast, setToast] = useState(false)

  // Renew modal
  const [showRenewModal, setShowRenewModal] = useState(false)
  const [renewPkg, setRenewPkg] = useState(null) // the pkg being renewed
  const [renewForm, setRenewForm] = useState({ mode: 'Cash', txnId: '', collectPayment: true })
  const [renewResult, setRenewResult] = useState(null)

  // Modify modal
  const [showModifyModal, setShowModifyModal] = useState(false)
  const [modifyPkg, setModifyPkg] = useState(null)
  const [modifyPlanId, setModifyPlanId] = useState('')
  const [modifyResult, setModifyResult] = useState(null)

  useEffect(() => {
    if (!pkgMenu) return
    function handle(e) { if (pkgMenuRef.current && !pkgMenuRef.current.contains(e.target)) setPkgMenu(null) }
    document.addEventListener('mousedown', handle)
    return () => document.removeEventListener('mousedown', handle)
  }, [pkgMenu])

  function sf(k, v) { setForm(f => ({ ...f, [k]: v })) }

  function handleServiceTypeChange(val) {
    const firstPkg = SERVICE_PACKAGES[val]?.[0]
    setForm(f => ({ ...f, serviceType: val, packageLabel: firstPkg?.label ?? '', amount: firstPkg?.amount ?? '' }))
  }

  function handlePackageChange(label) {
    const pkg = SERVICE_PACKAGES[form.serviceType]?.find(p => p.label === label)
    setForm(f => ({ ...f, packageLabel: label, amount: pkg?.amount ?? '' }))
  }

  function handleAddService() {
    const style = SERVICE_STYLES[form.serviceType] ?? SERVICE_STYLES.Broadband
    const Icon  = SERVICE_ICONS[form.serviceType] ?? Wifi
    const validity = getCustomerSubscription(customer)?.tenureDays ?? 30
    const start = new Date(form.startDate)
    const end   = new Date(start); end.setDate(end.getDate() + validity)
    const fmt   = d => d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
    const newPkg = {
      type: form.serviceType,
      icon: Icon,
      iconBg: style.iconBg,
      iconColor: style.iconColor,
      plan: form.packageLabel,
      speed: '—',
      validity,
      daysUsed: 0,
      amount: Number(form.amount),
      startDate: fmt(start),
      endDate: fmt(end),
      jazePkgId: `JPKG-${form.serviceType.toUpperCase().replace(/\s/g, '-')}-${Date.now()}`,
      status: 'active',
    }
    const updatedPackages = [...packages, newPkg]
    // Keep the flat services list (Customers List's service pills,
    // Connection Details' "Service Opted" checkboxes) in sync with what
    // Package Details now actually has, rather than only updating the
    // detailed package record.
    const currentServices = customer.services ?? []
    const updatedServices = currentServices.includes(form.serviceType)
      ? currentServices
      : [...currentServices, form.serviceType]
    updateCustomer(customer.id, { packages: updatedPackages, services: updatedServices })
    setPackages(updatedPackages)
    setShowAddModal(false)
    setForm(EMPTY_SVC_FORM)
    setToast(true)
    setTimeout(() => setToast(false), 3000)
  }

  // initialise package select when modal opens
  useEffect(() => {
    if (showAddModal) {
      const firstPkg = SERVICE_PACKAGES[EMPTY_SVC_FORM.serviceType]?.[0]
      setForm({ ...EMPTY_SVC_FORM, packageLabel: firstPkg?.label ?? '', amount: firstPkg?.amount ?? '' })
    }
  }, [showAddModal])

  function handleRenew() {
    const sub = getCustomerSubscription(customer)
    if (!sub) return
    const tenureDays = sub.tenureDays || 30
    const price = sub.price || 0
    const result = renewSubscription(customer.id, {
      tenureDays,
      paymentCollected: renewForm.collectPayment,
      paymentDetails: renewForm.collectPayment ? { amount: price, mode: renewForm.mode, txnId: renewForm.txnId } : {},
    })
    setRenewResult(result)
  }

  function handleModify() {
    if (!modifyPlanId) return
    const sub = getCustomerSubscription(customer)
    const newPlan = getPlans().find(p => p.id === modifyPlanId)
    const tenureDays = newPlan?.tenures?.[0]?.days || sub?.tenureDays || 30
    const result = changePlan(customer.id, { newPackageId: modifyPlanId, tenureDays })
    if (result?.success !== false) {
      dispatchNotification('planChanged', customer, { plan: newPlan?.name ?? '' }, 'Trigger')
    }
    setModifyResult(result)
  }

  return (
    <div className="space-y-4">
      {/* Toast */}
      {toast && (
        <div className="fixed bottom-6 right-6 z-50 flex items-center gap-2 bg-emerald-600 text-white text-sm font-medium px-4 py-2.5 rounded-xl shadow-lg">
          <CheckCircle size={15} /> Service added successfully
        </div>
      )}
      {billingTypeToast && (
        <div className="fixed bottom-6 right-6 z-50 flex items-center gap-2 bg-emerald-600 text-white text-sm font-medium px-4 py-2.5 rounded-xl shadow-lg">
          <CheckCircle size={15} /> {billingTypeToast}
        </div>
      )}

      {/* Pre-activation package info (converted customers awaiting activation) */}
      {packages.length === 0 && (customer.selectedPackage || customer.bandwidthPackage) && (
        <Card>
          <div className="flex items-start gap-3 p-1">
            <div className="w-9 h-9 rounded-xl bg-blue-50 text-brand-blue flex items-center justify-center shrink-0">
              <PackageSearch size={16} />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <p className="text-sm font-semibold text-gray-800">Pre-activation Package</p>
                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-amber-100 text-amber-700">Pending activation</span>
              </div>
              <p className="text-sm text-gray-600 mt-0.5">{customer.plan || '—'}</p>
              <p className="text-xs text-gray-400 mt-1">Package will be activated after account activation.</p>
            </div>
          </div>
        </Card>
      )}
      {packages.length === 0 && !customer.selectedPackage && !customer.bandwidthPackage && customer.sourceLeadId && (
        <Card>
          <div className="text-center py-8">
            <PackageSearch size={28} className="mx-auto text-gray-200 mb-3" />
            <p className="text-sm font-medium text-gray-500">No packages yet</p>
            <p className="text-xs text-gray-400 mt-1">Services will appear here after activation.</p>
          </div>
        </Card>
      )}

      {/* ── Billing Card ── */}
      <Card>
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <CreditCardIcon size={15} className="text-gray-500" />
            <span className="text-sm font-semibold text-gray-800">Billing</span>
            <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold ${billingTypeBadge}`}>{localBillingType}</span>
          </div>
          <Button size="sm" variant="secondary" onClick={() => { setBillingTypeDraft({ type: localBillingType, effectiveDate: new Date().toISOString().slice(0, 10), reason: '' }); setBillingTypeModalOpen(true) }}>
            Change billing type
          </Button>
        </div>
        <div className="grid grid-cols-2 gap-x-6 gap-y-1.5 text-sm">
          <div className="text-gray-500">Billing cycle</div>
          <div className="text-gray-800 font-medium">{customer.payment?.billingCycle ?? '—'}</div>
          {localBillingType === 'Advance' ? (
            <>
              <div className="text-gray-500">Advance months</div>
              <div className="text-gray-800 font-medium">{localAdvanceMonths ?? '—'} months</div>
              <div className="text-gray-500">Paid until</div>
              <div className="text-gray-800 font-medium">{localAdvancePaidUntil ?? '—'}</div>
            </>
          ) : localBillingType === 'Postpaid' ? (
            <>
              {latestInvoice ? (
                <>
                  <div className="text-gray-500">Last invoice</div>
                  <div className="text-gray-800 font-medium">{latestInvoice.issueDate ?? latestInvoice.date ?? '—'}</div>
                  <div className="text-gray-500">Invoice due</div>
                  <div className="text-gray-800 font-medium">
                    {latestInvoice.dueDate ?? (latestInvoice.issueDate ? addDays(latestInvoice.issueDate, generalDueDays) : '—')}
                    {latestInvoice.status === 'paid' && <span className="ml-2 text-xs text-emerald-600 font-medium">(Paid)</span>}
                  </div>
                </>
              ) : (
                <>
                  <div className="text-gray-500">Invoice status</div>
                  <div className="text-gray-500 italic text-xs">No invoice yet</div>
                </>
              )}
            </>
          ) : (
            <>
              <div className="text-gray-500">Plan expires</div>
              <div className="text-gray-800 font-medium">{customer.expiry ?? '—'}</div>
            </>
          )}
          <div className="text-gray-500">Grace period</div>
          <div className="text-gray-800 font-medium">{graceDays} day{graceDays !== 1 ? 's' : ''}</div>
          {suspendsOn && (
            <>
              <div className="text-gray-500">Suspends on</div>
              <div className="text-gray-800 font-medium">{suspendsOn}</div>
            </>
          )}
        </div>
        {graceStatus === 'in-grace' && billingRefDate && suspendsOn && (
          <div className="mt-3 flex items-center gap-2 text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
            <CalendarClock size={13} className="shrink-0" />
            In grace period — {daysBetween(today, suspendsOn)} day{daysBetween(today, suspendsOn) !== 1 ? 's' : ''} left before suspension.
          </div>
        )}
        {graceStatus === 'past-grace' && (
          <div className="mt-3 flex items-center gap-2 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
            <CalendarClock size={13} className="shrink-0" />
            Grace period over — connection may be suspended.
          </div>
        )}
        {localBillingType !== 'Postpaid' && (
          <div className="mt-3 flex items-center justify-between pt-3 border-t border-surface-border">
            <div>
              <p className="text-sm font-medium text-gray-800">Auto-renew</p>
              <p className="text-xs text-gray-500">Automatically process renewal when plan expires</p>
            </div>
            <button
              type="button"
              onClick={handleToggleAutoRenew}
              className={`shrink-0 relative w-10 h-5 rounded-full transition-colors duration-200 focus:outline-none focus:ring-2 focus:ring-offset-1 ${localAutoRenew ? 'bg-brand-blue focus:ring-brand-blue' : 'bg-gray-200 focus:ring-brand-blue'}`}
            >
              <span className={`absolute top-0.5 left-0.5 w-4 h-4 bg-white rounded-full shadow transition-transform duration-200 ${localAutoRenew ? 'translate-x-5' : 'translate-x-0'}`} />
            </button>
          </div>
        )}
      </Card>

      {/* Toolbar */}
      <div className="flex justify-between items-center">
        <p className="text-sm text-gray-500">{packages.length} active subscription{packages.length !== 1 ? 's' : ''}</p>
        <div className="flex items-center gap-2">
          {/* Card / Table toggle */}
          <div className="flex items-center border border-surface-border rounded-lg overflow-hidden">
            <button
              onClick={() => setView('card')}
              className={`p-2 transition-colors ${view === 'card' ? 'bg-brand-blue text-white' : 'bg-white text-gray-500 hover:bg-gray-50'}`}
            >
              <LayoutGrid size={14} />
            </button>
            <button
              onClick={() => setView('table')}
              className={`p-2 transition-colors ${view === 'table' ? 'bg-brand-blue text-white' : 'bg-white text-gray-500 hover:bg-gray-50'}`}
            >
              <List size={14} />
            </button>
          </div>
          <Button size="sm" icon={<Plus size={13} />} onClick={() => setShowAddModal(true)}>Add Service</Button>
        </div>
      </div>

      {/* ── Card View ── */}
      {view === 'card' && (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {packages.map(pkg => {
            const Icon = pkg.icon
            const pct = Math.round((pkg.daysUsed / pkg.validity) * 100)
            const daysLeft = pkg.validity - pkg.daysUsed
            return (
              <Card key={pkg.type} className="flex flex-col">
                <div className="flex items-start justify-between mb-4">
                  <div className="flex items-center gap-3">
                    <div className={`w-10 h-10 rounded-xl ${pkg.iconBg} ${pkg.iconColor} flex items-center justify-center`}>
                      <Icon size={18} />
                    </div>
                    <p className="text-sm font-bold text-gray-900">{pkg.plan}</p>
                  </div>
                  <Badge variant="green" size="sm" dot>Active</Badge>
                </div>
                <div className="space-y-3 flex-1">
                  {pkg.speed !== '—' && (
                    <div className="flex items-center justify-between text-sm">
                      <span className="text-gray-500">Speed</span>
                      <span className="font-semibold text-gray-800">{pkg.speed}</span>
                    </div>
                  )}
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-gray-500">Tenure</span>
                    <span className="font-semibold text-gray-800">{pkg.validity} days</span>
                  </div>
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-gray-500">Amount</span>
                    <span className="font-semibold text-gray-800">₹{pkg.amount.toLocaleString('en-IN')}</span>
                  </div>
                  <div>
                    <div className="flex items-center justify-between text-xs mb-1.5">
                      <span className="text-gray-500">{pkg.daysUsed} days used</span>
                      <span className={`font-semibold ${daysLeft <= 5 ? 'text-red-500' : daysLeft <= 10 ? 'text-amber-500' : 'text-emerald-600'}`}>
                        {daysLeft} days left
                      </span>
                    </div>
                    <div className="h-1.5 bg-gray-100 rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all ${pct >= 90 ? 'bg-red-400' : pct >= 70 ? 'bg-amber-400' : 'bg-emerald-500'}`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div className="p-2 bg-surface rounded-lg border border-surface-border">
                      <p className="text-gray-400">Start</p>
                      <p className="font-medium text-gray-700">{pkg.startDate}</p>
                    </div>
                    <div className="p-2 bg-surface rounded-lg border border-surface-border">
                      <p className="text-gray-400">End</p>
                      <p className="font-medium text-gray-700">{pkg.endDate}</p>
                    </div>
                  </div>

                </div>
                <div className="flex gap-2 mt-4 pt-4 border-t border-surface-border">
                  <Button variant="secondary" size="xs" className="flex-1" onClick={() => { setRenewPkg(pkg); setRenewResult(null); setRenewForm({ mode: 'Cash', txnId: '', collectPayment: true }); setShowRenewModal(true) }}>Renew</Button>
                  <Button variant="ghost"     size="xs" className="flex-1" onClick={() => { setModifyPkg(pkg); setModifyResult(null); setModifyPlanId(''); setShowModifyModal(true) }}>Modify</Button>
                </div>
              </Card>
            )
          })}
        </div>
      )}

      {/* ── Table View ── */}
      {view === 'table' && (
        <div className="bg-white rounded-xl border border-surface-border overflow-hidden shadow-card">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-gray-50 border-b border-surface-border text-[11px] font-semibold text-gray-500 uppercase tracking-wider">
                  {['Package Name','Bandwidth / Speed','Tenure','Amount','Start Date','End Date','Status','Actions'].map((h, i) => (
                    <th key={h} className={`px-4 py-3 text-left whitespace-nowrap ${i === 0 ? 'pl-5' : ''}`}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-surface-border">
                {packages.map(pkg => {
                  const Icon = pkg.icon
                  return (
                    <tr key={pkg.type} className="hover:bg-gray-50/60 transition-colors">
                      {/* Package Name */}
                      <td className="pl-5 pr-4 py-3 whitespace-nowrap">
                        <span className="text-xs font-medium text-gray-800">{pkg.plan}</span>
                      </td>
                      {/* Bandwidth / Speed */}
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span className="text-xs text-gray-600">{pkg.speed}</span>
                      </td>
                      {/* Tenure */}
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span className="text-xs text-gray-700">{pkg.validity} days</span>
                      </td>
                      {/* Amount */}
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span className="text-xs font-semibold text-gray-800">₹{pkg.amount.toLocaleString('en-IN')}</span>
                      </td>
                      {/* Start Date */}
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span className="text-xs text-gray-600">{pkg.startDate}</span>
                      </td>
                      {/* End Date */}
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span className="text-xs text-gray-600">{pkg.endDate}</span>
                      </td>
                      {/* Status */}
                      <td className="px-4 py-3 whitespace-nowrap">
                        <Badge variant="green" size="sm" dot>Active</Badge>
                      </td>
                      {/* Actions */}
                      <td className="px-4 py-3 whitespace-nowrap relative">
                        <button
                          onClick={e => { e.stopPropagation(); setPkgMenu(pkgMenu === pkg.type ? null : pkg.type) }}
                          className={`w-7 h-7 flex items-center justify-center rounded-lg transition-colors ${pkgMenu === pkg.type ? 'bg-gray-100 text-gray-700' : 'text-gray-400 hover:text-gray-600 hover:bg-gray-100'}`}
                        >
                          <MoreVertical size={15} />
                        </button>
                        {pkgMenu === pkg.type && (
                          <div
                            ref={pkgMenuRef}
                            className="absolute right-4 top-10 z-20 bg-white rounded-xl border border-surface-border shadow-xl py-1 w-36"
                          >
                            <button onClick={() => { setPkgMenu(null); setRenewPkg(pkg); setRenewResult(null); setRenewForm({ mode: 'Cash', txnId: '', collectPayment: true }); setShowRenewModal(true) }} className="flex items-center gap-2 w-full px-3 py-2 text-xs text-gray-700 hover:bg-gray-50 transition-colors">
                              Renew
                            </button>
                            <button onClick={() => { setPkgMenu(null); setModifyPkg(pkg); setModifyResult(null); setModifyPlanId(''); setShowModifyModal(true) }} className="flex items-center gap-2 w-full px-3 py-2 text-xs text-gray-700 hover:bg-gray-50 transition-colors">
                              Modify
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ── Subscription History Timeline (D3) ── */}
      {(() => {
        const sub = getCustomerSubscription(customer)
        const history = sub?.history
        if (!history || history.length === 0) return null
        return (
          <div className="bg-white rounded-xl border border-surface-border shadow-card p-5">
            <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-4">Subscription History</p>
            <ol className="relative border-l border-gray-200 space-y-4 pl-5">
              {[...history].reverse().map((h, i) => (
                <li key={i} className="relative">
                  <div className="absolute -left-[21px] top-1 w-3.5 h-3.5 rounded-full border-2 border-white bg-brand-blue" />
                  <div className="flex flex-wrap items-start justify-between gap-1">
                    <div>
                      <span className={`inline-block text-[10px] font-bold px-2 py-0.5 rounded-full mb-1 ${h.type === 'renewal' ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'}`}>
                        {h.type === 'renewal' ? 'Renewal' : 'Plan Change'}
                      </span>
                      {h.type === 'renewal' && (
                        <p className="text-xs text-gray-700">{h.from} → {h.to} ({h.tenureDays}d)</p>
                      )}
                      {h.type === 'plan_change' && (
                        <p className="text-xs text-gray-700">{h.fromPackage} → {h.toPackage}{h.creditGiven > 0 ? ` | Credit: ₹${h.creditGiven.toLocaleString('en-IN')}` : ''}</p>
                      )}
                      <p className="text-[10px] text-gray-400 mt-0.5">Invoice: {h.invoiceNo} · {h.date} · {h.by}</p>
                    </div>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        )
      })()}

      {/* ── Renew Modal ── */}
      <Modal isOpen={showRenewModal} onClose={() => { setShowRenewModal(false); setRenewResult(null) }} title="Renew Subscription" size="sm">
        {renewResult ? (
          <div className="text-center py-4 space-y-3">
            <div className="w-12 h-12 bg-emerald-100 rounded-full flex items-center justify-center mx-auto">
              <CheckCircle size={24} className="text-emerald-600" />
            </div>
            <p className="text-sm font-semibold text-gray-900">Renewed Successfully</p>
            <p className="text-xs text-gray-500">New expiry: <span className="font-semibold text-gray-800">{renewResult.newExpiry}</span></p>
            <p className="text-xs text-gray-500">Invoice: <span className="font-mono text-brand-blue">{renewResult.invoice?.no}</span></p>
            {renewResult.hasUnpaid && (
              <div className="flex items-start gap-2 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 text-left">
                <AlertTriangle size={13} className="text-amber-500 shrink-0 mt-0.5" />
                <p className="text-xs text-amber-700">Customer has other unpaid invoices pending.</p>
              </div>
            )}
            <Button size="sm" onClick={() => { setShowRenewModal(false); setRenewResult(null) }}>Close</Button>
          </div>
        ) : (
          <div className="space-y-4">
            {(() => {
              const sub = getCustomerSubscription(customer)
              if (!sub) return <p className="text-sm text-gray-500">No active subscription found.</p>
              const today = new Date().toISOString().slice(0, 10)
              const isActive = sub.expiry && sub.expiry >= today
              const startFrom = isActive ? sub.expiry : today
              return (
                <>
                  <div className="bg-gray-50 rounded-lg p-3 space-y-1.5 text-sm">
                    <div className="flex justify-between"><span className="text-gray-500">Plan</span><span className="font-medium text-gray-800">{sub.packageName}</span></div>
                    <div className="flex justify-between"><span className="text-gray-500">Tenure</span><span className="font-medium text-gray-800">{sub.tenureDays} days</span></div>
                    <div className="flex justify-between"><span className="text-gray-500">Starts from</span><span className="font-medium text-gray-800">{startFrom}</span></div>
                    <div className="flex justify-between text-base border-t border-gray-200 pt-1.5 mt-1"><span className="font-semibold text-gray-700">Amount</span><span className="font-bold text-gray-900">₹{(sub.price || 0).toLocaleString('en-IN')}</span></div>
                  </div>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input type="checkbox" checked={renewForm.collectPayment} onChange={e => setRenewForm(f => ({ ...f, collectPayment: e.target.checked }))} className="w-4 h-4 accent-brand-blue" />
                    <span className="text-sm text-gray-700">Collect payment now</span>
                  </label>
                  {renewForm.collectPayment && (
                    <div className="space-y-3">
                      <div>
                        <label className="block text-xs font-medium text-gray-600 mb-1">Payment Mode</label>
                        <select value={renewForm.mode} onChange={e => setRenewForm(f => ({ ...f, mode: e.target.value }))} className="w-full text-sm border border-surface-border rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-brand-blue/30 bg-white">
                          {['Cash','UPI','NEFT','IMPS','Cheque'].map(m => <option key={m}>{m}</option>)}
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-gray-600 mb-1">Transaction ID (optional)</label>
                        <input type="text" value={renewForm.txnId} onChange={e => setRenewForm(f => ({ ...f, txnId: e.target.value }))} placeholder="Txn / Cheque No." className="w-full text-sm border border-surface-border rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-brand-blue/30" />
                      </div>
                    </div>
                  )}
                  <div className="flex gap-3">
                    <Button variant="secondary" size="sm" className="flex-1" onClick={() => setShowRenewModal(false)}>Cancel</Button>
                    <Button size="sm" className="flex-1" onClick={handleRenew}>Renew</Button>
                  </div>
                </>
              )
            })()}
          </div>
        )}
      </Modal>

      {/* ── Modify Plan Modal ── */}
      <Modal isOpen={showModifyModal} onClose={() => { setShowModifyModal(false); setModifyResult(null) }} title="Change Plan" size="sm">
        {modifyResult ? (
          <div className="text-center py-4 space-y-3">
            <div className="w-12 h-12 bg-emerald-100 rounded-full flex items-center justify-center mx-auto">
              <CheckCircle size={24} className="text-emerald-600" />
            </div>
            <p className="text-sm font-semibold text-gray-900">Plan Changed Successfully</p>
            <p className="text-xs text-gray-500">New expiry: <span className="font-semibold text-gray-800">{modifyResult.newExpiry}</span></p>
            <p className="text-xs text-gray-500">Invoice: <span className="font-mono text-brand-blue">{modifyResult.invoice?.no}</span></p>
            {modifyResult.unusedValue > 0 && (
              <p className="text-xs text-emerald-600">₹{modifyResult.unusedValue.toLocaleString('en-IN')} credit added from old plan's unused days.</p>
            )}
            <Button size="sm" onClick={() => { setShowModifyModal(false); setModifyResult(null) }}>Close</Button>
          </div>
        ) : (
          <div className="space-y-4">
            {(() => {
              const sub = getCustomerSubscription(customer)
              const plans = getPlans()
              const today = new Date().toISOString().slice(0, 10)
              const oldExpiry = sub?.expiry || today
              const remainingDays = Math.max(0, Math.floor((new Date(oldExpiry) - new Date(today)) / 86400000))
              const unusedValue = sub ? parseFloat(((sub.price / (sub.tenureDays || 30)) * remainingDays).toFixed(2)) : 0
              return (
                <>
                  <div className="bg-gray-50 rounded-lg p-3 space-y-1 text-xs text-gray-600">
                    <p>Current plan: <span className="font-semibold text-gray-800">{sub?.packageName || '—'}</span></p>
                    <p>Remaining days: <span className="font-semibold text-gray-800">{remainingDays}</span></p>
                    {unusedValue > 0 && <p className="text-emerald-600">Unused credit: <span className="font-semibold">₹{unusedValue.toLocaleString('en-IN')}</span> will be applied to new invoice.</p>}
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-gray-600 mb-1.5">Select New Plan</label>
                    <select value={modifyPlanId} onChange={e => setModifyPlanId(e.target.value)} className="w-full text-sm border border-surface-border rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-brand-blue/30 bg-white">
                      <option value="">— Select a plan —</option>
                      {plans.filter(p => p.id !== sub?.packageId).map(p => (
                        <option key={p.id} value={p.id}>{p.name} — ₹{p.tenures?.[0]?.price || 0}/mo</option>
                      ))}
                    </select>
                  </div>
                  <div className="flex gap-3">
                    <Button variant="secondary" size="sm" className="flex-1" onClick={() => setShowModifyModal(false)}>Cancel</Button>
                    <Button size="sm" className="flex-1" onClick={handleModify} disabled={!modifyPlanId}>Change Plan</Button>
                  </div>
                </>
              )
            })()}
          </div>
        )}
      </Modal>

      {/* ── Add Service Modal ── */}
      <Modal
        isOpen={showAddModal}
        onClose={() => setShowAddModal(false)}
        title="Add New Service"
        size="sm"
        footer={<>
          <Button variant="secondary" size="sm" onClick={() => setShowAddModal(false)}>Cancel</Button>
          <Button size="sm" icon={<Plus size={14} />} onClick={handleAddService} disabled={!form.packageLabel}>
            Add Service
          </Button>
        </>}
      >
        <div className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Service Type <span className="text-red-500">*</span></label>
            <select
              value={form.serviceType}
              onChange={e => handleServiceTypeChange(e.target.value)}
              className="w-full text-sm border border-surface-border rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-brand-blue/30 focus:border-brand-blue bg-white"
            >
              {Object.keys(SERVICE_PACKAGES).map(s => <option key={s} value={s}>{s}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Package <span className="text-red-500">*</span></label>
            <select
              value={form.packageLabel}
              onChange={e => handlePackageChange(e.target.value)}
              className="w-full text-sm border border-surface-border rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-brand-blue/30 focus:border-brand-blue bg-white"
            >
              {(SERVICE_PACKAGES[form.serviceType] ?? []).map(p => (
                <option key={p.label} value={p.label}>{p.label}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Start Date <span className="text-red-500">*</span></label>
            <input
              type="date"
              value={form.startDate}
              onChange={e => sf('startDate', e.target.value)}
              className="w-full text-sm border border-surface-border rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-brand-blue/30 focus:border-brand-blue bg-white"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Amount (₹)</label>
            <input
              type="number"
              value={form.amount}
              onChange={e => sf('amount', e.target.value)}
              className="w-full text-sm border border-surface-border rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-brand-blue/30 focus:border-brand-blue bg-white"
              placeholder="0"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Internal Notes</label>
            <textarea
              value={form.notes}
              onChange={e => sf('notes', e.target.value)}
              rows={3}
              placeholder="Optional notes…"
              className="w-full text-sm border border-surface-border rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-brand-blue/30 resize-none"
            />
          </div>
        </div>
      </Modal>

      {/* ── Change Billing Type Modal ── */}
      <Modal
        isOpen={billingTypeModalOpen}
        onClose={() => setBillingTypeModalOpen(false)}
        title="Change Billing Type"
        size="sm"
        footer={<>
          <Button variant="secondary" size="sm" onClick={() => setBillingTypeModalOpen(false)}>Cancel</Button>
          <Button size="sm" onClick={handleSaveBillingType} disabled={!billingTypeDraft.reason.trim()}>Save</Button>
        </>}
      >
        <div className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">Billing Type <span className="text-red-500">*</span></label>
            <select
              value={billingTypeDraft.type}
              onChange={e => setBillingTypeDraft(d => ({ ...d, type: e.target.value }))}
              className="w-full text-sm border border-surface-border rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-brand-blue/30 bg-white"
            >
              <option value="Prepaid">Prepaid</option>
              <option value="Postpaid">Postpaid</option>
              <option value="Advance">Advance</option>
            </select>
          </div>
          {billingTypeDraft.type === 'Advance' && (
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">Advance Months</label>
              <select
                value={localAdvanceMonths ?? 6}
                onChange={e => setLocalAdvanceMonths(Number(e.target.value))}
                className="w-full text-sm border border-surface-border rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-brand-blue/30 bg-white"
              >
                {[3, 6, 12].map(m => <option key={m} value={m}>{m} months</option>)}
              </select>
            </div>
          )}
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">Effective Date</label>
            <input
              type="date"
              value={billingTypeDraft.effectiveDate}
              onChange={e => setBillingTypeDraft(d => ({ ...d, effectiveDate: e.target.value }))}
              className="w-full text-sm border border-surface-border rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-brand-blue/30"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">Reason <span className="text-red-500">*</span></label>
            <textarea
              value={billingTypeDraft.reason}
              onChange={e => setBillingTypeDraft(d => ({ ...d, reason: e.target.value }))}
              rows={3}
              placeholder="Reason for billing type change…"
              className="w-full text-sm border border-surface-border rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-brand-blue/30 resize-none"
            />
          </div>
        </div>
      </Modal>
    </div>
  )
}

// ── Tab: Finance ─────────────────────────────────────────────────────────────

const FINANCE_SUB_TABS = [
  { label: 'Invoices',          slug: 'invoices'  },
  { label: 'Payments',          slug: 'payments'  },
  { label: 'Account Ledger',    slug: 'ledger'    },
  { label: 'Security Deposit',  slug: 'deposit'   },
]

function FinanceTab({ customer }) {
  const { id: customerId, subTab: subTabParam } = useParams()
  const navigate = useNavigate()
  const [invPage, setInvPage] = useState(1)
  const [payPage, setPayPage] = useState(1)
  const [ledPage, setLedPage] = useState(1)
  const [showFailed, setShowFailed] = useState(false)
  const PER_PAGE = 5

  // Invoice action menu state
  const [invMenu, setInvMenu] = useState(null) // invoice.no or null
  const invMenuRef = useRef(null)
  useEffect(() => {
    if (!invMenu) return
    function handle(e) { if (invMenuRef.current && !invMenuRef.current.contains(e.target)) setInvMenu(null) }
    document.addEventListener('mousedown', handle)
    return () => document.removeEventListener('mousedown', handle)
  }, [invMenu])

  // Credit Note modal
  const [creditModal, setCreditModal] = useState(null) // invoice.no or null
  const [creditForm, setCreditForm] = useState({ amount: '', reason: '' })

  // Refund modal
  const [refundModal, setRefundModal] = useState(null) // invoice.no or null
  const [refundForm, setRefundForm] = useState({ amount: '', reason: '' })

  // Invoice action toast
  const [invToast, setInvToast] = useState(null) // { msg } or null
  function showInvToast(msg) {
    setInvToast({ msg })
    setTimeout(() => setInvToast(null), 3000)
  }

  function handleEmailInvoice(inv) {
    setInvMenu(null)
    logAudit({ module: 'Customers', action: 'Edit', details: `Invoice ${inv.no} emailed to ${customer.email}`, customerId: customer.id })
    showInvToast(`Invoice ${inv.no} emailed to ${customer.email}`)
  }

  function handleOpenCreditModal(inv) {
    setInvMenu(null)
    setCreditForm({ amount: '', reason: '' })
    setCreditModal(inv.no)
  }

  function handleSaveCreditNote() {
    if (!creditForm.amount || !creditForm.reason) return
    const inv = getInvoices().find(i => i.no === creditModal)
    const cn = issueCreditNote({
      invoiceNo: creditModal,
      reason: creditForm.reason,
      amount: Number(creditForm.amount),
      entityId: inv?.entityId ?? 1,
      customerId,
      issuedBy: 'Admin User',
    })
    logAudit({ module: 'Customers', action: 'Edit', details: `Credit note ${cn.no} issued — ₹${Number(creditForm.amount).toLocaleString('en-IN')} — ${creditForm.reason}`, customerId })
    showInvToast(`Credit note ${cn.no} issued.`)
    setCreditModal(null)
    navigate(`/billing/credit-note/${encodeURIComponent(cn.no)}`)
  }

  function handleOpenRefundModal(inv) {
    setInvMenu(null)
    setRefundForm({ amount: String(inv.amount), reason: '' })
    setRefundModal(inv.no)
  }

  function handleSaveRefund() {
    if (!refundForm.reason) return
    updateInvoice(refundModal, { status: 'refunded' })
    logAudit({ module: 'Customers', action: 'Edit', details: `Refund processed for ${refundModal} — ₹${Number(refundForm.amount).toLocaleString('en-IN')} — ${refundForm.reason}`, customerId })
    showInvToast(`Refund processed for ${refundModal}`)
    setRefundModal(null)
  }

  // Phase 4 — Final Settlement summary (settlementStore.js), shown at the
  // top of this tab once generated (see CustomerDetail.jsx's "Generate
  // Final Settlement" action).
  const [settlement, setSettlement] = useState(() => getSettlementByCustomerId(customer.id))
  useEffect(() => {
    setSettlement(getSettlementByCustomerId(customer.id))
    return subscribeSettlements(() => setSettlement(getSettlementByCustomerId(customer.id)))
  }, [customer.id])

  const [invoices, setInvoices] = useState(() => getInvoices().filter(i => i.customerId === customer.id))
  useEffect(() => {
    return subscribeInvoices(all => setInvoices(all.filter(i => i.customerId === customer.id)))
  }, [customer.id])

  const [realPayments, setRealPayments] = useState(() => getPaymentsForCustomer(customer.id))
  useEffect(() => {
    setRealPayments(getPaymentsForCustomer(customer.id))
    return subscribePayments(() => setRealPayments(getPaymentsForCustomer(customer.id)))
  }, [customer.id])

  const [deposit, setDeposit] = useState(() => getDeposit(customer.id))
  useEffect(() => {
    setDeposit(getDeposit(customer.id))
    return subscribeDeposits(() => setDeposit(getDeposit(customer.id)))
  }, [customer.id])

  // Deposit action modals
  const [depRecordOpen, setDepRecordOpen] = useState(false)
  const [depRecordForm, setDepRecordForm] = useState({ amount: '', collectedOn: new Date().toISOString().slice(0, 10), mode: 'Cash', referenceNo: '', collectedBy: 'Admin User', notes: '' })
  const [depRefundOpen, setDepRefundOpen] = useState(false)
  const [depRefundForm, setDepRefundForm] = useState({ amount: '', date: new Date().toISOString().slice(0, 10), mode: 'NEFT', referenceNo: '', notes: '' })
  const [depAdjustOpen, setDepAdjustOpen] = useState(false)
  const [depAdjustForm, setDepAdjustForm] = useState({ amount: '', date: new Date().toISOString().slice(0, 10), notes: '' })
  const [depToast, setDepToast] = useState(null)

  function showDepToast(msg) {
    setDepToast(msg)
    setTimeout(() => setDepToast(null), 3000)
  }

  function handleRecordDeposit() {
    if (!depRecordForm.amount || !depRecordForm.collectedOn) return
    const dep = recordDeposit({ ...depRecordForm, customerId: customer.id, amount: Number(depRecordForm.amount) })
    logAudit({ module: 'Customers', action: 'Edit', details: `Security deposit ₹${Number(depRecordForm.amount).toLocaleString('en-IN')} recorded via ${depRecordForm.mode} for ${customer.id}`, customerId: customer.id })
    setDepRecordOpen(false)
    showDepToast(`Deposit ${dep.depositId} recorded.`)
  }

  function handleRefundDeposit() {
    if (!depRefundForm.amount || !depRefundForm.notes) return
    refundDeposit(customer.id, { ...depRefundForm, amount: Number(depRefundForm.amount) })
    logAudit({ module: 'Customers', action: 'Edit', details: `Security deposit refund ₹${Number(depRefundForm.amount).toLocaleString('en-IN')} processed for ${customer.id} — ${depRefundForm.notes}`, customerId: customer.id })
    setDepRefundOpen(false)
    showDepToast('Deposit refund recorded.')
  }

  function handleAdjustDeposit() {
    if (!depAdjustForm.amount || !depAdjustForm.notes) return
    adjustDeposit(customer.id, { ...depAdjustForm, amount: Number(depAdjustForm.amount) })
    recordPayment({ customerId: customer.id, amount: Number(depAdjustForm.amount), mode: 'Security Deposit Adjustment', date: depAdjustForm.date, notes: depAdjustForm.notes, source: 'deposit_adjustment' })
    logAudit({ module: 'Customers', action: 'Edit', details: `Security deposit ₹${Number(depAdjustForm.amount).toLocaleString('en-IN')} adjusted against dues for ${customer.id} — ${depAdjustForm.notes}`, customerId: customer.id })
    setDepAdjustOpen(false)
    showDepToast('Deposit adjusted against dues.')
  }

  // Resolve active sub-tab from URL param; default to 'invoices'
  const activeSlug = FINANCE_SUB_TABS.find(t => t.slug === subTabParam)?.slug ?? 'invoices'
  const heldAmount = deposit
    ? (deposit.status === 'Held' ? deposit.amount
      : deposit.status === 'Partially Refunded' ? deposit.amount - deposit.refundedAmount - deposit.adjustedAmount
      : 0)
    : 0
  const outstanding = customer.outstandingDues ?? 0
  const depStatusColors = {
    'Held':              'bg-blue-100 text-blue-700',
    'Partially Refunded':'bg-amber-100 text-amber-700',
    'Refunded':          'bg-emerald-100 text-emerald-700',
    'Adjusted':          'bg-purple-100 text-purple-700',
  }
  const depTxnLabels = { collected: 'Collected', refunded: 'Refunded', adjusted: 'Adjusted against dues' }
  const depTxnColors = { collected: 'text-blue-600', refunded: 'text-emerald-600', adjusted: 'text-purple-600' }

  // If URL has no subTab param at all, redirect to /invoices
  if (!subTabParam) {
    return <Navigate to={`/customers/${customerId}/finance/invoices`} replace />
  }

  const goTo = (slug) => navigate(`/customers/${customerId}/finance/${slug}`)

  const invTotal = invoices.length
  const invPages = Math.ceil(invTotal / PER_PAGE)
  const invRows  = invoices.slice((invPage - 1) * PER_PAGE, invPage * PER_PAGE)

  // Full list (not just the current page's invRows slice) — Invoices has no
  // status filter to respect (unlike Payments' "Display Failed" toggle
  // below), so this is simply every invoice currently shown across all pages.
  function handleExportInvoices() {
    const rows = invoices.map(inv => ({
      'Invoice No': inv.no,
      'Package': inv.packageName ?? inv.pkg ?? '—',
      'Date': inv.issueDate ?? inv.date ?? '—',
      'Amount': inv.totalAmount ?? inv.amount ?? 0,
      'Status': inv.status === 'paid' ? 'Paid' : 'Pending',
    }))
    exportCsv(`${customer.id}_invoices_${new Date().toISOString().slice(0, 10)}.csv`, rows)
  }

  const allPayments = realPayments
  const filteredPayments = showFailed ? allPayments.filter(p => p.status === 'Failed') : allPayments
  const payTotal = filteredPayments.length
  const payPages = Math.max(1, Math.ceil(payTotal / PER_PAGE))
  const payRows  = filteredPayments.slice((payPage - 1) * PER_PAGE, payPage * PER_PAGE)

  const ledgerData = computeCustomerLedger(customer.id)
  const activeLedger = ledgerData.entries
  const ledTotal = activeLedger.length
  const ledPages = Math.ceil(ledTotal / PER_PAGE)
  const ledRows  = activeLedger.slice((ledPage - 1) * PER_PAGE, ledPage * PER_PAGE)

  function Pagination({ page, total, pages, onPage, label }) {
    const from = (page - 1) * PER_PAGE + 1
    const to   = Math.min(page * PER_PAGE, total)
    return (
      <div className="px-5 py-3 border-t border-surface-border flex items-center justify-between">
        <p className="text-xs text-gray-500">Showing {from}–{to} of {total} {label}</p>
        <div className="flex items-center gap-1">
          <button
            onClick={() => onPage(page - 1)}
            disabled={page === 1}
            className="px-2.5 py-1 text-xs rounded border border-surface-border text-gray-600 hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed"
          >Prev</button>
          {Array.from({ length: pages }, (_, i) => i + 1).map(p => (
            <button
              key={p}
              onClick={() => onPage(p)}
              className={`px-2.5 py-1 text-xs rounded border ${p === page ? 'bg-brand-blue text-white border-brand-blue' : 'border-surface-border text-gray-600 hover:bg-gray-50'}`}
            >{p}</button>
          ))}
          <button
            onClick={() => onPage(page + 1)}
            disabled={page === pages}
            className="px-2.5 py-1 text-xs rounded border border-surface-border text-gray-600 hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed"
          >Next</button>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-5">
      {/* Final Settlement summary (Phase 4 — Customer Disconnection flow) */}
      {settlement && (
        <Card>
          <CardHeader
            title="Final Settlement"
            subtitle={`${settlement.id} · Generated ${formatTicketDate(settlement.generatedAt)} by ${settlement.generatedBy}`}
          />
          <div className="border border-surface-border rounded-lg divide-y divide-surface-border">
            {settlement.lines.map((line, i) => (
              <div key={i} className="flex items-center justify-between px-3 py-2.5 text-sm">
                <span className="text-gray-700">{line.label}</span>
                <span className={`font-mono font-medium ${line.amount < 0 ? 'text-emerald-600' : 'text-gray-800'}`}>
                  {line.amount < 0 ? '−' : ''}₹{Math.abs(line.amount).toLocaleString('en-IN')}
                </span>
              </div>
            ))}
          </div>
          <div className="flex items-center justify-between px-3 py-3 mt-3 rounded-lg bg-gray-50 border border-surface-border">
            <span className="text-sm font-semibold text-gray-800">{settlement.total >= 0 ? 'Amount Due' : 'Refund Due'}</span>
            <span className={`font-mono font-bold text-lg ${settlement.total >= 0 ? 'text-red-600' : 'text-emerald-600'}`}>
              ₹{Math.abs(settlement.total).toLocaleString('en-IN')}
            </span>
          </div>
        </Card>
      )}

      {/* Finance Summary Cards */}
      <div className="grid grid-cols-3 gap-3">
        <div className="bg-white rounded-xl p-4 border border-surface-border shadow-card">
          <p className="text-xs text-gray-500 font-medium">Outstanding</p>
          <p className={`text-xl font-bold mt-1 ${ledgerData.outstanding > 0 ? 'text-red-600' : 'text-emerald-600'}`}>
            ₹{ledgerData.outstanding.toLocaleString('en-IN')}
          </p>
        </div>
        <div className="bg-white rounded-xl p-4 border border-surface-border shadow-card">
          <p className="text-xs text-gray-500 font-medium">Credit Balance</p>
          <p className="text-xl font-bold mt-1 text-brand-blue">
            ₹{(customer.creditBalance ?? 0).toLocaleString('en-IN')}
          </p>
        </div>
        <div className="bg-white rounded-xl p-4 border border-surface-border shadow-card">
          <p className="text-xs text-gray-500 font-medium">Total Paid</p>
          <p className="text-xl font-bold mt-1 text-emerald-600">
            ₹{ledgerData.totalPaid.toLocaleString('en-IN')}
          </p>
        </div>
      </div>

      {/* Sub-tab bar */}
      <div className="flex border-b border-surface-border gap-6">
        {FINANCE_SUB_TABS.map(t => (
          <button
            key={t.slug}
            onClick={() => goTo(t.slug)}
            className={`pb-2.5 text-sm font-medium transition-colors whitespace-nowrap ${
              activeSlug === t.slug
                ? 'text-brand-blue border-b-2 border-brand-blue'
                : 'text-gray-500 hover:text-gray-700'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Invoices */}
      {activeSlug === 'invoices' && (
        <Card padding={false}>
          <div className="px-5 py-4 border-b border-surface-border flex items-center justify-between">
            <h3 className="text-sm font-semibold text-gray-800">Invoices</h3>
            {invoices.length > 0 && <Button variant="secondary" size="xs" icon={<Download size={12} />} onClick={handleExportInvoices}>Export</Button>}
          </div>
          {invoices.length === 0 && (
            <div className="text-center py-10">
              <Receipt size={28} className="mx-auto text-gray-200 mb-3" />
              <p className="text-sm font-medium text-gray-500">No invoices yet</p>
              <p className="text-xs text-gray-400 mt-1">Invoices will appear here once generated.</p>
            </div>
          )}
          {invoices.length > 0 && <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-gray-50/60 border-b border-surface-border">
                  {['Invoice No', 'Company', 'Package', 'Date', 'Amount', 'Status', 'Action'].map(h => (
                    <th key={h} className="px-4 py-2.5 text-left text-xs font-semibold text-gray-500 uppercase tracking-wide whitespace-nowrap">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-surface-border">
                {invRows.map(inv => (
                  <tr key={inv.no} className="hover:bg-gray-50/50">
                    <td className="px-4 py-3 font-mono text-xs text-brand-blue font-semibold">{inv.no}</td>
                    <td className="px-4 py-3 text-gray-600 text-xs whitespace-nowrap">{customer.companyName ?? customer.plan ?? '—'}</td>
                    <td className="px-4 py-3 text-gray-600 text-xs">{inv.packageName ?? inv.pkg ?? '—'}</td>
                    <td className="px-4 py-3 text-gray-500 text-xs whitespace-nowrap">{inv.issueDate ?? inv.date ?? '—'}</td>
                    <td className="px-4 py-3 font-semibold text-gray-800">₹{(inv.totalAmount ?? inv.amount ?? 0).toLocaleString('en-IN')}</td>
                    <td className="px-4 py-3">
                      <Badge variant={inv.status === 'paid' ? 'green' : inv.status === 'refunded' ? 'blue' : 'yellow'} size="sm" dot>
                        {inv.status === 'paid' ? 'Paid' : inv.status === 'refunded' ? 'Refunded' : 'Pending'}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 relative">
                      <button
                        onClick={() => setInvMenu(invMenu === inv.no ? null : inv.no)}
                        className="p-1 rounded hover:bg-gray-100 text-gray-500 hover:text-gray-700"
                      >
                        <MoreVertical size={14} />
                      </button>
                      {invMenu === inv.no && (
                        <div ref={invMenuRef} className="absolute right-4 top-10 z-20 bg-white rounded-xl border border-surface-border shadow-xl py-1 w-44">
                          <button onClick={() => handleEmailInvoice(inv)} className="flex items-center gap-2 w-full px-3 py-2 text-xs text-gray-700 hover:bg-gray-50">
                            <Mail size={13} className="text-gray-400" /> Email Invoice
                          </button>
                          <button onClick={() => handleOpenCreditModal(inv)} className="flex items-center gap-2 w-full px-3 py-2 text-xs text-gray-700 hover:bg-gray-50">
                            <Receipt size={13} className="text-gray-400" /> Add Credit Notes
                          </button>
                          <button onClick={() => handleOpenRefundModal(inv)} className="flex items-center gap-2 w-full px-3 py-2 text-xs text-gray-700 hover:bg-gray-50">
                            <RotateCcw size={13} className="text-gray-400" /> Refund
                          </button>
                          <button onClick={() => { setInvMenu(null); navigate(`/customers/${customerId}/packages`) }} className="flex items-center gap-2 w-full px-3 py-2 text-xs text-gray-700 hover:bg-gray-50">
                            <PackageSearch size={13} className="text-gray-400" /> Upgrade Package
                          </button>
                          <button onClick={() => { setInvMenu(null); showInvToast(`Downloading PDF for ${inv.no}…`) }} className="flex items-center gap-2 w-full px-3 py-2 text-xs text-gray-700 hover:bg-gray-50">
                            <FileText size={13} className="text-gray-400" /> Download PDF
                          </button>
                          <div className="border-t border-gray-100 mt-1 pt-1">
                            {(inv.amountPaid || 0) > 0 ? (
                              <div className="relative group">
                                <button disabled className="flex items-center gap-2 w-full px-3 py-2 text-xs text-gray-400 cursor-not-allowed">
                                  <XCircle size={13} className="text-gray-300" /> Cancel Invoice
                                </button>
                                <div className="absolute bottom-full left-0 mb-1 hidden group-hover:block bg-gray-800 text-white text-[10px] rounded px-2 py-1 whitespace-nowrap z-30">
                                  Invoice has payments — cannot cancel
                                </div>
                              </div>
                            ) : (
                              <button
                                onClick={() => {
                                  cancelInvoice(inv.no)
                                  logAudit({ module: 'Customers', action: 'Edit', details: `Invoice ${inv.no} cancelled for customer ${customerId}`, customerId })
                                  setInvMenu(null)
                                  showInvToast(`Invoice ${inv.no} cancelled.`)
                                }}
                                className="flex items-center gap-2 w-full px-3 py-2 text-xs text-red-600 hover:bg-red-50"
                              >
                                <XCircle size={13} className="text-red-500" /> Cancel Invoice
                              </button>
                            )}
                          </div>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>}
          {invoices.length > 0 && <Pagination page={invPage} total={invTotal} pages={invPages} onPage={setInvPage} label="invoices" />}
        </Card>
      )}

      {/* Payments */}
      {activeSlug === 'payments' && (
        <Card padding={false}>
          {/* Top row */}
          <div className="px-5 py-4 border-b border-surface-border flex items-center justify-between gap-4">
            <label className="flex items-center gap-2 text-sm text-gray-600 cursor-pointer select-none">
              <input type="checkbox" checked={showFailed} onChange={e => { setShowFailed(e.target.checked); setPayPage(1) }}
                className="w-4 h-4 accent-[#0A8DCD]" />
              Display Failed Payments
            </label>
            <div className="flex items-center gap-3">
              <span className="text-sm text-gray-600 font-medium">Total Due: <span className="text-gray-800">₹{getOutstandingTotal(customerId).toLocaleString('en-IN')}</span></span>
              <button onClick={() => navigate(`/customers/${customerId}/finance/payments/add`)} className="flex items-center gap-1.5 bg-green-600 hover:bg-green-700 text-white px-3 py-1.5 rounded-lg text-xs font-medium transition-colors">
                <span>+</span> Add Payment
              </button>
            </div>
          </div>

          {/* Empty state for converted customers with no payments */}
          {allPayments.length === 0 && (
            <div className="text-center py-10">
              <CreditCard size={28} className="mx-auto text-gray-200 mb-3" />
              <p className="text-sm font-medium text-gray-500">No payments yet</p>
              <p className="text-xs text-gray-400 mt-1">Payments will appear here after activation.</p>
            </div>
          )}

          {/* Table */}
          {allPayments.length > 0 && <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-gray-50/60 border-b border-surface-border">
                  {['Receipt No','Invoice No','Payment Date','Date','Mode','Total','Paid','Payment Status','Order No / Cheque No','Cheque B CH','Add By','Comment','Actions'].map(h => (
                    <th key={h} className="px-3 py-2.5 text-left text-xs font-semibold text-gray-500 uppercase tracking-wide whitespace-nowrap">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-surface-border">
                {payRows.map(pay => (
                  <tr key={pay.id} className="hover:bg-gray-50/50">
                    <td className="px-3 py-3 font-mono text-xs text-brand-blue font-semibold whitespace-nowrap">{pay.receiptNo}</td>
                    <td className="px-3 py-3 text-xs text-gray-600 whitespace-nowrap">{pay.invoiceNo}</td>
                    <td className="px-3 py-3 text-xs text-gray-500 whitespace-nowrap">{pay.paymentDate}</td>
                    <td className="px-3 py-3 text-xs text-gray-500 whitespace-nowrap">{pay.date}</td>
                    <td className="px-3 py-3 text-xs text-gray-600 whitespace-nowrap">{pay.mode}</td>
                    <td className="px-3 py-3 text-xs font-semibold text-gray-800 whitespace-nowrap">₹{(pay.total ?? pay.amount ?? 0).toFixed(2)}</td>
                    <td className="px-3 py-3 text-xs font-semibold text-gray-800 whitespace-nowrap">₹{(pay.paid ?? pay.amount ?? 0).toFixed(2)}</td>
                    <td className="px-3 py-3">
                      <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${
                        pay.status === 'Complete' ? 'bg-green-100 text-green-700' :
                        pay.status === 'Failed'   ? 'bg-red-100 text-red-600'    :
                        'bg-orange-100 text-orange-600'
                      }`}>{pay.status}</span>
                    </td>
                    <td className="px-3 py-3 font-mono text-xs text-gray-500 whitespace-nowrap">{pay.orderNo}</td>
                    <td className="px-3 py-3 text-xs text-gray-500">{pay.chequeBCh}</td>
                    <td className="px-3 py-3 text-xs text-gray-600 whitespace-nowrap">{pay.addBy}</td>
                    <td className="px-3 py-3 text-xs text-gray-500">{pay.comment}</td>
                    <td className="px-3 py-3">
                      <button className="w-7 h-7 flex items-center justify-center rounded-lg hover:bg-gray-100 text-gray-400 hover:text-gray-600">
                        <MoreVertical size={14} />
                      </button>
                    </td>
                  </tr>
                ))}
                {payRows.length === 0 && (
                  <tr><td colSpan={13} className="px-4 py-8 text-center text-gray-400 text-sm">No payments found.</td></tr>
                )}
              </tbody>
            </table>
          </div>}

          {/* Bottom pagination row */}
          {allPayments.length > 0 && <div className="px-5 py-3 border-t border-surface-border flex items-center justify-between gap-4">
            <div className="flex items-center gap-2">
              <label className="text-xs text-gray-500">Records per page</label>
              <select className="border border-gray-200 rounded px-2 py-1 text-xs focus:outline-none">
                <option>10</option><option>25</option><option>50</option>
              </select>
            </div>
            <div className="flex items-center gap-3 text-xs text-gray-500">
              <span>Page {payPage} of {payPages}</span>
              <span className="text-gray-400">|</span>
              <span>Total {payTotal}</span>
            </div>
            <div className="flex items-center gap-1">
              <button onClick={() => setPayPage(p => Math.max(1, p - 1))} disabled={payPage === 1}
                className="px-2.5 py-1 text-xs rounded border border-surface-border text-gray-600 hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed">Prev</button>
              {Array.from({ length: payPages }, (_, i) => i + 1).map(p => (
                <button key={p} onClick={() => setPayPage(p)}
                  className={`px-2.5 py-1 text-xs rounded border ${p === payPage ? 'bg-brand-blue text-white border-brand-blue' : 'border-surface-border text-gray-600 hover:bg-gray-50'}`}>
                  {p}
                </button>
              ))}
              <button onClick={() => setPayPage(p => Math.min(payPages, p + 1))} disabled={payPage === payPages}
                className="px-2.5 py-1 text-xs rounded border border-surface-border text-gray-600 hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed">Next</button>
            </div>
          </div>}
        </Card>
      )}

      {/* Account Ledger */}
      {activeSlug === 'ledger' && (
        <Card padding={false}>
          <div className="px-5 py-4 border-b border-surface-border">
            <h3 className="text-sm font-semibold text-gray-800">Account Ledger</h3>
          </div>
          {activeLedger.length === 0 && (
            <div className="text-center py-10">
              <BookOpen size={28} className="mx-auto text-gray-200 mb-3" />
              <p className="text-sm font-medium text-gray-500">No ledger entries yet</p>
              <p className="text-xs text-gray-400 mt-1">Ledger entries will appear here after activation.</p>
            </div>
          )}
          {activeLedger.length > 0 && <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-gray-50/60 border-b border-surface-border">
                  {['Date', 'Description', 'Type', 'Amount', 'Balance'].map(h => (
                    <th key={h} className="px-4 py-2.5 text-left text-xs font-semibold text-gray-500 uppercase tracking-wide">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-surface-border">
                {ledRows.map((entry, i) => (
                  <tr key={i} className="hover:bg-gray-50/50">
                    <td className="px-4 py-3 text-gray-500 text-xs whitespace-nowrap">{entry.date}</td>
                    <td className="px-4 py-3 text-gray-700 text-sm">{entry.description}</td>
                    <td className="px-4 py-3">
                      <span className={`inline-flex items-center gap-1 text-xs font-semibold ${entry.type === 'credit' ? 'text-emerald-600' : 'text-red-500'}`}>
                        {entry.type === 'credit' ? '▲' : '▼'} {entry.type}
                      </span>
                    </td>
                    <td className={`px-4 py-3 font-semibold text-sm ${entry.type === 'credit' ? 'text-emerald-600' : 'text-red-500'}`}>
                      {entry.type === 'credit' ? '+' : '-'}₹{entry.amount.toLocaleString('en-IN')}
                    </td>
                    <td className="px-4 py-3 font-semibold text-gray-800 text-sm">₹{entry.balance.toLocaleString('en-IN')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>}
          {activeLedger.length > 0 && <Pagination page={ledPage} total={ledTotal} pages={ledPages} onPage={setLedPage} label="entries" />}
        </Card>
      )}

      {/* Security Deposit */}
      {activeSlug === 'deposit' && (
          <div className="space-y-4">
            {/* Summary card */}
            <Card>
              <div className="flex items-start justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-blue-50 flex items-center justify-center shrink-0">
                    <Landmark size={18} className="text-brand-blue" />
                  </div>
                  <div>
                    <p className="text-xs text-gray-500 font-medium">Security Deposit</p>
                    {deposit ? (
                      <>
                        <p className="text-2xl font-bold text-gray-900 mt-0.5">₹{deposit.amount.toLocaleString('en-IN')}</p>
                        <div className="flex items-center gap-2 mt-1 flex-wrap">
                          <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${depStatusColors[deposit.status] ?? 'bg-gray-100 text-gray-600'}`}>{deposit.status}</span>
                          {heldAmount > 0 && heldAmount < deposit.amount && (
                            <span className="text-xs text-gray-500">₹{heldAmount.toLocaleString('en-IN')} currently held</span>
                          )}
                        </div>
                      </>
                    ) : (
                      <p className="text-sm text-gray-400 mt-1">No deposit on record</p>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-2 flex-wrap justify-end">
                  {!deposit && (
                    <Button size="xs" icon={<Plus size={12} />} onClick={() => { setDepRecordForm({ amount: customer.payment?.securityDeposit ?? '', collectedOn: new Date().toISOString().slice(0, 10), mode: 'Cash', referenceNo: '', collectedBy: 'Admin User', notes: '' }); setDepRecordOpen(true) }}>Record Deposit</Button>
                  )}
                  {deposit && (
                    <Button variant="secondary" size="xs" icon={<Receipt size={12} />} onClick={() => { navigate(`/deposit-receipt/${encodeURIComponent(deposit.depositId)}`); logAudit({ module: 'Customers', action: 'View', details: `Security deposit receipt ${deposit.depositId} viewed for ${customer.id}`, customerId: customer.id }) }}>View Receipt</Button>
                  )}
                  {deposit && heldAmount > 0 && (
                    <>
                      <Button variant="secondary" size="xs" icon={<ArrowDownLeft size={12} />} onClick={() => { setDepRefundForm({ amount: String(heldAmount), date: new Date().toISOString().slice(0, 10), mode: 'NEFT', referenceNo: '', notes: '' }); setDepRefundOpen(true) }}>Refund</Button>
                      <Button variant="secondary" size="xs" icon={<ArrowRightLeft size={12} />} onClick={() => { setDepAdjustForm({ amount: String(Math.min(heldAmount, outstanding)), date: new Date().toISOString().slice(0, 10), notes: '' }); setDepAdjustOpen(true) }}>Adjust Against Dues</Button>
                    </>
                  )}
                </div>
              </div>
              {deposit && (
                <div className="mt-4 pt-4 border-t border-surface-border grid grid-cols-2 gap-x-6 gap-y-2 text-sm">
                  <div className="flex items-center justify-between">
                    <span className="text-gray-500 text-xs">Receipt No.</span>
                    <span className="font-mono text-xs text-gray-700 font-semibold">{deposit.depositId}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-gray-500 text-xs">Collected On</span>
                    <span className="text-xs text-gray-700">{deposit.collectedOn}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-gray-500 text-xs">Mode</span>
                    <span className="text-xs text-gray-700">{deposit.mode}</span>
                  </div>
                  {deposit.referenceNo && (
                    <div className="flex items-center justify-between">
                      <span className="text-gray-500 text-xs">Reference No.</span>
                      <span className="font-mono text-xs text-gray-700">{deposit.referenceNo}</span>
                    </div>
                  )}
                  <div className="flex items-center justify-between">
                    <span className="text-gray-500 text-xs">Collected By</span>
                    <span className="text-xs text-gray-700">{deposit.collectedBy}</span>
                  </div>
                  {deposit.notes && (
                    <div className="col-span-2 flex items-start justify-between gap-2">
                      <span className="text-gray-500 text-xs shrink-0">Notes</span>
                      <span className="text-xs text-gray-700 text-right">{deposit.notes}</span>
                    </div>
                  )}
                </div>
              )}
            </Card>

            {/* Transaction history */}
            {deposit && deposit.transactions.length > 0 && (
              <Card padding={false}>
                <div className="px-5 py-4 border-b border-surface-border">
                  <h3 className="text-sm font-semibold text-gray-800">Deposit Transactions</h3>
                </div>
                <div className="divide-y divide-surface-border">
                  {[...deposit.transactions].reverse().map((tx, i) => (
                    <div key={i} className="px-5 py-3 flex items-start gap-3">
                      <div className={`mt-0.5 w-6 h-6 rounded-full flex items-center justify-center shrink-0 ${tx.type === 'collected' ? 'bg-blue-50' : tx.type === 'refunded' ? 'bg-emerald-50' : 'bg-purple-50'}`}>
                        {tx.type === 'collected' ? <Plus size={12} className="text-blue-600" /> : tx.type === 'refunded' ? <ArrowDownLeft size={12} className="text-emerald-600" /> : <ArrowRightLeft size={12} className="text-purple-600" />}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <span className={`text-xs font-semibold ${depTxnColors[tx.type] ?? 'text-gray-700'}`}>{depTxnLabels[tx.type] ?? tx.type}</span>
                          <span className="font-mono text-xs font-bold text-gray-800">₹{Number(tx.amount).toLocaleString('en-IN')}</span>
                        </div>
                        <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                          <span className="text-xs text-gray-400">{tx.date}</span>
                          {tx.mode && <span className="text-xs text-gray-400">· {tx.mode}</span>}
                          {tx.referenceNo && <span className="font-mono text-xs text-gray-400">· {tx.referenceNo}</span>}
                        </div>
                        {tx.notes && <p className="text-xs text-gray-500 mt-0.5">{tx.notes}</p>}
                        <p className="text-xs text-gray-400 mt-0.5">By {tx.by}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </Card>
            )}

            {/* Empty state */}
            {!deposit && (
              <div className="text-center py-10">
                <Landmark size={28} className="mx-auto text-gray-200 mb-3" />
                <p className="text-sm font-medium text-gray-500">No security deposit on record</p>
                <p className="text-xs text-gray-400 mt-1">Use "Record Deposit" to add one.</p>
              </div>
            )}
          </div>
      )}

      {/* Deposit — Record modal */}
      {depRecordOpen && (
        <Modal isOpen title="Record Security Deposit" onClose={() => setDepRecordOpen(false)}>
          <div className="space-y-4">
            <FormField label="Amount (₹)" required>
              <Input type="number" placeholder="e.g. 1000" value={depRecordForm.amount} onChange={e => setDepRecordForm(f => ({ ...f, amount: e.target.value }))} />
            </FormField>
            <div className="grid grid-cols-2 gap-4">
              <FormField label="Collected On" required>
                <Input type="date" value={depRecordForm.collectedOn} onChange={e => setDepRecordForm(f => ({ ...f, collectedOn: e.target.value }))} />
              </FormField>
              <FormField label="Mode">
                <Select value={depRecordForm.mode} onChange={e => setDepRecordForm(f => ({ ...f, mode: e.target.value }))}>
                  {DEPOSIT_MODES.map(m => <option key={m}>{m}</option>)}
                </Select>
              </FormField>
            </div>
            <FormField label="Reference No.">
              <Input placeholder="UPI/NEFT/Cheque reference" value={depRecordForm.referenceNo} onChange={e => setDepRecordForm(f => ({ ...f, referenceNo: e.target.value }))} />
            </FormField>
            <FormField label="Collected By">
              <Input value={depRecordForm.collectedBy} onChange={e => setDepRecordForm(f => ({ ...f, collectedBy: e.target.value }))} />
            </FormField>
            <FormField label="Notes">
              <Textarea rows={2} placeholder="Optional notes" value={depRecordForm.notes} onChange={e => setDepRecordForm(f => ({ ...f, notes: e.target.value }))} />
            </FormField>
            <div className="flex justify-end gap-2 pt-1">
              <Button variant="secondary" size="sm" onClick={() => setDepRecordOpen(false)}>Cancel</Button>
              <Button size="sm" onClick={handleRecordDeposit} disabled={!depRecordForm.amount || !depRecordForm.collectedOn}>Record Deposit</Button>
            </div>
          </div>
        </Modal>
      )}

      {/* Deposit — Refund modal */}
      {depRefundOpen && deposit && (
        <Modal isOpen title="Refund Security Deposit" onClose={() => setDepRefundOpen(false)}>
          <div className="space-y-4">
            <p className="text-xs text-gray-500">Held amount: <span className="font-semibold text-gray-700">₹{(deposit.status === 'Held' ? deposit.amount : deposit.amount - deposit.refundedAmount - deposit.adjustedAmount).toLocaleString('en-IN')}</span></p>
            <FormField label="Refund Amount (₹)" required>
              <Input type="number" value={depRefundForm.amount} onChange={e => setDepRefundForm(f => ({ ...f, amount: e.target.value }))} />
            </FormField>
            <div className="grid grid-cols-2 gap-4">
              <FormField label="Date">
                <Input type="date" value={depRefundForm.date} onChange={e => setDepRefundForm(f => ({ ...f, date: e.target.value }))} />
              </FormField>
              <FormField label="Mode">
                <Select value={depRefundForm.mode} onChange={e => setDepRefundForm(f => ({ ...f, mode: e.target.value }))}>
                  {DEPOSIT_MODES.map(m => <option key={m}>{m}</option>)}
                </Select>
              </FormField>
            </div>
            <FormField label="Reference No.">
              <Input placeholder="NEFT/UPI reference" value={depRefundForm.referenceNo} onChange={e => setDepRefundForm(f => ({ ...f, referenceNo: e.target.value }))} />
            </FormField>
            <FormField label="Reason" required>
              <Textarea rows={2} placeholder="Reason for refund (required)" value={depRefundForm.notes} onChange={e => setDepRefundForm(f => ({ ...f, notes: e.target.value }))} />
            </FormField>
            <div className="flex justify-end gap-2 pt-1">
              <Button variant="secondary" size="sm" onClick={() => setDepRefundOpen(false)}>Cancel</Button>
              <Button variant="danger" size="sm" onClick={handleRefundDeposit} disabled={!depRefundForm.amount || !depRefundForm.notes}>Confirm Refund</Button>
            </div>
          </div>
        </Modal>
      )}

      {/* Deposit — Adjust Against Dues modal */}
      {depAdjustOpen && deposit && (
        <Modal isOpen title="Adjust Deposit Against Dues" onClose={() => setDepAdjustOpen(false)}>
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3 p-3 bg-gray-50 rounded-lg text-sm">
              <div>
                <p className="text-xs text-gray-500">Held Deposit</p>
                <p className="font-semibold text-gray-800">₹{heldAmount.toLocaleString('en-IN')}</p>
              </div>
              <div>
                <p className="text-xs text-gray-500">Outstanding Dues</p>
                <p className={`font-semibold ${outstanding > 0 ? 'text-red-600' : 'text-gray-400'}`}>₹{outstanding.toLocaleString('en-IN')}</p>
              </div>
            </div>
            {outstanding === 0 && (
              <div className="flex items-center gap-2 p-3 bg-amber-50 border border-amber-200 rounded-lg">
                <AlertTriangle size={14} className="text-amber-500 shrink-0" />
                <p className="text-xs text-amber-700">No outstanding dues to adjust against. Use Refund to return the deposit.</p>
              </div>
            )}
            <FormField label={`Amount to Adjust (₹, max ₹${Math.min(heldAmount, outstanding).toLocaleString('en-IN')})`} required>
              <Input type="number" min="1" max={Math.min(heldAmount, outstanding)} value={depAdjustForm.amount} onChange={e => setDepAdjustForm(f => ({ ...f, amount: e.target.value }))} disabled={outstanding === 0} />
            </FormField>
            <FormField label="Date">
              <Input type="date" value={depAdjustForm.date} onChange={e => setDepAdjustForm(f => ({ ...f, date: e.target.value }))} />
            </FormField>
            <FormField label="Reason" required>
              <Textarea rows={2} placeholder="Reason for adjustment (required)" value={depAdjustForm.notes} onChange={e => setDepAdjustForm(f => ({ ...f, notes: e.target.value }))} disabled={outstanding === 0} />
            </FormField>
            <div className="flex justify-end gap-2 pt-1">
              <Button variant="secondary" size="sm" onClick={() => setDepAdjustOpen(false)}>Cancel</Button>
              <Button size="sm" onClick={handleAdjustDeposit} disabled={!depAdjustForm.amount || !depAdjustForm.notes || outstanding === 0 || Number(depAdjustForm.amount) > Math.min(heldAmount, outstanding)}>Confirm Adjustment</Button>
            </div>
          </div>
        </Modal>
      )}

      {/* Deposit toast */}
      {depToast && (
        <div className="fixed bottom-6 right-6 z-50 bg-gray-900 text-white text-sm px-4 py-2.5 rounded-xl shadow-lg flex items-center gap-2">
          <CheckCircle size={14} className="text-green-400 shrink-0" />
          {depToast}
        </div>
      )}

      {/* Credit Note Modal */}
      {creditModal && (
        <Modal isOpen title="Add Credit Note" onClose={() => setCreditModal(null)}>
          <div className="space-y-4">
            <p className="text-xs text-gray-500">Invoice: <span className="font-mono font-semibold text-gray-700">{creditModal}</span></p>
            <FormField label="Credit Amount (₹)">
              <Input
                type="number"
                placeholder="Enter amount"
                value={creditForm.amount}
                onChange={e => setCreditForm(f => ({ ...f, amount: e.target.value }))}
              />
            </FormField>
            <FormField label="Reason">
              <Textarea
                placeholder="Reason for credit note"
                value={creditForm.reason}
                onChange={e => setCreditForm(f => ({ ...f, reason: e.target.value }))}
                rows={3}
              />
            </FormField>
            <div className="flex justify-end gap-2 pt-1">
              <Button variant="secondary" size="sm" onClick={() => setCreditModal(null)}>Cancel</Button>
              <Button variant="primary" size="sm" onClick={handleSaveCreditNote} disabled={!creditForm.amount || !creditForm.reason}>Save Credit Note</Button>
            </div>
          </div>
        </Modal>
      )}

      {/* Refund Modal */}
      {refundModal && (
        <Modal isOpen title="Process Refund" onClose={() => setRefundModal(null)}>
          <div className="space-y-4">
            <p className="text-xs text-gray-500">Invoice: <span className="font-mono font-semibold text-gray-700">{refundModal}</span></p>
            <FormField label="Refund Amount (₹)">
              <Input
                type="number"
                value={refundForm.amount}
                onChange={e => setRefundForm(f => ({ ...f, amount: e.target.value }))}
              />
            </FormField>
            <FormField label="Reason">
              <Textarea
                placeholder="Reason for refund"
                value={refundForm.reason}
                onChange={e => setRefundForm(f => ({ ...f, reason: e.target.value }))}
                rows={3}
              />
            </FormField>
            <div className="flex justify-end gap-2 pt-1">
              <Button variant="secondary" size="sm" onClick={() => setRefundModal(null)}>Cancel</Button>
              <Button variant="danger" size="sm" onClick={handleSaveRefund} disabled={!refundForm.reason}>Confirm Refund</Button>
            </div>
          </div>
        </Modal>
      )}

      {/* Invoice action toast */}
      {invToast && (
        <div className="fixed bottom-6 right-6 z-50 bg-gray-900 text-white text-sm px-4 py-2.5 rounded-xl shadow-lg flex items-center gap-2">
          <CheckCircle size={14} className="text-green-400 shrink-0" />
          {invToast.msg}
        </div>
      )}
    </div>
  )
}

// ── Tab: Tickets ─────────────────────────────────────────────────────────────

function TicketsTab({ customer }) {
  const navigate = useNavigate()
  // Sourced from ticketsStore.js (the same store TicketCreate.jsx's manual
  // "Raise Ticket" flow and the Terminate flow's auto-created disconnection
  // ticket both write to) rather than a hardcoded mock list, so tickets
  // raised either way actually show up here.
  const [tickets, setTickets] = useState(() => getTickets().filter(t => t.customerId === customer.id))
  useEffect(() => subscribeTickets(() => setTickets(getTickets().filter(t => t.customerId === customer.id))), [customer.id])

  return (
    <div className="space-y-4">
      <div className="flex justify-between items-center">
        <p className="text-sm text-gray-500">{tickets.length} ticket{tickets.length !== 1 ? 's' : ''}</p>
        <Button size="sm" icon={<Plus size={13} />} onClick={() => navigate(`/support/tickets/new?customerId=${customer.id}`)}>
          Raise Ticket
        </Button>
      </div>
      <div className="space-y-3">
        {tickets.length === 0 ? (
          <p className="text-sm text-gray-400 text-center py-8">No tickets raised for this customer yet.</p>
        ) : tickets.map(t => {
          const sc = TICKET_STATUS_CFG[t.status] ?? TICKET_STATUS_CFG['New']
          return (
            <Card
              key={t.id}
              className="hover:shadow-card-hover transition-shadow cursor-pointer"
              padding={false}
              onClick={() => navigate(`/support/tickets/${t.id}`)}
            >
              <div className="px-5 py-4 flex flex-wrap items-center gap-3">
                <span className={`px-2 py-0.5 rounded text-xs font-bold ${PRIORITY_CFG[t.priority] ?? PRIORITY_CFG.P4}`}>{t.priority}</span>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-gray-800">{t.category} — {t.subcategory}</p>
                  <p className="text-xs text-gray-400 mt-0.5">{t.id} · Raised {formatTicketDate(t.createdAt)}</p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <Badge variant={sc.variant} size="sm" dot>{sc.label}</Badge>
                </div>
              </div>
            </Card>
          )
        })}
      </div>
    </div>
  )
}

// ── Tab: Inventory ───────────────────────────────────────────────────────────

function InventoryTab({ customer }) {
  const [assignments, setAssignments] = useState(
    () => getActiveUserAssignmentsForCustomer(customer.id)
  )
  useEffect(() => {
    setAssignments(getActiveUserAssignmentsForCustomer(customer.id))
    return subscribeUserAssignments(() =>
      setAssignments(getActiveUserAssignmentsForCustomer(customer.id))
    )
  }, [customer.id])

  // Flatten one row per item per assignment; include only real fields.
  const items = assignments.flatMap(asg =>
    asg.items.map(it => {
      const product = getProduct(it.productId)
      return {
        key: `${asg.id}-${it.productId}-${(it.serials?.[0] ?? it.macs?.[0] ?? it.productId)}`,
        productName: it.productName,
        productType: product?.productType ?? 'hardware',
        serials: it.serials ?? [],
        macs: it.macs ?? [],
        qty: it.qty ?? 1,
        assignedBy: asg.assignedBy ?? asg.engineerName,
        assignedAt: asg.assignedAt,
        recoveryWorkOrderId: asg.recoveryWorkOrderId ?? null,
      }
    })
  )

  if (items.length === 0) {
    return (
      <p className="text-sm text-gray-500 py-6">No hardware assigned to this customer yet</p>
    )
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-gray-500">{items.length} deployed device{items.length !== 1 ? 's' : ''}</p>
      <Card padding={false}>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-gray-50/60 border-b border-surface-border">
                {['Hardware Name', 'MAC Address', 'Serial No.', 'Assign By', 'Hardware Own By', 'Assigned Date', 'Status'].map(h => (
                  <th key={h} className="px-4 py-2.5 text-left text-xs font-semibold text-gray-500 uppercase tracking-wide whitespace-nowrap">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-surface-border">
              {items.map(item => (
                <tr key={item.key} className="hover:bg-gray-50/50">
                  <td className="px-4 py-3 text-sm font-medium text-gray-800 whitespace-nowrap">{item.productName}</td>
                  <td className="px-4 py-3 font-mono text-xs text-gray-600">{item.macs.length > 0 ? item.macs.join(', ') : '—'}</td>
                  <td className="px-4 py-3 font-mono text-xs text-gray-600">{item.serials.length > 0 ? item.serials.join(', ') : '—'}</td>
                  <td className="px-4 py-3 text-xs text-gray-600 whitespace-nowrap">{item.assignedBy}</td>
                  <td className="px-4 py-3 text-xs text-gray-600">Cityline</td>
                  <td className="px-4 py-3 text-xs text-gray-500 whitespace-nowrap">{formatTicketDate(item.assignedAt)}</td>
                  <td className="px-4 py-3">
                    {item.recoveryWorkOrderId
                      ? <Badge variant="orange" dot size="sm">Recovery Scheduled</Badge>
                      : <Badge variant="green" dot size="sm">Handed Off</Badge>
                    }
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  )
}

// ── Tab: Network Map ─────────────────────────────────────────────────────────

function NetworkMapTab({ customer }) {
  // FTTH customers get the real path from ftthStore; the rest keep the legacy view below.
  if ((customer.ftth?.circuitId && getCustomerIllPath(customer.ftth)) || (customer.ftth?.portId && getCustomerNetworkPath(customer.ftth))) return <CustomerFtthPath customer={customer} />
  const nodes = [
    { label: 'Customer CPE',    sub: customer.radius.macAddress, icon: Wifi,    color: 'text-brand-blue', bg: 'bg-brand-blue/10', active: true },
    { label: 'ONU / ONT',       sub: 'ZTE F670L · ZTEGCB3A12F4', icon: Radio,   color: 'text-emerald-600', bg: 'bg-emerald-50', active: true },
    { label: 'Splitter',        sub: '1×8 · BOX-AW-14',          icon: Network, color: 'text-amber-600',  bg: 'bg-amber-50',  active: true },
    { label: 'OLT',             sub: 'OLT-AW-01 / PON-3',        icon: Server,  color: 'text-navy',       bg: 'bg-navy/10',   active: true },
    { label: 'Jaze RADIUS',     sub: 'NAS-AW-01 · 10.14.22.45',  icon: Signal,  color: 'text-purple-600', bg: 'bg-purple-100', active: true },
  ]
  return (
    <Card>
      <CardHeader title="Network Path" subtitle="Signal flow: Customer → Core · Legacy / not mapped" />
      {/* Desktop: horizontal flow */}
      <div className="hidden md:flex items-center justify-between gap-2 overflow-x-auto py-4">
        {nodes.map((node, i) => {
          const Icon = node.icon
          return (
            <div key={node.label} className="flex items-center gap-2 shrink-0">
              <div className="flex flex-col items-center text-center">
                <div className={`w-14 h-14 rounded-2xl ${node.bg} ${node.color} flex items-center justify-center mb-2 shadow-sm`}>
                  <Icon size={22} />
                </div>
                <p className="text-xs font-semibold text-gray-800 leading-tight">{node.label}</p>
                <p className="text-xs text-gray-400 mt-0.5 leading-tight">{node.sub}</p>
                {node.active && (
                  <span className="mt-1.5 inline-flex items-center gap-1 text-xs text-emerald-600 font-medium">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 inline-block animate-pulse" /> Online
                  </span>
                )}
              </div>
              {i < nodes.length - 1 && (
                <div className="flex flex-col items-center gap-0.5 shrink-0">
                  <div className="w-10 h-px bg-gray-200 relative">
                    <ChevronRight size={12} className="absolute -right-1.5 -top-1.5 text-gray-300" />
                  </div>
                  <span className="text-xs text-gray-300 mt-0.5">Fiber</span>
                </div>
              )}
            </div>
          )
        })}
      </div>
      {/* Mobile: vertical */}
      <div className="flex md:hidden flex-col gap-0">
        {nodes.map((node, i) => {
          const Icon = node.icon
          return (
            <div key={node.label}>
              <div className="flex items-center gap-3 py-3">
                <div className={`w-10 h-10 rounded-xl ${node.bg} ${node.color} flex items-center justify-center shrink-0`}>
                  <Icon size={18} />
                </div>
                <div>
                  <p className="text-sm font-semibold text-gray-800">{node.label}</p>
                  <p className="text-xs text-gray-400">{node.sub}</p>
                </div>
                {node.active && <Badge variant="green" size="sm" dot className="ml-auto">Online</Badge>}
              </div>
              {i < nodes.length - 1 && <div className="ml-5 w-px h-4 bg-gray-200" />}
            </div>
          )
        })}
      </div>

      {/* Metrics */}
      <div className="mt-6 grid grid-cols-2 sm:grid-cols-4 gap-3">
        {[
          { label: 'Signal Rx',   value: '-18.4 dBm', color: 'text-emerald-600' },
          { label: 'Signal Tx',   value: '+2.1 dBm',  color: 'text-emerald-600' },
          { label: 'Session Time',value: '9h 14m',     color: 'text-brand-blue' },
          { label: 'IP Address',  value: customer.radius.ipAddress, color: 'text-navy' },
        ].map(m => (
          <div key={m.label} className="p-3 bg-surface rounded-lg border border-surface-border text-center">
            <p className="text-xs text-gray-400">{m.label}</p>
            <p className={`text-sm font-bold mt-0.5 ${m.color}`}>{m.value}</p>
          </div>
        ))}
      </div>
    </Card>
  )
}

// ── Tab: TR-069 ──────────────────────────────────────────────────────────────

// This app has no real TR-069/ACS backend — there's no device to actually
// send these commands to. Each action requires confirmation and, once
// confirmed, is logged to this customer's Activity Log and the global Audit
// Log — so there's at least an honest, inspectable record that a command was
// requested, rather than a silent no-op dressed up as a real success.

function rxPowerSignal(rxPower) {
  if (rxPower > -20) return { label: 'Good',     color: 'text-emerald-600', dot: 'bg-emerald-500' }
  if (rxPower >= -25) return { label: 'Warning',  color: 'text-amber-500',   dot: 'bg-amber-400'   }
  return                     { label: 'Critical', color: 'text-red-500',     dot: 'bg-red-400'     }
}

function rxLineColor(rxPower) {
  if (rxPower > -27) return '#16a34a'
  if (rxPower >= -30) return '#f59e0b'
  return '#ef4444'
}

function formatLastInform(iso) {
  if (!iso) return '—'
  const d = new Date(iso)
  if (isNaN(d)) return iso
  const months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec']
  const dd  = String(d.getDate()).padStart(2, '0')
  const mon = months[d.getMonth()]
  const hh  = String(d.getHours()).padStart(2, '0')
  const mm  = String(d.getMinutes()).padStart(2, '0')
  return `${dd} ${mon}, ${hh}:${mm}`
}

// Generates 24-point stub optical signal data flat at rxPower
function buildOpticalChartData(rxPower) {
  return Array.from({ length: 24 }, (_, i) => ({ hour: i, dBm: rxPower }))
}

// Marker position on signal bar: maps [-10, -30] → [100%, 0%]
function rxPowerBarPct(rxPower) {
  const clamped = Math.max(-30, Math.min(-10, rxPower))
  return Math.round(((clamped - (-30)) / 20) * 100)
}

const TR069_INNER_TABS = ['Overview', 'Tasks', 'Faults', 'Network & Wi-Fi', 'Connected Clients', 'Diagnostics', 'Maintenance', 'VoIP']

function TR069Tab({ customerId }) {
  const device = getTr069DeviceByCustomerId(customerId)
  const navigate = useNavigate()
  const [toast, setToast]               = useState(null)
  const [confirmAction, setConfirmAction] = useState(null)
  const [innerTab, setInnerTab]           = useState('Overview')

  if (!device) {
    return (
      <div className="flex flex-col items-center justify-center py-16 gap-4">
        <Cpu size={40} className="text-gray-300" />
        <p className="text-sm text-gray-500">No CPE device linked to this customer.</p>
        <Button size="sm" onClick={() => navigate('/network/tr069')}>Assign Device</Button>
      </div>
    )
  }

  function showToast(msg) {
    setToast(msg)
    setTimeout(() => setToast(null), 3000)
  }

  // ── Remote action definitions (shared across Header buttons + Maintenance tab)
  const actions = [
    {
      label: 'Reboot Device',
      icon: <RotateCcw size={14} />,
      iconLg: <RotateCcw size={20} />,
      style: 'bg-amber-500 hover:bg-amber-600 text-white',
      desc: 'Restart the CPE and reconnect to ACS.',
      question: "Reboot the customer's CPE device?",
    },
    {
      label: 'Re-push PPPoE Config',
      icon: <RefreshCw size={14} />,
      iconLg: <RefreshCw size={20} />,
      style: 'bg-brand-blue hover:bg-blue-700 text-white',
      desc: 'Re-provision PPPoE credentials to the device.',
      question: 'Re-push the PPPoE configuration to this device?',
    },
    {
      label: 'Factory Reset',
      icon: <AlertOctagon size={14} />,
      iconLg: <AlertOctagon size={20} />,
      style: 'bg-red-500 hover:bg-red-600 text-white',
      desc: 'Wipe all device settings and restore factory defaults.',
      question: "Factory reset the customer's device? This would normally wipe all device settings.",
    },
    {
      label: 'Fetch Live Stats',
      icon: <Zap size={14} />,
      iconLg: <Zap size={20} />,
      style: 'bg-emerald-500 hover:bg-emerald-600 text-white',
      desc: 'Pull current RX power, uptime, and connected clients.',
      question: 'Fetch live stats from this device?',
    },
  ]

  // Header-only stub actions (Refresh, Connection Request)
  const headerStubActions = [
    { label: 'Refresh',            icon: <RotateCcw size={13} />, question: 'Refresh device data from ACS?' },
    { label: 'Connection Request', icon: <Activity  size={13} />, question: 'Send a connection request to the device?' },
  ]

  function handleConfirmAction() {
    const action = confirmAction
    setConfirmAction(null)
    logAudit({ module: 'Customers', action: 'Edit', details: `${action.label} command logged for customer ${customerId} (TR-069 — no ACS integration, not sent to a real device)`, customerId })
    showToast(`${action.label} logged to Activity — no ACS integration to actually reach the device yet.`)
  }

  const signal      = rxPowerSignal(device.rxPower)
  const chartData   = buildOpticalChartData(device.rxPower)
  const lineColor   = rxLineColor(device.rxPower)
  const barPct      = rxPowerBarPct(device.rxPower)
  const isOnline    = device.status === 'Online'

  // ── Field-row helper used in WAN / LAN / identity cards
  function FieldRow({ label, children }) {
    return (
      <div className="flex items-center justify-between border-b border-surface-border pb-2.5 last:border-0 last:pb-0">
        <span className="text-xs text-gray-400">{label}</span>
        <span className="text-xs font-mono font-semibold text-gray-800">{children}</span>
      </div>
    )
  }

  // ── Simple label-value grid row used in bottom identity cards
  function GridField({ label, value }) {
    return (
      <div>
        <p className="text-xs text-gray-400 mb-0.5">{label}</p>
        <p className="text-sm font-mono font-semibold text-gray-800 truncate">{value ?? '—'}</p>
      </div>
    )
  }

  return (
    <div className="space-y-4">

      {/* ── Toast ── */}
      {toast && (
        <div className="fixed bottom-6 right-6 z-50 bg-gray-900 text-white text-sm px-4 py-3 rounded-xl shadow-xl flex items-center gap-2">
          <CheckCircle size={15} className="text-emerald-400 shrink-0" />
          {toast}
        </div>
      )}

      {/* ── 1. Header bar ── */}
      <div className="bg-white border border-surface-border rounded-xl shadow-card px-5 py-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          {/* Left: identity */}
          <div>
            <div className="flex items-center gap-2.5 mb-1">
              <span className="text-lg font-bold text-gray-900 font-mono">{device.serialNumber}</span>
              <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold border ${
                isOnline
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  : 'bg-red-50 text-red-600 border-red-200'
              }`}>
                <span className={`w-1.5 h-1.5 rounded-full ${isOnline ? 'bg-emerald-500 animate-pulse' : 'bg-red-400'}`} />
                {device.status.toUpperCase()}
              </span>
            </div>
            <p className="text-xs text-gray-500">
              {device.model} · {device.hardware} · OUI: <span className="font-mono">{device.mac}</span>
            </p>
          </div>
          {/* Right: action buttons */}
          <div className="flex flex-wrap items-center gap-2">
            {headerStubActions.map(a => (
              <button
                key={a.label}
                onClick={() => setConfirmAction(a)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-gray-200 text-xs font-medium text-gray-600 hover:bg-gray-50 transition-colors"
              >
                {a.icon}{a.label}
              </button>
            ))}
            <button
              onClick={() => setConfirmAction(actions[0])}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-gray-200 text-xs font-medium text-gray-600 hover:bg-gray-50 transition-colors"
            >
              <RotateCcw size={13} />Reboot
            </button>
            <button
              onClick={() => setConfirmAction(actions[2])}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-red-200 text-xs font-medium text-red-500 hover:bg-red-50 transition-colors"
            >
              <AlertOctagon size={13} />Factory Reset
            </button>
            <button
              onClick={() => setConfirmAction(actions[3])}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-brand-blue/30 text-xs font-medium text-brand-blue hover:bg-brand-blue/5 transition-colors"
            >
              <Zap size={13} />Fetch Live Stats
            </button>
          </div>
        </div>
      </div>

      {/* ── 2. Stat cards row ── */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          { label: 'ONT Uptime',         value: device.uptime,                  icon: <Clock size={15} className="text-brand-blue" />   },
          { label: 'Connected Clients',  value: String(device.connectedDevices), icon: <Wifi size={15} className="text-emerald-500" />   },
          { label: 'Data Traffic Today', value: '—',                             icon: <Activity size={15} className="text-purple-500" /> },
          { label: 'Last Inform',        value: formatLastInform(device.lastInform), icon: <Signal size={15} className="text-amber-500" /> },
        ].map(({ label, value, icon }) => (
          <div key={label} className="bg-white border border-surface-border rounded-xl shadow-card px-4 py-3 flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-surface flex items-center justify-center shrink-0">{icon}</div>
            <div className="min-w-0">
              <p className="text-xs text-gray-400 truncate">{label}</p>
              <p className="text-sm font-bold text-gray-800 font-mono truncate">{value}</p>
            </div>
          </div>
        ))}
      </div>

      {/* ── 3. Nested tabs ── */}
      <div className="bg-white border border-surface-border rounded-xl shadow-card overflow-hidden">
        {/* Tab bar */}
        <div className="flex border-b border-surface-border px-4 pt-3 gap-1">
          {TR069_INNER_TABS.map(t => (
            <button
              key={t}
              onClick={() => setInnerTab(t)}
              className={`px-3 py-2 text-xs font-semibold rounded-t-lg transition-colors ${
                innerTab === t
                  ? 'text-brand-blue border-b-2 border-brand-blue -mb-px bg-white'
                  : 'text-gray-500 hover:text-gray-700'
              }`}
            >
              {t}
            </button>
          ))}
        </div>

        <div className="p-5">

          {/* ════════════ OVERVIEW ════════════ */}
          {innerTab === 'Overview' && (
            <div className="space-y-4">

              {/* Top two-column row */}
              <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">

                {/* LEFT COLUMN */}
                <div className="space-y-4">

                  {/* Card A — Optical Signal Health */}
                  <div className="border border-surface-border rounded-xl overflow-hidden">
                    <div className="flex items-center justify-between px-4 py-3 border-b border-surface-border bg-gray-50/60">
                      <span className="text-[11px] font-semibold uppercase tracking-widest text-gray-500">Optical Signal Health</span>
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-600">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />Live Link
                      </span>
                    </div>
                    <div className="px-4 py-4 space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="text-xs text-gray-500">RX Optical Power</span>
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-bold font-mono text-gray-800">{device.rxPower} dBm</span>
                          <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${
                            signal.label === 'Good'     ? 'bg-emerald-50 text-emerald-700' :
                            signal.label === 'Warning'  ? 'bg-amber-50 text-amber-700' :
                                                          'bg-red-50 text-red-600'
                          }`}>{signal.label}</span>
                        </div>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-xs text-gray-500">TX Laser Power</span>
                        <span className="text-sm font-mono font-semibold text-gray-700">1.4 dBm</span>
                      </div>
                      {/* Signal level bar */}
                      <div>
                        <div className="flex justify-between text-[10px] text-gray-400 mb-1">
                          <span>Critical (-30)</span><span>Good (-10)</span>
                        </div>
                        <div className="relative h-3 rounded-full overflow-hidden" style={{ background: 'linear-gradient(to right, #ef4444 0%, #f59e0b 40%, #22c55e 100%)' }}>
                          <div
                            className="absolute top-0 bottom-0 w-2 -ml-1 rounded-full bg-white border-2 border-gray-800 shadow"
                            style={{ left: `${barPct}%` }}
                          />
                        </div>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-xs text-gray-500">Distance</span>
                        <span className="text-sm font-mono font-semibold text-gray-700">~0.0 km</span>
                      </div>
                    </div>
                  </div>

                  {/* Card B — System Health */}
                  <div className="border border-surface-border rounded-xl overflow-hidden">
                    <div className="flex items-center justify-between px-4 py-3 border-b border-surface-border bg-gray-50/60">
                      <span className="text-[11px] font-semibold uppercase tracking-widest text-gray-500">System Health</span>
                      <button
                        onClick={() => showToast('Polling device… (no ACS connected)')}
                        className="text-xs font-medium text-brand-blue border border-brand-blue/30 px-2.5 py-1 rounded-lg hover:bg-brand-blue/5 transition-colors"
                      >
                        Poll TR-069
                      </button>
                    </div>
                    <div className="px-4 py-4 space-y-4">
                      {[
                        { label: 'CPU Load',          value: '14%',   pct: 14  },
                        { label: 'Memory (RAM)',       value: '38%',   pct: 38  },
                        { label: 'Laser Temperature', value: '42°C',  pct: null },
                        { label: 'Supply Voltage',    value: '3.3V',  pct: null },
                      ].map(({ label, value, pct }) => (
                        <div key={label}>
                          <div className="flex items-center justify-between mb-1">
                            <span className="text-xs text-gray-500">{label}</span>
                            <span className="text-xs font-mono font-semibold text-gray-700">{value}</span>
                          </div>
                          {pct != null && (
                            <div className="h-1.5 rounded-full bg-gray-100 overflow-hidden">
                              <div
                                className={`h-full rounded-full ${pct > 80 ? 'bg-red-500' : pct > 50 ? 'bg-amber-400' : 'bg-emerald-500'}`}
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                {/* RIGHT COLUMN */}
                <div className="space-y-4">

                  {/* Card C — 24-Hour Optical Signal Performance */}
                  <div className="border border-surface-border rounded-xl overflow-hidden">
                    <div className="px-4 py-3 border-b border-surface-border bg-gray-50/60">
                      <p className="text-[11px] font-semibold uppercase tracking-widest text-gray-500 mb-2">24-Hour Optical Signal Performance</p>
                      <div className="flex items-center gap-4 text-[10px] text-gray-400">
                        <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-emerald-500 inline-block" />Optimal (&lt;27 dBm)</span>
                        <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-amber-400 inline-block" />Warning (27-30 dBm)</span>
                        <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-red-400 inline-block" />Critical (&gt;30 dBm)</span>
                      </div>
                    </div>
                    <div className="px-2 pt-3 pb-2">
                      <ResponsiveContainer width="100%" height={160}>
                        <LineChart data={chartData} margin={{ top: 4, right: 12, left: 0, bottom: 0 }}>
                          <XAxis dataKey="hour" tick={{ fontSize: 9, fill: '#94a3b8' }} tickLine={false} axisLine={false} interval={3} />
                          <YAxis
                            domain={[-35, -15]}
                            tick={{ fontSize: 9, fill: '#94a3b8' }}
                            tickLine={false}
                            axisLine={false}
                            tickFormatter={v => `${v}`}
                            width={30}
                          />
                          <RechartTooltip
                            contentStyle={{ fontSize: 11, borderRadius: 8, border: '1px solid #e2e8f0', background: '#fff' }}
                            formatter={v => [`${v} dBm`, 'RX Power']}
                            labelFormatter={h => `Hour ${h}:00`}
                          />
                          <ReferenceLine y={-27} stroke="#22c55e" strokeDasharray="4 3" strokeWidth={1} />
                          <ReferenceLine y={-30} stroke="#ef4444" strokeDasharray="4 3" strokeWidth={1} />
                          <Line type="monotone" dataKey="dBm" stroke={lineColor} strokeWidth={2} dot={false} />
                        </LineChart>
                      </ResponsiveContainer>
                    </div>
                    <div className="px-4 pb-3 text-[10px] text-gray-400 flex gap-4 flex-wrap">
                      <span>Signal stability: <span className="text-gray-600 font-medium">Stable</span></span>
                      <span>Max: <span className="font-mono text-gray-600">{device.rxPower} dBm</span></span>
                      <span>Min: <span className="font-mono text-gray-600">{device.rxPower} dBm</span></span>
                    </div>
                  </div>

                  {/* Card D — Wi-Fi Radios */}
                  <div className="border border-surface-border rounded-xl overflow-hidden">
                    <div className="px-4 py-3 border-b border-surface-border bg-gray-50/60">
                      <span className="text-[11px] font-semibold uppercase tracking-widest text-gray-500">Wi-Fi Radios</span>
                    </div>
                    <div className="px-4 py-4">
                      {device.wifi24 === 'Disabled' && device.wifi5 === 'Disabled' ? (
                        <p className="text-xs text-gray-400 py-2">No active Wi-Fi SSIDs reported.</p>
                      ) : (
                        <div className="space-y-3">
                          <div className="flex items-center justify-between">
                            <span className="text-xs text-gray-500">WiFi 2.4GHz</span>
                            <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${
                              device.wifi24 === 'Enabled' ? 'bg-emerald-50 text-emerald-700' : 'bg-gray-100 text-gray-400'
                            }`}>{device.wifi24}</span>
                          </div>
                          <div className="flex items-center justify-between">
                            <span className="text-xs text-gray-500">WiFi 5GHz</span>
                            <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${
                              device.wifi5 === 'Enabled' ? 'bg-emerald-50 text-emerald-700' : 'bg-gray-100 text-gray-400'
                            }`}>{device.wifi5}</span>
                          </div>
                          <div className="flex items-center justify-between border-t border-surface-border pt-3">
                            <span className="text-xs text-gray-500">SSID</span>
                            <span className="text-xs font-mono font-semibold text-gray-800">{device.ssid}</span>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              {/* Bottom 3-column row */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">

                {/* Card E — Device Identity */}
                <div className="border border-surface-border rounded-xl overflow-hidden">
                  <div className="px-4 py-3 border-b border-surface-border bg-gray-50/60">
                    <span className="text-[11px] font-semibold uppercase tracking-widest text-gray-500">Device Identity</span>
                  </div>
                  <div className="px-4 py-4 grid grid-cols-1 gap-3">
                    <GridField label="Device Model"    value={device.model} />
                    <GridField label="Hardware Version" value={device.hardware} />
                    <GridField label="Firmware"        value={device.firmware} />
                    <GridField label="Serial Number"   value={device.serialNumber} />
                    <GridField label="MAC Address"     value={device.mac} />
                  </div>
                </div>

                {/* Card F — Broadband & IP */}
                <div className="border border-surface-border rounded-xl overflow-hidden">
                  <div className="px-4 py-3 border-b border-surface-border bg-gray-50/60">
                    <span className="text-[11px] font-semibold uppercase tracking-widest text-gray-500">Broadband &amp; IP</span>
                  </div>
                  <div className="px-4 py-4 grid grid-cols-1 gap-3">
                    <GridField label="WAN IP"          value={device.ip} />
                    <GridField label="Gateway"         value={device.gateway} />
                    <GridField label="DNS Primary"     value={device.dnsPrimary} />
                    <GridField label="DNS Secondary"   value={device.dnsSecondary} />
                    <GridField label="Connection Type" value={device.connectionType} />
                  </div>
                </div>

                {/* Card G — Subscriber Link */}
                <div className="border border-surface-border rounded-xl overflow-hidden">
                  <div className="px-4 py-3 border-b border-surface-border bg-gray-50/60">
                    <span className="text-[11px] font-semibold uppercase tracking-widest text-gray-500">Subscriber Link</span>
                  </div>
                  <div className="px-4 py-4 grid grid-cols-1 gap-3">
                    <GridField label="Customer"      value={device.customerName} />
                    <GridField label="User ID"       value={device.userId} />
                    <div>
                      <p className="text-xs text-gray-400 mb-1">Status</p>
                      <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${
                        isOnline ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-600'
                      }`}>{device.status}</span>
                    </div>
                    <GridField label="Product Class" value={device.productClass} />
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ════════════ TASKS ════════════ */}
          {innerTab === 'Tasks' && (
            <div className="flex flex-col items-center justify-center py-14 gap-3 text-center">
              <ClipboardList size={36} className="text-gray-300" />
              <p className="text-sm font-semibold text-gray-700">No tasks found for this device.</p>
              <p className="text-xs text-gray-400">Tasks will sync once ACS integration is connected.</p>
            </div>
          )}

          {/* ════════════ FAULTS ════════════ */}
          {innerTab === 'Faults' && (
            <div className="flex flex-col items-center justify-center py-14 gap-3 text-center">
              <AlertTriangle size={36} className="text-gray-300" />
              <p className="text-sm font-semibold text-gray-700">No faults detected.</p>
              <p className="text-xs text-gray-400">Fault detection requires ACS integration.</p>
            </div>
          )}

          {/* ════════════ NETWORK & WI-FI ════════════ */}
          {innerTab === 'Network & Wi-Fi' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* WAN Status */}
              <div className="border border-surface-border rounded-xl overflow-hidden">
                <div className="px-4 py-3 border-b border-surface-border bg-gray-50/60">
                  <span className="text-[11px] font-semibold uppercase tracking-widest text-gray-500">WAN Status</span>
                </div>
                <div className="px-4 py-4 space-y-3">
                  <FieldRow label="WAN IP">{device.ip}</FieldRow>
                  <FieldRow label="Gateway">{device.gateway}</FieldRow>
                  <FieldRow label="DNS Primary">{device.dnsPrimary}</FieldRow>
                  <FieldRow label="DNS Secondary">{device.dnsSecondary}</FieldRow>
                  <FieldRow label="Connection Type">{device.connectionType}</FieldRow>
                  <div className="flex items-center justify-between border-b border-surface-border pb-2.5 last:border-0 last:pb-0">
                    <span className="text-xs text-gray-400">Status</span>
                    <span className={`flex items-center gap-1.5 text-xs font-semibold ${isOnline ? 'text-emerald-600' : 'text-red-500'}`}>
                      <span className={`w-1.5 h-1.5 rounded-full ${isOnline ? 'bg-emerald-500' : 'bg-red-400'}`} />
                      {device.status}
                    </span>
                  </div>
                </div>
              </div>
              {/* LAN Status */}
              <div className="border border-surface-border rounded-xl overflow-hidden">
                <div className="px-4 py-3 border-b border-surface-border bg-gray-50/60">
                  <span className="text-[11px] font-semibold uppercase tracking-widest text-gray-500">LAN Status</span>
                </div>
                <div className="px-4 py-4 space-y-3">
                  <FieldRow label="LAN IP">{device.lanIp}</FieldRow>
                  <FieldRow label="Subnet Mask">{device.subnet}</FieldRow>
                  <FieldRow label="DHCP Status">
                    <span className={device.dhcp === 'Enabled' ? 'text-emerald-600' : undefined}>{device.dhcp}</span>
                  </FieldRow>
                  <FieldRow label="Connected Devices">
                    <span className="text-brand-blue">{String(device.connectedDevices)}</span>
                  </FieldRow>
                  <FieldRow label="WiFi 2.4GHz">
                    <span className={device.wifi24 === 'Enabled' ? 'text-emerald-600' : undefined}>{device.wifi24}</span>
                  </FieldRow>
                  <FieldRow label="WiFi 5GHz">
                    <span className={device.wifi5 === 'Enabled' ? 'text-emerald-600' : undefined}>{device.wifi5}</span>
                  </FieldRow>
                </div>
              </div>
            </div>
          )}

          {/* ════════════ CONNECTED CLIENTS ════════════ */}
          {innerTab === 'Connected Clients' && (
            <div className="space-y-4">
              <div className="flex flex-col items-center justify-center py-8 gap-3 text-center">
                <Users size={36} className="text-gray-300" />
                <p className="text-sm font-semibold text-gray-700">Connected clients data is not available.</p>
                <p className="text-xs text-gray-400">Live client data will be available once ACS integration is connected.</p>
              </div>
              <div className="border border-surface-border rounded-xl overflow-hidden">
                <div className="grid grid-cols-5 bg-gray-50/80 border-b border-surface-border px-4 py-2.5 text-xs font-semibold text-gray-400 uppercase tracking-wide">
                  <span>MAC Address</span>
                  <span>IP Address</span>
                  <span>Hostname</span>
                  <span>Connection</span>
                  <span>Signal</span>
                </div>
                <div className="px-4 py-3 grid grid-cols-5 text-xs font-mono text-gray-300 items-center">
                  <span>AA:BB:CC:DD:EE:FF</span>
                  <span>192.168.0.10</span>
                  <span>android-device</span>
                  <span>2.4GHz</span>
                  <span>—</span>
                </div>
              </div>
              <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-700">
                <AlertTriangle size={13} className="shrink-0" />
                Sample data only — not live
              </div>
            </div>
          )}

          {/* ════════════ DIAGNOSTICS ════════════ */}
          {innerTab === 'Diagnostics' && (
            <div className="flex flex-col items-center justify-center py-14 gap-4 text-center">
              <Server size={36} className="text-gray-300" />
              <div>
                <p className="text-sm font-semibold text-gray-700 mb-1">Diagnostics tools will be available once ACS integration is connected.</p>
                <p className="text-xs text-gray-400">These tools require a live TR-069/ACS backend to communicate with the device.</p>
              </div>
              <div className="flex gap-3 mt-2">
                <button disabled className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-gray-200 text-sm font-medium text-gray-300 cursor-not-allowed">
                  <Activity size={14} />Run Ping Test
                </button>
                <button disabled className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-gray-200 text-sm font-medium text-gray-300 cursor-not-allowed">
                  <Zap size={14} />Run Speed Test
                </button>
              </div>
            </div>
          )}

          {/* ════════════ MAINTENANCE ════════════ */}
          {innerTab === 'Maintenance' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {actions.map(action => (
                <button
                  key={action.label}
                  onClick={() => setConfirmAction(action)}
                  className="group flex items-start gap-4 p-4 rounded-xl border border-surface-border hover:border-gray-300 hover:shadow-card-hover bg-white transition-all text-left"
                >
                  <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 text-white ${action.style.split(' ')[0]}`}>
                    {action.iconLg}
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-gray-800 mb-0.5">{action.label}</p>
                    <p className="text-xs text-gray-400">{action.desc}</p>
                  </div>
                </button>
              ))}
            </div>
          )}

          {/* ════════════ VOIP ════════════ */}
          {innerTab === 'VoIP' && (
            <div className="flex flex-col items-center justify-center py-14 gap-3 text-center">
              <Phone size={36} className="text-gray-300" />
              <p className="text-sm font-semibold text-gray-700">VoIP configuration is not available.</p>
              <p className="text-xs text-gray-400">VoIP settings require ACS integration.</p>
            </div>
          )}

        </div>
      </div>

      {/* ── Confirm modal — keep all existing logic unchanged ── */}
      <Modal
        isOpen={!!confirmAction}
        onClose={() => setConfirmAction(null)}
        title={confirmAction?.label}
        size="sm"
        footer={<>
          <Button variant="secondary" size="sm" onClick={() => setConfirmAction(null)}>Cancel</Button>
          <Button size="sm" onClick={handleConfirmAction}>Confirm</Button>
        </>}
      >
        <div className="space-y-3">
          <p className="text-sm text-gray-600">{confirmAction?.question}</p>
          <div className="flex items-start gap-2 px-3 py-2.5 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-700">
            <AlertTriangle size={14} className="shrink-0 mt-0.5" />
            This app has no ACS/TR-069 backend connected yet. Confirming logs this command to the
            customer's Activity Log and the Audit Log for record-keeping — it is not actually sent to a device.
          </div>
        </div>
      </Modal>
    </div>
  )
}

// ── Tab: Circuit Details (Intercom) ───────────────────────────────────────────

function CircuitDetailsTab({ customer }) {
  const circuit = customer.circuit ?? {}
  const isActive = circuit.serviceStatus === 'Active'

  return (
    <Card>
      <CardHeader title="Circuit Details" subtitle="Intercom circuit and landline provisioning info" />
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-y-4 gap-x-6">
        {[
          ['Circuit ID',      circuit.circuitId],
          ['Landline Number',  circuit.landlineNumber],
          ['Activation Date',  circuit.activationDate],
          ['Service Status',   null],
        ].map(([label, val]) => (
          <div key={label}>
            <p className="text-xs text-gray-400 font-medium tracking-wide">{label}</p>
            {label === 'Service Status' ? (
              <span className={`flex items-center gap-1.5 mt-0.5 text-sm font-semibold ${isActive ? 'text-emerald-600' : 'text-amber-500'}`}>
                <span className={`w-2 h-2 rounded-full inline-block ${isActive ? 'bg-emerald-500' : 'bg-amber-400'}`} />
                {circuit.serviceStatus || '—'}
              </span>
            ) : (
              <p className="text-sm text-gray-800 font-mono mt-0.5">{val || '—'}</p>
            )}
          </div>
        ))}
      </div>
    </Card>
  )
}

// ── Tab: Recordings ──────────────────────────────────────────────────────────

const RECORDINGS = [
  { date: '10 Jun 2026', type: 'Inbound',  duration: '3m 42s', agent: 'Salim Khan',     status: 'Completed' },
  { date: '05 Jun 2026', type: 'Outbound', duration: '1m 15s', agent: 'Pradeep Kumar',  status: 'Completed' },
  { date: '01 Jun 2026', type: 'Inbound',  duration: '5m 20s', agent: 'Salim Khan',     status: 'Completed' },
  { date: '25 May 2026', type: 'Outbound', duration: '0m 45s', agent: 'Neha Gupta',     status: 'Missed'    },
  { date: '18 May 2026', type: 'Inbound',  duration: '2m 10s', agent: 'Pradeep Kumar',  status: 'Completed' },
]

const CALL_TYPE_STYLE = {
  Inbound:  'bg-brand-blue/10 text-brand-blue',
  Outbound: 'bg-purple-100 text-purple-700',
  Missed:   'bg-red-100 text-red-600',
}

function RecordingsTab() {
  const [filter, setFilter] = useState('All Calls')

  const filtered = filter === 'All Calls'
    ? RECORDINGS
    : RECORDINGS.filter(r => r.type === filter || (filter === 'Inbound' && r.type === 'Inbound') || (filter === 'Outbound' && r.type === 'Outbound'))

  return (
    <div className="space-y-4">
      {/* Header row */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-gray-800">Call Recordings</h3>
          <p className="text-xs text-gray-400 mt-0.5">IVR call recordings via Tata Smartflo</p>
        </div>
        <select
          value={filter}
          onChange={e => setFilter(e.target.value)}
          className="text-sm border border-surface-border rounded-lg px-3 py-1.5 bg-white text-gray-700 focus:outline-none focus:ring-2 focus:ring-brand-blue/30"
        >
          <option>All Calls</option>
          <option>Inbound</option>
          <option>Outbound</option>
        </select>
      </div>

      {/* Table */}
      <div className="bg-white rounded-xl border border-surface-border overflow-hidden shadow-card">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-gray-50 border-b border-surface-border text-[11px] font-semibold text-gray-500 uppercase tracking-wider">
                {['Call Date', 'Call Type', 'Duration', 'Agent', 'Status', 'Actions'].map((h, i) => (
                  <th key={h} className={`px-4 py-3 text-left whitespace-nowrap ${i === 0 ? 'pl-5' : ''}`}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-surface-border">
              {filtered.map((rec, i) => {
                const canPlay = rec.status !== 'Missed'
                return (
                  <tr key={i} className="hover:bg-gray-50/60 transition-colors">
                    <td className="pl-5 pr-4 py-3 text-xs text-gray-600 whitespace-nowrap">{rec.date}</td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold ${CALL_TYPE_STYLE[rec.type]}`}>
                        {rec.type}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-xs text-gray-700 whitespace-nowrap font-mono">{rec.duration}</td>
                    <td className="px-4 py-3 text-xs text-gray-700 whitespace-nowrap">{rec.agent}</td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <Badge
                        variant={rec.status === 'Completed' ? 'green' : 'red'}
                        size="sm"
                        dot
                      >
                        {rec.status}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <div className="flex items-center gap-2">
                        <button
                          disabled={!canPlay}
                          title={canPlay ? 'Play recording' : 'No recording available'}
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium border transition-colors
                            ${canPlay
                              ? 'border-brand-blue/40 text-brand-blue hover:bg-blue-50'
                              : 'border-gray-200 text-gray-300 cursor-not-allowed'
                            }`}
                        >
                          <svg width="10" height="10" viewBox="0 0 10 10" fill="currentColor"><polygon points="2,1 9,5 2,9"/></svg>
                          Play
                        </button>
                        <button
                          disabled={!canPlay}
                          title={canPlay ? 'Download recording' : 'No recording available'}
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium border transition-colors
                            ${canPlay
                              ? 'border-gray-300 text-gray-600 hover:bg-gray-50'
                              : 'border-gray-200 text-gray-300 cursor-not-allowed'
                            }`}
                        >
                          <Download size={11} />
                          Download
                        </button>
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Footer note */}
      <p className="text-xs text-gray-400 text-center">
        Recordings are stored for 90 days.&nbsp;&nbsp;Powered by Tata Smartflo IVR.
      </p>
    </div>
  )
}

// ── Send SMS modal ───────────────────────────────────────────────────────────
// This app has no real SMS gateway — there's nowhere to actually deliver this
// to. Same honesty pattern as TR-069's Remote Actions: rather than a silent
// fake-success toast, Send logs a real, inspectable entry to this customer's
// Activity Log and the Audit Log, then shows a toast that says so plainly.

const MSG_CHANNELS = [
  { key: 'SMS',      icon: Smartphone,    color: 'text-green-600'   },
  { key: 'WhatsApp', icon: MessageSquare, color: 'text-emerald-600' },
  { key: 'Email',    icon: Mail,          color: 'text-blue-600'    },
]

function SendMessageModal({ isOpen, customer, onClose, onSend }) {
  const [channel, setChannel] = useState('SMS')
  const [templateId, setTemplateId] = useState('')
  const [message, setMessage] = useState('')

  useEffect(() => {
    if (isOpen) { setChannel('SMS'); setTemplateId(''); setMessage('') }
  }, [isOpen])

  const templates = getTemplatesForChannel(channel)

  useEffect(() => {
    setTemplateId('')
    setMessage('')
  }, [channel])

  const selectedTmpl = templates.find(t => t.id === templateId) ?? null
  const msgType = selectedTmpl?.messageType ?? 'Transactional'

  useEffect(() => {
    if (!selectedTmpl) return
    const vars = {
      customer_name: customer?.name ?? '',
      customer_id:   customer?.id ?? '',
      plan:          customer?.plan ?? '',
      amount:        '',
      company_name:  'Cityline Networks',
    }
    setMessage(renderTemplate(selectedTmpl.body, vars))
  }, [selectedTmpl, customer])

  const dndCheck = canSend(customer, msgType)
  const noEmail  = channel === 'Email' && !customer?.email
  const canSubmit = message.trim() && dndCheck.allowed && !noEmail

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Send Message"
      size="md"
      footer={
        <>
          <Button variant="secondary" size="sm" onClick={onClose}>Cancel</Button>
          <Button size="sm" onClick={() => onSend(channel, message, msgType)} disabled={!canSubmit}>
            Send {channel}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {/* Channel tabs */}
        <div className="flex gap-1 p-1 bg-gray-100 rounded-lg">
          {MSG_CHANNELS.map(ch => (
            <button
              key={ch.key}
              onClick={() => setChannel(ch.key)}
              className={`flex-1 flex items-center justify-center gap-1.5 py-1.5 rounded-md text-xs font-medium transition-colors
                ${channel === ch.key ? 'bg-white shadow text-gray-900' : 'text-gray-500 hover:text-gray-700'}`}
            >
              <ch.icon size={12} className={channel === ch.key ? ch.color : ''} />
              {ch.key}
            </button>
          ))}
        </div>

        {/* Recipient */}
        <FormField label="Recipient">
          <Input
            value={channel === 'Email' ? (customer?.email ?? '—') : (customer?.phone ?? '—')}
            disabled
          />
        </FormField>

        {noEmail && (
          <div className="flex items-start gap-2 px-3 py-2.5 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-700">
            <AlertTriangle size={14} className="shrink-0 mt-0.5" />
            This customer has no email address — Email cannot be sent.
          </div>
        )}

        {/* Template picker */}
        {templates.length > 0 && (
          <FormField label="Template (optional)">
            <Select value={templateId} onChange={e => setTemplateId(e.target.value)}>
              <option value="">— Select a template —</option>
              {templates.map(t => (
                <option key={t.id} value={t.id}>{t.name} ({t.messageType})</option>
              ))}
            </Select>
          </FormField>
        )}

        {/* DND notice */}
        {!dndCheck.allowed && (
          <div className="flex items-start gap-2 px-3 py-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
            <BellOff size={14} className="shrink-0 mt-0.5" />
            {dndCheck.reason}
          </div>
        )}
        {customer?.dnd?.enabled && dndCheck.allowed && (
          <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-gray-50 border border-gray-200 text-xs text-gray-500">
            <CheckCircle size={12} className="shrink-0 text-emerald-500" />
            {dndCheck.reason}
          </div>
        )}

        {/* Message body */}
        <FormField label="Message" required>
          <Textarea
            value={message}
            onChange={e => setMessage(e.target.value)}
            rows={4}
            placeholder="Type a message…"
            disabled={!dndCheck.allowed || noEmail}
          />
        </FormField>

        <div className="flex items-start gap-2 px-3 py-2.5 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-700">
          <AlertTriangle size={14} className="shrink-0 mt-0.5" />
          No gateway connected — sending logs the message to Activity Log only.
        </div>
      </div>
    </Modal>
  )
}

// ── Suspend / Terminate modal ────────────────────────────────────────────────

function StatusActionModal({ mode, onClose, onConfirm }) {
  const isTerminate = mode === 'terminate'
  const isInactive = mode === 'inactive'
  const reasons = isTerminate ? TERMINATE_REASONS : isInactive ? INACTIVE_REASONS : SUSPEND_REASONS
  const [reason, setReason] = useState(reasons[0])
  const [customReason, setCustomReason] = useState('')
  const [requestedDate, setRequestedDate] = useState('')

  function handleConfirm() {
    const finalReason = reason === 'Other' ? (customReason.trim() || 'Other') : reason
    onConfirm({ reason: finalReason, requestedDate })
  }

  return (
    <Modal
      isOpen={!!mode}
      onClose={onClose}
      title={isTerminate ? 'Terminate Connection' : isInactive ? 'Mark as Inactive' : 'Suspend Customer'}
      size="sm"
      footer={
        <>
          <Button variant="secondary" size="sm" onClick={onClose}>Cancel</Button>
          <Button variant={isTerminate ? 'danger' : isInactive ? 'navy' : 'orange'} size="sm" onClick={handleConfirm}>
            {isTerminate ? 'Raise Disconnection Request' : isInactive ? 'Mark Inactive' : 'Suspend Customer'}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <p className="text-sm text-gray-600">
          {isTerminate
            ? 'This raises a disconnection request. The customer moves to "Pending Disconnection" — the connection is only marked "Disconnected" once hardware recovery and settlement are complete.'
            : isInactive
              ? 'This marks the customer as Inactive. Their record stays on file but drops out of active service counts.'
              : 'This suspends the customer\'s active services immediately.'}
        </p>
        <div>
          <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1.5">Reason</label>
          <select
            value={reason}
            onChange={e => setReason(e.target.value)}
            className="w-full text-sm border border-surface-border rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-brand-blue/30 bg-white"
          >
            {reasons.map(r => <option key={r} value={r}>{r}</option>)}
          </select>
        </div>
        {reason === 'Other' && (
          <div>
            <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1.5">Specify reason</label>
            <input
              value={customReason}
              onChange={e => setCustomReason(e.target.value)}
              className="w-full text-sm border border-surface-border rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-brand-blue/30"
              placeholder="Enter reason"
            />
          </div>
        )}
        {isTerminate && (
          <div>
            <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1.5">Requested Disconnection Date</label>
            <input
              type="date"
              value={requestedDate}
              onChange={e => setRequestedDate(e.target.value)}
              className="w-full text-sm border border-surface-border rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-brand-blue/30"
            />
          </div>
        )}
      </div>
    </Modal>
  )
}

// ── Schedule Hardware Recovery modal ─────────────────────────────────────────
// Phase 3 of the Customer Disconnection flow — mirrors
// IntercomCustomerDetail.jsx's ScheduleHardwareRecoveryModal (same fields:
// technician/date/time-slot/hardware-to-recover/access-instructions), but
// for core RES-/ENT- customers via customerRecoveryStore.js, a separate
// store from the Intercom one. Unlike that modal, "hardware to recover" is
// not a free-text field the agent edits — it's a read-only list sourced
// from userAssignmentStore.js's actual handoff records for this customer.

const RECOVERY_TIME_SLOTS = ['Morning 9-12', 'Afternoon 12-3', 'Evening 3-6']

function ScheduleHardwareRecoveryModal({ isOpen, customer, hardwareItems, onClose, onSubmit }) {
  const [form, setForm] = useState({ technician: '', recoveryDate: '', timeSlot: '', accessInstructions: '' })
  const [errors, setErrors] = useState({})

  useEffect(() => {
    if (isOpen) { setForm({ technician: '', recoveryDate: '', timeSlot: '', accessInstructions: '' }); setErrors({}) }
  }, [isOpen])

  function set(f, v) { setForm(p => ({ ...p, [f]: v })); setErrors(p => ({ ...p, [f]: '' })) }

  function handleSubmit() {
    const e = {}
    if (!form.technician) e.technician = 'Select a technician'
    if (!form.recoveryDate) e.recoveryDate = 'Recovery visit date is required'
    if (!form.timeSlot) e.timeSlot = 'Select a time slot'
    if (Object.keys(e).length) { setErrors(e); return }
    onSubmit(form)
  }

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Schedule Hardware Recovery" size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button onClick={handleSubmit}>Schedule Visit</Button>
        </>
      }
    >
      <div className="grid grid-cols-2 gap-x-4 gap-y-4">
        <FormField label="Customer Name">
          <Input value={customer.name} disabled />
        </FormField>
        <FormField label="Customer ID">
          <Input value={customer.id} disabled className="font-mono" />
        </FormField>
        <FormField label="Reason for Recovery">
          <Input value={RECOVERY_REASONS[0]} disabled />
        </FormField>
        <FormField label="Assigned Technician" required error={errors.technician}>
          <Select value={form.technician} onChange={e => set('technician', e.target.value)}>
            <option value="">Select technician…</option>
            {TECHNICIANS.map(t => <option key={t} value={t}>{t}</option>)}
          </Select>
        </FormField>
        <div className="col-span-2">
          <p className="text-sm font-medium text-gray-700 mb-1.5">Hardware to Recover</p>
          {hardwareItems.length === 0 ? (
            <p className="text-sm text-gray-400 border border-dashed border-surface-border rounded-lg px-3 py-3">
              No hardware currently on record as handed off to this customer.
            </p>
          ) : (
            <ul className="border border-surface-border rounded-lg divide-y divide-surface-border">
              {hardwareItems.map((h, i) => (
                <li key={i} className="px-3 py-2 text-sm text-gray-700 flex items-center justify-between gap-3">
                  <span>{h.productName}</span>
                  <span className="font-mono text-xs text-gray-500 text-right">{h.identifier}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
        <FormField label="Recovery Visit Date" required error={errors.recoveryDate}>
          <Input type="date" value={form.recoveryDate} onChange={e => set('recoveryDate', e.target.value)} />
        </FormField>
        <FormField label="Time Slot" required error={errors.timeSlot}>
          <Select value={form.timeSlot} onChange={e => set('timeSlot', e.target.value)}>
            <option value="">Select slot…</option>
            {RECOVERY_TIME_SLOTS.map(t => <option key={t}>{t}</option>)}
          </Select>
        </FormField>
        <div className="col-span-2">
          <FormField label="Access Instructions">
            <Textarea value={form.accessInstructions} onChange={e => set('accessInstructions', e.target.value)} rows={2} placeholder="Gate code, floor access, etc…" />
          </FormField>
        </div>
        <FormField label="Contact Number">
          <Input value={customer.phone} disabled />
        </FormField>
      </div>
    </Modal>
  )
}

// ── Generate Final Settlement modal ──────────────────────────────────────────
// Phase 4 of the Customer Disconnection flow — only reachable once the
// hardware recovery work order (Phase 3) has resolved.

function GenerateSettlementModal({ isOpen, customer, recovery, onClose, onSubmit }) {
  const [hardwarePenalty, setHardwarePenalty] = useState(0)

  useEffect(() => {
    if (isOpen) setHardwarePenalty(computeHardwarePenaltyDefault(recovery))
  }, [isOpen, recovery])

  if (!isOpen) return null

  const outstanding = customer.outstandingDues ?? 0
  const proRata = computeProRataCharge(customer)
  const securityDeposit = getDepositHeldAmount(customer.id) || (customer.payment?.securityDeposit ?? 0)
  const total = Math.round((outstanding + proRata + hardwarePenalty - securityDeposit) * 100) / 100
  const recoveryCfg = recovery ? (RECOVERY_STATUS_CFG[recovery.status] ?? RECOVERY_STATUS_CFG.pending) : null

  function handleGenerate() {
    onSubmit({
      lines: [
        { label: 'Outstanding Balance', amount: outstanding },
        { label: 'Pro-rata Charge (this billing cycle)', amount: proRata },
        { label: `Hardware Penalty${recoveryCfg ? ` (${recoveryCfg.label})` : ''}`, amount: hardwarePenalty },
        { label: 'Security Deposit (credit)', amount: -securityDeposit },
      ],
      total,
    })
  }

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Generate Final Settlement" size="md"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button onClick={handleGenerate}>Generate Settlement</Button>
        </>
      }
    >
      <div className="space-y-4">
        <p className="text-sm text-gray-600">
          Final settlement for <span className="font-semibold">{customer.name}</span> ({customer.id}).
        </p>
        <div className="border border-surface-border rounded-lg divide-y divide-surface-border">
          <div className="flex items-center justify-between px-3 py-2.5 text-sm">
            <span className="text-gray-700">Outstanding Balance</span>
            <span className="font-mono font-medium text-gray-800">₹{outstanding.toLocaleString('en-IN')}</span>
          </div>
          <div className="flex items-center justify-between px-3 py-2.5 text-sm">
            <span className="text-gray-700">Pro-rata Charge (this billing cycle)</span>
            <span className="font-mono font-medium text-gray-800">₹{proRata.toLocaleString('en-IN')}</span>
          </div>
          <div className="flex items-center justify-between px-3 py-2.5 text-sm gap-3">
            <span className="text-gray-700">
              Hardware Penalty
              {recoveryCfg && <span className="block text-xs text-gray-400">{recoveryCfg.label} — editable estimate</span>}
            </span>
            <input
              type="number"
              value={hardwarePenalty}
              onChange={e => setHardwarePenalty(Number(e.target.value) || 0)}
              className="w-28 text-right font-mono text-sm border border-surface-border rounded-lg px-2 py-1 focus:outline-none focus:ring-2 focus:ring-brand-blue/30"
            />
          </div>
          <div className="flex items-center justify-between px-3 py-2.5 text-sm">
            <span className="text-gray-700">Security Deposit (credit)</span>
            <span className="font-mono font-medium text-emerald-600">−₹{securityDeposit.toLocaleString('en-IN')}</span>
          </div>
        </div>
        <div className="flex items-center justify-between px-3 py-3 rounded-lg bg-gray-50 border border-surface-border">
          <span className="text-sm font-semibold text-gray-800">{total >= 0 ? 'Amount Due' : 'Refund Due'}</span>
          <span className={`font-mono font-bold text-lg ${total >= 0 ? 'text-red-600' : 'text-emerald-600'}`}>
            ₹{Math.abs(total).toLocaleString('en-IN')}
          </span>
        </div>
      </div>
    </Modal>
  )
}

// ── Mark as Disconnected modal ───────────────────────────────────────────────
// Final step — only reachable once both hardware recovery (Phase 3) and the
// final settlement (Phase 4, above) exist. No further gate beyond this one.

function MarkDisconnectedModal({ isOpen, customer, settlement, onClose, onConfirm }) {
  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Mark as Disconnected" size="sm"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button variant="danger" onClick={onConfirm}>Confirm Disconnection</Button>
        </>
      }
    >
      <div className="space-y-3">
        <p className="text-sm text-gray-600">
          This permanently closes <span className="font-semibold">{customer.name}</span>'s ({customer.id}) account.
          Hardware recovery and final settlement are both complete — this is the last step of the disconnection flow.
        </p>
        {settlement && (
          <div className="flex items-center justify-between px-3 py-2.5 rounded-lg bg-gray-50 border border-surface-border text-sm">
            <span className="text-gray-700">Final Settlement ({settlement.id})</span>
            <span className={`font-mono font-semibold ${settlement.total >= 0 ? 'text-red-600' : 'text-emerald-600'}`}>
              ₹{Math.abs(settlement.total).toLocaleString('en-IN')} {settlement.total >= 0 ? 'due' : 'refund'}
            </span>
          </div>
        )}
      </div>
    </Modal>
  )
}

// ── Tab: Activity Logs ───────────────────────────────────────────────────────

const DATE_PRESETS = [
  { label: 'Today',    value: 'today' },
  { label: 'Last 7 days',  value: '7d' },
  { label: 'Last 30 days', value: '30d' },
  { label: 'All time',     value: 'all' },
  { label: 'Custom',       value: 'custom' },
]

function ActivityTab({ customerId }) {
  const [allLogs, setAllLogs] = useState(() => getAuditLogsByCustomer(customerId))
  useEffect(() => {
    setAllLogs(getAuditLogsByCustomer(customerId))
    return subscribeAuditLogs(() => setAllLogs(getAuditLogsByCustomer(customerId)))
  }, [customerId])

  const [search,    setSearch]    = useState('')
  const [preset,    setPreset]    = useState('all')
  const [dateFrom,  setDateFrom]  = useState('')
  const [dateTo,    setDateTo]    = useState('')

  const today = new Date().toISOString().slice(0, 10)

  const filtered = useMemo(() => {
    const q = search.toLowerCase().trim()
    const now = new Date()

    let from = ''
    let to   = ''
    if (preset === 'today') {
      from = today; to = today
    } else if (preset === '7d') {
      const d = new Date(now); d.setDate(d.getDate() - 6)
      from = d.toISOString().slice(0, 10); to = today
    } else if (preset === '30d') {
      const d = new Date(now); d.setDate(d.getDate() - 29)
      from = d.toISOString().slice(0, 10); to = today
    } else if (preset === 'custom') {
      from = dateFrom; to = dateTo
    }

    return allLogs.filter(e => {
      if (q && !e.action?.toLowerCase().includes(q) && !e.details?.toLowerCase().includes(q) && !e.user?.toLowerCase().includes(q)) return false
      const day = e.timestamp?.slice(0, 10) ?? ''
      if (from && day < from) return false
      if (to   && day > to)   return false
      return true
    })
  }, [allLogs, search, preset, dateFrom, dateTo, today])

  const hasFilters = search || preset !== 'all' || (preset === 'custom' && (dateFrom || dateTo))

  function clearFilters() {
    setSearch(''); setPreset('all'); setDateFrom(''); setDateTo('')
  }

  return (
    <Card padding={false}>
      {/* Header + search + filter row */}
      <div className="px-5 py-4 border-b border-surface-border space-y-3">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <h3 className="text-sm font-semibold text-gray-800">Activity Log</h3>
          <span className="text-xs text-gray-400">Showing {filtered.length} of {allLogs.length} entries</span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {/* Search */}
          <div className="relative">
            <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400" />
            <input
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Search action, details, user…"
              className="pl-8 pr-7 py-1.5 text-xs w-56 bg-white border border-surface-border rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-blue/30"
            />
            {search && (
              <button onClick={() => setSearch('')} className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600">
                <X size={12} />
              </button>
            )}
          </div>
          {/* Date presets */}
          <div className="flex items-center gap-1 flex-wrap">
            {DATE_PRESETS.map(p => (
              <button
                key={p.value}
                onClick={() => setPreset(p.value)}
                className={`px-2.5 py-1 text-xs rounded-md font-medium border transition-colors ${preset === p.value ? 'bg-brand-blue text-white border-brand-blue' : 'bg-white text-gray-600 border-surface-border hover:bg-gray-50'}`}
              >
                {p.label}
              </button>
            ))}
          </div>
          {/* Custom date inputs */}
          {preset === 'custom' && (
            <div className="flex items-center gap-1.5">
              <input type="date" value={dateFrom} onChange={e => setDateFrom(e.target.value)}
                className="px-2 py-1 text-xs border border-surface-border rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-blue/30" />
              <span className="text-xs text-gray-400">to</span>
              <input type="date" value={dateTo} onChange={e => setDateTo(e.target.value)}
                className="px-2 py-1 text-xs border border-surface-border rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-blue/30" />
            </div>
          )}
          {/* Clear */}
          {hasFilters && (
            <button onClick={clearFilters} className="flex items-center gap-1 text-xs text-gray-400 hover:text-red-500">
              <X size={11} /> Clear filters
            </button>
          )}
        </div>
      </div>

      {/* Entries */}
      {filtered.length === 0 ? (
        <div className="text-center py-12">
          <Activity size={28} className="mx-auto text-gray-200 mb-3" />
          <p className="text-sm font-medium text-gray-500">No activity found</p>
          <p className="text-xs text-gray-400 mt-1">
            {allLogs.length === 0 ? 'Activity will be recorded here as actions are taken.' : 'Try adjusting your search or date filter.'}
          </p>
        </div>
      ) : (
        <div className="divide-y divide-surface-border">
          {filtered.map(entry => (
            <div key={entry.id} className="px-5 py-3.5 flex items-start gap-4 hover:bg-gray-50/50">
              <div className="shrink-0 w-5 h-5 rounded-full bg-brand-blue/10 flex items-center justify-center mt-0.5">
                <Activity size={10} className="text-brand-blue" />
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                  <span className="text-sm font-medium text-gray-800">{entry.action}</span>
                  {entry.details && <span className="text-xs text-gray-500">— {entry.details}</span>}
                </div>
                <div className="flex items-center gap-2 mt-0.5">
                  <span className="text-xs text-gray-400">{formatAuditTimestamp(entry.timestamp)}</span>
                  <span className="text-gray-300">·</span>
                  <span className="text-xs font-medium text-gray-500">{entry.user}</span>
                  <span className="text-gray-300">·</span>
                  <span className="text-xs text-gray-400">{entry.module}</span>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </Card>
  )
}

// ── ActivationPaymentModal ───────────────────────────────────────────────────

function ActivationPaymentModal({ isOpen, onClose, customer, data, error, onPaymentConfirmed }) {
  const [paymentType, setPaymentType] = useState('received')
  const [form, setForm] = useState({ amount: '', mode: 'Cash', reference: '', sendVia: 'WhatsApp' })
  const [copied, setCopied] = useState(null)
  const [advancePaymentNotRequired, setAdvancePaymentNotRequired] = useState(false)
  const [manualUsername, setManualUsername] = useState('')
  const [manualAppPassword, setManualAppPassword] = useState('')

  useEffect(() => {
    if (isOpen) {
      setPaymentType('received')
      setForm({ amount: '', mode: 'Cash', reference: '', sendVia: 'WhatsApp' })
      setCopied(null)
      setAdvancePaymentNotRequired(false)
      setManualUsername(data?.username ?? '')
      setManualAppPassword(data?.appPassword ?? '')
    }
  }, [isOpen, data])

  const amountMissing = !advancePaymentNotRequired && !form.amount.trim()

  const customerTypeId = customer?.customerType === 'Corporate' ? 'corporate' : 'resident'
  const customerType = getCustomerType(customerTypeId)
  const pppoeMode = customerType?.pppoeIdConfig?.mode ?? 'auto'
  const appPasswordMode = customerType?.appPasswordConfig?.mode ?? 'auto'

  function handleCopy(text, key) {
    navigator.clipboard?.writeText(text).catch(() => {})
    setCopied(key)
    setTimeout(() => setCopied(null), 2000)
  }

  const credentialItems = [
    { key: 'customerId',    label: 'Customer ID',    value: data?.customerId,   editable: false },
    { key: 'plan',          label: 'Plan',           value: data?.plan,         editable: false },
    { key: 'username',      label: 'PPPoE Username', value: pppoeMode === 'manual' ? manualUsername : data?.username, editable: pppoeMode === 'manual', onChange: setManualUsername },
    { key: 'pppoePassword', label: 'PPPoE Password', value: data?.pppoePassword, editable: false },
    { key: 'appPassword',   label: 'App Password',   value: appPasswordMode === 'manual' ? manualAppPassword : data?.appPassword, editable: appPasswordMode === 'manual', onChange: setManualAppPassword },
  ]

  const finalCredentials = {
    username: pppoeMode === 'manual' ? manualUsername : data?.username,
    appPassword: appPasswordMode === 'manual' ? manualAppPassword : data?.appPassword,
    amount: form.amount,
    mode: form.mode,
    reference: form.reference,
    advancePaymentNotRequired,
  }

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Activate Customer Account" size="lg">
      <div className="space-y-5">
        {error && (
          <div className="bg-red-50 border border-red-200 rounded-xl px-4 py-3 flex items-center gap-2">
            <AlertTriangle size={15} className="text-red-500 shrink-0" />
            <p className="text-sm text-red-700">{error}</p>
          </div>
        )}
        <div className="bg-navy/5 border border-navy/20 rounded-xl p-4">
          <div className="flex items-center gap-2 mb-3">
            <Wifi size={13} className="text-navy" />
            <p className="text-xs font-bold text-navy uppercase tracking-wider">Account Credentials</p>
          </div>
          <div className="grid grid-cols-2 gap-2">
            {credentialItems.map(({ key, label, value, editable, onChange }) => (
              <div key={key} className="bg-white rounded-lg border border-surface-border p-3">
                <p className="text-[10px] text-gray-400 mb-1">{label}</p>
                {editable ? (
                  <input
                    value={value ?? ''}
                    onChange={e => onChange(e.target.value)}
                    placeholder={`Enter ${label}`}
                    className="w-full text-sm font-mono font-bold text-gray-900 bg-transparent border-b border-dashed border-gray-300 focus:border-brand-blue outline-none"
                  />
                ) : (
                  <div className="flex items-center justify-between gap-1">
                    <p className="text-sm font-mono font-bold text-gray-900 truncate">{value ?? '—'}</p>
                    <button onClick={() => handleCopy(value ?? '', label)} className="shrink-0 text-gray-400 hover:text-brand-blue transition-colors">
                      {copied === label ? <CheckCircle size={13} className="text-emerald-500" /> : <Copy size={13} />}
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>

        <div>
          <div className="flex items-center gap-2 mb-3">
            <CreditCard size={13} className="text-gray-500" />
            <p className="text-xs font-bold text-gray-500 uppercase tracking-wider">Payment Status</p>
          </div>
          <label className="flex items-center gap-2 mb-3 cursor-pointer">
            <input type="checkbox" checked={advancePaymentNotRequired}
              onChange={e => setAdvancePaymentNotRequired(e.target.checked)}
              className="w-4 h-4 rounded border-gray-300 text-brand-blue focus:ring-brand-blue/30" />
            <span className="text-sm text-gray-700">Advance Payment Not Required</span>
          </label>

          <div className="space-y-3">
            <div
              onClick={() => setPaymentType('received')}
              className={`border rounded-xl p-4 cursor-pointer transition-all ${paymentType === 'received' ? 'border-brand-blue bg-brand-blue/5' : 'border-surface-border hover:border-brand-blue/30'}`}
            >
              <div className="flex items-start gap-3">
                <div className={`w-4 h-4 rounded-full border-2 shrink-0 mt-0.5 flex items-center justify-center ${paymentType === 'received' ? 'border-brand-blue' : 'border-gray-300'}`}>
                  {paymentType === 'received' && <div className="w-2 h-2 rounded-full bg-brand-blue" />}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-semibold text-gray-900">Payment Already Received</p>
                  <p className="text-xs text-gray-500">Customer has paid in advance</p>
                  {paymentType === 'received' && (
                    <div className="mt-3 space-y-3" onClick={e => e.stopPropagation()}>
                      <div className="grid grid-cols-2 gap-3">
                        <FormField label="Amount Paid" required={!advancePaymentNotRequired}>
                          <Input type="number" value={form.amount} onChange={e => setForm(p => ({ ...p, amount: e.target.value }))} placeholder="e.g. 3500" disabled={advancePaymentNotRequired} />
                        </FormField>
                        <FormField label="Payment Mode">
                          <Select value={form.mode} onChange={e => setForm(p => ({ ...p, mode: e.target.value }))}>
                            {['Cash', 'UPI', 'Bank Transfer', 'Cheque'].map(m => <option key={m}>{m}</option>)}
                          </Select>
                        </FormField>
                      </div>
                      <FormField label="Reference Number">
                        <Input value={form.reference} onChange={e => setForm(p => ({ ...p, reference: e.target.value }))} placeholder="Transaction ID or Cheque no." />
                      </FormField>
                      <Button className="w-full" icon={<CheckCircle2 size={14} />} disabled={amountMissing} onClick={() => onPaymentConfirmed(finalCredentials)}>
                        Confirm Activation
                      </Button>
                      {amountMissing && (
                        <p className="text-xs text-red-500">Amount is required, or check "Advance Payment Not Required" above.</p>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div
              onClick={() => setPaymentType('pending')}
              className={`border rounded-xl p-4 cursor-pointer transition-all ${paymentType === 'pending' ? 'border-brand-blue bg-brand-blue/5' : 'border-surface-border hover:border-brand-blue/30'}`}
            >
              <div className="flex items-start gap-3">
                <div className={`w-4 h-4 rounded-full border-2 shrink-0 mt-0.5 flex items-center justify-center ${paymentType === 'pending' ? 'border-brand-blue' : 'border-gray-300'}`}>
                  {paymentType === 'pending' && <div className="w-2 h-2 rounded-full bg-brand-blue" />}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-semibold text-gray-900">Payment Pending</p>
                  <p className="text-xs text-gray-500">Activate now, collect payment later</p>
                  {paymentType === 'pending' && (
                    <div className="mt-3 space-y-3" onClick={e => e.stopPropagation()}>
                      <FormField label="Amount Due" required={!advancePaymentNotRequired}>
                        <Input type="number" value={form.amount} onChange={e => setForm(p => ({ ...p, amount: e.target.value }))} placeholder="e.g. 3500" disabled={advancePaymentNotRequired} />
                      </FormField>
                      <Button className="w-full" icon={<Send size={14} />} disabled={amountMissing} onClick={() => onPaymentConfirmed(finalCredentials)}>
                        Activate Account
                      </Button>
                      {amountMissing && (
                        <p className="text-xs text-red-500">Amount is required, or check "Advance Payment Not Required" above.</p>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </Modal>
  )
}

// ── ActivationSuccessModal ───────────────────────────────────────────────────

function ActivationSuccessModal({ isOpen, onClose, data }) {
  const [copied, setCopied] = useState(null)

  function handleCopy(text, key) {
    navigator.clipboard?.writeText(text).catch(() => {})
    setCopied(key)
    setTimeout(() => setCopied(null), 2000)
  }

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Activation Complete" size="lg"
      footer={
        <div className="flex gap-3 w-full">
          <Button variant="secondary" className="flex-1" icon={<MessageSquare size={14} />}>
            Send via WhatsApp
          </Button>
          <Button variant="secondary" className="flex-1" icon={<Mail size={14} />}>
            Send via Email
          </Button>
          <Button onClick={onClose}>Done</Button>
        </div>
      }
    >
      <div className="space-y-5">
        <div className="text-center py-4">
          <div className="text-5xl mb-3">🎉</div>
          <h2 className="text-xl font-bold text-gray-900 mb-1">Internet Service Activated!</h2>
          <p className="text-sm text-gray-500">The customer's internet service is now live.</p>
        </div>
        <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-5">
          <div className="space-y-3">
            {[
              { label: 'Customer ID',    value: data?.customerId },
              { label: 'PPPoE Username', value: data?.username },
              { label: 'PPPoE Password', value: data?.pppoePassword },
              { label: 'App Password',   value: data?.appPassword },
              { label: 'Plan',           value: data?.plan },
            ].map(({ label, value }) => (
              <div key={label} className="flex items-center justify-between">
                <span className="text-xs font-medium text-emerald-700">{label}</span>
                <div className="flex items-center gap-2">
                  <span className="text-sm font-mono font-bold text-emerald-900">{value ?? '—'}</span>
                  <button onClick={() => handleCopy(value ?? '', label)} className="text-emerald-600 hover:text-emerald-800 transition-colors">
                    {copied === label ? <CheckCircle size={13} /> : <Copy size={13} />}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </Modal>
  )
}

// ── Main component ───────────────────────────────────────────────────────────

export default function CustomerDetail() {
  const { id, tab, subTab } = useParams()
  const navigate = useNavigate()

  // liveCustomer's flat customersData.js record only ever has
  // name/phone/status/services beyond the base id, so `?? baseCustomer.X`
  // only kicks in for fields nothing has overridden yet. `phone` is
  // reformatted the same way makeCustomerFromBase() does, since liveCustomer
  // always stores it as plain digits.
  const baseCustomer = makeCustomerFromBase(id)
  const liveCustomer = getAllCustomers().find(c => c.id === id)
  const customer = {
    ...baseCustomer,
    status: liveCustomer?.status ?? baseCustomer.status,
    disconnectedAt: liveCustomer?.disconnectedAt ?? null,
    ftth: liveCustomer?.ftth ?? baseCustomer.ftth ?? null,
    name: liveCustomer?.name ?? baseCustomer.name,
    phone: liveCustomer?.phone ? liveCustomer.phone.replace(/(\d{5})(\d{5})/, '$1 $2') : baseCustomer.phone,
    altPhone: liveCustomer?.altPhone ?? baseCustomer.altPhone,
    telephone: liveCustomer?.telephone ?? baseCustomer.telephone,
    email: liveCustomer?.email ?? baseCustomer.email,
    dob: liveCustomer?.dob ?? baseCustomer.dob,
    gender: liveCustomer?.gender ?? baseCustomer.gender,
    sonOf: liveCustomer?.sonOf ?? baseCustomer.sonOf,
    panCard: liveCustomer?.panCard ?? baseCustomer.panCard,
    customerType: liveCustomer?.customerType ?? baseCustomer.customerType,
    gstNo: liveCustomer?.gstNo ?? baseCustomer.gstNo,
    gstType: liveCustomer?.gstType ?? baseCustomer.gstType,
    companyName: liveCustomer?.companyName ?? baseCustomer.companyName,
    contactPersonName: liveCustomer?.contactPersonName ?? baseCustomer.contactPersonName,
    contactPersonEmail: liveCustomer?.contactPersonEmail ?? baseCustomer.contactPersonEmail,
    createdOn: liveCustomer?.createdOn ?? baseCustomer.createdOn,
    services: liveCustomer?.services ?? baseCustomer.services,
    packages: liveCustomer?.packages ?? baseCustomer.packages,
    expiry: liveCustomer?.expiry ?? baseCustomer.expiry,
    address: liveCustomer?.address ?? baseCustomer.address,
    connection: liveCustomer?.connection ?? baseCustomer.connection,
    radius: liveCustomer?.radius ?? baseCustomer.radius,
    sales: liveCustomer?.sales ?? baseCustomer.sales,
    ownership: liveCustomer?.ownership ?? baseCustomer.ownership,
    kyc: liveCustomer?.kyc ?? baseCustomer.kyc,
    // Invoices are still a single shared list, not per-customer (see
    // invoicesStore.js), so this is the same outstanding total for every
    // customer for now — but it's live-computed instead of the hardcoded
    // 0/1200 the two source objects above carry, so it actually reflects
    // payments recorded via Add Payment (markInvoicesPaid()) on remount.
    outstandingDues: getOutstandingTotal(id),
    manualBadges: liveCustomer?.manualBadges ?? baseCustomer.manualBadges ?? [],
  }
  const isIntercom = id.startsWith('INC')
  const tabs = isIntercom ? TABS.map(t => t === 'TR-069' ? 'Circuit Details' : t) : TABS

  const activeTab = SLUG_TO_TAB[tab] ?? 'Profile'
  const [notes, setNotes] = useState(customer.notes)

  // Suspend/Terminate write into customersData.js's override store (so the
  // change persists across remounts), but `customer` above is recomputed
  // fresh every render rather than held in state — track the live status
  // locally too so it reflects immediately without waiting for a re-render.
  const [statusOverride, setStatusOverride] = useState(null)
  const [statusModal, setStatusModal] = useState(null) // 'suspend' | 'terminate' | 'inactive' | null
  const [reactivateModalOpen, setReactivateModalOpen] = useState(false)
  const displayStatus = statusOverride ?? customer.status
  // Badge-only — 'expired' is a display derivation (effectiveStatus(), see
  // customersData.js), never the stored status value itself, so every
  // button-visibility check below keeps reading displayStatus/customer.status
  // exactly as before and is unaffected by a lapsed plan date.
  const badgeStatus = effectiveStatus({ status: displayStatus, expiry: customer.expiry })

  // Phase 3 — hardware recovery (customerRecoveryStore.js, a separate store
  // from the Intercom module's own intercomRecoveryStore.js).
  const [recoveries, setRecoveries] = useState(getRecoveries())
  useEffect(() => subscribeRecoveries(setRecoveries), [])
  const existingRecovery = recoveries.find(r => r.customerId === id) ?? null

  const [activeAssignments, setActiveAssignments] = useState(() => getActiveUserAssignmentsForCustomer(id))
  useEffect(() => {
    setActiveAssignments(getActiveUserAssignmentsForCustomer(id))
    return subscribeUserAssignments(() => setActiveAssignments(getActiveUserAssignmentsForCustomer(id)))
  }, [id])
  const hardwareItems = activeAssignments
    .flatMap(a => a.items.map(it => ({
      productName: it.productName,
      identifier: it.serials.length || it.macs.length
        ? [...it.serials, ...it.macs].join(', ')
        : it.drumNumber
          ? `${it.qty}m (Drum ${it.drumNumber})`
          : `${it.qty} unit${it.qty !== 1 ? 's' : ''}`,
    })))

  const [recoveryModalOpen, setRecoveryModalOpen] = useState(false)
  const canScheduleRecovery = displayStatus === 'Pending Disconnection' && !existingRecovery

  // Phase 4 — final settlement (settlementStore.js), gated on the recovery
  // work order having resolved (Phase 3).
  const [settlement, setSettlement] = useState(() => getSettlementByCustomerId(id))
  useEffect(() => {
    setSettlement(getSettlementByCustomerId(id))
    return subscribeSettlements(() => setSettlement(getSettlementByCustomerId(id)))
  }, [id])

  const [outstandingTotal, setOutstandingTotal] = useState(() => computeCustomerLedger(id).outstanding)
  useEffect(() => {
    const recompute = () => setOutstandingTotal(computeCustomerLedger(id).outstanding)
    recompute()
    const unsubInv = subscribeInvoices(recompute)
    const unsubPay = subscribePayments(recompute)
    return () => { unsubInv(); unsubPay() }
  }, [id])

  // Force rerender when manual badges change (via updateCustomer) or badge rules change.
  const [, setCustomerTick] = useState(0)
  useEffect(() => subscribeCustomers(() => setCustomerTick(t => t + 1)), [])
  const [, setBadgesTick] = useState(0)
  useEffect(() => subscribeLoyaltyBadges(() => setBadgesTick(t => t + 1)), [])

  const recoveryResolved = !!existingRecovery && RECOVERY_TERMINAL_STATUSES.includes(existingRecovery.status)
  const canGenerateSettlement = displayStatus === 'Pending Disconnection' && recoveryResolved && !settlement
  const canMarkDisconnected = displayStatus === 'Pending Disconnection' && recoveryResolved && !!settlement

  // Once the Terminate action has been raised ('Pending Disconnection', the
  // exact status it writes — see CUSTOMER_STATUSES in customersData.js)
  // through to the final 'Disconnected' state, Suspend/Terminate no longer
  // apply — hidden from the DOM entirely rather than left visible-but-
  // disabled, consistent with how this action bar already hides/shows other
  // elements once 'Disconnected' (e.g. the Account Disconnected summary
  // below) via plain conditional rendering rather than a disabled prop.
  const isTerminated = displayStatus === 'Pending Disconnection' || displayStatus === 'Disconnected'

  // Independent of isTerminated above — Suspend/Terminate's own visibility
  // is untouched by these two new actions. 'suspended' and 'active' are
  // never simultaneously 'Pending Disconnection'/'Disconnected', so neither
  // condition needs to reference isTerminated to stay precise.
  const canReactivate = displayStatus === 'suspended'
  const canMarkInactive = displayStatus === 'active' || displayStatus === 'suspended'

  const [settlementModalOpen, setSettlementModalOpen] = useState(false)
  const [disconnectModalOpen, setDisconnectModalOpen] = useState(false)
  const [msgModalOpen, setMsgModalOpen] = useState(false)
  const [msgToast, setMsgToast] = useState(null)
  const [dndModalOpen, setDndModalOpen] = useState(false)
  const [dndDraftReason, setDndDraftReason] = useState('')
  const [activationModalOpen, setActivationModalOpen] = useState(false)
  const [activationError, setActivationError] = useState(null)
  const [activationSuccessData, setActivationSuccessData] = useState(null)

  const isPendingActivation = displayStatus === 'Pending Activation'

  useEffect(() => {
    setStatusOverride(null)
  }, [id])

  useEffect(() => {
    if (!tab) navigate(`/customers/${id}/profile`, { replace: true })
  }, [id, tab, navigate])

  function setActiveTab(tabName) {
    const slug = TAB_SLUGS[tabName]
    if (slug === 'finance') {
      navigate(`/customers/${id}/finance/invoices`)
    } else {
      navigate(`/customers/${id}/${slug}`)
    }
  }

  function handleReactivate() {
    updateCustomer(id, { status: 'active' })
    setStatusOverride('active')
    logAudit({ module: 'Customers', action: 'Edit', details: `Customer ${id} reactivated (Suspended → Active)`, customerId: id })
    syncPortToCustomerStatus(customer, 'reactivate', 'Customer reactivated', actorName())
    dispatchNotification('serviceRestored', customer, {}, 'Trigger')
    setReactivateModalOpen(false)
  }

  function handleActivateCustomer(credentials) {
    const today = new Date().toISOString().slice(0, 10)
    const snapshotPkg = customer.selectedPackage ?? customer.bandwidthPackage ?? null

    // Resolve real package from store (snapshot may have no tenures/price)
    const allPlans = getPlans()
    const realPkg = (snapshotPkg?.id && allPlans.find(p => p.id === snapshotPkg.id))
      || (snapshotPkg?.packageId && allPlans.find(p => p.id === snapshotPkg.packageId))
      || (snapshotPkg?.name && allPlans.find(p => p.name === snapshotPkg.name))
      || null
    const activatingPkg = realPkg ?? snapshotPkg

    // Step 2 price resolution (before payment so we can block early)
    const tenureDays = activatingPkg?.tenures?.[0]?.days ?? 30
    const planPrice = activatingPkg?.tenures?.[0]?.price ?? activatingPkg?.price ?? 0

    if (planPrice === 0) {
      setActivationError('Package price not found — assign a package with pricing before activating.')
      return
    }
    setActivationError(null)

    const expiry = computeExpiry(today, activatingPkg)

    // Step 1: record activation payment → goes to creditBalance
    if (!credentials.advancePaymentNotRequired && credentials.amount) {
      recordPayment({
        customerId: id,
        amount: Number(credentials.amount),
        mode: credentials.mode,
        txnId: credentials.reference || undefined,
        notes: 'Activation payment',
        source: 'activation',
      })
      logAudit({ module: 'Customers', action: 'Edit', details: `Activation payment ₹${Number(credentials.amount).toLocaleString('en-IN')} collected for customer ${id} via ${credentials.mode}`, customerId: id })
    }

    // Step 2: create subscription invoice — after payment so credit auto-applies
    const gstRate = activatingPkg?.gstRate ?? 18
    const hsnSac = activatingPkg?.hsnSac ?? '998422'
    const settings = getGeneralSettings()
    const activationFee = settings.activationFee || 0

    const entityId = customer.ownership?.entityId ?? customer.entityId ?? 1
    const entity = getCompanyEntity(entityId)
    const entityState = getEntityState(entity)
    const customerState = customer.gstState || customer.address?.state || ''

    const lines = [
      {
        description: activatingPkg?.name ?? customer.plan ?? 'Internet Service',
        quantity: 1,
        unitPrice: planPrice,
        amount: planPrice,
        hsnSac,
      },
    ]
    if (activationFee > 0) {
      lines.push({
        description: 'Activation / Installation Fee',
        quantity: 1,
        unitPrice: activationFee,
        amount: activationFee,
        hsnSac: '998421',
      })
    }

    const taxable = lines.reduce((s, l) => s + l.amount, 0)
    const gst = computeGst(taxable, gstRate, entityState, customerState)
    const billingPeriod = `${today} – ${expiry}`

    addInvoice({
      customerId: id,
      entityId,
      packageId: activatingPkg?.id ?? null,
      packageName: activatingPkg?.name ?? customer.plan ?? null,
      issueDate: today,
      dueDate: today,
      billingPeriod,
      lines,
      taxableAmount: taxable,
      cgst: gst.cgst,
      sgst: gst.sgst,
      igst: gst.igst,
      totalAmount: gst.total,
      status: 'pending',
    })

    const activationSub = {
      packageId: activatingPkg?.id ?? null,
      packageName: activatingPkg?.name ?? customer.plan ?? null,
      tenureDays,
      price: planPrice,
      gstRate,
      hsnSac,
      startDate: today,
      expiry,
      status: 'active',
      addons: [],
    }
    updateCustomer(id, {
      status: 'active',
      activationDate: today,
      expiry,
      subscription: activationSub,
    })
    setStatusOverride('active')
    logAudit({ module: 'Customers', action: 'Edit', details: `Customer ${id} activated (Pending Activation → Active)`, customerId: id })
    dispatchNotification('newConnectionActivated', customer, { plan: activatingPkg?.name ?? customer.plan ?? '' }, 'Trigger')
    setActivationModalOpen(false)
    setActivationSuccessData({
      customerId: id,
      username: credentials.username ?? customer.radius?.pppoeUsername,
      pppoePassword: customer.radius?.pppoePassword ?? '—',
      appPassword: credentials.appPassword ?? customer.radius?.appPassword ?? '—',
      plan: customer.plan,
    })
  }

  function handleSendMessage(channel, message, type = 'Transactional') {
    const text = message.trim()
    if (!text) return
    const { allowed } = canSend(customer, type)
    if (!allowed) {
      logAudit({ module: channel, action: 'Edit', details: `Promotional ${channel} blocked (DND) for ${id}`, customerId: id })
      setMsgModalOpen(false)
      setMsgToast(`Promotional ${channel} blocked — customer is on DND.`)
      setTimeout(() => setMsgToast(null), 3000)
      return
    }
    const recipient = channel === 'Email' ? customer.email : customer.phone
    const preview = text.length > 80 ? `${text.slice(0, 80)}…` : text
    logAudit({ module: channel, action: 'Edit', details: `${type} ${channel} sent to ${recipient} for customer ${id}: ${preview}`, customerId: id })
    setMsgModalOpen(false)
    setMsgToast(`${channel} logged to Activity — no gateway connected to actually deliver it.`)
    setTimeout(() => setMsgToast(null), 3000)
  }

  function handleStatusConfirm({ reason, requestedDate }) {
    if (statusModal === 'suspend') {
      updateCustomer(id, { status: 'suspended' })
      setStatusOverride('suspended')
      logAudit({ module: 'Customers', action: 'Edit', details: `Customer ${id} suspended — reason: ${reason}`, customerId: id })
      syncPortToCustomerStatus(customer, 'suspend', reason, actorName())
      dispatchNotification('serviceSuspended', customer, {}, 'Trigger')
    } else if (statusModal === 'inactive') {
      updateCustomer(id, { status: 'inactive' })
      setStatusOverride('inactive')
      logAudit({ module: 'Customers', action: 'Edit', details: `Customer ${id} marked Inactive — reason: ${reason}`, customerId: id })
    } else if (statusModal === 'terminate') {
      updateCustomer(id, { status: 'Pending Disconnection' })
      setStatusOverride('Pending Disconnection')
      const dateMeta = requestedDate ? ` · Requested date: ${requestedDate}` : ''
      logAudit({ module: 'Customers', action: 'Edit', details: `Customer ${id} disconnection requested — reason: ${reason}${dateMeta}`, customerId: id })
      syncPortToCustomerStatus(customer, 'terminate', `Disconnection requested: ${reason}`, actorName())

      // Phase 2 — auto-create the disconnection ticket, linked to this
      // customer the same way TicketCreate.jsx's manual "Raise Ticket" flow
      // links one (a customerId matching the Customer ID). Later phases
      // (hardware recovery, billing settlement) act on this ticket rather
      // than creating their own.
      const nowIso = new Date().toISOString()
      const priority = 'P3'
      const ticket = {
        id: nextTicketNumber(),
        customerName: customer.name,
        phone: customer.phone,
        accountNumber: id,
        customerId: id,
        customerAddress: customer.address?.zone ?? '—',
        plan: customer.plan ?? '—',
        billingStatus: '—',
        connectionStatus: '—',
        category: 'Disconnection',
        subcategory: CATEGORY_SUBCATEGORIES.Disconnection[0]?.name ?? 'Disconnection Request',
        priority,
        status: 'New',
        assignedAgent: null,
        assignedTechnician: null,
        area: customer.address?.zone ?? '—',
        createdAt: nowIso,
        updatedAt: nowIso,
        slaDeadline: computeSlaDeadline(nowIso, priority, CATEGORY_SUBCATEGORIES.Disconnection[0]?.slaHours),
        outageLinked: false,
        outageId: null,
        reopened: false,
        duplicateOf: null,
        description: `Disconnection requested for ${customer.name} (${id}). Reason: ${reason}.${requestedDate ? ` Requested disconnection date: ${requestedDate}.` : ''} Account moved to 'Pending Disconnection' pending hardware recovery and billing settlement.`,
        contactMethod: 'Portal',
        preferredVisitTime: null,
        nextFollowup: null,
        customerNote: '',
        internalNote: '',
        attachments: [],
        assignmentType: 'team',
        activityLog: [
          { time: nowIso, actor: 'Admin User', action: 'Ticket created' },
          { time: nowIso, actor: 'System', action: `Auto-created from Terminate action on customer ${id}` },
        ],
        communicationLog: [
          { time: nowIso, actor: 'System', channel: 'Portal', text: 'Disconnection request ticket auto-created.' },
        ],
        internalNotesLog: [],
        technicianVisit: null,
        resolution: null,
        firstResponseAt: null,
        csatScore: null,
      }
      saveTicket(ticket)
    }
    setStatusModal(null)
  }

  function handleScheduleRecovery(form) {
    if (existingRecovery) { setRecoveryModalOpen(false); return }
    const now = new Date()
    const createdDate = now.toLocaleDateString('en-GB').split('/').join('-')
    const [y, m, d] = form.recoveryDate.split('-')
    const workOrderId = nextRecoveryId()
    const hardwareToRecover = hardwareItems.length
      ? hardwareItems.map(h => `${h.productName} (${h.identifier})`).join(', ')
      : 'None on record'

    addRecovery({
      id: workOrderId,
      customerId: id,
      customer: customer.name,
      phone: customer.phone,
      reason: RECOVERY_REASONS[0],
      hardwareToRecover,
      technician: form.technician,
      scheduledDate: `${d}-${m}-${y}`,
      timeSlot: form.timeSlot,
      accessInstructions: form.accessInstructions,
      createdDate,
      notes: '',
      status: 'pending',
    })
    // Links this customer's active handoffs (userAssignmentStore.js) to the
    // new work order — the "hardware to recover" source of truth — and
    // flips their assignmentType to 'disconnection' now that they're
    // actually part of a disconnection-driven recovery.
    linkToRecovery(id, workOrderId)

    logAudit({ module: 'Customers', action: 'Edit', details: `Hardware recovery ${workOrderId} scheduled for customer ${id}`, customerId: id })
    setRecoveryModalOpen(false)
  }

  function handleGenerateSettlement({ lines, total }) {
    if (settlement) { setSettlementModalOpen(false); return }
    const now = new Date()
    const today = now.toISOString().slice(0, 10)
    const settlementId = nextSettlementId()
    addSettlement({
      id: settlementId,
      customerId: id,
      customerName: customer.name,
      recoveryWorkOrderId: existingRecovery?.id ?? null,
      lines,
      total,
      generatedAt: now.toISOString(),
      generatedBy: 'Admin User',
    })
    const heldAmount = getDepositHeldAmount(id)
    if (heldAmount > 0) {
      adjustDeposit(id, { amount: heldAmount, date: today, notes: `Adjusted via final settlement ${settlementId}` })
    }
    logAudit({ module: 'Customers', action: 'Edit', details: `Final settlement ${settlementId} generated for customer ${id} — ${total >= 0 ? 'due' : 'refund'} ₹${Math.abs(total).toLocaleString('en-IN')}`, customerId: id })
    setSettlementModalOpen(false)
  }

  function handleMarkDisconnected() {
    if (!canMarkDisconnected) { setDisconnectModalOpen(false); return }
    const nowIso = new Date().toISOString()
    updateCustomer(id, { status: 'Disconnected', disconnectedAt: nowIso })
    setStatusOverride('Disconnected')
    logAudit({ module: 'Customers', action: 'Edit', details: `Customer ${id} marked Disconnected`, customerId: id })
    syncPortToCustomerStatus(customer, 'disconnected', 'Disconnection completed', actorName())
    setDisconnectModalOpen(false)
  }

  const statusCfg = STATUS_CFG[badgeStatus] ?? STATUS_CFG.inactive

  return (
    <div className="p-6 space-y-5">

      {/* ── Header card ── */}
      <div className="bg-white rounded-xl border border-surface-border shadow-card overflow-hidden">
        {/* Navy accent strip */}
        <div className="h-1.5 bg-gradient-to-r from-navy via-brand-blue to-brand-orange" />
        {/* Breadcrumb */}
        <div className="px-5 lg:px-6 xl:px-7 2xl:px-8 pt-3 pb-3 flex items-center gap-1.5 text-[12px]">
          <button onClick={() => navigate('/customers')} className="text-gray-400 hover:underline transition-colors">
            Customers
          </button>
          <span className="text-gray-300">›</span>
          <span className="text-gray-500 truncate">{customer.id}</span>
        </div>
        <div className="border-t border-surface-border" />
        <div className="p-5 sm:p-6">
          <div className="flex flex-wrap items-start gap-5">
            {/* Avatar — shows the profile picture captured at lead creation
                (customer.profilePicture.preview, a data URL, carried over by
                leadConversion.js) when present, else falls back to the
                existing colored-initials treatment. */}
            <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-brand-blue to-navy flex items-center justify-center text-white text-2xl font-bold shrink-0 shadow-md overflow-hidden">
              {customer.profilePicture?.preview
                ? <img src={customer.profilePicture.preview} alt="" className="w-full h-full object-cover" />
                : customer.name.charAt(0)}
            </div>

            {/* Core info */}
            <div className="flex-1 min-w-0">
              <div className="flex flex-wrap items-center gap-2 mb-1">
                <h1 className="text-xl font-bold text-gray-900">{customer.name}</h1>
                <Badge variant={statusCfg.variant} dot>{statusCfg.label}</Badge>
                {customer.billingType && customer.billingType !== 'Prepaid' && (
                  <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold border ${
                    customer.billingType === 'Postpaid'
                      ? 'bg-purple-100 text-purple-700 border-purple-200'
                      : 'bg-amber-100 text-amber-700 border-amber-200'
                  }`}>
                    <CreditCardIcon size={10} />{customer.billingType}
                  </span>
                )}
                {(() => {
                  const cs = customer.connectionStatus ?? { online: customer.online, lastSeen: null, jazeServer: '' }
                  const relLastSeen = cs.lastSeen ? (() => {
                    const diff = Date.now() - new Date(cs.lastSeen).getTime()
                    const h = Math.round(diff / 3600000)
                    if (h < 1) return 'just now'
                    if (h < 24) return `${h}h ago`
                    const d = Math.round(h / 24)
                    return `${d}d ago`
                  })() : 'never'
                  return (
                    <span
                      title={`Jaze server: ${cs.jazeServer || '—'}`}
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold border cursor-default ${cs.online ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-gray-100 text-gray-500 border-gray-200'}`}
                    >
                      <span className={`w-1.5 h-1.5 rounded-full ${cs.online ? 'bg-emerald-500' : 'bg-red-400'}`} />
                      {cs.online ? 'Online' : `Offline · last seen ${relLastSeen}`}
                    </span>
                  )
                })()}
                {(() => {
                  const kv = getKycValidity(customer)
                  if (kv.state === 'expiring') return (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-orange-50 text-orange-700 border border-orange-200">
                      KYC expiring
                    </span>
                  )
                  if (kv.state === 'expired') return (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-red-50 text-red-700 border border-red-200">
                      KYC expired
                    </span>
                  )
                  return null
                })()}
              </div>
              <p className="text-sm text-gray-500 mb-2">
                <span className="font-mono font-semibold text-brand-blue">{customer.id}</span>
                <span className="mx-2 text-gray-300">·</span>
                {customer.phone}
                <span className="mx-2 text-gray-300">·</span>
                {customer.email}
              </p>
              <div className="flex flex-wrap gap-1.5 mb-2">
                {customer.services.map(s => (
                  <span key={s} className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${SERVICE_STYLE[s] ?? 'bg-gray-100 text-gray-600'}`}>
                    {s}
                  </span>
                ))}
                {getBadgesForCustomer(customer).map((badge, i) => {
                  const style = colorFor(badge.color)
                  return (
                    <span key={i} className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium ${style.bg} ${style.text}`}>
                      <Award size={10} /> {badge.name}
                    </span>
                  )
                })}
              </div>
            </div>

            {/* Stats + actions */}
            <div className="flex flex-wrap items-center gap-3 shrink-0">
              {/* Outstanding dues */}
              <div className="text-center px-4 py-2 rounded-lg border border-surface-border bg-surface">
                <p className="text-xs text-gray-400">Outstanding</p>
                <p className={`text-base font-bold ${outstandingTotal > 0 ? 'text-red-600' : 'text-emerald-600'}`}>
                  ₹{outstandingTotal.toLocaleString('en-IN')}
                </p>
              </div>
              {/* eKYC */}
              <div className="text-center px-4 py-2 rounded-lg border border-surface-border bg-surface">
                <p className="text-xs text-gray-400">eKYC</p>
                <p className={`text-sm font-bold capitalize ${customer.ekyc === 'verified' ? 'text-emerald-600' : 'text-amber-500'}`}>
                  {customer.ekyc}
                </p>
              </div>
            </div>
          </div>

          {/* Quick action buttons */}
          <div className="flex flex-wrap gap-2 mt-4 pt-4 border-t border-surface-border">
            <Button
              variant="secondary" size="sm" icon={<Ticket size={13} />}
              onClick={() => navigate(`/support/tickets/new?customerId=${id}`)}
            >
              Raise Ticket
            </Button>
            <Button variant="secondary" size="sm" icon={<MessageSquare size={13} />} onClick={() => setMsgModalOpen(true)}>
              Send Message
            </Button>
            <button
              onClick={() => { setDndDraftReason(''); setDndModalOpen(true) }}
              title={customer.dnd?.enabled
                ? `Enabled since ${customer.dnd.since} · ${customer.dnd.reason}`
                : 'Promotional messages are allowed'}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                customer.dnd?.enabled
                  ? 'bg-red-50 text-red-700 border-red-300 hover:bg-red-100'
                  : 'bg-white text-gray-600 border-surface-border hover:bg-gray-50'
              }`}
            >
              <BellOff size={13} />
              <span>{customer.dnd?.enabled ? 'DND On' : 'DND Off'}</span>
              <span className={`relative w-7 h-3.5 rounded-full transition-colors ${customer.dnd?.enabled ? 'bg-red-400' : 'bg-gray-300'}`}>
                <span className={`absolute top-0.5 left-0.5 w-2.5 h-2.5 bg-white rounded-full shadow transition-transform duration-150 ${customer.dnd?.enabled ? 'translate-x-3.5' : 'translate-x-0'}`} />
              </span>
            </button>
            {!isTerminated && (
              <Button
                variant="orange" size="sm" icon={<Ban size={13} />}
                disabled={displayStatus === 'suspended'}
                onClick={() => setStatusModal('suspend')}
              >
                Suspend
              </Button>
            )}
            {!isTerminated && (
              <Button
                variant="danger" size="sm" icon={<AlertTriangle size={13} />}
                onClick={() => setStatusModal('terminate')}
              >
                Terminate
              </Button>
            )}
            {canReactivate && (
              <Button
                variant="secondary" size="sm" icon={<RotateCcw size={13} />}
                onClick={() => setReactivateModalOpen(true)}
              >
                Reactivate
              </Button>
            )}
            {canMarkInactive && (
              <Button
                variant="navy" size="sm" icon={<UserX size={13} />}
                onClick={() => setStatusModal('inactive')}
              >
                Mark Inactive
              </Button>
            )}
            {canScheduleRecovery && (
              <Button size="sm" icon={<PackageSearch size={13} />} onClick={() => setRecoveryModalOpen(true)}>
                Schedule Hardware Recovery
              </Button>
            )}
            {existingRecovery && (() => {
              const recoveryCfg = RECOVERY_STATUS_CFG[existingRecovery.status] ?? RECOVERY_STATUS_CFG.pending
              return (
                <button
                  onClick={() => navigate('/customers/hardware-recovery')}
                  title={existingRecovery.id}
                  className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-purple-50 border border-purple-200 hover:bg-purple-100 transition-colors"
                >
                  <PackageSearch size={13} className="text-purple-600 shrink-0" />
                  <span className="text-xs text-gray-700">Hardware Recovery:</span>
                  <Badge variant={recoveryCfg.variant} size="sm" dot>{recoveryCfg.label}</Badge>
                </button>
              )
            })()}
            {canGenerateSettlement && (
              <Button size="sm" icon={<Receipt size={13} />} onClick={() => setSettlementModalOpen(true)}>
                Generate Final Settlement
              </Button>
            )}
            {settlement && displayStatus !== 'Disconnected' && (
              <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-blue-50 border border-blue-200">
                <Receipt size={13} className="text-brand-blue shrink-0" />
                <span className="text-xs text-gray-700">
                  Final Settlement: <span className="font-mono font-semibold text-brand-blue">{settlement.id}</span>
                </span>
                <span className={`text-xs font-semibold ${settlement.total >= 0 ? 'text-red-600' : 'text-emerald-600'}`}>
                  ₹{Math.abs(settlement.total).toLocaleString('en-IN')} {settlement.total >= 0 ? 'due' : 'refund'}
                </span>
              </div>
            )}
            {canMarkDisconnected && (
              <Button variant="danger" size="sm" icon={<Lock size={13} />} onClick={() => setDisconnectModalOpen(true)}>
                Mark as Disconnected
              </Button>
            )}
            {displayStatus === 'Disconnected' && (
              <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-gray-100 border border-gray-300">
                <Lock size={13} className="text-gray-500 shrink-0" />
                <span className="text-xs text-gray-700">
                  Account Disconnected{customer.disconnectedAt && <> on {formatTicketDate(customer.disconnectedAt)}</>}
                  {settlement && (
                    <>
                      {' '}· Final Settlement:{' '}
                      <span className={`font-semibold ${settlement.total >= 0 ? 'text-red-600' : 'text-emerald-600'}`}>
                        ₹{Math.abs(settlement.total).toLocaleString('en-IN')} {settlement.total >= 0 ? 'due' : 'refund'}
                      </span>
                    </>
                  )}
                </span>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* ── Pending Activation banner ── */}
      {isPendingActivation && (
        <div className="bg-blue-50 border border-blue-200 rounded-xl p-4 flex items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <Clock size={18} className="text-blue-600 mt-0.5 shrink-0" />
            <div>
              <p className="text-sm font-semibold text-blue-900">Account Pending Activation</p>
              <p className="text-xs text-blue-700 mt-0.5">This customer's internet service has not been activated yet. Complete activation to make the account live.</p>
            </div>
          </div>
          <Button size="sm" icon={<Zap size={13} />} onClick={() => setActivationModalOpen(true)}>
            Activate Now
          </Button>
        </div>
      )}

      {/* ── Tabs ── */}
      <div className="bg-white rounded-xl border border-surface-border shadow-card overflow-hidden">
        {/* Tab nav */}
        <div className="flex overflow-x-auto border-b border-surface-border scrollbar-none">
          {tabs.map(tab => (
            <button
              key={tab}
              onClick={() => setActiveTab(tab)}
              className={`shrink-0 px-4 py-3.5 text-sm font-medium transition-all border-b-2 -mb-px whitespace-nowrap
                ${activeTab === tab
                  ? 'border-brand-blue text-brand-blue'
                  : 'border-transparent text-gray-500 hover:text-gray-700 hover:bg-gray-50/50'
                }`}
            >
              {tab}
            </button>
          ))}
        </div>

        {/* Tab content */}
        <div className="p-5 sm:p-6">
          {activeTab === 'Profile'         && <ProfileTab  customer={customer} notes={notes} setNotes={setNotes} onSendMessage={() => setMsgModalOpen(true)} />}
          {activeTab === 'Package Details' && <PackagesTab customer={customer} />}
          {activeTab === 'Finance'         && <FinanceTab  customer={customer} />}
          {activeTab === 'Tickets'         && <TicketsTab customer={customer} />}
          {activeTab === 'Tasks'           && <LinkedTasksPanel linkType="customer" linkId={customer.id} linkLabel={`${customer.name} (${customer.id})`} defaultLocation={[customer.area, customer.city].filter(Boolean).join(', ')} />}
          {activeTab === 'Inventory'       && <InventoryTab customer={customer} />}
          {activeTab === 'Network Map'     && <NetworkMapTab customer={customer} />}
          {activeTab === 'TR-069'          && !isIntercom && <TR069Tab customerId={id} />}
          {activeTab === 'Circuit Details' && isIntercom  && <CircuitDetailsTab customer={customer} />}
          {activeTab === 'Recordings'      && <RecordingsTab />}
          {activeTab === 'Activity Logs'   && <ActivityTab customerId={id} />}
        </div>
      </div>

      {statusModal && (
        <StatusActionModal
          mode={statusModal}
          onClose={() => setStatusModal(null)}
          onConfirm={handleStatusConfirm}
        />
      )}
      <Modal
        isOpen={reactivateModalOpen}
        onClose={() => setReactivateModalOpen(false)}
        title="Reactivate Customer"
        size="sm"
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={() => setReactivateModalOpen(false)}>Cancel</Button>
            <Button size="sm" onClick={handleReactivate}>Reactivate</Button>
          </>
        }
      >
        <p className="text-sm text-gray-600">
          This sets the customer's status back to Active, restoring their services.
        </p>
      </Modal>
      <SendMessageModal
        isOpen={msgModalOpen}
        customer={customer}
        onClose={() => setMsgModalOpen(false)}
        onSend={handleSendMessage}
      />
      {msgToast && (
        <div className="fixed bottom-6 right-6 z-50 bg-gray-900 text-white text-sm px-4 py-3 rounded-xl shadow-xl flex items-center gap-2">
          <CheckCircle size={15} className="text-emerald-400 shrink-0" />
          {msgToast}
        </div>
      )}
      <ScheduleHardwareRecoveryModal
        isOpen={recoveryModalOpen}
        customer={customer}
        hardwareItems={hardwareItems}
        onClose={() => setRecoveryModalOpen(false)}
        onSubmit={handleScheduleRecovery}
      />
      <GenerateSettlementModal
        isOpen={settlementModalOpen}
        customer={customer}
        recovery={existingRecovery}
        onClose={() => setSettlementModalOpen(false)}
        onSubmit={handleGenerateSettlement}
      />
      <MarkDisconnectedModal
        isOpen={disconnectModalOpen}
        customer={customer}
        settlement={settlement}
        onClose={() => setDisconnectModalOpen(false)}
        onConfirm={handleMarkDisconnected}
      />
      <ActivationPaymentModal
        isOpen={activationModalOpen}
        onClose={() => { setActivationModalOpen(false); setActivationError(null) }}
        customer={customer}
        data={{
          customerId: id,
          plan: customer.plan,
          username: customer.radius?.pppoeUsername,
          pppoePassword: customer.radius?.pppoePassword ?? '—',
          appPassword: customer.radius?.appPassword ?? '—',
        }}
        error={activationError}
        onPaymentConfirmed={handleActivateCustomer}
      />
      <ActivationSuccessModal
        isOpen={!!activationSuccessData}
        onClose={() => setActivationSuccessData(null)}
        data={activationSuccessData}
      />
      {dndModalOpen && (
        <Modal
          isOpen
          title={customer.dnd?.enabled ? 'Disable DND' : 'Enable DND'}
          onClose={() => setDndModalOpen(false)}
        >
          <div className="space-y-4">
            {customer.dnd?.enabled ? (
              <p className="text-sm text-gray-600">This will re-enable promotional messages for <span className="font-medium">{customer.name}</span>.</p>
            ) : (
              <p className="text-sm text-gray-600">Promotional messages will be blocked for <span className="font-medium">{customer.name}</span>. Transactional messages (invoices, OTPs, service updates) will still be allowed.</p>
            )}
            <FormField label="Reason" required>
              <Input
                placeholder="Reason for DND change (required)"
                value={dndDraftReason}
                onChange={e => setDndDraftReason(e.target.value)}
              />
            </FormField>
            <div className="flex justify-end gap-2 pt-1">
              <Button variant="secondary" size="sm" onClick={() => setDndModalOpen(false)}>Cancel</Button>
              <Button
                size="sm"
                variant={customer.dnd?.enabled ? 'secondary' : 'danger'}
                disabled={!dndDraftReason.trim()}
                onClick={() => {
                  const enabling = !customer.dnd?.enabled
                  const today = new Date().toISOString().slice(0, 10)
                  const newDnd = { enabled: enabling, since: today, reason: dndDraftReason.trim(), updatedBy: 'Admin User' }
                  updateCustomer(customer.id, { dnd: newDnd })
                  logAudit({ module: 'Customers', action: 'Edit', details: `DND ${enabling ? 'enabled' : 'disabled'} for ${customer.id} — ${dndDraftReason.trim()}`, customerId: customer.id })
                  setDndModalOpen(false)
                  setMsgToast(`DND ${enabling ? 'enabled' : 'disabled'} for ${customer.name}.`)
                  setTimeout(() => setMsgToast(null), 3500)
                }}
              >
                {customer.dnd?.enabled ? 'Disable DND' : 'Enable DND'}
              </Button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  )
}
