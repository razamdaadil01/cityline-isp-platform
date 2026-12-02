import { getFeasibilityRequests } from './feasibilityStore'
import { getNextCustomerId } from './customersData'
import { getCompanyEntity } from './companyEntities'
import { getPartner } from './partners'
import { computeExpiry } from '../utils/customerUtils'
import { getPlans } from './packagesStore'

// Maps a Won lead's captured fields onto a new Customer record, matching the
// section/field layout CustomerDetail.jsx actually renders (address.billing*/
// install*/area-address sub-sections, connection.type, sales.*) — built from
// a full field-parity audit between the Residential Create Lead form and the
// Customer Detail page. Anything that's only ever populated during
// installation/activation (RADIUS/Jaze config, payment, KYC document status,
// GST info, agreement/signature) is intentionally left unset here so it can
// still be filled in separately at that stage — see CustomerDetail.jsx.
export function buildCustomerFromLead(lead) {
  const billing      = lead.address?.billing ?? {}
  const installation = lead.address?.sameAsBilling ? billing : (lead.address?.installation ?? {})
  const feasibility  = getFeasibilityRequests().find(f => f.leadId === lead.id)
  const isCorporate  = lead.pipeline === 'Enterprise'
  const pkgRef       = lead.selectedPackage ?? lead.bandwidthPackage ?? null
  // Resolve the full plan from the store so subscription gets real price/tenures
  const allPlans     = getPlans()
  const resolvedPkg  = pkgRef && (
    allPlans.find(p => p.id === (pkgRef.id ?? pkgRef.packageId)) ||
    allPlans.find(p => p.name === pkgRef.name)
  ) || null
  const pkg          = resolvedPkg ?? pkgRef

  return {
    id: getNextCustomerId(isCorporate ? 'corporate' : 'resident'),
    name: lead.name,
    phone: lead.phone,
    altPhone: lead.alternateMobile,
    email: lead.email,
    profilePicture: lead.profilePicture,
    customerType: isCorporate ? 'Corporate' : 'Residential',
    sourceLeadId: lead.id,
    status: 'Pending Activation',
    plan: lead.plan,
    services: lead.serviceTags ?? [],
    zone: lead.branchCode || lead.area,
    // Corporate-only — the Legal Company Name/GST Type/Contact Person/
    // Accounts & Technical Contact fields the Corporate Create Lead form
    // captures (SalesNewLead.jsx), so they survive Won-conversion instead
    // of being silently dropped. accountsContact/technicalContact are
    // already { name, email, phone } on the lead, matching what
    // CustomerDetail.jsx's Business Contacts card expects.
    ...(isCorporate ? {
      companyName: lead.companyName,
      legalName: lead.companyName,
      contactPersonName: lead.contactPerson,
      contactPersonEmail: lead.email,
      gstType: lead.gstType,
      gstNo: lead.gstNumber,
      panCard: lead.pan,
      accountsContact: lead.accountsContact,
      technicalContact: lead.technicalContact,
    } : {}),
    address: {
      billingState:    billing.state       || lead.state,
      billingCity:      billing.area        || lead.area,
      billingPincode:   billing.pincode     || lead.pincode,
      billingLandmark:  billing.landmark    || '',
      billingAddress:   billing.addressLine || '',
      installState:     installation.state       || lead.state,
      installCity:       installation.area        || lead.area,
      installPincode:    installation.pincode     || lead.pincode,
      installLandmark:   installation.landmark    || '',
      installAddress:    installation.addressLine || '',
      area: lead.area,
      subArea: lead.subLocality,
      locality: lead.locality,
      district: lead.district,
      branchCode: lead.branchCode,
    },
    // Connection Details' "Connection Type" (FTTH/Sector/Village physical
    // provisioning technology) — carried from lead.siteType when present.
    // The current SalesNewLead.jsx form does not expose a siteType field so
    // this will be blank for new leads; it can still be set on older records
    // or by future form additions, and is filled in manually post-conversion
    // when blank (like the rest of Connection Details: RADIUS/Jaze, payment).
    connection: { type: lead.siteType || '' },
    selectedPackage: lead.selectedPackage ?? null,
    bandwidthPackage: lead.bandwidthPackage ?? null,
    subscription: pkg ? {
      packageId: pkg.id ?? null,
      packageName: pkg.name ?? null,
      tenureDays: pkg.tenures?.[0]?.days ?? 30,
      price: pkg.tenures?.[0]?.price ?? pkg.price ?? 0,
      gstRate: pkg.gstRate ?? 18,
      hsnSac: pkg.hsnSac ?? '998422',
      startDate: null,
      expiry: null,
      status: 'Pending Activation',
      addons: [],
    } : null,
    ekycStatus: lead.ekycStatus ?? null,
    aadhaarVerified: lead.ekycStatus === 'Completed',
    kycDocuments: {
      aadhaarFront: lead.kycDocs?.aadhaar || null,
      aadhaarBack: null,
      photo: lead.kycDocs?.customerPhoto || null,
      gstCert: null,
    },
    // 'Submitted' when KYC is completed or any KYC doc was uploaded;
    // 'Pending' otherwise — agent fills the rest post-conversion.
    cafStatus: (lead.ekycStatus === 'Completed' || (lead.kycDocs && Object.values(lead.kycDocs).some(Boolean)))
      ? 'Submitted' : 'Pending',
    expiry: null,
    activationDate: null,
    // The Lead's Own/Partner ownership & billing-party data
    // (ConnectionTypeStep, captured by both Resident and Corporate Create
    // Lead forms) — previously dropped entirely on conversion. Distinct
    // from connection.type above despite the similar "Connection Type"
    // naming; see CustomerDetail.jsx's Sales & Account Info card, where
    // this renders as "Ownership Type" alongside Entity/Partner/Billing To.
    ownership: {
      type: lead.connectionType || '',
      entity: lead.connectionType === 'Own' ? (getCompanyEntity(lead.entityId)?.name ?? '') : '',
      partner: lead.connectionType === 'Partner' ? (getPartner(lead.partnerId)?.name ?? '') : '',
      billingTo: lead.connectionType === 'Partner' ? (lead.billingTo || '') : '',
    },
    salesExecutive: lead.salesExecutive ?? lead.assigned ?? null,
    leadId: lead.id ?? null,
    sales: {
      executive: lead.assigned,
      leadSource: lead.source,
      remark: feasibility?.customerRequirementNotes ?? '',
    },
    createdOn: lead.createdAt,
  }
}
