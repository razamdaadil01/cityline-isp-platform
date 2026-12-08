import { getCustomerType, formatCustomerId, getNextCustomerIdSequence } from './customerTypes'
import { isRecoveryResolvedForCustomer } from './customerRecoveryStore'
import { hasSettlementForCustomer } from './settlementStore'
import { getKycSettings } from './kycSettingsStore'

// TODO: existing customers (CUSTOMERS below, and any already created via
// addCustomer()) keep their original Customer ID; only new customer
// creation uses getNextCustomerId()'s configured per-Customer-Type system.
//
// Note: PPPoE ID and App Password (also configured per Customer Type, see
// customerTypes.js's getPPPoEId()/getAppPassword()) aren't modeled as
// fields on these plain customer records — the actual pppoeUsername/
// appPassword/pppoePassword data this app renders lives on CustomerDetail.jsx's
// per-customer `radius` object (MOCK_CUSTOMERS / makeCustomerFromBase), not
// here, so that's where those two generators are wired in.
// area/network/expiry/services below were previously only carried on
// Customers.jsx's own separate hardcoded copy of this list (the two never
// shared a data source, so a status change made on CustomerDetail.jsx —
// which does write through this module — never showed up on the Customers
// list page). Values here are copied from that array 1:1, keyed by
// Customer ID (the reliable join key — ids and phone numbers already
// matched exactly between the two lists). ENT-2026-0002/0003 and
// IC-CUST-2026-000001 didn't exist in that array, so their area/network/
// expiry/services are new, chosen consistent with other customers already
// in the same zone.
// cafStatus — see CAF_STATUSES below for the real value set. Mostly
// 'Approved' (long-standing customers whose CAF was verified when they
// joined), with a handful of 'Pending'/'Rejected'/'Submitted' mixed in for
// realism — see that const's own comment for exactly what each means.
//
// createdOn — real join date, backfilled here so it's an actual per-
// customer value rather than the "01 Jan 2023"/"10 Jan 2023" fallback
// CustomerDetail.jsx's own merge chain (makeCustomerFromBase()) used for
// every customer when this field didn't exist here at all. Same "DD Mon
// YYYY" display-string format CustomerDetail.jsx's "Customer Since" field
// and AddCustomer.jsx's own createdOn (set for genuinely new customers)
// already use — not a new date convention. Spread over roughly the past
// 1-2 years, loosely offset back from each customer's own `expiry` (an
// annual plan's original start date, one year before its first renewal),
// with suspended/inactive/expired customers backdated further — a real
// join date is the one field Reports.jsx's Churn Report needs to compute
// a genuine "new customers per month" trend from (see
// src/utils/churnStats.js).
//
// storeId/partnerId — real foreign keys into storeStore.js/partners.js,
// backfilled here for the same reason createdOn was: nothing anywhere in
// this app previously linked a customer to a store or partner at all, so
// Reports.jsx's Partner & Store-wise Collection Report had no real join
// to aggregate payments through. Every customer gets a storeId (assigned
// by matching their real `area` to the nearest seeded store — Andheri/
// Bandra area customers to their own local store, everyone else to the
// central Main Warehouse; no seeded customer is in Noida, so STR-004
// legitimately starts with zero). partnerId is left unset on most
// customers — direct customers with no reseller involved are the normal
// case for an ISP — and only set on a handful, split across both seeded
// partners.js records, standing in for customers who signed up through
// that specific channel.
function _relDate(n) {
  const d = new Date()
  d.setDate(d.getDate() + n)
  return d.toISOString().slice(0, 10)
}

// Connection status (online/offline) seed data — keyed by customer ID.
// Most active customers are online; a few active customers are offline.
// All suspended/expired/inactive/disconnected customers are offline.
// Server names come from jazeServerStore.js's INITIAL_SERVERS.
const _CONNECTION_DATA = {
  'RES-2026-0001': { online: true,  lastSeen: null,            jazeServer: 'Jaze-01' },
  'RES-2026-0002': { online: true,  lastSeen: null,            jazeServer: 'Jaze-03' },
  'RES-2026-0003': { online: false, lastSeen: _relDate(-1),    jazeServer: 'Jaze-07' }, // suspended → offline
  'RES-2026-0004': { online: true,  lastSeen: null,            jazeServer: 'Jaze-01' },
  'ENT-2026-0001': { online: true,  lastSeen: null,            jazeServer: 'IPACCAT-01' },
  'RES-2026-0005': { online: false, lastSeen: _relDate(-45),   jazeServer: 'Jaze-02' }, // inactive
  'RES-2026-0006': { online: false, lastSeen: _relDate(0) + 'T10:00:00.000Z', jazeServer: 'Jaze-06' }, // offline active – 2h ago (approximated)
  'RES-2026-0007': { online: true,  lastSeen: null,            jazeServer: 'Jaze-08' },
  'RES-2026-0008': { online: false, lastSeen: _relDate(-30),   jazeServer: 'Jaze-05' }, // expired
  'RES-2026-0009': { online: true,  lastSeen: null,            jazeServer: 'IPACCAT-02' },
  'RES-2026-0010': { online: true,  lastSeen: null,            jazeServer: 'Jaze-09' },
  'RES-2026-0011': { online: false, lastSeen: _relDate(-2),    jazeServer: 'Jaze-10' }, // suspended
  'RES-2026-0012': { online: true,  lastSeen: null,            jazeServer: 'Jaze-09' },
  'RES-2026-0013': { online: true,  lastSeen: null,            jazeServer: 'Jaze-03' },
  'RES-2026-0014': { online: true,  lastSeen: null,            jazeServer: 'Jaze-05' },
  'RES-2026-0015': { online: false, lastSeen: _relDate(-60),   jazeServer: 'Jaze-07' }, // inactive
  'RES-2026-0016': { online: true,  lastSeen: null,            jazeServer: 'Jaze-12' },
  'RES-2026-0017': { online: true,  lastSeen: null,            jazeServer: 'IPACCAT-03' },
  'RES-2026-0018': { online: false, lastSeen: new Date(Date.now() - 2 * 3600000).toISOString(), jazeServer: 'Jaze-01' }, // offline active – 2h ago
  'RES-2026-0019': { online: false, lastSeen: _relDate(-15),   jazeServer: 'Jaze-07' }, // expired
  'RES-2026-0020': { online: true,  lastSeen: null,            jazeServer: 'Jaze-01' },
  'RES-2026-0021': { online: true,  lastSeen: null,            jazeServer: 'IPACCAT-01' },
  'RES-2026-0022': { online: false, lastSeen: _relDate(-3),    jazeServer: 'Jaze-04' }, // suspended – 3 days ago
  'RES-2026-0023': { online: true,  lastSeen: null,            jazeServer: 'Jaze-05' },
  'RES-2026-0024': { online: true,  lastSeen: null,            jazeServer: 'IPACCAT-04' },
  'RES-2026-0025': { online: false, lastSeen: _relDate(-90),   jazeServer: 'Jaze-06' }, // inactive
  'RES-2026-0026': { online: true,  lastSeen: null,            jazeServer: 'Jaze-12' },
  'RES-2026-0027': { online: false, lastSeen: new Date(Date.now() - 86400000).toISOString(), jazeServer: 'Jaze-01' }, // offline active – 1 day ago
  'RES-2026-0028': { online: true,  lastSeen: null,            jazeServer: 'Jaze-12' },
  'RES-2026-0029': { online: true,  lastSeen: null,            jazeServer: 'Jaze-09' },
  'RES-2026-0030': { online: false, lastSeen: _relDate(-10),   jazeServer: 'Jaze-02' }, // pending disconnection
  'RES-2026-0031': { online: true,  lastSeen: null,            jazeServer: 'Jaze-01' },
  'RES-2026-0032': { online: true,  lastSeen: null,            jazeServer: 'Jaze-10' },
  'RES-2026-0033': { online: true,  lastSeen: null,            jazeServer: 'Jaze-01' },
  'RES-2026-0034': { online: true,  lastSeen: null,            jazeServer: 'Jaze-10' },
  'RES-2026-0035': { online: true,  lastSeen: null,            jazeServer: 'Jaze-07' },
  'RES-2026-0036': { online: true,  lastSeen: null,            jazeServer: 'Jaze-08' },
  'RES-2026-0037': { online: true,  lastSeen: null,            jazeServer: 'Jaze-01' },
}

// KYC verification date seed — relative to today so validity states stay realistic.
// kycValidityMonths default = 24.  State logic in getKycValidity():
//   expiring  = ≤ 30 days left
//   expired   = validTill < today
//   not_verified = no verifiedOn
//   valid     = everything else
//
// Seeds: 3 expiring within 30 days (one exactly 30 days from today),
//        1 expired, 1 not_verified, rest valid.
// Seeds: 3 customers expiring within 30 days (0002: exactly 30 days, 0010: today, 0006: ~20 days),
//        1 expired KYC on an effectively-Active customer (0004, expiry 2027-06-30),
//        1 not_verified (0005), all others valid.
// Calculation (kycValidityMonths = 24 ≈ 730 days):
//   _relDate(-700) → validTill = today + ~30 days
//   _relDate(-730) → validTill = today + 0 days  (expires today)
//   _relDate(-710) → validTill = today + ~20 days
//   _relDate(-750) → validTill = today - ~20 days (expired)
const _KYC_VERIFIED_ON = {
  'RES-2026-0001': _relDate(-365),    // valid – ~12 mo left
  'RES-2026-0002': _relDate(-700),    // expiring – exactly 30 days left
  'RES-2026-0003': _relDate(-300),    // valid – ~14 mo left (was expiring, now valid)
  'RES-2026-0004': _relDate(-750),    // expired – ~20 days ago; customer is active (expiry 2027-06-30)
  'ENT-2026-0001': _relDate(-400),    // valid
  'RES-2026-0005': null,              // not_verified
  'RES-2026-0006': _relDate(-710),    // expiring – ~20 days left
  'RES-2026-0007': _relDate(-200),    // valid
  'RES-2026-0008': _relDate(-500),    // valid
  'RES-2026-0009': _relDate(-180),    // valid
  'RES-2026-0010': _relDate(-730),    // expiring – expires today (0 days left)
}

const _RAW_CUSTOMERS = [
  {
    id: 'RES-2026-0001', name: 'Rajan Mehta', phone: '9876543210', plan: 'FTTH 100Mbps',
    billingType: 'Advance', advanceMonths: 6, advancePaidUntil: '2027-11-30',
    status: 'active', zone: 'Andheri West', area: 'Andheri', network: 'OLT-AW-01',
    expiry: '2027-05-31', services: ['Broadband', 'Landline', 'OTT'], cafStatus: 'Approved',
    createdOn: '10 Jan 2023', storeId: 'STR-002',
    altPhone: '22 2678 9012', telephone: '022-26789012', email: 'rajan.mehta@gmail.com',
    dob: '15 Mar 1982', gender: 'Male', sonOf: 'Mohan Mehta', panCard: 'AABCM1234D',
    customerType: 'Residential', accountManager: 'Pradeep Kumar',
    notes: '',
    notesArray: [
      { text: 'Customer prefers SMS reminders 3 days before renewal. Known contact - referred by CL-0892.', author: 'Admin', timestamp: '2023-01-10T10:35:00.000Z' },
    ],
    address: {
      area: 'Andheri', subArea: 'Lokhandwala', box: 'BOX-AW-14',
      street: 'Four Bungalows Road', building: 'Sai Darshan CHS, Flat 302',
      zone: 'Andheri West', olt: 'OLT-AW-02', splitter: 'SPL-14-B', port: 'Port 06',
      billingState: 'Maharashtra', billingCity: 'Mumbai', billingPincode: '400053',
      billingLandmark: 'Near D-Mart', billingAddress: 'Sai Darshan CHS, Flat 302, Four Bungalows Road',
      installState: 'Maharashtra', installCity: 'Mumbai', installPincode: '400053',
      installLandmark: 'Near D-Mart', installAddress: 'Sai Darshan CHS, Flat 302, Four Bungalows Road',
    },
    connection: {
      type: 'FTTH', serverType: 'CNPL_B2C', ipacctId: '704341139412544',
      nasInterface: 'BNG:ANDHERIWEST:166:1031',
      url: 'https://portal.citylinenetworks.in/u/rajan_mehta_cl1001',
      sbtNo: 'SBT-2023-0014', circuitId: 'CKT-AW-14-0302', vcNo: 'VC-AW-0301',
      macId: 'A4:C3:F0:11:22:33', serialNo: 'ONU-AW14-20230110',
      aEnd: 'Andheri West OLT', bEnd: 'Customer Premises', prorataBilling: 'No',
    },
    payment: {
      mode: 'NEFT / Bank Transfer', billingCycle: '1st of every month',
      installationAmount: 1000, securityDeposit: 1000, installHardware: 'ONU + Router',
      invoiceDueDays: 7, refundTerms: '30 days after termination', refundSecurity: 'Yes',
    },
    radius: {
      jazeUserId: 'rajan_mehta_cl1001', pppoeUsername: 'CL1001@cityline',
      pppoePassword: 'Rj@1001#Pass', appPassword: 'Cit@2023#Raj',
      nas: 'NAS-AW-01', interface: 'ge-0/0/2.0',
      ipAddress: '10.14.22.45', macAddress: 'A4:C3:F0:11:22:33',
    },
    sales: {
      executive: 'Pradeep Kumar', areaSalesManager: 'Vikram Patil',
      billingAccountManager: 'Anita Sharma', installationBy: 'Suresh Babu',
      registrationDate: '10-01-2023 10:35 AM', dueDays: 1, leadSource: 'Referral',
      remark: 'Customer referred by existing subscriber CL-0892. Prefers SMS reminders.',
    },
    kyc: {
      idProofType: 'Aadhaar Card', addressProofType: 'Utility Bill',
      signatureUploaded: true, docVerified: true,
      docComment: 'All documents verified on 12-01-2023 by Admin.',
    },
  },
  { id: 'RES-2026-0002', name: 'Priya Sharma',       phone: '9812345678', email: 'priya.sharma@gmail.com', plan: 'FTTB 50Mbps',     status: 'active',    zone: 'Bandra East',   area: 'Bandra',       network: 'OLT-BE-02', expiry: '2026-09-20', services: ['Broadband'], cafStatus: 'Rejected', createdOn: '15 Nov 2024', storeId: 'STR-003' },
  { id: 'RES-2026-0003', name: 'Suresh Kumar',       phone: '9988776655', plan: 'Wireless 25Mbps', autoRenew: false, status: 'suspended', zone: 'Goregaon',      area: 'Goregaon',     network: 'OLT-GG-01', expiry: '2026-04-15', services: ['Broadband', 'Intercom'], cafStatus: 'Approved', createdOn: '10 Mar 2024', storeId: 'STR-001', dnd: { enabled: true, since: '2026-07-15', reason: 'Customer requested no promotional messages', updatedBy: 'Admin User' } },
  { id: 'RES-2026-0004', name: 'Anita Desai',        phone: '9123456789', email: 'anita.desai@gmail.com', plan: 'FTTH 200Mbps',    status: 'active',    zone: 'Versova',       area: 'Andheri',      network: 'OLT-AW-01', expiry: '2027-06-30', services: ['Broadband', 'OTT'], cafStatus: 'Approved', createdOn: '20 Jun 2025', storeId: 'STR-002', partnerId: 2 },
  { id: 'ENT-2026-0001', name: 'Vikram Singh',       companyName: 'Vikram Industries Pvt Ltd', phone: '9011223344', email: 'vikram@vikramindustries.com', plan: 'P2P 1Gbps',       billingType: 'Postpaid', status: 'active',    zone: 'MIDC Andheri', gstNo: '27AAACV5055K1ZP', gstVerified: true, area: 'Andheri', network: 'OLT-MC-03', expiry: '2027-07-15', services: ['ILL', 'Business BB'], cafStatus: 'Approved', createdOn: '05 Jul 2025', storeId: 'STR-002' },
  { id: 'RES-2026-0005', name: 'Mohan Lal',          phone: '9765432198', email: 'mohan.lal@yahoo.com', plan: 'FTTH 100Mbps',    status: 'inactive',  zone: 'Andheri East',  area: 'Andheri',      network: 'OLT-AE-02', expiry: '2026-03-01', services: ['Broadband'], cafStatus: 'Approved', createdOn: '15 Feb 2024', storeId: 'STR-002' },
  { id: 'RES-2026-0006', name: 'Deepa Nair',         phone: '9332144556', email: 'deepa.nair@gmail.com', plan: 'FTTH 200Mbps',    status: 'active',    zone: 'Juhu',          area: 'Juhu',         network: 'OLT-JU-01', expiry: '2026-09-23', services: ['Broadband', 'Landline'], cafStatus: 'Pending', createdOn: '10 Jun 2025', storeId: 'STR-001' },
  { id: 'RES-2026-0007', name: 'Rahul Patil',        phone: '9700112233', plan: 'FTTB 100Mbps',    autoRenew: false, status: 'active',    zone: 'Malad West',    area: 'Malad',        network: 'OLT-ML-01', expiry: '2026-09-20', services: ['Broadband', 'OTT', 'Intercom'], cafStatus: 'Approved', createdOn: '28 Apr 2025', storeId: 'STR-001', dnd: { enabled: true, since: '2026-09-01', reason: 'Registered on TRAI DND registry', updatedBy: 'Admin User' } },
  { id: 'RES-2026-0008', name: 'Sunita Joshi',       phone: '9180009988', plan: 'FTTH 40Mbps',     status: 'expired',   zone: 'Santacruz',     area: 'Santacruz',    network: 'OLT-SC-02', expiry: '2026-04-30', services: ['Broadband'], cafStatus: 'Rejected', createdOn: '20 Apr 2024', storeId: 'STR-001' },
  { id: 'RES-2026-0009', name: 'Arun Kapoor',        phone: '9855577889', email: 'arun.kapoor@gmail.com', plan: 'ILL 10Mbps',      status: 'active',    zone: 'SEEPZ',         area: 'Andheri',      network: 'OLT-MC-03', expiry: '2026-09-21', services: ['ILL'], cafStatus: 'Approved', createdOn: '22 Jul 2025', storeId: 'STR-002', partnerId: 2 },
  { id: 'RES-2026-0010', name: 'Kavitha Rao',        phone: '9600123456', email: 'kavitha.rao@gmail.com', plan: 'FTTH 100Mbps',    billingType: 'Advance', advanceMonths: 12, advancePaidUntil: '2028-05-28', status: 'active',    zone: 'Powai',         area: 'Powai',        network: 'OLT-PW-01', expiry: '2027-05-28', services: ['Broadband', 'Landline', 'OTT'], cafStatus: 'Approved', createdOn: '18 May 2025', storeId: 'STR-001', partnerId: 1 },
  { id: 'RES-2026-0011', name: 'Nitin Bhatt',        phone: '9900156789', plan: 'Wireless 10Mbps', status: 'suspended', zone: 'Borivali',      area: 'Borivali',     network: 'OLT-BV-01', expiry: '2026-03-15', services: ['Broadband'], cafStatus: 'Pending', createdOn: '05 Mar 2024', storeId: 'STR-001' },
  { id: 'RES-2026-0012', name: 'Meera Gupta',        phone: '9776543210', email: 'meera.gupta@gmail.com', plan: 'FTTH 200Mbps',    status: 'active',    zone: 'Kandivali',     area: 'Kandivali',    network: 'OLT-KD-01', expiry: '2027-07-10', services: ['Broadband', 'OTT'], cafStatus: 'Approved', createdOn: '01 Jul 2025', storeId: 'STR-001' },
  { id: 'RES-2026-0013', name: 'Sanjay Verma',       phone: '9543210987', email: 'sanjay.verma@gmail.com', plan: 'FTTH 500Mbps',    billingType: 'Postpaid', status: 'active',    zone: 'BKC',           area: 'Bandra',       network: 'OLT-BE-02', expiry: '2026-09-30', services: ['Business BB', 'ILL'], cafStatus: 'Approved', createdOn: '20 Sep 2025', storeId: 'STR-003' },
  { id: 'RES-2026-0014', name: 'Pooja Menon',        phone: '9123400987', email: 'pooja.menon@gmail.com', plan: 'FTTB 50Mbps',     status: 'active',    zone: 'Chembur',       area: 'Chembur',      network: 'OLT-CH-01', expiry: '2026-09-21', services: ['Broadband', 'Intercom'], cafStatus: 'Approved', createdOn: '12 Apr 2025', storeId: 'STR-001' },
  { id: 'RES-2026-0015', name: 'Amol Tiwari',        phone: '9890876543', email: 'amol.tiwari@yahoo.com', plan: 'FTTH 100Mbps',    status: 'inactive',  zone: 'Ghatkopar',     area: 'Ghatkopar',    network: 'OLT-GK-01', expiry: '2026-02-28', services: ['Broadband'], cafStatus: 'Pending', createdOn: '18 Feb 2024', storeId: 'STR-001' },
  { id: 'RES-2026-0016', name: 'Rekha Shetty',       phone: '9765400123', email: 'rekha.shetty@gmail.com', plan: 'FTTH 200Mbps',    status: 'active',    zone: 'Mulund',        area: 'Mulund',       network: 'OLT-MU-01', expiry: '2027-06-05', services: ['Broadband', 'Landline'], cafStatus: 'Approved', createdOn: '28 May 2025', storeId: 'STR-001' },
  { id: 'RES-2026-0017', name: 'Dinesh Naik',        phone: '9330122334', email: 'dinesh.naik@gmail.com', plan: 'P2P 100Mbps',     status: 'active',    zone: 'Vikhroli',      area: 'Vikhroli',     network: 'OLT-VK-01', expiry: '2027-08-15', services: ['ILL', 'Landline'], cafStatus: 'Approved', createdOn: '05 Aug 2025', storeId: 'STR-001', partnerId: 1 },
  { id: 'RES-2026-0018', name: 'Lalitha Kumar',      phone: '9870112398', email: 'lalitha.kumar@gmail.com', plan: 'FTTH 100Mbps',    status: 'active',    zone: 'Bhandup',       area: 'Bhandup',      network: 'OLT-BH-01', expiry: '2026-09-24', services: ['Broadband', 'OTT'], cafStatus: 'Approved', createdOn: '15 May 2025', storeId: 'STR-001' },
  { id: 'RES-2026-0019', name: 'Prakash Yadav',      phone: '9456078901', plan: 'Wireless 25Mbps', status: 'expired',   zone: 'Kurla',         area: 'Kurla',        network: 'OLT-KU-01', expiry: '2026-04-01', services: ['Broadband'], cafStatus: 'Rejected', createdOn: '22 Mar 2024', storeId: 'STR-001' },
  { id: 'RES-2026-0020', name: 'Swati Jain',         phone: '9678901234', email: 'swati.jain@gmail.com', plan: 'FTTH 200Mbps',    status: 'active',    zone: 'Andheri West',  area: 'Andheri',      network: 'OLT-AW-01', expiry: '2027-07-20', services: ['Broadband', 'Landline', 'Intercom'], cafStatus: 'Approved', createdOn: '10 Jul 2025', storeId: 'STR-002', partnerId: 2 },
  { id: 'RES-2026-0021', name: 'Harish Pillai',      phone: '9110023456', email: 'harish.pillai@gmail.com', plan: 'FTTH 1Gbps',      status: 'active',    zone: 'Nariman Point', area: 'South Mumbai', network: 'OLT-SM-01', expiry: '2026-10-31', services: ['Business BB'], cafStatus: 'Approved', createdOn: '20 Oct 2025', storeId: 'STR-001' },
  { id: 'RES-2026-0022', name: 'Nandita Shah',       phone: '9860034567', email: 'nandita.shah@gmail.com', plan: 'FTTB 50Mbps',     status: 'suspended', zone: 'Dadar',         area: 'Dadar',        network: 'OLT-DD-01', expiry: '2026-05-15', services: ['Broadband'], cafStatus: 'Approved', createdOn: '05 May 2024', storeId: 'STR-001' },
  { id: 'RES-2026-0023', name: 'Rohit Bose',         phone: '9770045678', email: 'rohit.bose@gmail.com', plan: 'FTTH 100Mbps',    status: 'active',    zone: 'Matunga',       area: 'Matunga',      network: 'OLT-MT-01', expiry: '2026-09-25', services: ['Broadband', 'OTT'], cafStatus: 'Approved', createdOn: '22 May 2025', storeId: 'STR-001' },
  { id: 'RES-2026-0024', name: 'Chandra Sekhar',     phone: '9550056789', email: 'chandra.sekhar@gmail.com', plan: 'P2P 10Gbps',      status: 'active',    zone: 'Lower Parel',   area: 'Lower Parel',  network: 'OLT-LP-01', expiry: '2026-11-30', services: ['ILL', 'Business BB', 'Landline'], cafStatus: 'Approved', createdOn: '18 Nov 2025', storeId: 'STR-001' },
  { id: 'RES-2026-0025', name: 'Vandana Mishra',     phone: '9220067890', plan: 'FTTH 40Mbps',     status: 'inactive',  zone: 'Worli',         area: 'Worli',        network: 'OLT-WR-01', expiry: '2026-03-31', services: ['Broadband'], cafStatus: 'Approved', createdOn: '20 Mar 2024', storeId: 'STR-001' },
  { id: 'RES-2026-0026', name: 'Sunil Kadam',        phone: '9000078901', email: 'sunil.kadam@gmail.com', plan: 'FTTB 100Mbps',    status: 'active',    zone: 'Thane West',    area: 'Thane',        network: 'OLT-TN-01', expiry: '2027-05-01', services: ['Broadband', 'Intercom'], cafStatus: 'Approved', createdOn: '22 Apr 2025', storeId: 'STR-001', partnerId: 1 },
  { id: 'RES-2026-0027', name: 'Geetha Iyer',        phone: '9830089012', email: 'geetha.iyer@gmail.com', plan: 'FTTH 200Mbps',    status: 'active',    zone: 'Navi Mumbai',   area: 'Navi Mumbai',  network: 'OLT-NM-01', expiry: '2027-06-30', services: ['Broadband', 'Landline', 'OTT'], cafStatus: 'Approved', createdOn: '15 Jun 2025', storeId: 'STR-001' },
  { id: 'RES-2026-0028', name: 'Mahesh Patkar',      phone: '9710090123', email: 'mahesh.patkar@gmail.com', plan: 'FTTH 100Mbps',    status: 'active',    zone: 'Mira Road',     area: 'Mira Road',    network: 'OLT-MR-01', expiry: '2027-04-25', services: ['Broadband'], cafStatus: 'Approved', createdOn: '15 Apr 2025', storeId: 'STR-001' },
  { id: 'RES-2026-0029', name: 'Jayashree Kulkarni', phone: '9610001234', email: 'jayashree.kulkarni@gmail.com', plan: 'FTTH 500Mbps',    status: 'active',    zone: 'Powai',         area: 'Powai',        network: 'OLT-PW-01', expiry: '2027-08-20', services: ['Broadband', 'OTT', 'Business BB'], cafStatus: 'Approved', createdOn: '08 Aug 2025', storeId: 'STR-001' },
  { id: 'IC-CUST-2026-000001', name: 'Mohan Das', phone: '9345678901', services: ['Intercom'], plan: 'Intercom Basic', zone: 'Andheri West', status: 'active', type: 'Intercom', cafStatus: 'Approved', createdOn: '12 Jun 2025', storeId: 'STR-002' },
  { id: 'ENT-2026-0002', name: 'Ashok Mehta',       companyName: 'Mehta Infotech Pvt Ltd',    phone: '9223344556', email: 'ashok.mehta@mehtainfotech.com', plan: 'ILL 500Mbps',      billingType: 'Postpaid', status: 'active',    zone: 'SEEPZ',        gstNo: '27AABCE2345H1Z8', gstVerified: true,  area: 'Andheri',     network: 'OLT-MC-03', expiry: '2027-07-01', services: ['ILL'], cafStatus: 'Approved', createdOn: '22 Jun 2025', storeId: 'STR-002' },
  { id: 'ENT-2026-0003', name: 'Farida Sheikh',     companyName: 'Sheikh Media Solutions LLP', phone: '9334455667', email: 'farida.sheikh@sheikhmedial.com', plan: 'P2P 2Gbps',        billingType: 'Postpaid', status: 'active',    zone: 'Lower Parel',  gstNo: '27AADCF6789K1Z2', gstVerified: false, area: 'Lower Parel', network: 'OLT-LP-01', expiry: '2026-09-30', services: ['ILL', 'Business BB'], cafStatus: 'Submitted', createdOn: '25 Sep 2025', storeId: 'STR-001' },
  // Demo data for the Customer Disconnection flow's Phase 3 (Hardware
  // Recovery) — pairs with the seeded HRWO-2026-000001 work order in
  // customerRecoveryStore.js so both the Customers list's 'Pending
  // Disconnection' tab and the Hardware Recovery module have a non-empty
  // example out of the box, without needing to walk through
  // CustomerDetail.jsx's Terminate → Schedule Hardware Recovery flow first.
  { id: 'RES-2026-0030', name: 'Ramesh Iyengar',    phone: '9445012378', email: 'ramesh.iyengar@gmail.com', plan: 'FTTH 100Mbps',    status: 'Pending Disconnection', zone: 'Andheri East',  area: 'Andheri',      network: 'OLT-AE-02', expiry: '2026-05-15', services: ['Broadband'], cafStatus: 'Approved', createdOn: '10 May 2024', storeId: 'STR-002' },
  // Demo customers for Process Renewals — RES-2026-0031 has enough credit to
  // auto-renew (credit ≥ plan price); RES-2026-0032 does not (invoice raised).
  { id: 'RES-2026-0031', name: 'Kiran Joshi',       phone: '9345000111', email: 'kiran.joshi@gmail.com', plan: 'FTTH 40Mbps',     status: 'active',    zone: 'Andheri West',  area: 'Andheri',      network: 'OLT-AW-01', expiry: _relDate(1), services: ['Broadband'], cafStatus: 'Approved', createdOn: '28 Nov 2025', storeId: 'STR-002', creditBalance: 1000, autoRenew: true },
  { id: 'RES-2026-0032', name: 'Pradeep Nair',      phone: '9345000222', email: 'pradeep.nair@gmail.com', plan: 'FTTB 50Mbps',     status: 'active',    zone: 'Borivali',      area: 'Borivali',     network: 'OLT-BV-01', expiry: _relDate(0), services: ['Broadband'], cafStatus: 'Approved', createdOn: '01 Dec 2025', storeId: 'STR-001', creditBalance: 0,    autoRenew: true },
  // Demo customers for Automation Rules — dates are always relative to today
  // so Run Automations always finds matches.
  { id: 'RES-2026-0033', name: 'Anjali Verma',      phone: '9312000033', email: 'anjali.verma@gmail.com',  plan: 'FTTH 100Mbps', status: 'active', zone: 'Andheri West', area: 'Andheri', network: 'OLT-AW-01', expiry: _relDate(3),  services: ['Broadband'], cafStatus: 'Approved', createdOn: '01 Dec 2025', storeId: 'STR-002' },
  { id: 'RES-2026-0034', name: 'Dinesh Kulkarni',   phone: '9312000034', email: null,                      plan: 'FTTH 40Mbps',  status: 'active', zone: 'Borivali',     area: 'Borivali', network: 'OLT-BV-01', expiry: _relDate(3),  services: ['Broadband'], cafStatus: 'Approved', createdOn: '01 Dec 2025', storeId: 'STR-001', dnd: { enabled: true, since: _relDate(-30), reason: 'Registered on TRAI DND registry', updatedBy: 'Admin User' } },
  { id: 'RES-2026-0035', name: 'Fatima Sheikh',     phone: '9312000035', email: null,                      plan: 'FTTB 50Mbps',  status: 'active', zone: 'Goregaon',     area: 'Goregaon', network: 'OLT-GG-01', expiry: _relDate(-3), services: ['Broadband'], cafStatus: 'Approved', createdOn: '01 Jun 2025', storeId: 'STR-001' },
  { id: 'RES-2026-0036', name: 'Harish Pillai',     phone: '9312000036', email: 'harish.pillai@gmail.com', plan: 'FTTH 100Mbps', status: 'active', zone: 'Malad West',   area: 'Malad',    network: 'OLT-ML-01', expiry: _relDate(-7), services: ['Broadband'], cafStatus: 'Approved', createdOn: '01 May 2025', storeId: 'STR-001' },
  { id: 'RES-2026-0037', name: 'Irfan Shaikh',      phone: '9312000037', email: 'irfan.shaikh@gmail.com',  plan: 'FTTH 40Mbps',  status: 'active', zone: 'Andheri East', area: 'Andheri', network: 'OLT-AE-01', expiry: _relDate(30), services: ['Broadband'], cafStatus: 'Pending', createdOn: '01 Dec 2025', storeId: 'STR-002', activationDate: _relDate(-2) },
  // Demo customers for Sales Targets & Incentives — spread across Nov and Dec 2026
  // so computeSalesIncentive() shows real earned/pending breakdowns out of the box.
  { id: 'RES-2026-0038', name: 'Meera Pillai',      phone: '9312000038', email: 'meera.pillai@gmail.com',   plan: 'FTTH 100Mbps', status: 'active', zone: 'Andheri West',  area: 'Andheri',      network: 'OLT-AW-01', expiry: '2026-12-05', services: ['Broadband'], cafStatus: 'Approved', createdOn: '05 Nov 2026', storeId: 'STR-002', salesExecutive: 'Arjun Kumar',  customerType: 'Residential', activationDate: '2026-11-05' },
  { id: 'RES-2026-0039', name: 'Karthik Nair',      phone: '9312000039', email: 'karthik.nair@gmail.com',   plan: 'FTTH 100Mbps', status: 'active', zone: 'Borivali',      area: 'Borivali',     network: 'OLT-BV-01', expiry: '2026-12-12', services: ['Broadband'], cafStatus: 'Approved', createdOn: '12 Nov 2026', storeId: 'STR-001', salesExecutive: 'Arjun Kumar',  customerType: 'Residential', activationDate: '2026-11-12' },
  { id: 'ENT-2026-0004', name: 'Sunrise Tech Ltd',  phone: '9312000040', email: 'admin@sunrisetech.in',     plan: 'ILL 100Mbps',  status: 'active', zone: 'SEEPZ',         area: 'Andheri',      network: 'OLT-MC-03', expiry: '2026-12-18', services: ['ILL'], billingType: 'Postpaid', cafStatus: 'Approved', createdOn: '18 Nov 2026', storeId: 'STR-002', salesExecutive: 'Arjun Kumar',  customerType: 'Corporate',    activationDate: '2026-11-18' },
  { id: 'RES-2026-0040', name: 'Deepa Krishnan',    phone: '9312000041', email: 'deepa.krishnan@gmail.com', plan: 'FTTH 40Mbps',  status: 'active', zone: 'Chembur',       area: 'Chembur',      network: 'OLT-CH-01', expiry: '2026-12-08', services: ['Broadband'], cafStatus: 'Approved', createdOn: '08 Nov 2026', storeId: 'STR-001', salesExecutive: 'Preethi Nair', customerType: 'Residential', activationDate: '2026-11-08' },
  { id: 'RES-2026-0041', name: 'Vinod Reddy',       phone: '9312000042', email: 'vinod.reddy@gmail.com',    plan: 'FTTH 100Mbps', status: 'active', zone: 'Ghatkopar',     area: 'Ghatkopar',    network: 'OLT-GK-01', expiry: '2026-12-20', services: ['Broadband'], cafStatus: 'Approved', createdOn: '20 Nov 2026', storeId: 'STR-001', salesExecutive: 'Preethi Nair', customerType: 'Residential', activationDate: '2026-11-20' },
  { id: 'RES-2026-0042', name: 'Girish Hegde',      phone: '9312000043', email: 'girish.hegde@gmail.com',   plan: 'FTTB 50Mbps',  status: 'active', zone: 'Mulund',        area: 'Mulund',       network: 'OLT-MU-01', expiry: '2026-12-10', services: ['Broadband'], cafStatus: 'Approved', createdOn: '10 Nov 2026', storeId: 'STR-001', salesExecutive: 'Suresh Babu',  customerType: 'Residential', activationDate: '2026-11-10' },
  { id: 'ENT-2026-0005', name: 'Nexus Systems Pvt', phone: '9312000044', email: 'info@nexussystems.in',     plan: 'ILL 100Mbps',  status: 'active', zone: 'Lower Parel',   area: 'Lower Parel',  network: 'OLT-LP-01', expiry: '2026-12-25', services: ['ILL'], billingType: 'Postpaid', cafStatus: 'Approved', createdOn: '25 Nov 2026', storeId: 'STR-001', salesExecutive: 'Suresh Babu',  customerType: 'Corporate',    activationDate: '2026-11-25' },
  { id: 'RES-2026-0043', name: 'Lata Murthy',       phone: '9312000045', email: 'lata.murthy@gmail.com',    plan: 'FTTH 100Mbps', status: 'active', zone: 'Dadar',         area: 'Dadar',        network: 'OLT-DD-01', expiry: '2026-12-15', services: ['Broadband'], cafStatus: 'Approved', createdOn: '15 Nov 2026', storeId: 'STR-001', salesExecutive: 'Anita Sharma', customerType: 'Residential', activationDate: '2026-11-15' },
  { id: 'RES-2026-0044', name: 'Ramya Sridhar',     phone: '9312000046', email: 'ramya.sridhar@gmail.com',  plan: 'FTTH 100Mbps', status: 'active', zone: 'Andheri West',  area: 'Andheri',      network: 'OLT-AW-01', expiry: '2027-01-01', services: ['Broadband'], cafStatus: 'Approved', createdOn: '01 Dec 2026', storeId: 'STR-002', salesExecutive: 'Arjun Kumar',  customerType: 'Residential', activationDate: '2026-12-01' },
  { id: 'RES-2026-0045', name: 'Santosh Rao',       phone: '9312000047', email: 'santosh.rao@gmail.com',    plan: 'FTTH 40Mbps',  status: 'active', zone: 'Borivali',      area: 'Borivali',     network: 'OLT-BV-01', expiry: '2027-01-01', services: ['Broadband'], cafStatus: 'Approved', createdOn: '01 Dec 2026', storeId: 'STR-001', salesExecutive: 'Arjun Kumar',  customerType: 'Residential', activationDate: '2026-12-01' },
  { id: 'RES-2026-0046', name: 'Dhivya Menon',      phone: '9312000048', email: 'dhivya.menon@gmail.com',   plan: 'FTTH 40Mbps',  status: 'active', zone: 'Chembur',       area: 'Chembur',      network: 'OLT-CH-01', expiry: '2027-01-02', services: ['Broadband'], cafStatus: 'Approved', createdOn: '02 Dec 2026', storeId: 'STR-001', salesExecutive: 'Preethi Nair', customerType: 'Residential', activationDate: '2026-12-02' },
  { id: 'RES-2026-0047', name: 'Rahul Jadhav',      phone: '9312000049', email: 'rahul.jadhav@gmail.com',   plan: 'FTTH 100Mbps', status: 'active', zone: 'Thane West',    area: 'Thane',        network: 'OLT-TN-01', expiry: '2027-01-01', services: ['Broadband'], cafStatus: 'Approved', createdOn: '01 Dec 2026', storeId: 'STR-001', salesExecutive: 'Suresh Babu',  customerType: 'Residential', activationDate: '2026-12-01' },
  { id: 'RES-2026-0048', name: 'Pooja Nair',        phone: '9312000050', email: 'pooja.nair2@gmail.com',    plan: 'FTTH 100Mbps', status: 'active', zone: 'Malad West',    area: 'Malad',        network: 'OLT-ML-01', expiry: '2027-01-02', services: ['Broadband'], cafStatus: 'Approved', createdOn: '02 Dec 2026', storeId: 'STR-001', salesExecutive: 'Anita Sharma', customerType: 'Residential', activationDate: '2026-12-02' },
  { id: 'ENT-2026-0006', name: 'Horizon Realty Ltd', phone: '9312000051', email: 'admin@horizonrealty.in',   plan: 'ILL 100Mbps',  status: 'active', zone: 'BKC',           area: 'BKC',          network: 'OLT-MC-03', expiry: '2027-01-01', services: ['ILL'], billingType: 'Postpaid', cafStatus: 'Approved', createdOn: '01 Dec 2026', storeId: 'STR-002', salesExecutive: 'Ravi Menon',   customerType: 'Corporate',    activationDate: '2026-12-01', gstNo: '27AADCH7890K1Z5', gstVerified: true },
]

// Monthly price lookup by plan name — used only for seed data; real customers
// set price via the package selected at activation (customer.subscription).
const _PLAN_PRICE = {
  'FTTH 40Mbps': 499, 'FTTH 100Mbps': 899, 'FTTH 200Mbps': 1499, 'FTTH 500Mbps': 3999,
  'FTTH 1Gbps': 7999, 'FTTB 50Mbps': 599, 'FTTB 100Mbps': 999, 'Wireless 10Mbps': 299,
  'Wireless 25Mbps': 399, 'Wireless 50Mbps': 549, 'ILL 10Mbps': 4999, 'ILL 100Mbps': 14999,
  'ILL 500Mbps': 49999, 'P2P 100Mbps': 9999, 'P2P 1Gbps': 29999, 'P2P 2Gbps': 49999,
  'P2P 10Gbps': 149999, 'Intercom Basic': 199,
}

// packagesStore plan ID lookup for plans that match by speed (100 Mbps → BWP-001,
// 200 Mbps → BWP-002). Plans without a speed-matched entry keep packageId: null
// and fall back to _PLAN_PRICE for the monthly amount.
const _PLAN_ID = {
  'FTTH 40Mbps': 'BWP-007', 'FTTH 100Mbps': 'BWP-001', 'FTTH 200Mbps': 'BWP-002',
  'FTTH 500Mbps': 'BWP-009', 'FTTH 1Gbps': 'BWP-010',
  'FTTB 50Mbps': 'BWP-004', 'FTTB 100Mbps': 'BWP-001',
  'Wireless 10Mbps': 'BWP-008', 'Wireless 25Mbps': 'BWP-005', 'Wireless 50Mbps': 'BWP-017',
  'ILL 10Mbps': 'BWP-006', 'ILL 100Mbps': 'BWP-011', 'ILL 500Mbps': 'BWP-012',
  'P2P 100Mbps': 'BWP-013', 'P2P 1Gbps': 'BWP-014', 'P2P 2Gbps': 'BWP-015',
  'P2P 10Gbps': 'BWP-016', 'Intercom Basic': 'OTH-010',
}

function _seedSubscription(c) {
  if (!c.plan) return null
  return {
    packageId: _PLAN_ID[c.plan] ?? null,
    packageName: c.plan,
    tenureDays: 30,
    price: _PLAN_PRICE[c.plan] ?? 0,
    gstRate: 18,
    hsnSac: '998422',
    startDate: null,
    expiry: c.expiry ?? null,
    status: c.status ?? null,
    addons: [],
  }
}

export const CUSTOMERS = _RAW_CUSTOMERS.map(c => {
  const connSeed = _CONNECTION_DATA[c.id]
  const kycVerifiedOn = _KYC_VERIFIED_ON.hasOwnProperty(c.id) ? _KYC_VERIFIED_ON[c.id] : _relDate(-365)
  return {
    ...c,
    subscription: c.subscription ?? _seedSubscription(c),
    connectionStatus: connSeed ?? {
      online: c.status === 'active',
      lastSeen: c.status === 'active' ? null : _relDate(-30),
      jazeServer: 'Jaze-01',
    },
    kyc: {
      ...(c.kyc ?? {}),
      verifiedOn: kycVerifiedOn,
    },
  }
})

// ── Connection status helper ──────────────────────────────────────────────────
// Returns { online, lastSeen, jazeServer } for any customer.
// Only customers that are effectively Active can be online — expired/suspended/
// inactive/disconnected customers are always offline (lastSeen is preserved).
export function getConnectionStatus(customer) {
  const isEffectivelyActive = effectiveStatus(customer) === 'active'
  const seed = customer.connectionStatus ?? {
    online: isEffectivelyActive,
    lastSeen: isEffectivelyActive ? null : null,
    jazeServer: 'Jaze-01',
  }
  if (!isEffectivelyActive) {
    return { ...seed, online: false }
  }
  return seed
}

// ── KYC validity helper ───────────────────────────────────────────────────────
// Returns { verifiedOn, validTill, daysLeft, state }
// state: 'valid' | 'expiring' | 'expired' | 'not_verified'
export function getKycValidity(customer) {
  const verifiedOn = customer.kyc?.verifiedOn ?? null
  if (!verifiedOn) return { verifiedOn: null, validTill: null, daysLeft: null, state: 'not_verified' }

  const { kycValidityMonths = 24 } = getKycSettings()
  const verifiedDate = new Date(verifiedOn)
  const validTillDate = new Date(verifiedDate)
  validTillDate.setMonth(validTillDate.getMonth() + kycValidityMonths)
  const validTill = validTillDate.toISOString().slice(0, 10)

  const today = new Date()
  today.setHours(0, 0, 0, 0)
  const daysLeft = Math.round((validTillDate - today) / 86400000)

  let state
  if (daysLeft < 0) state = 'expired'
  else if (daysLeft <= 30) state = 'expiring'
  else state = 'valid'

  return { verifiedOn, validTill, daysLeft, state }
}

// ── Status values ─────────────────────────────────────────────────────────────
// Core ISP customer status lifecycle (RES-/ENT- customers only — Intercom
// customers are a separate product line and out of scope here). 'active',
// 'suspended', 'inactive' and 'expired' are the pre-existing values.
// 'Pending Disconnection' is Phase 1 of the Customer Disconnection flow's
// interim state: a disconnection request has been raised (the Terminate
// action on CustomerDetail.jsx) but hardware recovery/billing settlement
// (later phases) haven't completed yet. 'Disconnected' is the final closed
// state — later phases will insert hardware-recovery/settlement gates in
// front of it, but for now it's reachable directly too.
export const CUSTOMER_STATUSES = ['active', 'suspended', 'inactive', 'expired', 'Pending Disconnection', 'Disconnected', 'Pending Activation']

// CAF (Customer Application Form) compliance status — a separate lifecycle
// from the connection status above (a customer can be 'active' with a
// CAF that's still 'Pending', or 'suspended' with a CAF long since
// 'Approved'). Genuinely new field: AddCustomer.jsx already generates a
// real `cafNo` per customer at creation, but until now nothing tracked
// whether that form was ever actually reviewed.
//   Pending   — CAF not yet uploaded/submitted at all.
//   Submitted — uploaded and awaiting review (AddCustomer.jsx's own
//               initial value for every newly-created customer).
//   Rejected  — reviewed and sent back (missing/invalid document, etc.) —
//               needs re-submission. No specific rejection reason is
//               tracked as its own field (nothing here backs one honestly
//               yet), just the status itself.
//   Approved  — reviewed and verified; the only status that counts toward
//               the Dashboard/Reports.jsx "CAF compliance rate".
export const CAF_STATUSES = ['Pending', 'Submitted', 'Rejected', 'Approved']

// 'expired' has no dedicated transition button of its own — `expiry` (the
// plan renewal date, already shown and date-range-filterable on the
// Customers List) is this app's existing real signal for it, so an
// 'active' customer whose plan has lapsed is *displayed* as Expired
// everywhere status is shown, without the stored status value itself ever
// becoming 'expired'. That keeps this purely a display derivation rather
// than a real transition: Suspend/Terminate/Mark Inactive stay exactly as
// available to a lapsed customer as to one within their renewal window,
// and nothing here needs its own "un-expire" action. Only overrides
// 'active' — a suspended customer past their expiry date still shows as
// Suspended, the more specific of the two.
export function effectiveStatus(customer) {
  if (customer.status === 'active' && customer.expiry && customer.expiry < new Date().toISOString().slice(0, 10)) {
    return 'expired'
  }
  return customer.status
}

// ── Dynamically added customers (e.g. from Intercom Customer creation) ───────

let _addedCustomers = []
const _listeners = []

function notify() { _listeners.forEach(fn => fn([..._addedCustomers])) }

export function getAddedCustomers() { return [..._addedCustomers] }

export function addCustomer(customer) {
  _addedCustomers = [customer, ..._addedCustomers]
  notify()
}

export function subscribeCustomers(fn) {
  _listeners.push(fn)
  return () => {
    const i = _listeners.indexOf(fn)
    if (i > -1) _listeners.splice(i, 1)
  }
}

let _overrides = {}

// Gate (Customer Disconnection flow) — a customer may not be marked
// 'Disconnected' until (a) their hardware recovery work order (Phase 3,
// customerRecoveryStore.js) has resolved, and (b) a final settlement (Phase
// 4, settlementStore.js) has been generated for them. Enforced here rather
// than only in CustomerDetail.jsx's UI so it can't be bypassed by any other
// caller.
//
// statusChangedAt — set here, once, for every caller that changes
// `status`, rather than at each of CustomerDetail.jsx's individual
// Suspend/Terminate/Mark Inactive/Reactivate/Mark as Disconnected call
// sites — this is the one real choke point every status transition
// already goes through (see the Disconnected gate above), so it's also
// the one place a new "when did this actually change" timestamp can be
// added without relying on every future status-changing call site to
// remember to set it too. Real ISO timestamp, distinct from
// `disconnectedAt` (set only by the Disconnected transition itself,
// elsewhere) — this fires for every transition, which is what
// churnStats.js's monthly churn aggregation needs.
export function updateCustomer(id, patch) {
  if (patch.status === 'Disconnected') {
    if (!isRecoveryResolvedForCustomer(id)) {
      throw new Error(`Cannot mark ${id} as 'Disconnected' — hardware recovery must be resolved first.`)
    }
    if (!hasSettlementForCustomer(id)) {
      throw new Error(`Cannot mark ${id} as 'Disconnected' — a final settlement must be generated first.`)
    }
  }
  const withStatusTimestamp = patch.status !== undefined
    ? { ...patch, statusChangedAt: new Date().toISOString() }
    : patch
  _overrides = { ..._overrides, [id]: { ...(_overrides[id] ?? {}), ...withStatusTimestamp } }
  notify()
}

export function getAllCustomers() {
  return [..._addedCustomers, ...CUSTOMERS].map(c => _overrides[c.id] ? { ...c, ..._overrides[c.id] } : c)
}

export function getCustomer(id) { return getAllCustomers().find(c => c.id === id) ?? null }

export function nextIntercomCustomerId() {
  const year = new Date().getFullYear()
  const nums = _addedCustomers
    .map(c => c.id.match(/^IC-CUST-(\d{4})-(\d+)$/))
    .filter(Boolean)
    .map(m => Number(m[2]))
  const next = (nums.length ? Math.max(...nums) : 0) + 1
  return `IC-CUST-${year}-${String(next).padStart(6, '0')}`
}

// Legacy CL-#### fallback, used only if getNextCustomerId() below is asked
// for an unrecognized/missing customerTypeId — kept so customer creation can
// never hard-fail on a bad type id, not meant to be called directly anymore.
function legacyCustomerIdFallback() {
  const nums = getAllCustomers()
    .map(c => c.id.match(/^CL-(\d+)$/))
    .filter(Boolean)
    .map(m => Number(m[1]))
  const next = (nums.length ? Math.max(...nums) : 1039) + 1
  return `CL-${next}`
}

// Unified Customer ID generator — used when converting a Won lead into a
// customer record (leadConversion.js) and anywhere else a real customer is
// created going forward. Replaces the old nextCustomerId() (CL-####, no
// Customer Type awareness) with the same per-Customer-Type
// prefix/year/padding/sequence config Lead ID and Invoice Number already
// use (see customerTypes.js's customerIdConfig, formatCustomerId(),
// getNextCustomerIdSequence()).
//
// Note: this only covers Resident/Corporate ISP customers. Intercom
// customers (nextIntercomCustomerId() above) are a separate product line
// with no Resident/Corporate Customer Type of their own, so they're
// intentionally left on their existing IC-CUST-YYYY-NNNNNN scheme rather
// than being forced through this config.
export function getNextCustomerId(customerTypeId = 'resident') {
  const type = getCustomerType(customerTypeId)
  if (!type?.customerIdConfig) return legacyCustomerIdFallback()
  const seq = getNextCustomerIdSequence(customerTypeId)
  return formatCustomerId(type.customerIdConfig, seq)
}
