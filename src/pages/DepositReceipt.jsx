import { useParams, useNavigate } from 'react-router-dom'
import { AlertTriangle, Printer, ArrowLeft } from 'lucide-react'
import { logAudit } from '../data/auditLogStore'
import { amountInWords } from '../data/billingData'
import { getCompanyEntity } from '../data/companyEntities'
import { getDeposits } from '../data/securityDepositStore'
import { CUSTOMERS } from '../data/customersData'

const fmt = (n) => '₹' + Number(n).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

function fmtDate(d) {
  if (!d) return '—'
  const dt = new Date(d)
  return isNaN(dt) ? d : dt.toLocaleDateString('en-IN', { day: '2-digit', month: 'long', year: 'numeric' })
}

export default function DepositReceipt() {
  const { depositId } = useParams()
  const navigate = useNavigate()
  const deposit = getDeposits().find(d => d.depositId === decodeURIComponent(depositId))

  if (!deposit) {
    return (
      <div className="p-10 flex flex-col items-center justify-center gap-4 text-center">
        <AlertTriangle size={40} className="text-amber-400" />
        <p className="text-gray-600 font-medium">Deposit receipt not found</p>
        <button
          onClick={() => navigate(-1)}
          className="flex items-center gap-1.5 px-4 py-2 text-sm font-medium border border-gray-200 rounded-lg text-gray-700 hover:bg-gray-50"
        >
          <ArrowLeft size={14} /> Go Back
        </button>
      </div>
    )
  }

  const entity = getCompanyEntity(1)
  const cust = CUSTOMERS.find(c => c.id === deposit.customerId)

  const statusColors = {
    'Held':              'bg-blue-100 text-blue-700',
    'Partially Refunded':'bg-amber-100 text-amber-700',
    'Refunded':          'bg-emerald-100 text-emerald-700',
    'Adjusted':          'bg-purple-100 text-purple-700',
  }

  return (
    <div className="min-h-screen bg-gray-100 py-8 px-4 print:bg-white print:py-0 print:px-0">
      <style>{`
        @media print {
          aside, header { display: none !important; }
          body > #root > div { overflow: visible !important; height: auto !important; }
          body > #root > div > div { margin-left: 0 !important; }
        }
      `}</style>

      {/* Action buttons */}
      <div className="max-w-2xl mx-auto flex justify-between gap-2 mb-3 print:hidden">
        <button
          onClick={() => navigate(-1)}
          className="flex items-center gap-1.5 px-4 py-2 text-sm font-medium border border-gray-200 rounded-lg text-gray-700 hover:bg-gray-50"
        >
          <ArrowLeft size={14} /> Back
        </button>
        <button
          onClick={() => { logAudit({ module: 'Customers', action: 'View', details: `Security deposit receipt ${deposit.depositId} printed for ${deposit.customerId}`, customerId: deposit.customerId }); window.print() }}
          className="flex items-center gap-1.5 px-4 py-2 text-sm font-medium bg-brand-blue text-white rounded-lg hover:bg-brand-blue/90 transition-colors"
        >
          <Printer size={14} /> Print / Download PDF
        </button>
      </div>

      {/* Receipt */}
      <div className="max-w-2xl mx-auto bg-white shadow-lg rounded-xl print:shadow-none print:rounded-none">

        {/* Header */}
        <div className="border-b border-gray-200 px-8 py-6">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h1 className="text-xl font-extrabold text-gray-900">{entity?.name || 'Cityline Networks Pvt Ltd'}</h1>
              {entity?.address && <p className="text-xs text-gray-500 mt-0.5 max-w-xs">{entity.address}</p>}
              {entity?.gstin && <p className="text-xs text-gray-500 mt-0.5">GSTIN: {entity.gstin}</p>}
              {entity?.phone && <p className="text-xs text-gray-500 mt-0.5">{entity.phone}</p>}
            </div>
            <div className="text-right shrink-0">
              <span className="inline-block px-2 py-0.5 text-xs font-bold bg-sky-100 text-sky-700 rounded-full uppercase tracking-wide mb-1">
                Security Deposit Receipt
              </span>
              <p className="text-sm font-bold text-gray-900 font-mono">{deposit.depositId}</p>
              <p className="text-xs text-gray-500 mt-0.5">{fmtDate(deposit.collectedOn)}</p>
            </div>
          </div>
        </div>

        {/* Customer & Deposit Info */}
        <div className="px-8 py-5 grid grid-cols-2 gap-6 border-b border-gray-200">
          <div>
            <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-2">Received From</p>
            <p className="font-semibold text-gray-900">{cust?.name || deposit.customerId}</p>
            {cust?.phone && <p className="text-xs text-gray-500 mt-0.5">{cust.phone}</p>}
            {(cust?.address?.billingAddress || cust?.address?.installAddress) && (
              <p className="text-xs text-gray-500 mt-0.5">{cust.address.billingAddress || cust.address.installAddress}</p>
            )}
            <p className="text-xs text-gray-400 mt-0.5">ID: {deposit.customerId}</p>
          </div>
          <div>
            <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-2">Deposit Details</p>
            <div className="space-y-1.5 text-sm">
              <div className="flex justify-between">
                <span className="text-gray-500">Date</span>
                <span className="font-medium text-gray-800">{fmtDate(deposit.collectedOn)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-500">Mode</span>
                <span className="font-medium text-gray-800">{deposit.mode}</span>
              </div>
              {deposit.referenceNo && (
                <div className="flex justify-between">
                  <span className="text-gray-500">Reference</span>
                  <span className="font-medium text-gray-800 font-mono text-xs">{deposit.referenceNo}</span>
                </div>
              )}
              <div className="flex justify-between">
                <span className="text-gray-500">Collected by</span>
                <span className="text-gray-700">{deposit.collectedBy}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-500">Status</span>
                <span className={`text-xs font-semibold px-1.5 py-0.5 rounded ${statusColors[deposit.status] ?? 'bg-gray-100 text-gray-600'}`}>
                  {deposit.status}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Amount */}
        <div className="px-8 py-5 border-b border-gray-200">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-1">Security Deposit Amount</p>
              <p className="text-3xl font-extrabold text-gray-900">{fmt(deposit.amount)}</p>
              <p className="text-xs text-gray-500 mt-1 italic">{amountInWords(deposit.amount)}</p>
            </div>
          </div>
        </div>

        {/* Refundable notice */}
        <div className="px-8 py-4 border-b border-gray-200 bg-sky-50/60">
          <p className="text-xs text-sky-800 font-medium text-center">
            Refundable as per terms on disconnection / termination
          </p>
          <p className="text-xs text-gray-400 text-center mt-0.5">
            This amount is a security deposit and is not counted as revenue. No GST is applicable.
          </p>
        </div>

        {/* Footer */}
        <div className="px-8 py-4 bg-gray-50 rounded-b-xl print:rounded-none text-center">
          <p className="text-xs text-gray-400">This is a system-generated receipt and does not require a signature.</p>
          {entity?.email && <p className="text-xs text-gray-400 mt-0.5">{entity.email}</p>}
        </div>
      </div>
    </div>
  )
}
