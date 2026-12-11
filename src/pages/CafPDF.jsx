import { useParams, useNavigate } from 'react-router-dom'
import { AlertTriangle, Printer, ArrowLeft } from 'lucide-react'
import { getCompanyEntity } from '../data/companyEntities'
import { getInvoices } from '../data/invoicesStore'
import { CUSTOMERS } from '../data/customersData'
import { getDefaultDocTemplate } from '../data/documentTemplatesStore'
import DocumentRenderer from '../components/documents/DocumentRenderer'

function fmtDate(d) {
  if (!d) return '—'
  const dt = new Date(d)
  return isNaN(dt) ? d : dt.toLocaleDateString('en-IN', { day: '2-digit', month: 'long', year: 'numeric' })
}

function maskId(str) {
  if (!str) return '—'
  const s = String(str).replace(/\s/g, '')
  if (s.length <= 4) return s
  return '*'.repeat(s.length - 4) + s.slice(-4)
}

function generateCafNo(customerId, createdOn) {
  const year = createdOn ? new Date(createdOn).getFullYear() : new Date().getFullYear()
  const seq  = String(typeof customerId === 'number' ? customerId : parseInt(customerId, 10) || 1).padStart(4, '0')
  return `CAF-${year}-${seq}`
}

function LegacyCafLayout({ cust, entity, cafNo, kycId, kycType, planName, activationDate }) {
  return (
    <div className="max-w-2xl mx-auto bg-white shadow-lg rounded-xl print:shadow-none print:rounded-none">
      <div className="border-b border-gray-200 px-8 py-6">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h1 className="text-xl font-extrabold text-gray-900">{entity?.name || 'Cityline Networks Pvt Ltd'}</h1>
            {entity?.address && <p className="text-xs text-gray-500 mt-0.5 max-w-xs">{entity.address}</p>}
            {entity?.gstin && <p className="text-xs text-gray-500 mt-0.5">GSTIN: {entity.gstin}</p>}
          </div>
          <div className="text-right shrink-0">
            <span className="inline-block px-2 py-0.5 text-xs font-bold bg-blue-100 text-brand-blue rounded-full uppercase tracking-wide mb-1">
              Customer Application Form
            </span>
            <p className="text-sm font-bold text-gray-900">{cafNo}</p>
            <p className="text-xs text-gray-500 mt-0.5">{activationDate}</p>
          </div>
        </div>
      </div>
      <div className="px-8 py-5 space-y-4">
        <div className="grid grid-cols-2 gap-6">
          <div>
            <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-2">Customer Details</p>
            <div className="space-y-1 text-sm">
              <p><span className="text-gray-400 w-32 inline-block">Name:</span> <span className="font-semibold">{cust.name}</span></p>
              <p><span className="text-gray-400 w-32 inline-block">Phone:</span> {cust.phone ?? '—'}</p>
              <p><span className="text-gray-400 w-32 inline-block">Email:</span> {cust.email ?? '—'}</p>
              <p><span className="text-gray-400 w-32 inline-block">Address:</span> {cust.address?.installAddress ?? '—'}</p>
            </div>
          </div>
          <div>
            <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-2">Connection Details</p>
            <div className="space-y-1 text-sm">
              <p><span className="text-gray-400 w-32 inline-block">Plan:</span> <span className="font-semibold">{planName}</span></p>
              <p><span className="text-gray-400 w-32 inline-block">Activation:</span> {activationDate}</p>
              <p><span className="text-gray-400 w-32 inline-block">KYC Type:</span> {kycType}</p>
              <p><span className="text-gray-400 w-32 inline-block">KYC No.:</span> {kycId}</p>
            </div>
          </div>
        </div>
      </div>
      <div className="px-8 py-4 bg-gray-50 rounded-b-xl text-center">
        <p className="text-xs text-gray-400">This is a system-generated document.</p>
      </div>
    </div>
  )
}

export default function CafPDF() {
  const { id } = useParams()
  const navigate = useNavigate()
  const cust = CUSTOMERS.find(c => String(c.id) === String(id))

  if (!cust) {
    return (
      <div className="p-10 flex flex-col items-center justify-center gap-4 text-center">
        <AlertTriangle size={40} className="text-amber-400" />
        <p className="text-gray-600 font-medium">Customer not found</p>
        <button
          onClick={() => navigate('/customers')}
          className="flex items-center gap-1.5 px-4 py-2 text-sm font-medium border border-gray-200 rounded-lg text-gray-700 hover:bg-gray-50"
        >
          <ArrowLeft size={14} /> Back to Customers
        </button>
      </div>
    )
  }

  const custInvoices = getInvoices().filter(i => i.customerId === cust.id)
  const entityId = custInvoices[0]?.entityId ?? 1
  const entity   = getCompanyEntity(entityId)

  const kyc       = cust.kyc ?? {}
  const kycType   = kyc.idProofType ?? 'Aadhaar Card'
  const kycRaw    = kyc.aadhaar ? String(kyc.aadhaar) : ''
  const kycId     = maskId(kycRaw)
  const cafNo     = cust.cafNo ?? generateCafNo(cust.id, cust.createdOn)
  const planName  = cust.plan ?? '—'
  const activationDate = fmtDate(cust.createdOn)

  const template = getDefaultDocTemplate('caf', entityId)

  const data = template ? {
    customer: {
      name:    cust.name,
      id:      String(cust.id),
      address: cust.address?.installAddress ?? cust.address?.billingAddress ?? '',
      mobile:  cust.phone ?? '',
      email:   cust.email ?? '',
      gstin:   cust.gstNo ?? '',
    },
    plan: {
      name:     planName,
      speed:    cust.planSpeed ?? '',
      price:    cust.planPrice ?? '',
      validity: '30 days',
    },
    caf: {
      no:                  cafNo,
      activationDate:      activationDate,
      kycType:             kycType,
      kycNumber:           kycId,
      installationAddress: cust.address?.installAddress ?? '',
      salesExecutive:      cust.accountManager ?? '',
      connectionType:      cust.connectionType ?? 'Fiber',
    },
    company: {
      name:        entity?.name ?? '',
      gstin:       entity?.gstin ?? '',
      address:     entity?.address ?? '',
      bankName:    entity?.bank?.bankName ?? '',
      bankAccount: entity?.bank?.accountNo ?? '',
      ifsc:        entity?.bank?.ifsc ?? '',
    },
    _lines: [],
    _totals: {},
  } : null

  return (
    <div className="min-h-screen bg-gray-100 py-8 px-4 print:bg-white print:py-0 print:px-0">
      <style>{`
        @media print {
          aside, header { display: none !important; }
          body > #root > div { overflow: visible !important; height: auto !important; }
          body > #root > div > div { margin-left: 0 !important; }
        }
      `}</style>

      <div className="max-w-2xl mx-auto flex justify-between gap-2 mb-3 print:hidden">
        <button
          onClick={() => navigate(`/customers/${cust.id}`)}
          className="flex items-center gap-1.5 px-4 py-2 text-sm font-medium border border-gray-200 rounded-lg text-gray-700 hover:bg-gray-50"
        >
          <ArrowLeft size={14} /> Back to Customer
        </button>
        <button
          onClick={() => window.print()}
          className="flex items-center gap-1.5 px-4 py-2 text-sm font-medium bg-brand-blue text-white rounded-lg hover:bg-brand-blue/90 transition-colors"
        >
          <Printer size={14} /> Print / Download
        </button>
      </div>

      {template && data ? (
        <div id="caf-doc" className="max-w-2xl mx-auto bg-white shadow-lg rounded-xl overflow-hidden">
          <DocumentRenderer template={template} data={data} mode="print" entity={entity} />
          <div className="px-6 py-3 border-t border-gray-100 print:hidden">
            <p className="text-xs text-gray-400 text-center">
              Template: <span className="font-medium">{template.name}</span>
              {' · '}
              <a href={`/settings/document-templates/${template.id}`} className="text-brand-blue hover:underline">Edit template</a>
            </p>
          </div>
        </div>
      ) : (
        <>
          {!template && (
            <div className="max-w-2xl mx-auto mb-3 px-4 py-2 bg-amber-50 border border-amber-100 rounded-lg">
              <p className="text-xs text-amber-700">No default CAF template — using standard layout. <a href="/settings/document-templates" className="font-medium underline">Create a template</a></p>
            </div>
          )}
          <LegacyCafLayout
            cust={cust} entity={entity} cafNo={cafNo}
            kycId={kycId} kycType={kycType}
            planName={planName} activationDate={activationDate}
          />
        </>
      )}

      <style>{`
        @media print {
          body * { visibility: hidden; }
          #caf-doc, #caf-doc * { visibility: visible; }
          #caf-doc { position: fixed; top: 0; left: 0; width: 100%; border-radius: 0; box-shadow: none; }
        }
      `}</style>
    </div>
  )
}
