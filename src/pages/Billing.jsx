import { useState, useMemo, useRef, useEffect } from 'react'
import { useNavigate, useLocation } from 'react-router-dom'
import {
  Plus, Download, Search, ChevronDown, FileText, MessageCircle,
  CreditCard, CheckCircle, Clock, AlertTriangle, X, Receipt,
  TrendingUp, Filter, History, IndianRupee, AlertCircle,
  MoreVertical, CheckCircle2, RotateCcw, Tag, FileMinus,
  RefreshCw,
} from 'lucide-react'
import Button from '../components/ui/Button'
import Badge from '../components/ui/Badge'
import Modal from '../components/ui/Modal'
import { getInvoices, subscribeInvoices, addInvoice, updateInvoice, issueCreditNote } from '../data/invoicesStore'
import { recordPayment, getPayments, subscribePayments } from '../data/paymentsStore'
import { PAYMENT_MODES, normalizeMode } from '../data/paymentModes'
import { logAudit } from '../data/auditLogStore'
import { getPlans, MOCK_ADDONS } from '../data/packagesStore'
import { CUSTOMERS, getAllCustomers, updateCustomer } from '../data/customersData'
import { getBillingSettings } from '../data/billingSettingsStore'
import { getGeneralSettings } from '../data/generalSettingsStore'
import { applyCoupon, redeemCoupon } from '../data/couponStore'
import { computeGst } from '../utils/customerUtils'
import { getCompanyEntity, getActiveCompanyEntities, getEntityState } from '../data/companyEntities'
import { renewSubscription, getVasLinesForCustomer } from '../utils/subscriptionUtils'
import { dispatchNotification } from '../utils/notificationDispatch'


const STATUS_VARIANT = { paid: 'green', pending: 'yellow', overdue: 'red' }
const STATUS_LABELS = { paid: 'Paid', pending: 'Pending', overdue: 'Overdue' }
const MODE_VARIANT = { Cash: 'green', UPI: 'blue', 'NEFT/IMPS': 'navy', Cheque: 'orange', Card: 'purple', 'Online Gateway': 'cyan' }
const SERVICE_TYPES = ['All', 'FTTH', 'FTTB', 'Wireless', 'P2P', 'ILL']
const NETWORKS = ['All', 'OLT-ANW-01', 'OLT-ANW-02', 'OLT-BNW-01', 'OLT-MNW-01']

const fmt = (n) => '₹' + Number(n).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

// ─── Recharge Status mini-table (RECHARGE STATUS column) ────────────────────
// Compact bordered 2-col widget: "Internet" | "OTT" header band, one status
// row below — green check for 'success', amber warning + a clickable Retry
// link stacked underneath for anything else (e.g. 'retry').
function RechargeStatusIcon({ status }) {
  if (status === 'success') {
    return <CheckCircle2 size={14} className="text-emerald-500" />
  }
  return (
    <div className="flex flex-col items-center gap-0.5">
      <AlertTriangle size={12} className="text-amber-500" />
      <button className="flex items-center gap-0.5 text-[10px] text-brand-blue font-semibold hover:underline whitespace-nowrap">
        <RotateCcw size={9} /> Retry
      </button>
    </div>
  )
}

function RechargeStatusMiniTable({ internet, ott, iptv }) {
  return (
    <div className="inline-block border border-surface-border rounded-lg overflow-hidden bg-white min-w-[180px]">
      <div className="grid grid-cols-3 bg-gray-50 border-b border-surface-border">
        <span className="px-4 py-1.5 text-[9px] font-semibold text-gray-500 uppercase tracking-wide text-center border-r border-surface-border">Internet</span>
        <span className="px-4 py-1.5 text-[9px] font-semibold text-gray-500 uppercase tracking-wide text-center border-r border-surface-border">OTT</span>
        <span className="px-4 py-1.5 text-[9px] font-semibold text-gray-500 uppercase tracking-wide text-center">IP TV</span>
      </div>
      <div className="grid grid-cols-3">
        <div className="flex items-center justify-center px-4 py-2 border-r border-surface-border">
          <RechargeStatusIcon status={internet} />
        </div>
        <div className="flex items-center justify-center px-4 py-2 border-r border-surface-border">
          <RechargeStatusIcon status={ott} />
        </div>
        <div className="flex items-center justify-center px-4 py-2">
          <RechargeStatusIcon status={iptv} />
        </div>
      </div>
    </div>
  )
}

// ─── Record Payment Modal ───────────────────────────────────────────────────
function RecordPaymentModal({ invoice, onClose }) {
  const today = new Date().toISOString().split('T')[0]
  const amountDue = invoice.totalAmount - (invoice.amountPaid || 0)
  const [form, setForm] = useState({
    amount: amountDue,
    mode: 'UPI',
    txnId: '',
    date: today,
    notes: '',
  })
  const [error, setError] = useState('')
  const [success, setSuccess] = useState(false)

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }))

  const handleSubmit = () => {
    const amt = Number(form.amount)
    if (!amt || amt <= 0) {
      setError('Enter a valid amount.')
      return
    }
    if (!form.txnId && form.mode !== 'Cash') {
      setError('Transaction ID is required for ' + form.mode + ' payments.')
      return
    }
    setError('')
    const invoiceNo = invoice.invoiceNo || invoice.no
    recordPayment({
      customerId: invoice.customerId || '',
      amount: amt,
      mode: form.mode,
      invoiceNos: [invoiceNo],
      txnId: form.txnId,
      date: form.date,
      notes: form.notes || 'Complete',
    })
    setSuccess(true)
  }

  if (success) {
    return (
      <div className="text-center py-6">
        <div className="w-14 h-14 bg-emerald-100 rounded-full flex items-center justify-center mx-auto mb-4">
          <CheckCircle size={28} className="text-emerald-600" />
        </div>
        <h3 className="text-base font-semibold text-gray-900 mb-1">Payment Recorded</h3>
        <p className="text-sm text-gray-500 mb-1">
          {fmt(form.amount)} received via <span className="font-medium">{form.mode}</span>
        </p>
        <p className="text-xs text-gray-400 mb-6">Invoice {invoice.invoiceNo} marked as Paid</p>
        <Button onClick={onClose} size="sm">Close</Button>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      {/* Invoice summary */}
      <div className="bg-surface rounded-xl p-4 border border-surface-border">
        <div className="flex justify-between items-start">
          <div>
            <p className="text-xs text-gray-500 font-medium">Invoice</p>
            <p className="text-sm font-mono font-semibold text-brand-blue mt-0.5">{invoice.invoiceNo}</p>
          </div>
          <div className="text-right">
            <p className="text-xs text-gray-500 font-medium">Customer</p>
            <p className="text-sm font-semibold text-gray-800 mt-0.5">{invoice.customerName}</p>
          </div>
        </div>
        <div className="flex justify-between mt-3 pt-3 border-t border-surface-border">
          <div>
            <p className="text-xs text-gray-500">Due Date</p>
            <p className="text-sm text-gray-700 mt-0.5">{invoice.dueDate}</p>
          </div>
          <div className="text-right">
            <p className="text-xs text-gray-500">Amount Due</p>
            <p className="text-lg font-bold text-gray-900 mt-0.5">{fmt(amountDue)}</p>
          </div>
        </div>
      </div>

      {/* Partial payment error */}
      {error && (
        <div className="flex items-start gap-2.5 bg-red-50 border border-red-200 rounded-lg px-4 py-3">
          <AlertCircle size={16} className="text-red-500 shrink-0 mt-0.5" />
          <p className="text-sm text-red-700">{error}</p>
        </div>
      )}

      {/* Amount */}
      <div>
        <label className="block text-xs font-semibold text-gray-600 mb-1.5">
          Amount <span className="text-red-500">*</span>
        </label>
        <div className="relative">
          <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 text-sm">₹</span>
          <input
            type="number"
            value={form.amount}
            onChange={e => { set('amount', e.target.value); setError('') }}
            className="w-full pl-7 pr-4 py-2 text-sm border border-surface-border rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-blue/30"
          />
        </div>
        {Number(form.amount) > amountDue && (
          <div className="flex items-center gap-2 mt-2 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2">
            <CheckCircle size={13} className="text-emerald-500 shrink-0" />
            <p className="text-xs text-emerald-700">
              Extra {fmt(Number(form.amount) - amountDue)} will be added to customer credit
            </p>
          </div>
        )}
      </div>

      {/* Mode */}
      <div>
        <label className="block text-xs font-semibold text-gray-600 mb-1.5">
          Payment Mode <span className="text-red-500">*</span>
        </label>
        <div className="grid grid-cols-3 gap-2">
          {PAYMENT_MODES.map(m => (
            <button
              key={m}
              onClick={() => set('mode', m)}
              className={`py-2 text-xs font-medium rounded-lg border transition-all ${
                form.mode === m
                  ? 'bg-brand-blue text-white border-brand-blue shadow-sm'
                  : 'bg-white text-gray-600 border-surface-border hover:border-brand-blue/40 hover:bg-brand-blue/5'
              }`}
            >
              {m}
            </button>
          ))}
        </div>
      </div>

      {/* Transaction ID */}
      <div>
        <label className="block text-xs font-semibold text-gray-600 mb-1.5">
          Transaction ID {form.mode !== 'Cash' && <span className="text-red-500">*</span>}
          {form.mode === 'Cash' && <span className="text-gray-400 font-normal ml-1">(optional)</span>}
        </label>
        <input
          type="text"
          placeholder={form.mode === 'Cash' ? 'N/A' : 'Enter transaction / reference ID'}
          value={form.txnId}
          onChange={e => set('txnId', e.target.value)}
          className="w-full px-3 py-2 text-sm border border-surface-border rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-blue/30"
        />
      </div>

      {/* Date */}
      <div>
        <label className="block text-xs font-semibold text-gray-600 mb-1.5">
          Payment Date <span className="text-red-500">*</span>
        </label>
        <input
          type="date"
          value={form.date}
          max={today}
          onChange={e => set('date', e.target.value)}
          className="w-full px-3 py-2 text-sm border border-surface-border rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-blue/30"
        />
      </div>

      {/* Notes */}
      <div>
        <label className="block text-xs font-semibold text-gray-600 mb-1.5">Notes</label>
        <textarea
          rows={2}
          placeholder="Optional notes..."
          value={form.notes}
          onChange={e => set('notes', e.target.value)}
          className="w-full px-3 py-2 text-sm border border-surface-border rounded-lg resize-none focus:outline-none focus:ring-2 focus:ring-brand-blue/30"
        />
      </div>

      <div className="flex gap-2 pt-1">
        <Button variant="secondary" size="sm" onClick={onClose} className="flex-1">Cancel</Button>
        <Button size="sm" onClick={handleSubmit} icon={<CheckCircle size={14} />} className="flex-1">
          Record Payment
        </Button>
      </div>
    </div>
  )
}

// ─── Payment History Tab ────────────────────────────────────────────────────
function PaymentHistory({ payments, allPayments, page, totalPages, pageSize, setPage, setPageSize }) {
  const totals = useMemo(() => {
    const src = allPayments ?? payments
    const byMode = {}
    let total = 0
    src.forEach(p => {
      const nm = normalizeMode(p.mode)
      byMode[nm] = (byMode[nm] || 0) + p.amount
      total += p.amount
    })
    return { byMode, total }
  }, [allPayments, payments])

  return (
    <div className="space-y-4">
      {/* Mode-wise summary */}
      <div className="grid grid-cols-3 gap-3 sm:grid-cols-6">
        {Object.entries(totals.byMode).map(([mode, amt]) => (
          <div key={mode} className="bg-white rounded-xl p-3 border border-surface-border text-center shadow-card">
            <Badge variant={MODE_VARIANT[normalizeMode(mode)] || 'gray'} size="sm">{normalizeMode(mode)}</Badge>
            <p className="text-sm font-bold text-gray-900 mt-2">{fmt(amt)}</p>
          </div>
        ))}
      </div>

      {/* Table */}
      <div className="bg-white rounded-xl shadow-card border border-surface-border overflow-hidden">
        <div className="px-5 py-3.5 border-b border-surface-border flex items-center justify-between">
          <h3 className="text-sm font-semibold text-gray-800">Payment Ledger</h3>
          <span className="text-xs text-gray-500 font-medium">
            Total Collected: <span className="text-emerald-600 font-bold">{fmt(totals.total)}</span>
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-surface-border bg-gray-50/60">
                {['Pay ID', 'Invoice No', 'Customer', 'Amount', 'Mode', 'Transaction ID', 'Date', 'Recorded By'].map(h => (
                  <th key={h} className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wide whitespace-nowrap">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-surface-border">
              {payments.map(p => (
                <tr key={p.id} className="hover:bg-gray-50/70 transition-colors">
                  <td className="px-4 py-3 font-mono text-xs text-gray-500">{p.id}</td>
                  <td className="px-4 py-3 font-mono text-xs text-brand-blue font-semibold">{p.invoiceNo}</td>
                  <td className="px-4 py-3 font-medium text-gray-800 whitespace-nowrap">{p.customerName}</td>
                  <td className="px-4 py-3 font-semibold text-emerald-700">{fmt(p.amount)}</td>
                  <td className="px-4 py-3"><Badge variant={MODE_VARIANT[normalizeMode(p.mode)] || 'gray'} size="sm">{normalizeMode(p.mode)}</Badge></td>
                  <td className="px-4 py-3 font-mono text-xs text-gray-500">{p.txnId}</td>
                  <td className="px-4 py-3 text-xs text-gray-500 whitespace-nowrap">{p.date}</td>
                  <td className="px-4 py-3 text-xs text-gray-600">{p.recordedBy}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {/* Pagination footer */}
        <div className="flex items-center justify-between px-4 py-3 border-t border-surface-border bg-gray-50">
          <div className="flex items-center gap-2">
            <span className="text-xs text-gray-500">Records per page</span>
            <select value={pageSize}
              onChange={e => { setPageSize(Number(e.target.value)); setPage(1) }}
              className="text-xs border border-surface-border rounded-lg px-2 py-1 bg-white text-gray-700 focus:outline-none focus:ring-2 focus:ring-brand-blue/30">
              {[10, 25, 50].map(n => <option key={n} value={n}>{n}</option>)}
            </select>
          </div>
          <span className="text-xs text-gray-500">
            Page {page} of {totalPages} &nbsp;|&nbsp; Total {allPayments.length}
          </span>
          <div className="flex items-center gap-1">
            <button onClick={() => setPage(p => Math.max(1, p - 1))} disabled={page === 1}
              className="px-2.5 py-1 text-xs font-semibold border border-surface-border rounded-lg disabled:opacity-40 hover:bg-white transition-colors bg-gray-50">
              Prev
            </button>
            {Array.from({ length: totalPages }, (_, i) => i + 1).map(p => (
              <button key={p} onClick={() => setPage(p)}
                className={`w-7 h-7 text-xs font-semibold rounded-lg transition-colors ${
                  p === page ? 'bg-brand-blue text-white' : 'border border-surface-border hover:bg-white text-gray-600'
                }`}>
                {p}
              </button>
            ))}
            <button onClick={() => setPage(p => Math.min(totalPages, p + 1))} disabled={page === totalPages}
              className="px-2.5 py-1 text-xs font-semibold border border-surface-border rounded-lg disabled:opacity-40 hover:bg-white transition-colors bg-gray-50">
              Next
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

// ─── Actions Dropdown ───────────────────────────────────────────────────────
const CN_REASONS = ['Billing Error', 'Service Downgrade', 'Promotional Adjustment', 'Service Cancellation', 'Other']

function ActionsDropdown({ row, onToast, onRenew }) {
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const [statusModal, setStatusModal] = useState(null) // 'einvoice' | 'tally' | null
  const [confirmRemove, setConfirmRemove] = useState(false)
  const [cnModal, setCnModal] = useState(false)
  const [cnAmount, setCnAmount] = useState('')
  const [cnReasonType, setCnReasonType] = useState(CN_REASONS[0])
  const [cnReasonText, setCnReasonText] = useState('')
  const ref = useRef(null)
  useEffect(() => {
    const handler = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false) }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [])

  function handleRemove() {
    setOpen(false)
    if ((row.amountPaid || 0) > 0) {
      onToast('Cannot remove: this invoice has recorded payments.')
      return
    }
    setConfirmRemove(true)
  }

  function doRemove() {
    updateInvoice(row.id, { status: 'cancelled' })
    logAudit({ module: 'Billing', action: 'Edit', details: `Invoice ${row.invoiceNo} cancelled by admin` })
    setConfirmRemove(false)
    onToast(`Invoice ${row.invoiceNo} cancelled.`)
  }

  return (
    <>
      <div className="relative" ref={ref}>
        <button
          onClick={() => setOpen(o => !o)}
          className="p-1.5 rounded-lg text-brand-blue hover:bg-brand-blue/10 transition-colors"
        >
          <MoreVertical size={15} />
        </button>
        {open && (
          <div className="absolute right-0 z-50 mt-1 w-44 bg-white border border-surface-border rounded-xl shadow-lg py-1 text-sm">
            <button
              onClick={() => { setOpen(false); navigate(`/billing/invoice/${encodeURIComponent(row.invoiceNo)}`) }}
              className="w-full text-left px-4 py-2 text-gray-700 hover:bg-gray-50 transition-colors text-xs"
            >
              View Invoice
            </button>
            {row.status !== 'paid' && row.status !== 'cancelled' && (
              <button
                onClick={() => { setOpen(false); setCnAmount(''); setCnReasonType(CN_REASONS[0]); setCnReasonText(''); setCnModal(true) }}
                className="w-full text-left px-4 py-2 text-orange-600 hover:bg-orange-50 transition-colors text-xs flex items-center gap-1.5"
              >
                <FileMinus size={12} /> Issue Credit Note
              </button>
            )}
            <button
              onClick={handleRemove}
              className="w-full text-left px-4 py-2 text-red-600 hover:bg-red-50 transition-colors text-xs"
            >
              Remove
            </button>
            <button
              onClick={() => { setOpen(false); onToast('Email sending not connected (demo)') }}
              className="w-full text-left px-4 py-2 text-gray-700 hover:bg-gray-50 transition-colors text-xs"
            >
              Email Invoice
            </button>
            {onRenew && (
              <button
                onClick={() => { setOpen(false); onRenew(row) }}
                className="w-full text-left px-4 py-2 text-brand-blue hover:bg-brand-blue/10 transition-colors text-xs font-medium"
              >
                Renew Subscription
              </button>
            )}
            <div className="border-t border-surface-border my-1" />
            <button
              onClick={() => { setOpen(false); setStatusModal('einvoice') }}
              className="w-full text-left px-4 py-2 text-gray-700 hover:bg-gray-50 transition-colors text-xs"
            >
              e-Invoice Status
            </button>
            <button
              onClick={() => { setOpen(false); setStatusModal('tally') }}
              className="w-full text-left px-4 py-2 text-gray-700 hover:bg-gray-50 transition-colors text-xs"
            >
              Tally Status
            </button>
          </div>
        )}
      </div>

      {/* Confirm Remove Modal */}
      {confirmRemove && (
        <Modal isOpen onClose={() => setConfirmRemove(false)} title="Cancel Invoice">
          <div className="space-y-4 py-2">
            <p className="text-sm text-gray-700">
              Cancel invoice <span className="font-mono font-semibold text-brand-blue">{row.invoiceNo}</span>?
              The invoice will be marked as cancelled and cannot be recovered.
            </p>
            <div className="flex gap-2 pt-1">
              <Button variant="secondary" size="sm" onClick={() => setConfirmRemove(false)} className="flex-1">Back</Button>
              <Button size="sm" onClick={doRemove} className="flex-1 !bg-red-600 hover:!bg-red-700 !border-red-600">Cancel Invoice</Button>
            </div>
          </div>
        </Modal>
      )}

      {/* e-Invoice Status Modal */}
      {statusModal === 'einvoice' && (
        <Modal isOpen onClose={() => setStatusModal(null)} title="e-Invoice Status">
          <div className="space-y-3 py-2">
            <div className="flex items-center justify-between text-sm">
              <span className="text-gray-500 font-medium">Invoice No</span>
              <span className="text-gray-800 font-semibold">{row.invoiceNo}</span>
            </div>
            <div className="flex items-center justify-between text-sm">
              <span className="text-gray-500 font-medium">Customer</span>
              <span className="text-gray-800">{row.customerName}</span>
            </div>
            <div className="flex items-center justify-between text-sm">
              <span className="text-gray-500 font-medium">e-Invoice Status</span>
              <span className={`text-xs font-semibold px-2.5 py-0.5 rounded-full ${row.eInvoiceStatus === 'Generated' ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'}`}>
                {row.eInvoiceStatus}
              </span>
            </div>
          </div>
        </Modal>
      )}

      {/* Tally Status Modal */}
      {statusModal === 'tally' && (
        <Modal isOpen onClose={() => setStatusModal(null)} title="Tally Status">
          <div className="space-y-3 py-2">
            <div className="flex items-center justify-between text-sm">
              <span className="text-gray-500 font-medium">Invoice No</span>
              <span className="text-gray-800 font-semibold">{row.invoiceNo}</span>
            </div>
            <div className="flex items-center justify-between text-sm">
              <span className="text-gray-500 font-medium">Customer</span>
              <span className="text-gray-800">{row.customerName}</span>
            </div>
            <div className="flex items-center justify-between text-sm">
              <span className="text-gray-500 font-medium">Tally Status</span>
              <span className={`text-xs font-semibold px-2.5 py-0.5 rounded-full ${row.tallyStatus === 'Synced' ? 'bg-emerald-100 text-emerald-700' : 'bg-red-100 text-red-700'}`}>
                {row.tallyStatus}
              </span>
            </div>
          </div>
        </Modal>
      )}

      {/* Issue Credit Note Modal */}
      {cnModal && (() => {
        const inv = getInvoices().find(i => i.no === row.invoiceNo)
        const maxCredit = (inv?.totalAmount || row.amount || 0) - (inv?.cnApplied || 0)
        const parsed = parseFloat(cnAmount) || 0
        const valid = parsed > 0 && parsed <= maxCredit
        const reason = cnReasonType === 'Other' ? cnReasonText.trim() : cnReasonType
        function handleIssueCn() {
          if (!valid || !reason) return
          const cn = issueCreditNote({
            invoiceNo: row.invoiceNo,
            reason,
            amount: parsed,
            entityId: row.entityId ?? 1,
            customerId: row.customerId,
            issuedBy: 'Admin User',
          })
          setCnModal(false)
          onToast(`Credit note ${cn.no} issued.`)
          navigate(`/billing/credit-note/${encodeURIComponent(cn.no)}`)
        }
        return (
          <Modal isOpen onClose={() => setCnModal(false)} title="Issue Credit Note">
            <div className="space-y-4 py-1">
              <div className="bg-orange-50 border border-orange-200 rounded-lg px-3 py-2 text-xs text-orange-700">
                Against invoice <span className="font-mono font-semibold">{row.invoiceNo}</span>
                {' '}— max credit: <span className="font-semibold">{fmt(maxCredit)}</span>
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">Credit Amount (₹)</label>
                <input
                  type="number" min="1" max={maxCredit} step="0.01"
                  value={cnAmount}
                  onChange={e => setCnAmount(e.target.value)}
                  placeholder={`Up to ${fmt(maxCredit)}`}
                  className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-orange-300"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">Reason</label>
                <select value={cnReasonType} onChange={e => setCnReasonType(e.target.value)}
                  className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-orange-300 mb-2">
                  {CN_REASONS.map(r => <option key={r}>{r}</option>)}
                </select>
                {cnReasonType === 'Other' && (
                  <input value={cnReasonText} onChange={e => setCnReasonText(e.target.value)}
                    placeholder="Describe reason…"
                    className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-orange-300" />
                )}
              </div>
              <div className="flex gap-2 pt-1">
                <Button variant="secondary" size="sm" onClick={() => setCnModal(false)} className="flex-1">Cancel</Button>
                <Button size="sm" onClick={handleIssueCn}
                  disabled={!valid || !reason}
                  className="flex-1 !bg-orange-600 hover:!bg-orange-700 !border-orange-600 disabled:opacity-50">
                  Issue Credit Note
                </Button>
              </div>
            </div>
          </Modal>
        )
      })()}
    </>
  )
}

// ─── Create Invoice Modal ───────────────────────────────────────────────────
const today = new Date().toISOString().split('T')[0]
const plus15 = new Date(Date.now() + 15 * 24 * 60 * 60 * 1000).toISOString().split('T')[0]

function CreateInvoiceModal({ onClose, onCreated }) {
  const [customerSearch, setCustomerSearch] = useState('')
  const [selectedCustomer, setSelectedCustomer] = useState(null)
  const [ddOpen, setDdOpen] = useState(false)
  const ddRef = useRef(null)

  const [packageId, setPackageId] = useState('')
  const [tenureIndex, setTenureIndex] = useState(0)
  const [selectedAddons, setSelectedAddons] = useState([])

  const [billingPeriod, setBillingPeriod] = useState('')
  const [issueDate, setIssueDate] = useState(today)
  const [dueDate, setDueDate] = useState(plus15)
  const [notes, setNotes] = useState('')

  const [couponExpanded, setCouponExpanded] = useState(false)
  const [couponInput, setCouponInput] = useState('')
  const [appliedCoupon, setAppliedCoupon] = useState(null)
  const [couponError, setCouponError] = useState('')

  const [errors, setErrors] = useState({})

  // Close customer dropdown on outside click
  useEffect(() => {
    const handler = (e) => { if (ddRef.current && !ddRef.current.contains(e.target)) setDdOpen(false) }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [])

  const plans = getPlans().filter(p => p.status === 'Active')
  const selectedPlan = plans.find(p => p.id === packageId) || null
  const selectedTenure = selectedPlan?.tenures?.[tenureIndex] ?? null

  const filteredCustomers = customerSearch.trim()
    ? CUSTOMERS.filter(c =>
        c.name.toLowerCase().includes(customerSearch.toLowerCase()) ||
        (c.phone || '').includes(customerSearch)
      ).slice(0, 8)
    : []

  // ── Totals ──────────────────────────────────────────────────────────────────
  const packagePrice = selectedTenure?.price ?? selectedPlan?.price ?? 0
  const addonsTotal  = MOCK_ADDONS.filter(a => selectedAddons.includes(a.id)).reduce((s, a) => s + a.price, 0)
  const vasLines     = getVasLinesForCustomer(selectedCustomer)
  const vasTotal     = vasLines.reduce((s, l) => s + (l.price || 0), 0)
  const baseAmount   = packagePrice + addonsTotal + vasTotal

  let discountAmount = 0
  if (appliedCoupon) {
    if (appliedCoupon.discountType === 'percentage') {
      discountAmount = Math.round(baseAmount * appliedCoupon.discountValue / 100 * 100) / 100
    } else {
      discountAmount = Math.min(appliedCoupon.discountValue, baseAmount)
    }
  }
  const taxableAmount = baseAmount - discountAmount
  const gstRate       = selectedPlan?.gstRate ?? 18
  const _custEntity   = getActiveCompanyEntities().find(e => e.name === selectedCustomer?.ownership?.entity) ?? getCompanyEntity(1)
  const entityState   = getEntityState(_custEntity)
  const customerState = selectedCustomer?.address?.installState ?? selectedCustomer?.address?.billingState ?? entityState
  const { cgst, sgst, igst, total: totalAmount } = computeGst(taxableAmount, gstRate, entityState, customerState)

  const fmtAmt = (n) => '₹' + Number(n).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

  // ── Coupon ──────────────────────────────────────────────────────────────────
  function handleApplyCoupon() {
    setCouponError('')
    if (!couponInput.trim()) { setCouponError('Enter a coupon code'); return }
    const result = applyCoupon(couponInput.trim(), packageId, 'admin')
    if (!result.valid) {
      setCouponError(result.error)
    } else {
      setAppliedCoupon({ code: couponInput.trim().toUpperCase(), discountType: result.discountType, discountValue: result.value })
      setCouponError('')
    }
  }
  function handleRemoveCoupon() {
    setAppliedCoupon(null)
    setCouponInput('')
    setCouponError('')
  }

  // ── Submit ──────────────────────────────────────────────────────────────────
  function handleSubmit() {
    const errs = {}
    if (!selectedCustomer) errs.customer = 'Select a customer'
    if (!packageId) errs.packageId = 'Select a package'
    if (!billingPeriod.trim()) errs.billingPeriod = 'Enter billing period'
    if (!issueDate) errs.issueDate = 'Select issue date'
    if (!dueDate) errs.dueDate = 'Select due date'
    if (Object.keys(errs).length) { setErrors(errs); return }

    const services = []
    if (selectedPlan) services.push({ name: selectedPlan.name, hsn: selectedPlan.hsnSac ?? '998422', qty: 1, rate: packagePrice })
    MOCK_ADDONS.filter(a => selectedAddons.includes(a.id)).forEach(a => {
      services.push({ name: a.name, hsn: '998422', qty: 1, rate: a.price })
    })
    vasLines.forEach(v => {
      services.push({ name: v.name, hsn: v.hsnSac || '998422', qty: 1, rate: v.price })
    })

    const bpDisplay = billingPeriod
      ? new Date(billingPeriod + '-01').toLocaleString('en-IN', { month: 'long', year: 'numeric' })
      : ''

    const inv = addInvoice({
      customerId:    selectedCustomer.id,
      entityId:      _custEntity?.id ?? 1,
      customerName:  selectedCustomer.name,
      phone:         selectedCustomer.phone || '',
      email:         selectedCustomer.email || '',
      address:       [selectedCustomer.area, selectedCustomer.zone].filter(Boolean).join(', '),
      packageId,
      packageName:   selectedPlan?.name || '',
      services,
      addons:        MOCK_ADDONS.filter(a => selectedAddons.includes(a.id)),
      couponCode:    appliedCoupon?.code || '',
      discountType:  appliedCoupon?.discountType || '',
      discountValue: appliedCoupon?.discountValue || 0,
      discountName:  '',
      discountAmount,
      baseAmount,
      taxableAmount,
      cgst,
      sgst,
      igst,
      totalAmount,
      billingPeriod: bpDisplay,
      issueDate,
      dueDate,
      status:        'pending',
      paymentMode:   '',
      txnId:         '',
      paidOn:        '',
      notes,
    })

    if (appliedCoupon?.code) {
      redeemCoupon(appliedCoupon.code, 'admin')
    }
    onCreated(inv.no)
    onClose()
  }

  const inputCls = (err) => `w-full px-3 py-2 text-sm border rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-brand-blue/30 focus:border-brand-blue ${err ? 'border-red-400' : 'border-surface-border'}`

  return (
    <div className="overflow-y-auto space-y-6" style={{ maxHeight: 'calc(85vh - 80px)' }}>

      {/* ── Section 1: Customer ── */}
      <div className="space-y-3">
        <h3 className="text-xs font-bold text-gray-500 uppercase tracking-wider">Customer Details</h3>
        <div className="space-y-1.5" ref={ddRef}>
          <label className="block text-sm font-medium text-gray-700">Customer <span className="text-red-500">*</span></label>
          <div className="relative">
            <input
              type="text"
              placeholder="Search by name or phone..."
              value={selectedCustomer ? selectedCustomer.name : customerSearch}
              onFocus={() => { if (selectedCustomer) { setSelectedCustomer(null); setCustomerSearch('') }; setDdOpen(true) }}
              onChange={e => { setCustomerSearch(e.target.value); setDdOpen(true); setSelectedCustomer(null); setErrors(v => ({ ...v, customer: '' })) }}
              className={inputCls(errors.customer)}
            />
            {ddOpen && filteredCustomers.length > 0 && (
              <div className="absolute left-0 right-0 top-full mt-1 bg-white border border-surface-border rounded-xl shadow-xl z-50 max-h-52 overflow-y-auto">
                {filteredCustomers.map(c => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => { setSelectedCustomer(c); setCustomerSearch(''); setDdOpen(false); setErrors(v => ({ ...v, customer: '' })) }}
                    className="w-full flex items-center justify-between px-3 py-2.5 hover:bg-gray-50 text-left"
                  >
                    <span className="text-sm font-medium text-gray-800">{c.name}</span>
                    <span className="text-xs text-gray-400 font-mono">{c.phone} · {c.id}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
          {errors.customer && <p className="text-xs text-red-500">{errors.customer}</p>}
          {selectedCustomer && (
            <div className="grid grid-cols-3 gap-3 mt-2">
              <div>
                <label className="block text-xs text-gray-500 mb-1">Phone</label>
                <input readOnly value={selectedCustomer.phone || '—'} className="w-full px-3 py-2 text-sm border border-surface-border rounded-lg bg-gray-50 text-gray-600" />
              </div>
              <div>
                <label className="block text-xs text-gray-500 mb-1">Zone</label>
                <input readOnly value={selectedCustomer.zone || '—'} className="w-full px-3 py-2 text-sm border border-surface-border rounded-lg bg-gray-50 text-gray-600" />
              </div>
              <div>
                <label className="block text-xs text-gray-500 mb-1">Area</label>
                <input readOnly value={selectedCustomer.area || '—'} className="w-full px-3 py-2 text-sm border border-surface-border rounded-lg bg-gray-50 text-gray-600" />
              </div>
            </div>
          )}
        </div>
      </div>

      {/* ── Section 2: Package & Add-ons ── */}
      <div className="space-y-3 border-t border-surface-border pt-5">
        <h3 className="text-xs font-bold text-gray-500 uppercase tracking-wider">Package & Services</h3>
        <div className="space-y-1.5">
          <label className="block text-sm font-medium text-gray-700">Select Package <span className="text-red-500">*</span></label>
          <select
            value={packageId}
            onChange={e => { setPackageId(e.target.value); setTenureIndex(0); setErrors(v => ({ ...v, packageId: '' })) }}
            className={inputCls(errors.packageId)}
          >
            <option value="">— Select a package —</option>
            {plans.map(p => (
              <option key={p.id} value={p.id}>
                {p.name}{p.speed ? ` · ${p.speed}` : ''} · ₹{(p.tenures?.[0]?.price ?? p.price).toLocaleString('en-IN')}/mo
              </option>
            ))}
          </select>
          {errors.packageId && <p className="text-xs text-red-500">{errors.packageId}</p>}
        </div>

        {selectedPlan && (selectedPlan.tenures?.length ?? 0) > 1 && (
          <div className="space-y-1.5">
            <label className="block text-sm font-medium text-gray-700">Tenure</label>
            <select
              value={tenureIndex}
              onChange={e => setTenureIndex(Number(e.target.value))}
              className={inputCls(false)}
            >
              {selectedPlan.tenures.map((t, i) => (
                <option key={i} value={i}>{t.label} · ₹{t.price.toLocaleString('en-IN')}</option>
              ))}
            </select>
          </div>
        )}

        {MOCK_ADDONS.length > 0 && (
          <div className="space-y-1.5">
            <label className="block text-sm font-medium text-gray-700">Add-ons</label>
            <div className="grid grid-cols-2 gap-2">
              {MOCK_ADDONS.map(a => (
                <label key={a.id} className="flex items-center gap-2.5 px-3 py-2 rounded-lg border border-surface-border cursor-pointer hover:bg-gray-50 transition-colors">
                  <input
                    type="checkbox"
                    checked={selectedAddons.includes(a.id)}
                    onChange={e => setSelectedAddons(prev =>
                      e.target.checked ? [...prev, a.id] : prev.filter(x => x !== a.id)
                    )}
                    className="rounded border-gray-300 text-brand-blue focus:ring-brand-blue/30"
                  />
                  <span className="text-sm text-gray-700 flex-1">{a.name}</span>
                  <span className="text-xs font-semibold text-gray-500">₹{a.price}</span>
                </label>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* ── Section 3: Billing Details ── */}
      <div className="space-y-3 border-t border-surface-border pt-5">
        <h3 className="text-xs font-bold text-gray-500 uppercase tracking-wider">Billing Details</h3>
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5 col-span-2 sm:col-span-1">
            <label className="block text-sm font-medium text-gray-700">Billing Period <span className="text-red-500">*</span></label>
            <input
              type="month"
              value={billingPeriod}
              onChange={e => { setBillingPeriod(e.target.value); setErrors(v => ({ ...v, billingPeriod: '' })) }}
              className={inputCls(errors.billingPeriod)}
            />
            {errors.billingPeriod && <p className="text-xs text-red-500">{errors.billingPeriod}</p>}
          </div>
          <div className="space-y-1.5 col-span-2 sm:col-span-1">
            <label className="block text-sm font-medium text-gray-700">Issue Date <span className="text-red-500">*</span></label>
            <input
              type="date"
              value={issueDate}
              onChange={e => { setIssueDate(e.target.value); setErrors(v => ({ ...v, issueDate: '' })) }}
              className={inputCls(errors.issueDate)}
            />
            {errors.issueDate && <p className="text-xs text-red-500">{errors.issueDate}</p>}
          </div>
          <div className="space-y-1.5 col-span-2 sm:col-span-1">
            <label className="block text-sm font-medium text-gray-700">Due Date <span className="text-red-500">*</span></label>
            <input
              type="date"
              value={dueDate}
              min={issueDate}
              onChange={e => { setDueDate(e.target.value); setErrors(v => ({ ...v, dueDate: '' })) }}
              className={inputCls(errors.dueDate)}
            />
            {errors.dueDate && <p className="text-xs text-red-500">{errors.dueDate}</p>}
          </div>
          <div className="space-y-1.5 col-span-2">
            <label className="block text-sm font-medium text-gray-700">Notes</label>
            <textarea
              rows={2}
              placeholder="Optional notes..."
              value={notes}
              onChange={e => setNotes(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-surface-border rounded-lg bg-white resize-none focus:outline-none focus:ring-2 focus:ring-brand-blue/30 focus:border-brand-blue"
            />
          </div>
        </div>
      </div>

      {/* ── Section 4: Invoice Summary ── */}
      {(packageId || selectedAddons.length > 0) && (
        <div className="border border-surface-border rounded-xl overflow-hidden">
          <div className="px-4 py-2.5 bg-gray-50 border-b border-surface-border">
            <p className="text-xs font-bold text-gray-500 uppercase tracking-wider">Invoice Summary</p>
          </div>
          <div className="px-4 py-3 space-y-1.5 text-sm">
            {selectedPlan && (
              <div className="flex justify-between">
                <span className="text-gray-600 truncate pr-4">{selectedPlan.name}{selectedTenure?.label ? ` · ${selectedTenure.label}` : ''}</span>
                <span className="font-mono text-gray-800 shrink-0">{fmtAmt(packagePrice)}</span>
              </div>
            )}
            {MOCK_ADDONS.filter(a => selectedAddons.includes(a.id)).map(a => (
              <div key={a.id} className="flex justify-between">
                <span className="text-gray-600">{a.name}</span>
                <span className="font-mono text-gray-800">{fmtAmt(a.price)}</span>
              </div>
            ))}
            {vasLines.map((v, i) => (
              <div key={`vas-${i}`} className="flex justify-between">
                <span className="text-gray-600">{v.name}</span>
                <span className="font-mono text-gray-800">{fmtAmt(v.price)}</span>
              </div>
            ))}
            <div className="flex justify-between pt-1.5 border-t border-surface-border">
              <span className="text-gray-500">Base Amount</span>
              <span className="font-mono text-gray-800">{fmtAmt(baseAmount)}</span>
            </div>
            {discountAmount > 0 && (
              <div className="flex justify-between">
                <span className="text-emerald-600">Discount (coupon)</span>
                <span className="font-mono text-emerald-600">-{fmtAmt(discountAmount)}</span>
              </div>
            )}
            <div className="flex justify-between">
              <span className="text-gray-500">Taxable Amount</span>
              <span className="font-mono text-gray-800">{fmtAmt(taxableAmount)}</span>
            </div>
            {cgst > 0 && (
              <div className="flex justify-between">
                <span className="text-gray-500">CGST ({gstRate / 2}%)</span>
                <span className="font-mono text-gray-800">{fmtAmt(cgst)}</span>
              </div>
            )}
            {sgst > 0 && (
              <div className="flex justify-between">
                <span className="text-gray-500">SGST ({gstRate / 2}%)</span>
                <span className="font-mono text-gray-800">{fmtAmt(sgst)}</span>
              </div>
            )}
            {igst > 0 && (
              <div className="flex justify-between">
                <span className="text-gray-500">IGST ({gstRate}%)</span>
                <span className="font-mono text-gray-800">{fmtAmt(igst)}</span>
              </div>
            )}
            <div className="flex justify-between pt-1.5 border-t border-surface-border">
              <span className="font-bold text-gray-900">Total Amount</span>
              <span className="font-black font-mono text-gray-900">{fmtAmt(totalAmount)}</span>
            </div>
          </div>
        </div>
      )}

      {/* ── Section 5: Coupon ── */}
      <div className="border-t border-surface-border pt-5">
        <div className="relative group/coupon">
          <button
            type="button"
            onClick={() => setCouponExpanded(v => !v)}
            className="flex items-center gap-2 text-sm font-medium transition-colors text-brand-blue hover:text-brand-blue/80"
          >
            <Tag size={14} />
            {appliedCoupon ? `Coupon applied: ${appliedCoupon.code}` : 'Apply Coupon'}
            <ChevronDown size={14} className={`transition-transform ${couponExpanded ? 'rotate-180' : ''}`} />
          </button>
        </div>
        {couponExpanded && (
          <div className="mt-3 space-y-2">
            {appliedCoupon ? (
              <div className="flex items-center justify-between bg-emerald-50 border border-emerald-200 rounded-lg px-4 py-2.5">
                <span className="text-sm text-emerald-700 font-medium">
                  {appliedCoupon.code} — {appliedCoupon.discountValue}{appliedCoupon.discountType === 'percentage' ? '%' : '₹'} off · Saving {fmtAmt(discountAmount)}
                </span>
                <button
                  type="button"
                  onClick={handleRemoveCoupon}
                  className="text-xs text-red-500 hover:text-red-700 font-semibold ml-3"
                >
                  Remove
                </button>
              </div>
            ) : (
              <div className="flex gap-2">
                <input
                  type="text"
                  placeholder="Enter coupon code"
                  value={couponInput}
                  onChange={e => { setCouponInput(e.target.value.toUpperCase()); setCouponError('') }}
                  className={`flex-1 px-3 py-2 text-sm border rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-brand-blue/30 focus:border-brand-blue ${couponError ? 'border-red-400' : 'border-surface-border'}`}
                />
                <Button size="sm" variant="secondary" onClick={handleApplyCoupon}>Apply</Button>
              </div>
            )}
            {couponError && <p className="text-xs text-red-500">{couponError}</p>}
          </div>
        )}
      </div>

      {/* ── Footer Buttons ── */}
      <div className="flex gap-2 pt-1">
        <Button variant="secondary" size="sm" onClick={onClose} className="flex-1">Cancel</Button>
        <Button size="sm" onClick={handleSubmit} className="flex-1" icon={<CheckCircle size={14} />}>
          Create Invoice
        </Button>
      </div>
    </div>
  )
}

// ─── Process Renewals Modal ─────────────────────────────────────────────────
function _addDays(dateStr, n) {
  const d = new Date(dateStr)
  d.setDate(d.getDate() + n)
  return d.toISOString().slice(0, 10)
}

function computeRenewalRows() {
  const today = new Date().toISOString().slice(0, 10)
  const { gracePeriodDays = 2 } = getBillingSettings()
  const { dueDays = 7 } = getGeneralSettings()
  const earliest = _addDays(today, -gracePeriodDays)
  const latest = _addDays(today, 3)
  return getAllCustomers()
    .filter(c => {
      if (!(c.autoRenew ?? (c.billingType !== 'Postpaid'))) return false
      if ((c.billingType ?? 'Prepaid') === 'Postpaid') return false
      const expiry = c.billingType === 'Advance' ? c.advancePaidUntil : c.expiry
      if (!expiry) return false
      return expiry >= earliest && expiry <= latest
    })
    .map(c => {
      const expiry = c.billingType === 'Advance' ? c.advancePaidUntil : c.expiry
      const amount = c.subscription?.price ?? 0
      const credit = c.creditBalance ?? 0
      return { customer: c, expiry, amount, credit, dueDays, outcome: credit >= amount ? 'renew' : 'invoice' }
    })
}

function processRenewalRows(rows) {
  const today = new Date().toISOString().slice(0, 10)
  return rows.map(row => {
    const { customer, amount, expiry, dueDays } = row
    const tenureDays = customer.subscription?.tenureDays ?? 30
    const issueDate = today
    const dueDate = _addDays(today, dueDays)
    const taxable = Math.round(amount / 1.18 * 100) / 100
    const gst = Math.round(taxable * 0.09 * 100) / 100
    const invoice = addInvoice({
      customerId: customer.id,
      entityId: 1,
      packageId: customer.subscription?.packageId ?? null,
      packageName: customer.subscription?.packageName ?? customer.plan ?? '',
      issueDate,
      dueDate,
      lines: [{ description: customer.subscription?.packageName ?? customer.plan ?? '', quantity: 1, unitPrice: taxable, amount: taxable, hsnSac: '998422' }],
      taxableAmount: taxable, cgst: gst, sgst: gst, igst: 0,
      amount, totalAmount: amount, status: 'pending',
    })
    if (invoice.status === 'paid') {
      const base = expiry > today ? expiry : today
      const newExpiry = _addDays(base, tenureDays)
      if (customer.billingType === 'Advance') {
        updateCustomer(customer.id, { advancePaidUntil: newExpiry })
      } else {
        updateCustomer(customer.id, { expiry: newExpiry })
      }
      logAudit({ module: 'Billing', action: 'Renewal', details: `Auto-renewed: ${customer.name} (${customer.id}) — ${customer.plan} — ₹${amount} — New expiry: ${newExpiry}`, customerId: customer.id })
      dispatchNotification('invoiceGenerated', customer, { invoice_no: invoice.no, amount: String(amount), due_date: dueDate, plan: customer.plan }, 'Trigger')
      return { ...row, done: 'renewed', newExpiry, invoiceNo: invoice.no }
    } else {
      logAudit({ module: 'Billing', action: 'Invoice Raised', details: `Renewal invoice raised: ${customer.name} (${customer.id}) — ${customer.plan} — ₹${amount} — Due: ${dueDate}`, customerId: customer.id })
      logAudit({ module: 'SMS', action: 'SMS', details: `Your Cityline plan ${customer.plan} has expired. Invoice ${invoice.no} of ₹${amount} is due by ${dueDate}.`, customerId: customer.id })
      dispatchNotification('invoiceGenerated', customer, { invoice_no: invoice.no, amount: String(amount), due_date: dueDate, plan: customer.plan }, 'Trigger')
      return { ...row, done: 'invoiced', invoiceNo: invoice.no, smsSent: true }
    }
  })
}

function ProcessRenewalModal({ onClose }) {
  const [stage, setStage] = useState('preview')
  const [rows] = useState(() => computeRenewalRows())
  const [results, setResults] = useState(null)

  function handleProcess() {
    const r = processRenewalRows(rows)
    setResults(r)
    setStage('done')
  }

  const renewed  = results?.filter(r => r.done === 'renewed').length ?? 0
  const invoiced = results?.filter(r => r.done === 'invoiced').length ?? 0

  return (
    <Modal isOpen title="Process Renewals" onClose={onClose} size="lg">
      {stage === 'preview' ? (
        <div className="space-y-4">
          <p className="text-sm text-gray-500">
            {rows.length === 0
              ? 'No customers are due for renewal right now.'
              : `${rows.length} customer${rows.length !== 1 ? 's' : ''} due for renewal (expiry within 3 days or in grace period).`}
          </p>
          {rows.length > 0 && (
            <div className="overflow-x-auto rounded-lg border border-surface-border">
              <table className="w-full text-sm">
                <thead className="bg-gray-50 text-xs text-gray-500 uppercase tracking-wide">
                  <tr>
                    <th className="px-3 py-2 text-left font-medium">Customer</th>
                    <th className="px-3 py-2 text-left font-medium">Plan</th>
                    <th className="px-3 py-2 text-left font-medium">Expiry</th>
                    <th className="px-3 py-2 text-right font-medium">Amount</th>
                    <th className="px-3 py-2 text-right font-medium">Credit</th>
                    <th className="px-3 py-2 text-left font-medium">Result</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-surface-border">
                  {rows.map(r => (
                    <tr key={r.customer.id} className="bg-white hover:bg-gray-50">
                      <td className="px-3 py-2.5">
                        <div className="font-medium text-gray-800">{r.customer.name}</div>
                        <div className="text-xs text-gray-400">{r.customer.id}</div>
                      </td>
                      <td className="px-3 py-2.5 text-gray-700">{r.customer.plan}</td>
                      <td className="px-3 py-2.5 text-gray-700">{r.expiry}</td>
                      <td className="px-3 py-2.5 text-right text-gray-700">{fmt(r.amount)}</td>
                      <td className="px-3 py-2.5 text-right text-gray-700">{fmt(r.credit)}</td>
                      <td className="px-3 py-2.5">
                        {r.outcome === 'renew'
                          ? <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-700"><CheckCircle2 size={11} />Will renew</span>
                          : <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-amber-100 text-amber-700"><Receipt size={11} />Invoice</span>
                        }
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <div className="flex gap-2 pt-1">
            <Button variant="secondary" size="sm" onClick={onClose} className="flex-1">Cancel</Button>
            {rows.length > 0 && (
              <Button size="sm" icon={<RefreshCw size={14} />} onClick={handleProcess} className="flex-1">
                Confirm & Process {rows.length}
              </Button>
            )}
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 text-center">
              <p className="text-2xl font-bold text-emerald-700">{renewed}</p>
              <p className="text-xs text-emerald-600 mt-1 font-medium">Renewed</p>
            </div>
            <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 text-center">
              <p className="text-2xl font-bold text-amber-700">{invoiced}</p>
              <p className="text-xs text-amber-600 mt-1 font-medium">Invoices Raised</p>
            </div>
          </div>
          <div className="overflow-x-auto rounded-lg border border-surface-border">
            <table className="w-full text-sm">
              <thead className="bg-gray-50 text-xs text-gray-500 uppercase tracking-wide">
                <tr>
                  <th className="px-3 py-2 text-left font-medium">Customer</th>
                  <th className="px-3 py-2 text-left font-medium">Plan</th>
                  <th className="px-3 py-2 text-left font-medium">Invoice</th>
                  <th className="px-3 py-2 text-left font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-surface-border">
                {results.map(r => (
                  <tr key={r.customer.id} className="bg-white hover:bg-gray-50">
                    <td className="px-3 py-2.5">
                      <div className="font-medium text-gray-800">{r.customer.name}</div>
                      <div className="text-xs text-gray-400">{r.customer.id}</div>
                    </td>
                    <td className="px-3 py-2.5 text-gray-700">{r.customer.plan}</td>
                    <td className="px-3 py-2.5 text-xs text-gray-500">{r.invoiceNo}</td>
                    <td className="px-3 py-2.5">
                      {r.done === 'renewed'
                        ? <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-700"><CheckCircle2 size={11} />Renewed → {r.newExpiry}</span>
                        : <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-amber-100 text-amber-700"><Receipt size={11} />Invoice raised{r.smsSent && <span className="ml-1 text-blue-600">· Reminder sent</span>}</span>
                      }
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Button size="sm" onClick={onClose} className="w-full">Done</Button>
        </div>
      )}
    </Modal>
  )
}

// ─── Main Billing Page ──────────────────────────────────────────────────────
export default function Billing() {
  const navigate = useNavigate()
  const location = useLocation()
  const activeTab = location.pathname.includes('tax-invoice') ? 'tax-invoice'
    : location.pathname.includes('payment-history') ? 'payment-history'
    : 'package-recharge'
  const [paymentModal, setPaymentModal] = useState(null)
  const [showCreateModal, setShowCreateModal] = useState(false)
  const [successToast, setSuccessToast] = useState('')
  const [selectedRows, setSelectedRows] = useState([])

  // Live store invoices — all invoices from the store
  const [storeInvoices, setStoreInvoices] = useState(getInvoices)
  useEffect(() => subscribeInvoices(setStoreInvoices), [])

  function handleInvoiceCreated(invoiceNo) {
    showToast(`Invoice ${invoiceNo} created successfully.`)
  }

  function showToast(msg) {
    setSuccessToast(msg)
    setTimeout(() => setSuccessToast(''), 4000)
  }
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [quickStatus, setQuickStatus] = useState('All')
  const [search, setSearch] = useState('')

  // Per-tab pagination
  const [prPage, setPrPage] = useState(1)
  const [prPageSize, setPrPageSize] = useState(10)
  const [tiPage, setTiPage] = useState(1)
  const [tiPageSize, setTiPageSize] = useState(10)
  const [phPage, setPhPage] = useState(1)
  const [phPageSize, setPhPageSize] = useState(10)

  // Drawer filter state
  const [fDateFrom, setFDateFrom] = useState('')
  const [fDateTo, setFDateTo] = useState('')
  const [fCreatedBy, setFCreatedBy] = useState('')
  const [fZone, setFZone] = useState('')
  const [fStatus, setFStatus] = useState('')
  const [fPackage, setFPackage] = useState('')
  const [fRechargeStatus, setFRechargeStatus] = useState('')
  const [fArea, setFArea] = useState('')
  const [fReseller, setFReseller] = useState('Cityline Networks P...')
  const [fDiscount, setFDiscount] = useState('')
  const [fBox, setFBox] = useState('')
  const [fEntity, setFEntity] = useState('')
  const [renewRow, setRenewRow] = useState(null)
  const [renewDone, setRenewDone] = useState(null)
  const [showRenewalModal, setShowRenewalModal] = useState(false)

  const clearAllFilters = () => {
    setFDateFrom(''); setFDateTo(''); setFCreatedBy('')
    setFZone(''); setFStatus(''); setFPackage(''); setFRechargeStatus('')
    setFArea(''); setFReseller('Cityline Networks P...'); setFDiscount(''); setFBox('')
    setFEntity('')
  }

  const filterCount = [fDateFrom, fDateTo, fCreatedBy, fZone, fStatus, fPackage, fRechargeStatus, fArea, fDiscount, fBox, fEntity]
    .filter(Boolean).length + (fReseller !== 'Cityline Networks P...' ? 1 : 0)

  // All payments for Payment History tab
  const [allPayments, setAllPayments] = useState(getPayments)
  useEffect(() => subscribePayments(setAllPayments), [])

  const normalizedPayments = useMemo(() => {
    const custMap = Object.fromEntries(CUSTOMERS.map(c => [c.id, c.name]))
    return allPayments.map(p => ({
      id: p.id,
      invoiceNo: p.invoiceNo || (p.invoiceNos?.[0] ?? '—'),
      customerName: custMap[p.customerId] || p.customerId || '—',
      amount: p.amount ?? p.paid ?? p.total ?? 0,
      mode: p.mode || '—',
      txnId: p.orderNo || p.txnId || (Number(p.chequeBCh) ? String(p.chequeBCh) : '') || '—',
      date: p.paymentDate || (p.date ? p.date.slice(0, 10) : '—'),
      recordedBy: p.addBy || 'System',
    }))
  }, [allPayments])

  const _todayISO = new Date().toISOString().split('T')[0]

  const allRows = useMemo(() => {
    return storeInvoices.map(inv => ({
      id: inv.no,
      userId: inv.customerId,
      customerId: inv.customerId,
      userLink: 'CNPL_B2C',
      customerName: inv.customerName,
      invoiceNo: inv.no,
      package: inv.packageName,
      amount: inv.totalAmount,
      amountPaid: inv.amountPaid || 0,
      cgst: inv.cgst || 0,
      sgst: inv.sgst || 0,
      status: (inv.status === 'pending' && inv.dueDate && inv.dueDate < _todayISO) ? 'overdue' : inv.status,
      adminAmount: inv.totalAmount,
      resellerAmount: 0,
      invoiceDate: inv.createdAt
        ? new Date(inv.createdAt).toLocaleString('en-IN', { dateStyle: 'short', timeStyle: 'short' })
        : inv.issueDate,
      durationFrom: inv.issueDate,
      durationTo: inv.dueDate,
      addedBy: 'Manual',
      comment: inv.notes || '',
      rechargeInternet: 'success',
      rechargeOtt: 'success',
      rechargeIptv: 'success',
      eInvoiceStatus: 'Pending',
      tallyStatus: 'Not Synced',
      discountAmount: inv.discountAmount || 0,
      entityId: inv.entityId ?? null,
    }))
  }, [storeInvoices])

  const filteredRows = useMemo(() => {
    let rows = allRows
    // Quick status filter
    if (quickStatus !== 'All') {
      const qs = quickStatus.toLowerCase()
      rows = rows.filter(r => r.status === qs)
    }
    // Drawer status filter
    if (fStatus) {
      rows = rows.filter(r => r.status === fStatus.toLowerCase())
    }
    // Date range filter (durationFrom = inv.issueDate as YYYY-MM-DD)
    if (fDateFrom) rows = rows.filter(r => r.durationFrom >= fDateFrom)
    if (fDateTo)   rows = rows.filter(r => r.durationFrom <= fDateTo)
    // Package filter
    if (fPackage) rows = rows.filter(r => r.package === fPackage)
    // Entity filter
    if (fEntity) rows = rows.filter(r => String(r.entityId) === fEntity)
    // Search
    if (search.trim()) {
      const q = search.trim().toLowerCase()
      rows = rows.filter(r =>
        (r.customerName || '').toLowerCase().includes(q) ||
        (r.userId || '').toLowerCase().includes(q) ||
        (r.invoiceNo || '').toLowerCase().includes(q)
      )
    }
    return rows
  }, [search, quickStatus, fStatus, fDateFrom, fDateTo, fPackage, fEntity, allRows])

  const stats = useMemo(() => ({
    total:     filteredRows.reduce((s, r) => s + (r.amount || 0), 0),
    collected: filteredRows.filter(r => r.status === 'paid').reduce((s, r) => s + (r.amount || 0), 0),
    pending:   filteredRows.filter(r => r.status === 'pending' || r.status === 'partially_paid').reduce((s, r) => s + (r.amount || 0), 0),
    overdue:   filteredRows.filter(r => r.status === 'overdue').reduce((s, r) => s + (r.amount || 0), 0),
    gst:       filteredRows.filter(r => r.status === 'paid').reduce((s, r) => s + (r.cgst || 0) + (r.sgst || 0), 0),
  }), [filteredRows])

  // Pagination derived values for invoice tabs
  const page     = activeTab === 'tax-invoice' ? tiPage     : prPage
  const pageSize = activeTab === 'tax-invoice' ? tiPageSize : prPageSize
  const setPage     = activeTab === 'tax-invoice' ? setTiPage     : setPrPage
  const setPageSize = activeTab === 'tax-invoice' ? setTiPageSize : setPrPageSize
  const totalPages  = Math.max(1, Math.ceil(filteredRows.length / pageSize))
  const safePage    = Math.min(page, totalPages)
  const pagedRows   = filteredRows.slice((safePage - 1) * pageSize, safePage * pageSize)

  // Payment History pagination
  const phTotalPages = Math.max(1, Math.ceil(normalizedPayments.length / phPageSize))
  const phSafePage   = Math.min(phPage, phTotalPages)
  const pagedPayments = normalizedPayments.slice((phSafePage - 1) * phPageSize, phSafePage * phPageSize)

  const allSelected = selectedRows.length === pagedRows.length && pagedRows.length > 0
  const toggleAll = () => setSelectedRows(allSelected ? [] : pagedRows.map(r => r.id))
  const toggleRow = (id) => setSelectedRows(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id])

  const drawerSelectCls = 'w-full appearance-none text-sm border border-surface-border rounded-lg pl-3 pr-8 py-2.5 bg-white focus:outline-none focus:ring-2 focus:ring-brand-blue/30 focus:border-brand-blue text-gray-700 cursor-pointer'
  const drawerInputCls  = 'w-full text-sm border border-surface-border rounded-lg px-3 py-2.5 bg-white focus:outline-none focus:ring-2 focus:ring-brand-blue/30 focus:border-brand-blue text-gray-700'

  const statusTabs = ['All', 'Paid', 'Pending', 'Overdue']

  return (
    <div className="p-6 space-y-5">
      {/* Header */}
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-gray-900">Billing & Invoices</h1>
          <p className="text-sm text-gray-500 mt-0.5">Manage invoices, collections and payment records</p>
        </div>
        <div className="flex gap-2 shrink-0">
          <Button variant="secondary" size="sm" icon={<RefreshCw size={14} />} onClick={() => setShowRenewalModal(true)}>Process Renewals</Button>
          <Button variant="secondary" size="sm" icon={<Download size={14} />}>Export</Button>
          <button
            onClick={() => setDrawerOpen(true)}
            className={`relative flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium rounded-lg border transition-all ${
              filterCount > 0
                ? 'border-brand-blue bg-brand-blue/5 text-brand-blue'
                : 'border-surface-border bg-white text-gray-600 hover:bg-gray-50'
            }`}
          >
            <Filter size={14} />
            Filters
            {filterCount > 0 && (
              <span className="absolute -top-1.5 -right-1.5 w-4 h-4 flex items-center justify-center bg-brand-blue text-white text-[10px] font-bold rounded-full">
                {filterCount}
              </span>
            )}
          </button>
          <Button size="sm" icon={<Plus size={14} />} onClick={() => setShowCreateModal(true)}>New Invoice</Button>
        </div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-5 gap-3">
        {[
          { label: 'Total Billed (May)', value: fmt(stats.total), icon: <Receipt size={16} />, color: 'text-gray-900', bg: 'bg-gray-50' },
          { label: 'Collected', value: fmt(stats.collected), icon: <CheckCircle size={16} />, color: 'text-emerald-600', bg: 'bg-emerald-50' },
          { label: 'Pending', value: fmt(stats.pending), icon: <Clock size={16} />, color: 'text-amber-600', bg: 'bg-amber-50' },
          { label: 'Overdue', value: fmt(stats.overdue), icon: <AlertTriangle size={16} />, color: 'text-red-500', bg: 'bg-red-50' },
          { label: 'GST Collected', value: fmt(stats.gst), icon: <TrendingUp size={16} />, color: 'text-brand-blue', bg: 'bg-brand-blue/5' },
        ].map(s => (
          <div key={s.label} className="bg-white rounded-xl p-4 shadow-card border border-surface-border">
            <div className="flex items-center justify-between mb-2">
              <p className="text-xs text-gray-500 font-medium">{s.label}</p>
              <span className={`w-7 h-7 rounded-lg ${s.bg} flex items-center justify-center ${s.color}`}>{s.icon}</span>
            </div>
            <p className={`text-xl font-bold ${s.color}`}>{s.value}</p>
          </div>
        ))}
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-1 border-b border-surface-border">
        {[
          { key: 'package-recharge',  label: 'Package Recharge', path: '/billing/package-recharge',  icon: <Receipt size={13} /> },
          { key: 'tax-invoice',       label: 'Tax Invoice',       path: '/billing/tax-invoice',       icon: <FileText size={13} /> },
          { key: 'payment-history',   label: 'Payment History',   path: '/billing/payment-history',   icon: <History size={13} /> },
        ].map(t => (
          <button
            key={t.key}
            onClick={() => navigate(t.path)}
            className={`flex items-center gap-1.5 px-4 py-2.5 text-sm font-medium border-b-2 transition-colors -mb-px ${
              activeTab === t.key
                ? 'border-brand-blue text-brand-blue'
                : 'border-transparent text-gray-500 hover:text-gray-700'
            }`}
          >
            {t.icon}{t.label}
          </button>
        ))}
      </div>

      {activeTab === 'payment-history' ? (
        <PaymentHistory
          payments={pagedPayments}
          allPayments={normalizedPayments}
          page={phSafePage} totalPages={phTotalPages} pageSize={phPageSize}
          setPage={setPhPage} setPageSize={setPhPageSize}
        />
      ) : (
        <>
          {/* ── Search + Quick filters (same row) ── */}
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
              <input
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder="Search by customer name or ID..."
                className="pl-9 pr-4 py-2 text-sm border border-surface-border rounded-lg bg-white w-full focus:outline-none focus:ring-2 focus:ring-brand-blue/30 focus:border-brand-blue placeholder-gray-400"
              />
            </div>
            <div className="flex gap-1 shrink-0">
              {statusTabs.map(s => (
                <button
                  key={s}
                  onClick={() => setQuickStatus(s)}
                  className={`px-3 py-1.5 text-xs rounded-lg font-medium transition-colors ${
                    quickStatus === s
                      ? 'bg-brand-blue text-white shadow-sm'
                      : 'bg-white border border-surface-border text-gray-500 hover:bg-gray-50'
                  }`}
                >
                  {s}
                </button>
              ))}
            </div>
          </div>

          {/* ── Table ── */}
          <div className="bg-white rounded-xl shadow-card border border-surface-border overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm min-w-[1300px]">
                <thead>
                  <tr className="border-b border-surface-border bg-gray-50/60">
                    <th className="px-3 py-3 w-8">
                      <input type="checkbox" checked={allSelected} onChange={toggleAll} className="rounded border-gray-300 cursor-pointer" />
                    </th>
                    <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wide whitespace-nowrap">RECHARGE STATUS</th>
                    <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wide whitespace-nowrap">USER/LINK ID</th>
                    {activeTab === 'tax-invoice' && (
                      <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wide whitespace-nowrap">INVOICE</th>
                    )}
                    {['PACKAGE', 'AMOUNT', 'DISCOUNT', 'INVOICE DATE', 'DURATION', 'ADDED', 'COMMENT', 'ACTIONS'].map(h => (
                      <th key={h} className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wide whitespace-nowrap">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-surface-border">
                  {pagedRows.map((row) => (
                    <tr key={row.id} className="hover:bg-gray-50/70 transition-colors">
                      <td className="px-3 py-3">
                        <input type="checkbox" checked={selectedRows.includes(row.id)} onChange={() => toggleRow(row.id)} className="rounded border-gray-300 cursor-pointer" />
                      </td>
                      <td className="px-6 py-3">
                        <RechargeStatusMiniTable internet={row.rechargeInternet} ott={row.rechargeOtt} iptv={row.rechargeIptv} />
                      </td>
                      <td className="px-6 py-3">
                        <a href="#" className="text-xs text-brand-blue font-semibold hover:underline">{row.userId}({row.userLink})</a>
                        <p className="text-xs text-gray-500 mt-0.5">{row.customerName}</p>
                      </td>
                      {activeTab === 'tax-invoice' && (
                        <td className="px-6 py-3">
                          <button
                            onClick={() => navigate(`/billing/invoice/${encodeURIComponent(row.invoiceNo)}`)}
                            className="text-xs text-brand-blue font-semibold hover:underline whitespace-nowrap text-left"
                          >
                            {row.invoiceNo}
                          </button>
                        </td>
                      )}
                      <td className="px-6 py-3 text-xs text-gray-700 max-w-[160px]">
                        <span className="line-clamp-2">{row.package}</span>
                      </td>
                      <td className="px-6 py-3">
                        <span className="inline-block bg-emerald-100 text-emerald-800 text-xs font-bold px-2 py-0.5 rounded">{row.amount}</span>
                      </td>
                      <td className="px-6 py-3 text-xs whitespace-nowrap">
                        {row.discountAmount > 0
                          ? <span className="text-emerald-600 font-semibold">-₹{Number(row.discountAmount).toLocaleString('en-IN')}</span>
                          : <span className="text-gray-400">—</span>
                        }
                      </td>
                      <td className="px-6 py-3 text-xs text-gray-500 whitespace-nowrap">{row.invoiceDate}</td>
                      <td className="px-6 py-3 text-xs text-gray-500 whitespace-nowrap">
                        {row.durationFrom}<br />{row.durationTo}
                      </td>
                      <td className="px-6 py-3 text-xs text-gray-600 whitespace-nowrap">{row.addedBy}</td>
                      <td className="px-6 py-3 text-xs text-gray-400">{row.comment || '—'}</td>
                      <td className="px-6 py-3">
                        <ActionsDropdown row={row} onToast={showToast} onRenew={activeTab === 'package-recharge' ? (r) => { setRenewRow(r); setRenewDone(null) } : undefined} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {/* Pagination footer */}
            <div className="flex items-center justify-between px-4 py-3 border-t border-surface-border bg-gray-50">
              <div className="flex items-center gap-2">
                <span className="text-xs text-gray-500">Records per page</span>
                <select value={pageSize}
                  onChange={e => { setPageSize(Number(e.target.value)); setPage(1) }}
                  className="text-xs border border-surface-border rounded-lg px-2 py-1 bg-white text-gray-700 focus:outline-none focus:ring-2 focus:ring-brand-blue/30">
                  {[10, 25, 50].map(n => <option key={n} value={n}>{n}</option>)}
                </select>
              </div>
              <span className="text-xs text-gray-500">
                Page {safePage} of {totalPages} &nbsp;|&nbsp; Total {filteredRows.length}
              </span>
              <div className="flex items-center gap-1">
                <button onClick={() => setPage(p => Math.max(1, p - 1))} disabled={safePage === 1}
                  className="px-2.5 py-1 text-xs font-semibold border border-surface-border rounded-lg disabled:opacity-40 hover:bg-white transition-colors bg-gray-50">
                  Prev
                </button>
                {Array.from({ length: totalPages }, (_, i) => i + 1).map(p => (
                  <button key={p} onClick={() => setPage(p)}
                    className={`w-7 h-7 text-xs font-semibold rounded-lg transition-colors ${
                      p === safePage ? 'bg-brand-blue text-white' : 'border border-surface-border hover:bg-white text-gray-600'
                    }`}>
                    {p}
                  </button>
                ))}
                <button onClick={() => setPage(p => Math.min(totalPages, p + 1))} disabled={safePage === totalPages}
                  className="px-2.5 py-1 text-xs font-semibold border border-surface-border rounded-lg disabled:opacity-40 hover:bg-white transition-colors bg-gray-50">
                  Next
                </button>
              </div>
            </div>
          </div>
        </>
      )}

      {/* ── Filter Drawer ── */}
      <div
        className={`fixed inset-0 z-50 transition-opacity duration-300 ${drawerOpen ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'}`}
      >
        <div className="absolute inset-0 bg-black/30" onClick={() => setDrawerOpen(false)} />
        <div
          className={`absolute right-0 top-0 h-full w-80 bg-white shadow-2xl flex flex-col transition-transform duration-300 ease-in-out ${
            drawerOpen ? 'translate-x-0' : 'translate-x-full'
          }`}
        >
          {/* Header */}
          <div className="flex items-center justify-between px-5 py-4 border-b border-surface-border shrink-0">
            <div className="flex items-center gap-2">
              <Filter size={15} className="text-brand-blue" />
              <h2 className="text-sm font-bold text-gray-900">Filters</h2>
              {filterCount > 0 && (
                <span className="px-1.5 py-0.5 bg-brand-blue/10 text-brand-blue text-[10px] font-bold rounded-full">
                  {filterCount} active
                </span>
              )}
            </div>
            <button
              onClick={() => setDrawerOpen(false)}
              className="w-7 h-7 flex items-center justify-center rounded-lg text-gray-400 hover:text-gray-700 hover:bg-gray-100 transition-colors"
            >
              <X size={15} />
            </button>
          </div>

          {/* Scrollable body */}
          <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5">

            {/* Date From */}
            <div>
              <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">Date From</label>
              <input type="date" value={fDateFrom} onChange={e => setFDateFrom(e.target.value)} className={drawerInputCls} />
            </div>

            {/* Date To */}
            <div>
              <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">Date To</label>
              <input type="date" value={fDateTo} onChange={e => setFDateTo(e.target.value)} className={drawerInputCls} />
            </div>

            {/* Created By */}
            <div>
              <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">Created By</label>
              <div className="relative">
                <select value={fCreatedBy} onChange={e => setFCreatedBy(e.target.value)} className={drawerSelectCls}>
                  <option value="">Please Select</option>
                </select>
                <ChevronDown size={13} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
              </div>
            </div>

            {/* Select Server/Zone */}
            <div>
              <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">Select Server/Radius</label>
              <div className="relative">
                <select value={fZone} onChange={e => setFZone(e.target.value)} className={drawerSelectCls}>
                  <option value="">Please Select</option>
                </select>
                <ChevronDown size={13} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
              </div>
            </div>

            {/* Status */}
            <div>
              <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">Status</label>
              <div className="relative">
                <select value={fStatus} onChange={e => setFStatus(e.target.value)} className={drawerSelectCls}>
                  <option value="">All</option>
                  <option>Paid</option>
                  <option>Pending</option>
                  <option>Overdue</option>
                </select>
                <ChevronDown size={13} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
              </div>
            </div>

            {/* Select Package */}
            <div>
              <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">Select Package</label>
              <div className="relative">
                <select value={fPackage} onChange={e => setFPackage(e.target.value)} className={drawerSelectCls}>
                  <option value="">All Packages</option>
                  {getPlans().map(p => (
                    <option key={p.id} value={p.name}>{p.name}</option>
                  ))}
                </select>
                <ChevronDown size={13} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
              </div>
            </div>

            {/* Company Entity */}
            <div>
              <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">Company Entity</label>
              <div className="relative">
                <select value={fEntity} onChange={e => setFEntity(e.target.value)} className={drawerSelectCls}>
                  <option value="">All Entities</option>
                  {getActiveCompanyEntities().map(e => (
                    <option key={e.id} value={String(e.id)}>{e.name}</option>
                  ))}
                </select>
                <ChevronDown size={13} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
              </div>
            </div>

            {/* Recharge Status */}
            <div>
              <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">Recharge Status</label>
              <div className="relative">
                <select value={fRechargeStatus} onChange={e => setFRechargeStatus(e.target.value)} className={drawerSelectCls}>
                  <option value="">Please Select</option>
                </select>
                <ChevronDown size={13} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
              </div>
            </div>

            {/* Select Area */}
            <div>
              <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">Select Area</label>
              <div className="relative">
                <select value={fArea} onChange={e => setFArea(e.target.value)} className={drawerSelectCls}>
                  <option value="">Please Select</option>
                </select>
                <ChevronDown size={13} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
              </div>
            </div>

            {/* Select Reseller */}
            <div>
              <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">Select Reseller</label>
              <div className="relative">
                <select value={fReseller} onChange={e => setFReseller(e.target.value)} className={drawerSelectCls}>
                  <option value="Cityline Networks P...">Cityline Networks P...</option>
                </select>
                <ChevronDown size={13} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
              </div>
            </div>

            {/* Discount */}
            <div>
              <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">Discount</label>
              <div className="relative">
                <select value={fDiscount} onChange={e => setFDiscount(e.target.value)} className={drawerSelectCls}>
                  <option value="">Please Select</option>
                </select>
                <ChevronDown size={13} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
              </div>
            </div>

            {/* Select Box */}
            <div>
              <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">Select Box</label>
              <div className="relative">
                <select value={fBox} onChange={e => setFBox(e.target.value)} className={drawerSelectCls}>
                  <option value="">Please Select</option>
                </select>
                <ChevronDown size={13} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
              </div>
            </div>

          </div>

          {/* Sticky footer */}
          <div className="shrink-0 px-5 py-4 border-t border-surface-border bg-gray-50 flex items-center gap-3">
            <button
              onClick={clearAllFilters}
              className="flex-1 py-2.5 text-sm font-semibold text-red-500 hover:text-red-700 border border-red-200 hover:border-red-300 rounded-xl transition-colors bg-white"
            >
              Clear All Filters
            </button>
            <button
              onClick={() => setDrawerOpen(false)}
              className="flex-1 py-2.5 text-sm font-semibold text-white bg-brand-blue hover:bg-brand-blue/90 rounded-xl transition-colors shadow-sm"
            >
              Apply Filters
            </button>
          </div>
        </div>
      </div>

      {/* Record Payment Modal */}
      <Modal
        isOpen={!!paymentModal}
        onClose={() => setPaymentModal(null)}
        title="Record Payment"
        size="md"
      >
        {paymentModal && <RecordPaymentModal invoice={paymentModal} onClose={() => setPaymentModal(null)} />}
      </Modal>

      {/* Create Invoice Modal */}
      <Modal
        isOpen={showCreateModal}
        onClose={() => setShowCreateModal(false)}
        title="Create Invoice"
        size="lg"
      >
        <CreateInvoiceModal
          onClose={() => setShowCreateModal(false)}
          onCreated={handleInvoiceCreated}
        />
      </Modal>

      {/* Process Renewals Modal */}
      {showRenewalModal && (
        <ProcessRenewalModal onClose={() => setShowRenewalModal(false)} />
      )}

      {/* Renew Subscription Modal (package-recharge tab) */}
      {renewRow && (
        <Modal isOpen onClose={() => { setRenewRow(null); setRenewDone(null) }} title="Renew Subscription" size="sm">
          {renewDone ? (
            <div className="space-y-4 py-2">
              <div className="flex items-center gap-2 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-3">
                <CheckCircle2 size={16} className="text-emerald-500 shrink-0" />
                <div>
                  <p className="text-sm font-semibold text-emerald-800">Renewed successfully</p>
                  <p className="text-xs text-emerald-700 mt-0.5">Invoice {renewDone.invoice?.no} · New expiry: {renewDone.newExpiry}</p>
                </div>
              </div>
              {renewDone.hasUnpaid && (
                <p className="text-xs text-amber-600 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                  Note: this customer has other unpaid invoices.
                </p>
              )}
              <Button size="sm" className="w-full" onClick={() => { setRenewRow(null); setRenewDone(null) }}>Close</Button>
            </div>
          ) : (
            <div className="space-y-4 py-2">
              <p className="text-sm text-gray-700">Renew subscription for <span className="font-semibold text-brand-blue">{renewRow.customerId}</span>?</p>
              <p className="text-xs text-gray-500">Package: {renewRow.package}</p>
              <div className="flex gap-2 pt-1">
                <Button variant="secondary" size="sm" onClick={() => setRenewRow(null)} className="flex-1">Cancel</Button>
                <Button size="sm" className="flex-1" onClick={() => {
                  const result = renewSubscription(renewRow.customerId, {})
                  if (result.error) { showToast(result.error); setRenewRow(null) }
                  else setRenewDone(result)
                }}>Confirm Renew</Button>
              </div>
            </div>
          )}
        </Modal>
      )}

      {/* Success Toast */}
      {successToast && (
        <div className="fixed bottom-6 right-6 z-[60] flex items-center gap-3 bg-gray-900 text-white text-sm font-medium px-4 py-3 rounded-xl shadow-2xl">
          <CheckCircle2 size={16} className="text-emerald-400 shrink-0" />
          {successToast}
          <button onClick={() => setSuccessToast('')} className="ml-2 text-white/60 hover:text-white">
            <X size={14} />
          </button>
        </div>
      )}
    </div>
  )
}
