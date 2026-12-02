import { useState } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { ChevronRight, CheckCircle } from 'lucide-react'
import { getOutstandingInvoices } from '../data/invoicesStore'
import { recordPayment } from '../data/paymentsStore'
import { logAudit } from '../data/auditLogStore'
import { PAYMENT_MODES } from '../data/paymentModes'
import { getAllCustomers } from '../data/customersData'
import { dispatchNotification } from '../utils/notificationDispatch'

const inp = "w-full border border-gray-200 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#0A8DCD]/30"
const disabledInp = "w-full border border-gray-200 rounded-lg px-3 py-2.5 text-sm bg-gray-50 text-gray-500 focus:outline-none cursor-not-allowed"

export default function AddPayment() {
  const { customerId } = useParams()
  const navigate = useNavigate()
  const today = new Date().toISOString().slice(0, 10)

  // Invoices are still a single shared list, not per-customer (see
  // invoicesStore.js's comment) — same pre-existing limitation as the rest
  // of Finance's mock data. This is every currently-outstanding invoice.
  const [outstandingInvoices] = useState(() => getOutstandingInvoices(customerId))
  const [selected, setSelected] = useState(() => new Set(outstandingInvoices.map(inv => inv.no)))
  const dueAmount = outstandingInvoices
    .filter(inv => selected.has(inv.no))
    .reduce((sum, inv) => sum + inv.amount, 0)

  const [form, setForm] = useState({ mode: 'Cash', amount: String(dueAmount), txn: '', comment: '', sms: true, fullAmount: true, proof: null })

  const goBack = () => navigate(`/customers/${customerId}/finance/payments`)

  function toggleInvoice(no) {
    const next = new Set(selected)
    if (next.has(no)) next.delete(no)
    else next.add(no)
    setSelected(next)
    if (form.fullAmount) {
      const newDue = outstandingInvoices.filter(inv => next.has(inv.no)).reduce((sum, inv) => sum + inv.amount, 0)
      setForm(f => ({ ...f, amount: String(newDue) }))
    }
  }

  function handleSubmit() {
    const amountPaid = Number(form.amount) || 0
    const selectedNos = outstandingInvoices.filter(inv => selected.has(inv.no)).map(inv => inv.no)

    const payment = recordPayment({
      customerId,
      amount: amountPaid,
      mode: form.mode,
      invoiceNos: selectedNos.length > 0 ? selectedNos : undefined,
      txnId: form.txn || undefined,
      notes: form.comment.trim() || 'Complete',
    })

    logAudit({
      module: 'Customers',
      action: 'Edit',
      details: `Payment of ₹${amountPaid.toLocaleString('en-IN')} recorded via ${form.mode} for customer ${customerId}${selectedNos.length ? ` — settled ${selectedNos.join(', ')}` : ''} (Receipt ${payment?.receiptNo ?? ''})`,
      customerId,
    })

    const customer = getAllCustomers().find(c => c.id === customerId)
    if (customer) {
      dispatchNotification('paymentReceived', customer, {
        amount: amountPaid.toLocaleString('en-IN'),
        invoice_no: selectedNos.join(', ') || payment?.receiptNo || '',
      }, 'Trigger')
    }

    navigate(`/customers/${customerId}/finance/payments`)
  }

  return (
    <div className="p-6 space-y-6 max-w-4xl mx-auto">
      {/* Breadcrumb */}
      <nav className="flex items-center gap-1 text-sm text-gray-500 flex-wrap">
        <button onClick={() => navigate('/customers')} className="hover:text-[#0A8DCD] transition-colors">Customers</button>
        <ChevronRight size={14} className="text-gray-400" />
        <button onClick={() => navigate(`/customers/${customerId}`)} className="hover:text-[#0A8DCD] transition-colors">{customerId}</button>
        <ChevronRight size={14} className="text-gray-400" />
        <button onClick={() => navigate(`/customers/${customerId}/finance/invoices`)} className="hover:text-[#0A8DCD] transition-colors">Finance</button>
        <ChevronRight size={14} className="text-gray-400" />
        <button onClick={goBack} className="hover:text-[#0A8DCD] transition-colors">Payments</button>
        <ChevronRight size={14} className="text-gray-400" />
        <span className="text-gray-800 font-medium">Add Payment</span>
      </nav>

      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold text-[#0F2744]">Add Payment</h1>
        <p className="text-sm text-gray-500 mt-0.5">Record a new payment for customer {customerId}</p>
      </div>

      {/* Form card */}
      <div className="bg-white rounded-2xl border border-gray-200 shadow-sm p-6 space-y-5">
        {/* Row 1: Receipt No | User Id */}
        <div className="grid grid-cols-2 gap-5">
          {[
            { label: 'Receipt No', value: 'Auto-generated' },
            { label: 'User Id',    value: customerId || '' },
          ].map(f => (
            <div key={f.label}>
              <label className="block text-xs font-medium text-gray-500 mb-1.5">{f.label}</label>
              <input defaultValue={f.value} disabled className={disabledInp} />
            </div>
          ))}
        </div>

        {/* Row 2: Total Amount | Payment Date */}
        <div className="grid grid-cols-2 gap-5">
          {[
            { label: 'Total Amount', value: String(dueAmount) },
            { label: 'Payment Date', value: today   },
          ].map(f => (
            <div key={f.label}>
              <label className="block text-xs font-medium text-gray-500 mb-1.5">{f.label}</label>
              <input defaultValue={f.value} disabled className={disabledInp} />
            </div>
          ))}
        </div>

        {/* Row 3: Payment Mode | Amount to be paid */}
        <div className="grid grid-cols-2 gap-5">
          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1.5">Payment Mode</label>
            <select value={form.mode} onChange={e => setForm(f => ({ ...f, mode: e.target.value }))} className={inp}>
              {PAYMENT_MODES.map(m => <option key={m}>{m}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1.5">Amount to be paid</label>
            <input type="number" value={form.amount}
              onChange={e => setForm(f => ({ ...f, amount: e.target.value, fullAmount: false }))}
              className={inp} />
            {Number(form.amount) > dueAmount && (
              <div className="flex items-center gap-2 mt-2 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2">
                <CheckCircle size={13} className="text-emerald-500 shrink-0" />
                <p className="text-xs text-emerald-700">
                  Extra ₹{(Number(form.amount) - dueAmount).toLocaleString('en-IN', { minimumFractionDigits: 2 })} will be added to customer credit
                </p>
              </div>
            )}
            <label className="flex items-center gap-1.5 mt-2 cursor-pointer">
              <input type="checkbox" checked={form.fullAmount}
                onChange={e => setForm(f => ({ ...f, fullAmount: e.target.checked, amount: e.target.checked ? String(dueAmount) : f.amount }))}
                className="w-3.5 h-3.5 accent-[#0A8DCD]" />
              <span className="text-xs text-gray-500">Full Amount To be Paid</span>
            </label>
          </div>
        </div>

        {/* Row 4: Due Amount | Transaction No */}
        <div className="grid grid-cols-2 gap-5">
          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1.5">Due Amount</label>
            <input value={String(dueAmount)} disabled className={disabledInp} />
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1.5">Transaction No.</label>
            <input value={form.txn} onChange={e => setForm(f => ({ ...f, txn: e.target.value }))}
              placeholder="Transaction / Cheque No." className={inp} />
          </div>
        </div>

        {/* Comment */}
        <div>
          <label className="block text-xs font-medium text-gray-500 mb-1.5">Comment</label>
          <textarea value={form.comment} onChange={e => setForm(f => ({ ...f, comment: e.target.value }))}
            rows={3} placeholder="Add a comment..."
            className="w-full border border-gray-200 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#0A8DCD]/30 resize-none" />
        </div>

        {/* Payment Proof */}
        <div>
          <label className="block text-xs font-medium text-gray-500 mb-1.5">Payment Proof</label>
          <input type="file" onChange={e => setForm(f => ({ ...f, proof: e.target.files[0] }))}
            className="w-full text-sm text-gray-500 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-medium file:bg-gray-100 file:text-gray-600 hover:file:bg-gray-200" />
        </div>

        {/* SMS checkbox */}
        <label className="flex items-center gap-2 cursor-pointer pt-1">
          <input type="checkbox" checked={form.sms} onChange={e => setForm(f => ({ ...f, sms: e.target.checked }))}
            className="w-4 h-4 accent-[#0A8DCD]" />
          <span className="text-sm text-gray-700">SMS</span>
        </label>

        {/* Buttons */}
        <div className="flex justify-end gap-3 pt-2">
          <button onClick={goBack}
            className="px-7 py-2.5 border border-gray-200 rounded-lg text-sm font-medium text-gray-600 hover:bg-gray-50">Skip</button>
          <button onClick={handleSubmit}
            className="px-7 py-2.5 bg-[#0A8DCD] hover:bg-[#0878b0] text-white rounded-lg text-sm font-medium transition-colors">Submit</button>
        </div>
      </div>

      {/* Settle Invoices Table */}
      <div className="bg-white rounded-2xl border border-gray-200 shadow-sm overflow-hidden">
        <div className="px-6 py-4 border-b border-gray-200">
          <p className="text-sm font-semibold text-gray-700">Settle invoices with this payment</p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-gray-50 border-b border-gray-200">
                {['Settle Invoice','Date','Invoice Number','Invoice Amount','Balance Amount','Amount Paid'].map(h => (
                  <th key={h} className="px-4 py-2.5 text-left text-xs font-semibold text-gray-500 uppercase tracking-wide whitespace-nowrap">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {outstandingInvoices.map(inv => (
                <tr key={inv.no} className="hover:bg-gray-50">
                  <td className="px-4 py-3">
                    <input type="checkbox" checked={selected.has(inv.no)} onChange={() => toggleInvoice(inv.no)}
                      className="w-4 h-4 accent-[#0A8DCD]" />
                  </td>
                  <td className="px-4 py-3 text-xs text-gray-600">{inv.date}</td>
                  <td className="px-4 py-3 text-xs text-gray-500">{inv.no}</td>
                  <td className="px-4 py-3 text-xs font-medium text-gray-800">₹{inv.amount.toLocaleString('en-IN')}.00</td>
                  <td className="px-4 py-3">
                    <span className="text-xs font-medium text-gray-800 mr-1.5">₹{inv.amount.toLocaleString('en-IN')}.00</span>
                    <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-red-100 text-red-600">Unpaid</span>
                  </td>
                  <td className="px-4 py-3 text-xs text-gray-600">{selected.has(inv.no) ? inv.amount.toLocaleString('en-IN') : '0'}.00</td>
                </tr>
              ))}
              {outstandingInvoices.length === 0 && (
                <tr><td colSpan={6} className="px-4 py-8 text-center text-gray-400 text-sm">No outstanding invoices.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
