import { useState, useMemo, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  UserPlus, Download, Filter, ChevronLeft, ChevronRight,
  Search, X, ChevronDown, Users, Eye, Edit2, RefreshCw, MessageSquare, Smartphone, Mail, BellOff, AlertTriangle, CheckCircle, Info,
} from 'lucide-react'
import RowActionMenu from '../components/common/RowActionMenu'
import Button from '../components/ui/Button'
import Badge from '../components/ui/Badge'
import Modal from '../components/ui/Modal'
import { FormField, Textarea, Select } from '../components/ui/FormInputs'
import ColumnManager, { useColumnPrefs } from '../components/table/ColumnManager'
import { getAllCustomers, subscribeCustomers, effectiveStatus, getConnectionStatus, getKycValidity } from '../data/customersData'
import { logAudit } from '../data/auditLogStore'
import { canSend } from '../utils/dndUtils'
import { getTemplatesForChannel } from '../data/notificationTemplatesStore'
import { addBroadcast } from '../data/broadcastsStore'
import { render as renderTemplate } from '../utils/templateRender'
import { getBadgesForCustomer, subscribeLoyaltyBadges, getLoyaltyBadges, colorFor } from '../data/loyaltyBadgesStore'
import { exportCsv } from '../utils/csvExport'

// Customer List table's Show/Hide Columns default set. Customer Name is
// locked so the table can never end up with zero identifying columns visible.
// Email, Branch and Created are not part of the shared customer record shape
// (customersData.js) and are intentionally omitted rather than invented.
// Customer Type and Connection are derived from existing fields (id prefix,
// network) the same way Sales.jsx derives its Customer Type column from the
// lead's pipeline.
const CUSTOMER_TABLE_COLUMNS = [
  { key: 'customerId',   label: 'Customer ID',   visible: true, defaultVisible: true },
  { key: 'customerName', label: 'Customer Name', visible: true, defaultVisible: true, locked: true },
  { key: 'customerType', label: 'Customer Type', visible: true, defaultVisible: true },
  { key: 'area',         label: 'Area',          visible: true, defaultVisible: true },
  { key: 'phone',        label: 'Phone',         visible: true, defaultVisible: true },
  { key: 'plan',         label: 'Plan',          visible: true, defaultVisible: true },
  { key: 'status',       label: 'Status',        visible: true, defaultVisible: true },
  { key: 'connection',   label: 'Connection',    visible: true, defaultVisible: true },
  { key: 'billingType',  label: 'Billing Type',  visible: false, defaultVisible: false },
  { key: 'loyaltyBadge', label: 'Loyalty Badge', visible: false, defaultVisible: false },
  { key: 'actions',      label: 'Actions',       visible: true, defaultVisible: true },
]

// ── Mock data ────────────────────────────────────────────────────────────────

const SERVICE_STYLE = {
  'Broadband':    'bg-brand-blue/10 text-brand-blue',
  'Landline':     'bg-navy/10 text-navy',
  'OTT':          'bg-purple-100 text-purple-700',
  'ILL':          'bg-brand-orange/10 text-brand-orange',
  'Intercom':     'bg-cyan-100 text-cyan-700',
  'Business BB':  'bg-emerald-100 text-emerald-700',
}

const CUSTOMER_TYPE_STYLE = {
  Residential: 'bg-blue-50 text-blue-600',
  Corporate:   'bg-fuchsia-50 text-fuchsia-600',
}

const STATUS_CFG = {
  active:    { variant: 'green',  label: 'Active' },
  suspended: { variant: 'yellow', label: 'Suspended' },
  inactive:  { variant: 'gray',   label: 'Inactive' },
  expired:   { variant: 'red',    label: 'Expired' },
  // Phase 1 Customer Disconnection flow (see customersData.js's
  // CUSTOMER_STATUSES) — kept visually distinct from 'suspended'.
  'Pending Disconnection': { variant: 'orange', label: 'Pending Disconnection' },
  'Disconnected':          { variant: 'black',  label: 'Disconnected' },
  'Pending Activation':    { variant: 'blue',   label: 'Pending Activation' },
}

// This module (and its filters/status tabs below) is scoped to core ISP
// customers only — Intercom is its own product line with its own IDs
// (IC-CUST-…) and its own list page (IntercomCustomers.jsx).
const CORE_ID_PREFIXES = ['RES-', 'ENT-']
function isCoreCustomer(c) { return CORE_ID_PREFIXES.some(p => c.id.startsWith(p)) }

const ALL_SERVICES = ['Broadband','Landline','OTT','ILL','Intercom','Business BB']
const LOCALITIES = ['Lokhandwala','Versova','MIDC','Juhu Scheme','Malad Link Road','Powai Lake Road','BKC Road','Nariman Point','Lower Parel West']
const BRANCHES   = ['Andheri Branch','Bandra Branch','Borivali Branch','Thane Branch','Powai Branch','South Mumbai Branch']
const SALES_PERSONS = ['Pradeep Kumar','Salim Khan','Neha Gupta','Rajesh Patel','Ananya Mehta']
const ENGINEERS  = ['Arjun Kumar','Preethi Nair','Suresh Babu','Kiran Desai','Vinod Sharma']
const PARTNERS   = ['CityLink Franchise - Andheri','NetPoint Partners - Bandra','Speedy Net - Thane','ConnectPro - Powai']

const PAGE_SIZE = 25
const STATUS_TABS = ['All','Active','Pending Activation','Suspended','Inactive','Expired','Pending Disconnection','Disconnected']

// ── Sub-components ───────────────────────────────────────────────────────────

function ServicePill({ service }) {
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${SERVICE_STYLE[service] ?? 'bg-gray-100 text-gray-600'}`}>
      {service}
    </span>
  )
}

function CustomerTypePill({ type }) {
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${CUSTOMER_TYPE_STYLE[type] ?? 'bg-gray-100 text-gray-600'}`}>
      {type}
    </span>
  )
}

// customersData.js stores phone as plain digits (no separator); this page
// previously displayed its own local copy pre-formatted as "XXXXX XXXXX".
// Reformat here so the switch to the shared store doesn't visibly regress it.
function formatPhone(phone) {
  return /^\d{10}$/.test(phone) ? phone.replace(/(\d{5})(\d{5})/, '$1 $2') : phone
}

function FilterSelect({ label, value, onChange, options }) {
  return (
    <div className="relative">
      <select
        value={value}
        onChange={e => onChange(e.target.value)}
        className="appearance-none pl-3 pr-8 py-1.5 text-sm bg-white border border-surface-border rounded-lg text-gray-700 focus:outline-none focus:ring-2 focus:ring-brand-blue/30 cursor-pointer"
      >
        <option value="">{label}</option>
        {options.map(o => <option key={o} value={o}>{o}</option>)}
      </select>
      <ChevronDown size={13} className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
    </div>
  )
}

// ── Main component ───────────────────────────────────────────────────────────

export default function Customers() {
  const navigate = useNavigate()

  // Shared with CustomerDetail.jsx (whose Suspend/Terminate flow calls
  // updateCustomer()) via customersData.js's getAllCustomers()/
  // subscribeCustomers() pub/sub store, rather than this page's own
  // previously-separate hardcoded copy — so a status change made there
  // (e.g. Terminate → 'Pending Disconnection') shows up here live.
  const [customers, setCustomers] = useState(() => getAllCustomers().filter(isCoreCustomer))
  useEffect(() => subscribeCustomers(() => setCustomers(getAllCustomers().filter(isCoreCustomer))), [])

  const ZONES    = useMemo(() => [...new Set(customers.map(c => c.zone))].sort(), [customers])
  const AREAS    = useMemo(() => [...new Set(customers.map(c => c.area).filter(Boolean))].sort(), [customers])
  const NETWORKS = useMemo(() => [...new Set(customers.map(c => c.network).filter(Boolean))].sort(), [customers])
  const PLANS    = useMemo(() => [...new Set(customers.map(c => c.plan))].sort(), [customers])

  const [search,          setSearch]          = useState('')
  const [statusTab,       setStatusTab]       = useState('All')
  const [selected,        setSelected]        = useState(new Set())
  const [page,            setPage]            = useState(1)
  const [tableColumns, setTableColumns] = useColumnPrefs('columnPrefs:customerTable', CUSTOMER_TABLE_COLUMNS)
  const visibleCols = new Set(tableColumns.filter(c => c.visible).map(c => c.key))

  // Applied filters (drive the table)
  const [filterService,   setFilterService]   = useState('')
  const [filterZone,      setFilterZone]      = useState('')
  const [filterArea,      setFilterArea]      = useState('')
  const [filterNetwork,   setFilterNetwork]   = useState('')
  const [filterLocality,  setFilterLocality]  = useState('')
  const [filterBranch,    setFilterBranch]    = useState('')
  const [filterSales,     setFilterSales]     = useState('')
  const [filterEngineer,  setFilterEngineer]  = useState('')
  const [filterPartner,   setFilterPartner]   = useState('')
  const [filterCustType,  setFilterCustType]  = useState('')
  const [filterPipeline,  setFilterPipeline]  = useState('')
  const [filterOnline,    setFilterOnline]    = useState('')
  const [filterKycStatus, setFilterKycStatus] = useState('')
  const [filterPlan,      setFilterPlan]      = useState('')
  const [filterRegFrom,   setFilterRegFrom]   = useState('')
  const [filterRegTo,     setFilterRegTo]     = useState('')
  const [filterExpFrom,   setFilterExpFrom]   = useState('')
  const [filterExpTo,     setFilterExpTo]     = useState('')
  const [filterDueFrom,   setFilterDueFrom]   = useState('')
  const [filterDueTo,     setFilterDueTo]     = useState('')
  const [filterDnd,         setFilterDnd]         = useState('')
  const [filterBillingType, setFilterBillingType] = useState('')
  const [filterLoyaltyBadge, setFilterLoyaltyBadge] = useState('')
  const [, setBadgesTick] = useState(0)
  useEffect(() => subscribeLoyaltyBadges(() => setBadgesTick(t => t + 1)), [])
  const [bulkMsgOpen,      setBulkMsgOpen]      = useState(false)
  const [bulkMsgChannel,   setBulkMsgChannel]   = useState('SMS')
  const [bulkMsgTemplateId, setBulkMsgTemplateId] = useState('')
  const [bulkMsgText,      setBulkMsgText]      = useState('')

  // Drawer state (draft — only applied on "Apply Filters")
  const EMPTY_DRAFT = {
    service: '', zone: '', area: '', network: '', locality: '', branch: '',
    sales: '', engineer: '', partner: '', custType: '', pipeline: '',
    online: '', kycStatus: '', plan: '', regFrom: '', regTo: '', expFrom: '', expTo: '',
    dueFrom: '', dueTo: '', dnd: '', billingType: '', loyaltyBadge: '',
  }
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [draft,      setDraft]      = useState(EMPTY_DRAFT)

  function openDrawer() {
    setDraft({
      service: filterService, zone: filterZone, area: filterArea, network: filterNetwork,
      locality: filterLocality, branch: filterBranch, sales: filterSales,
      engineer: filterEngineer, partner: filterPartner, custType: filterCustType,
      pipeline: filterPipeline, online: filterOnline, kycStatus: filterKycStatus, plan: filterPlan,
      regFrom: filterRegFrom, regTo: filterRegTo, expFrom: filterExpFrom,
      expTo: filterExpTo, dueFrom: filterDueFrom, dueTo: filterDueTo, dnd: filterDnd,
      billingType: filterBillingType, loyaltyBadge: filterLoyaltyBadge,
    })
    setDrawerOpen(true)
  }

  function applyDrawer() {
    setFilterService(draft.service);   setFilterZone(draft.zone);
    setFilterArea(draft.area);         setFilterNetwork(draft.network);
    setFilterLocality(draft.locality); setFilterBranch(draft.branch);
    setFilterSales(draft.sales);       setFilterEngineer(draft.engineer);
    setFilterPartner(draft.partner);   setFilterCustType(draft.custType);
    setFilterPipeline(draft.pipeline); setFilterOnline(draft.online);
    setFilterKycStatus(draft.kycStatus);
    setFilterPlan(draft.plan);         setFilterRegFrom(draft.regFrom);
    setFilterRegTo(draft.regTo);       setFilterExpFrom(draft.expFrom);
    setFilterExpTo(draft.expTo);       setFilterDueFrom(draft.dueFrom);
    setFilterDueTo(draft.dueTo);       setFilterDnd(draft.dnd);
    setFilterBillingType(draft.billingType);
    setFilterLoyaltyBadge(draft.loyaltyBadge);
    setPage(1)
    setDrawerOpen(false)
  }

  function resetDrawer() { setDraft(EMPTY_DRAFT) }

  function d(key, val) { setDraft(prev => ({ ...prev, [key]: val })) }

  const filtered = useMemo(() => {
    const q = search.toLowerCase().trim()
    return customers.filter(c => {
      if (q && !c.name.toLowerCase().includes(q) && !c.phone.includes(q) && !c.id.toLowerCase().includes(q)) return false
      if (statusTab !== 'All' && effectiveStatus(c).toLowerCase() !== statusTab.toLowerCase()) return false
      if (filterService  && !(c.services ?? []).includes(filterService)) return false
      if (filterZone     && c.zone    !== filterZone)             return false
      if (filterArea     && c.area    !== filterArea)             return false
      if (filterNetwork  && c.network !== filterNetwork)          return false
      if (filterPlan     && c.plan    !== filterPlan)             return false
      if (filterExpFrom  && c.expiry  <  filterExpFrom)           return false
      if (filterExpTo    && c.expiry  >  filterExpTo)             return false
      if (filterPipeline && filterPipeline === 'Residential' && !c.id.startsWith('RES')) return false
      if (filterPipeline && filterPipeline === 'Enterprise'  && !c.id.startsWith('ENT')) return false
      if (filterOnline === 'Online'  && !getConnectionStatus(c).online) return false
      if (filterOnline === 'Offline' && getConnectionStatus(c).online)  return false
      if (filterDnd === 'DND On'  && !c.dnd?.enabled) return false
      if (filterDnd === 'DND Off' && c.dnd?.enabled)  return false
      if (filterBillingType && (c.billingType ?? 'Prepaid') !== filterBillingType) return false
      if (filterLoyaltyBadge && !getBadgesForCustomer(c).some(b => b.name === filterLoyaltyBadge)) return false
      if (filterKycStatus && getKycValidity(c).state !== filterKycStatus) return false
      return true
    })
  }, [customers, search, statusTab, filterService, filterZone, filterArea, filterNetwork,
      filterPlan, filterExpFrom, filterExpTo, filterPipeline, filterDnd, filterBillingType, filterLoyaltyBadge,
      filterOnline, filterKycStatus])

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE))
  const paginated  = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)

  const allOnPage = paginated.length > 0 && paginated.every(r => selected.has(r.id))

  function toggleAll() {
    setSelected(prev => {
      const next = new Set(prev)
      if (allOnPage) paginated.forEach(r => next.delete(r.id))
      else           paginated.forEach(r => next.add(r.id))
      return next
    })
  }

  function toggleRow(id) {
    setSelected(prev => {
      const next = new Set(prev)
      next.has(id) ? next.delete(id) : next.add(id)
      return next
    })
  }

  function clearAllFilters() {
    setFilterService(''); setFilterZone(''); setFilterArea(''); setFilterNetwork('')
    setFilterLocality(''); setFilterBranch(''); setFilterSales(''); setFilterEngineer('')
    setFilterPartner(''); setFilterCustType(''); setFilterPipeline(''); setFilterOnline('')
    setFilterKycStatus('');
    setFilterPlan(''); setFilterRegFrom(''); setFilterRegTo('')
    setFilterExpFrom(''); setFilterExpTo(''); setFilterDueFrom(''); setFilterDueTo('')
    setFilterDnd(''); setFilterBillingType(''); setFilterLoyaltyBadge('')
    setPage(1)
  }

  const activeFiltersCount = [
    filterService, filterZone, filterArea, filterNetwork,
    filterLocality, filterBranch, filterSales, filterEngineer, filterPartner,
    filterCustType, filterPipeline, filterOnline, filterKycStatus, filterPlan,
    filterRegFrom, filterRegTo, filterExpFrom, filterExpTo, filterDueFrom, filterDueTo,
    filterDnd, filterBillingType, filterLoyaltyBadge,
  ].filter(Boolean).length

  const statusCounts = useMemo(() => {
    const base = {
      All: customers.length, Active: 0, Suspended: 0, Inactive: 0, Expired: 0,
      'Pending Disconnection': 0, Disconnected: 0,
    }
    customers.forEach(c => { const s = effectiveStatus(c); const k = s.charAt(0).toUpperCase() + s.slice(1); if (k in base) base[k]++ })
    return base
  }, [customers])

  // Export — respects Column Manager's current visibility (visibleCols) the
  // same way the table itself does, column-by-column; Services/Zone/Expiry
  // are always included since those three are always-shown table columns
  // too (not part of CUSTOMER_TABLE_COLUMNS' toggleable set). 'Actions' is
  // excluded even if toggled visible — there's no underlying data for it.
  function buildCustomerExportRows(list) {
    return list.map(c => {
      const cfg = STATUS_CFG[effectiveStatus(c)] ?? STATUS_CFG.inactive
      const row = {}
      if (visibleCols.has('customerId'))   row['Customer ID'] = c.id
      if (visibleCols.has('customerName')) row['Customer Name'] = c.name
      if (visibleCols.has('customerType')) row['Customer Type'] = c.id.startsWith('ENT') ? 'Corporate' : 'Residential'
      if (visibleCols.has('area'))         row['Area'] = c.area ?? ''
      if (visibleCols.has('phone'))        row['Phone'] = formatPhone(c.phone)
      row['Services'] = (c.services ?? []).join(', ')
      if (visibleCols.has('plan'))         row['Plan'] = c.plan ?? ''
      row['Radius'] = c.zone ?? ''
      row['Expiry'] = c.expiry ?? ''
      if (visibleCols.has('status'))     row['Status'] = cfg.label
      if (visibleCols.has('connection')) row['Connection'] = c.network ?? ''
      return row
    })
  }

  // "Export" — all currently-filtered customers (search + active filters,
  // the same `filtered` set the table/pagination/count already use).
  function handleExportAll() {
    exportCsv(`customers_export_${new Date().toISOString().slice(0, 10)}.csv`, buildCustomerExportRows(filtered))
  }

  // "Export (N)" — only the checked rows, looked up against the full
  // (unfiltered) customer list so a filter change after selecting doesn't
  // silently drop a still-checked row from the download.
  function handleExportSelected() {
    exportCsv(
      `customers_export_selected_${new Date().toISOString().slice(0, 10)}.csv`,
      buildCustomerExportRows(customers.filter(c => selected.has(c.id)))
    )
  }

  return (
    <div className="p-6 space-y-5">

      {/* ── Page header ── */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Customers</h1>
          <p className="text-sm text-gray-500 mt-0.5">
            {filtered.length} of {customers.length} customers
            {selected.size > 0 && <span className="ml-2 font-medium text-brand-blue">· {selected.size} selected</span>}
          </p>
        </div>
        <div className="flex gap-2">
          {selected.size > 0 && (
            <>
              <Button variant="secondary" size="sm" icon={<Download size={14} />} onClick={handleExportSelected}>
                Export ({selected.size})
              </Button>
              <Button variant="secondary" size="sm" icon={<MessageSquare size={14} />} onClick={() => { setBulkMsgText(''); setBulkMsgTemplateId(''); setBulkMsgChannel('SMS'); setBulkMsgOpen(true) }}>
                Send Message ({selected.size})
              </Button>
            </>
          )}
          {selected.size === 0 && (
            <Button variant="secondary" size="sm" icon={<Download size={14} />} onClick={handleExportAll}>Export</Button>
          )}
          <ColumnManager columns={tableColumns} onChange={setTableColumns} />
        </div>
      </div>

      {/* ── Search + filter bar ── */}
      <div className="flex flex-wrap items-center gap-3">
        {/* Search */}
        <div className="relative">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            value={search}
            onChange={e => { setSearch(e.target.value); setPage(1) }}
            placeholder="Search name, phone, customer ID, MAC, serial…"
            className="pl-9 pr-8 py-1.5 text-sm w-72 bg-white border border-surface-border rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-blue/30"
          />
          {search && (
            <button onClick={() => setSearch('')} className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600">
              <X size={13} />
            </button>
          )}
        </div>

        {/* Filters button → opens drawer */}
        <button
          onClick={openDrawer}
          className={`inline-flex items-center gap-2 px-3 py-1.5 text-sm font-medium rounded-lg border transition-colors shrink-0 ${
            activeFiltersCount > 0
              ? 'bg-brand-blue text-white border-brand-blue hover:bg-brand-blue/90'
              : 'bg-white text-gray-700 border-surface-border hover:bg-gray-50'
          }`}
        >
          <Filter size={13} />
          Filters
          {activeFiltersCount > 0 && (
            <span className="bg-white/25 text-white rounded-full w-4 h-4 text-xs flex items-center justify-center font-bold leading-none">{activeFiltersCount}</span>
          )}
        </button>

        {activeFiltersCount > 0 && (
          <button onClick={clearAllFilters} className="text-xs text-gray-500 hover:text-red-500 flex items-center gap-1">
            <X size={12} /> Clear filters
          </button>
        )}

        {/* Status tabs */}
        <div className="flex gap-1 ml-auto bg-gray-100 rounded-lg p-0.5">
          {STATUS_TABS.map(tab => (
            <button
              key={tab}
              onClick={() => { setStatusTab(tab); setPage(1) }}
              className={`px-3 py-1 rounded-md text-xs font-semibold transition-all ${statusTab === tab ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500 hover:text-gray-700'}`}
            >
              {tab}
              <span className={`ml-1.5 text-xs ${statusTab === tab ? 'text-brand-blue' : 'text-gray-400'}`}>
                {statusCounts[tab]}
              </span>
            </button>
          ))}
        </div>
      </div>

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
              <Filter size={15} className="text-purple-600" />
              <h2 className="text-sm font-bold text-gray-900">Filters</h2>
              {activeFiltersCount > 0 && (
                <span className="px-1.5 py-0.5 bg-purple-100 text-purple-700 text-[10px] font-bold rounded-full">
                  {activeFiltersCount} active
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

            {/* Section 1 — Temporal */}
            {[
              ['Registration Date', 'regFrom', 'regTo'],
              ['Expiry Date',       'expFrom', 'expTo'],
              ['Due Date',          'dueFrom', 'dueTo'],
            ].map(([label, fromKey, toKey]) => (
              <div key={label}>
                <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">{label}</label>
                <div className="space-y-2">
                  <div>
                    <p className="text-xs text-gray-400 mb-1">From</p>
                    <input type="date" value={draft[fromKey]} onChange={e => d(fromKey, e.target.value)}
                      className="w-full text-sm border border-surface-border rounded-lg px-3 py-2.5 bg-white focus:outline-none focus:ring-2 focus:ring-purple-400/40 focus:border-purple-400 text-gray-700" />
                  </div>
                  <div>
                    <p className="text-xs text-gray-400 mb-1">To</p>
                    <input type="date" value={draft[toKey]} onChange={e => d(toKey, e.target.value)}
                      className="w-full text-sm border border-surface-border rounded-lg px-3 py-2.5 bg-white focus:outline-none focus:ring-2 focus:ring-purple-400/40 focus:border-purple-400 text-gray-700" />
                  </div>
                </div>
              </div>
            ))}

            {/* Section 2 — Geographic */}
            {[
              ['Area',     'area',     AREAS],
              ['Locality', 'locality', LOCALITIES],
              ['Branch',   'branch',   BRANCHES],
              ['Radius',   'zone',     ZONES],
            ].map(([label, key, opts]) => (
              <div key={label}>
                <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">{label}</label>
                <div className="relative">
                  <select value={draft[key]} onChange={e => d(key, e.target.value)}
                    className="w-full appearance-none text-sm border border-surface-border rounded-lg pl-3 pr-8 py-2.5 bg-white focus:outline-none focus:ring-2 focus:ring-purple-400/40 focus:border-purple-400 text-gray-700 cursor-pointer">
                    <option value="">All</option>
                    {opts.map(o => <option key={o} value={o}>{o}</option>)}
                  </select>
                  <ChevronDown size={13} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
                </div>
              </div>
            ))}

            {/* Section 3 — Sales / Team */}
            {[
              ['Sales Person',        'sales',    SALES_PERSONS],
              ['Assigned Engineer',   'engineer', ENGINEERS],
              ['Partner / Franchise', 'partner',  PARTNERS],
            ].map(([label, key, opts]) => (
              <div key={label}>
                <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">{label}</label>
                <div className="relative">
                  <select value={draft[key]} onChange={e => d(key, e.target.value)}
                    className="w-full appearance-none text-sm border border-surface-border rounded-lg pl-3 pr-8 py-2.5 bg-white focus:outline-none focus:ring-2 focus:ring-purple-400/40 focus:border-purple-400 text-gray-700 cursor-pointer">
                    <option value="">All</option>
                    {opts.map(o => <option key={o} value={o}>{o}</option>)}
                  </select>
                  <ChevronDown size={13} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
                </div>
              </div>
            ))}

            {/* Section 4 — Status / Type */}
            <div>
              <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">Customer Type</label>
              <div className="flex gap-4">
                {['', 'Residential', 'Corporate'].map(v => (
                  <label key={v} className="flex items-center gap-1.5 cursor-pointer">
                    <input type="radio" name="draft-custType" value={v} checked={draft.custType === v}
                      onChange={() => d('custType', v)} className="accent-purple-600" />
                    <span className="text-sm text-gray-700">{v || 'All'}</span>
                  </label>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">Pipeline</label>
              <div className="flex gap-4">
                {['', 'Residential', 'Enterprise'].map(v => (
                  <label key={v} className="flex items-center gap-1.5 cursor-pointer">
                    <input type="radio" name="draft-pipeline" value={v} checked={draft.pipeline === v}
                      onChange={() => d('pipeline', v)} className="accent-purple-600" />
                    <span className="text-sm text-gray-700">{v || 'All'}</span>
                  </label>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">Service Type</label>
              <div className="relative">
                <select value={draft.service} onChange={e => d('service', e.target.value)}
                  className="w-full appearance-none text-sm border border-surface-border rounded-lg pl-3 pr-8 py-2.5 bg-white focus:outline-none focus:ring-2 focus:ring-purple-400/40 focus:border-purple-400 text-gray-700 cursor-pointer">
                  <option value="">All</option>
                  {ALL_SERVICES.map(o => <option key={o} value={o}>{o}</option>)}
                </select>
                <ChevronDown size={13} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
              </div>
            </div>

            {/* Section 5 — Technical */}
            <div>
              <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">Online / Offline</label>
              <div className="flex gap-4">
                {['', 'Online', 'Offline'].map(v => (
                  <label key={v} className="flex items-center gap-1.5 cursor-pointer">
                    <input type="radio" name="draft-online" value={v} checked={draft.online === v}
                      onChange={() => d('online', v)} className="accent-purple-600" />
                    <span className="text-sm text-gray-700">{v || 'All'}</span>
                  </label>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">DND Status</label>
              <div className="flex gap-4">
                {['', 'DND On', 'DND Off'].map(v => (
                  <label key={v} className="flex items-center gap-1.5 cursor-pointer">
                    <input type="radio" name="draft-dnd" value={v} checked={draft.dnd === v}
                      onChange={() => d('dnd', v)} className="accent-purple-600" />
                    <span className="text-sm text-gray-700">{v || 'All'}</span>
                  </label>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">KYC Status</label>
              <div className="flex flex-wrap gap-3">
                {[['', 'All'], ['valid', 'Valid'], ['expiring', 'Expiring'], ['expired', 'Expired'], ['not_verified', 'Not Verified']].map(([v, label]) => (
                  <label key={v} className="flex items-center gap-1.5 cursor-pointer">
                    <input type="radio" name="draft-kycStatus" value={v} checked={draft.kycStatus === v}
                      onChange={() => d('kycStatus', v)} className="accent-purple-600" />
                    <span className="text-sm text-gray-700">{label}</span>
                  </label>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">Billing Type</label>
              <div className="flex gap-4">
                {['', 'Prepaid', 'Postpaid', 'Advance'].map(v => (
                  <label key={v} className="flex items-center gap-1.5 cursor-pointer">
                    <input type="radio" name="draft-billingType" value={v} checked={draft.billingType === v}
                      onChange={() => d('billingType', v)} className="accent-purple-600" />
                    <span className="text-sm text-gray-700">{v || 'All'}</span>
                  </label>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">Loyalty Badge</label>
              <div className="relative">
                <select value={draft.loyaltyBadge} onChange={e => d('loyaltyBadge', e.target.value)}
                  className="w-full appearance-none text-sm border border-surface-border rounded-lg pl-3 pr-8 py-2.5 bg-white focus:outline-none focus:ring-2 focus:ring-purple-400/40 focus:border-purple-400 text-gray-700 cursor-pointer">
                  <option value="">All</option>
                  {getLoyaltyBadges().filter(b => b.active).map(b => (
                    <option key={b.id} value={b.name}>{b.name}</option>
                  ))}
                </select>
                <ChevronDown size={13} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">Package Name</label>
              <div className="relative">
                <select value={draft.plan} onChange={e => d('plan', e.target.value)}
                  className="w-full appearance-none text-sm border border-surface-border rounded-lg pl-3 pr-8 py-2.5 bg-white focus:outline-none focus:ring-2 focus:ring-purple-400/40 focus:border-purple-400 text-gray-700 cursor-pointer">
                  <option value="">All</option>
                  {PLANS.map(o => <option key={o} value={o}>{o}</option>)}
                </select>
                <ChevronDown size={13} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
              </div>
            </div>

          </div>

          {/* Sticky footer */}
          <div className="shrink-0 px-5 py-4 border-t border-surface-border bg-gray-50 flex items-center gap-3">
            <button
              onClick={resetDrawer}
              className="flex-1 py-2.5 text-sm font-semibold text-red-500 hover:text-red-700 border border-red-200 hover:border-red-300 rounded-xl transition-colors bg-white"
            >
              Clear All Filters
            </button>
            <button
              onClick={applyDrawer}
              className="flex-1 py-2.5 text-sm font-semibold text-white bg-purple-600 hover:bg-purple-700 rounded-xl transition-colors shadow-sm"
            >
              Apply Filters
            </button>
          </div>

        </div>
      </div>

      {/* ── Table ── */}
      <div className="bg-white rounded-xl shadow-card border border-surface-border overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-surface-border bg-gray-50/60">
                <th className="px-4 py-3 w-10 shrink-0">
                  <input
                    type="checkbox"
                    checked={allOnPage}
                    onChange={toggleAll}
                    className="rounded border-gray-300 text-brand-blue focus:ring-brand-blue/30 cursor-pointer"
                  />
                </th>
                {visibleCols.has('customerId') && <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wide whitespace-nowrap min-w-[148px]">Customer ID</th>}
                {visibleCols.has('customerName') && <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wide min-w-[160px]">Name</th>}
                {visibleCols.has('customerType') && <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wide whitespace-nowrap min-w-[120px]">Customer Type</th>}
                {visibleCols.has('area') && <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wide whitespace-nowrap min-w-[120px]">Area</th>}
                {visibleCols.has('phone') && <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wide whitespace-nowrap min-w-[120px]">Phone</th>}
                <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wide min-w-[200px]">Services</th>
                {visibleCols.has('plan') && <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wide whitespace-nowrap min-w-[140px]">Plan</th>}
                <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wide whitespace-nowrap min-w-[100px]">Expiry</th>
                {visibleCols.has('status') && <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wide min-w-[100px]">Status</th>}
                {visibleCols.has('connection') && <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wide whitespace-nowrap min-w-[130px]">Connection</th>}
                {visibleCols.has('billingType') && <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wide whitespace-nowrap min-w-[110px]">Billing Type</th>}
                {visibleCols.has('loyaltyBadge') && <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wide whitespace-nowrap min-w-[140px]">Loyalty Badge</th>}
                {visibleCols.has('actions') && <th className="px-4 py-3 w-12 text-center text-xs font-semibold text-gray-500 uppercase tracking-wide">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-surface-border">
              {paginated.length === 0 ? (
                <tr>
                  <td colSpan={4 + visibleCols.size} className="px-4 py-14 text-center text-sm text-gray-400">
                    <Users size={32} className="mx-auto mb-2 text-gray-200" />
                    No customers found
                  </td>
                </tr>
              ) : paginated.map(c => {
                const cfg = STATUS_CFG[effectiveStatus(c)] ?? STATUS_CFG.inactive
                const isSelected = selected.has(c.id)
                const customerType = c.id.startsWith('ENT') ? 'Corporate' : 'Residential'
                return (
                  <tr
                    key={c.id}
                    onClick={() => navigate(`/customers/${c.id}`)}
                    className={`cursor-pointer transition-colors hover:bg-blue-50/40 ${isSelected ? 'bg-brand-blue/5' : ''}`}
                  >
                    <td className="px-4 py-3" onClick={e => e.stopPropagation()}>
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => toggleRow(c.id)}
                        className="rounded border-gray-300 text-brand-blue focus:ring-brand-blue/30 cursor-pointer"
                      />
                    </td>
                    {visibleCols.has('customerId') && (
                      <td className="px-4 py-3">
                        <span className="font-mono text-xs text-brand-blue font-semibold">{c.id}</span>
                      </td>
                    )}
                    {visibleCols.has('customerName') && (
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2.5">
                          <div className="w-7 h-7 rounded-full bg-gradient-to-br from-brand-blue to-navy flex items-center justify-center text-white text-xs font-bold shrink-0">
                            {c.name.charAt(0)}
                          </div>
                          <span className="font-medium text-gray-800 whitespace-nowrap">{c.name}</span>
                        </div>
                      </td>
                    )}
                    {visibleCols.has('customerType') && (
                      <td className="px-4 py-3 whitespace-nowrap">
                        <CustomerTypePill type={customerType} />
                      </td>
                    )}
                    {visibleCols.has('area') && (
                      <td className="px-4 py-3 text-gray-600 text-xs whitespace-nowrap">{c.area ?? '—'}</td>
                    )}
                    {visibleCols.has('phone') && (
                      <td className="px-4 py-3 text-gray-600 text-xs font-mono">{formatPhone(c.phone)}</td>
                    )}
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap gap-1">
                        {(c.services ?? []).map(s => <ServicePill key={s} service={s} />)}
                      </div>
                    </td>
                    {visibleCols.has('plan') && (
                      <td className="px-4 py-3 text-gray-600 text-xs whitespace-nowrap">{c.plan}</td>
                    )}
                    <td className="px-4 py-3 text-gray-500 text-xs whitespace-nowrap">{c.expiry ?? '—'}</td>
                    {visibleCols.has('status') && (
                      <td className="px-4 py-3">
                        <Badge variant={cfg.variant} dot size="sm">{cfg.label}</Badge>
                      </td>
                    )}
                    {visibleCols.has('connection') && (
                      <td className="px-4 py-3 whitespace-nowrap">
                        {(() => {
                          const cs = getConnectionStatus(c)
                          return (
                            <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold border ${cs.online ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-gray-100 text-gray-500 border-gray-200'}`}>
                              <span className={`w-1.5 h-1.5 rounded-full ${cs.online ? 'bg-emerald-500' : 'bg-red-400'}`} />
                              {cs.online ? 'Online' : 'Offline'}
                            </span>
                          )
                        })()}
                      </td>
                    )}
                    {visibleCols.has('billingType') && (
                      <td className="px-4 py-3 text-gray-700 text-xs whitespace-nowrap">{c.billingType ?? 'Prepaid'}</td>
                    )}
                    {visibleCols.has('loyaltyBadge') && (
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap gap-1">
                          {getBadgesForCustomer(c).map((badge, i) => {
                            const style = colorFor(badge.color)
                            return (
                              <span key={i} className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-[11px] font-medium ${style.bg} ${style.text}`}>
                                {badge.name}
                              </span>
                            )
                          })}
                          {getBadgesForCustomer(c).length === 0 && <span className="text-gray-400 text-xs">—</span>}
                        </div>
                      </td>
                    )}
                    {visibleCols.has('actions') && (
                      <td className="px-4 py-3 w-12 text-center" onClick={e => e.stopPropagation()}>
                        <RowActionMenu
                          className="w-7 h-7 flex items-center justify-center rounded-lg transition-colors mx-auto text-gray-400 hover:text-gray-600 hover:bg-gray-100"
                          activeClassName="w-7 h-7 flex items-center justify-center rounded-lg transition-colors mx-auto bg-gray-100 text-gray-700"
                        >
                          <button
                            onClick={() => navigate(`/customers/${c.id}`)}
                            className="flex items-center gap-2.5 w-full px-3 py-2 text-xs text-gray-700 hover:bg-gray-50 transition-colors"
                          >
                            <Eye size={13} className="text-brand-blue shrink-0" /> View Details
                          </button>
                          <button
                            className="flex items-center gap-2.5 w-full px-3 py-2 text-xs text-gray-700 hover:bg-gray-50 transition-colors"
                          >
                            <Edit2 size={13} className="text-gray-400 shrink-0" /> Edit Profile
                          </button>
                          {effectiveStatus(c) === 'expired' && (
                            <button
                              onClick={() => navigate(`/customers/${c.id}/packages`)}
                              className="flex items-center gap-2.5 w-full px-3 py-2 text-xs text-green-700 hover:bg-green-50 transition-colors"
                            >
                              <RefreshCw size={13} className="text-green-600 shrink-0" /> Renew Subscription
                            </button>
                          )}
                        </RowActionMenu>
                      </td>
                    )}
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>

        {/* ── Pagination ── */}
        <div className="flex items-center justify-between px-4 py-3 border-t border-surface-border bg-gray-50/40">
          <p className="text-xs text-gray-500">
            Showing {filtered.length === 0 ? 0 : (page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, filtered.length)} of {filtered.length} results
          </p>
          <div className="flex items-center gap-1">
            <button
              onClick={() => setPage(p => Math.max(1, p - 1))}
              disabled={page === 1}
              className="w-7 h-7 flex items-center justify-center rounded text-gray-500 hover:bg-white hover:shadow-sm disabled:opacity-30 disabled:cursor-not-allowed transition-all"
            >
              <ChevronLeft size={14} />
            </button>
            {Array.from({ length: totalPages }, (_, i) => i + 1)
              .filter(p => p === 1 || p === totalPages || Math.abs(p - page) <= 1)
              .reduce((acc, p, i, arr) => {
                if (i > 0 && p - arr[i - 1] > 1) acc.push('…')
                acc.push(p)
                return acc
              }, [])
              .map((p, i) =>
                p === '…' ? (
                  <span key={`ellipsis-${i}`} className="w-7 h-7 flex items-center justify-center text-xs text-gray-400">…</span>
                ) : (
                  <button
                    key={p}
                    onClick={() => setPage(p)}
                    className={`w-7 h-7 flex items-center justify-center rounded text-xs font-medium transition-all ${p === page ? 'bg-brand-blue text-white shadow-sm' : 'text-gray-600 hover:bg-white hover:shadow-sm'}`}
                  >
                    {p}
                  </button>
                )
              )}
            <button
              onClick={() => setPage(p => Math.min(totalPages, p + 1))}
              disabled={page === totalPages}
              className="w-7 h-7 flex items-center justify-center rounded text-gray-500 hover:bg-white hover:shadow-sm disabled:opacity-30 disabled:cursor-not-allowed transition-all"
            >
              <ChevronRight size={14} />
            </button>
          </div>
        </div>
      </div>

      {bulkMsgOpen && (() => {
        const selectedCustomers = customers.filter(c => selected.has(c.id))
        const templates = getTemplatesForChannel(bulkMsgChannel)
        const selectedTmpl = templates.find(t => t.id === bulkMsgTemplateId) ?? null
        const msgType = selectedTmpl?.messageType ?? 'Transactional'

        // Compute skips
        const dndSkipped   = selectedCustomers.filter(c => !canSend(c, msgType).allowed)
        const emailSkipped = bulkMsgChannel === 'Email' ? selectedCustomers.filter(c => !c.email) : []
        const skippedIds   = new Set([...dndSkipped, ...emailSkipped].map(c => c.id))
        const toSend = selectedCustomers.filter(c => !skippedIds.has(c.id))

        // Auto-fill message from template for first eligible customer
        const previewCustomer = toSend[0] ?? selectedCustomers[0]

        const BULK_CHANNELS = [
          { key: 'SMS',      icon: Smartphone,    color: 'text-green-600'   },
          { key: 'WhatsApp', icon: MessageSquare, color: 'text-emerald-600' },
          { key: 'Email',    icon: Mail,          color: 'text-blue-600'    },
        ]

        const handleChannelChange = ch => {
          setBulkMsgChannel(ch)
          setBulkMsgTemplateId('')
          setBulkMsgText('')
        }
        const handleTemplateChange = tid => {
          setBulkMsgTemplateId(tid)
          if (tid && previewCustomer) {
            const tmpl = getTemplatesForChannel(bulkMsgChannel).find(t => t.id === tid)
            if (tmpl) {
              setBulkMsgText(renderTemplate(tmpl.body, {
                customer_name: previewCustomer.name ?? '',
                customer_id:   previewCustomer.id ?? '',
                plan:          previewCustomer.plan ?? '',
                company_name:  'Cityline Networks',
              }))
            }
          } else {
            setBulkMsgText('')
          }
        }

        const handleSend = () => {
          const text = bulkMsgText.trim()
          if (!text) return
          const preview = text.length > 80 ? `${text.slice(0, 80)}…` : text
          const recipients = selectedCustomers.map(c => ({
            customerId: c.id,
            name:       c.name,
            phone:      c.phone,
            email:      c.email ?? null,
            skipped:    skippedIds.has(c.id),
            skipReason: skippedIds.has(c.id)
              ? (!canSend(c, msgType).allowed ? 'DND' : 'No email')
              : null,
          }))
          toSend.forEach(c => {
            const recipient = bulkMsgChannel === 'Email' ? c.email : c.phone
            logAudit({ module: bulkMsgChannel, action: 'Edit', details: `Bulk ${bulkMsgChannel} sent to ${recipient} for customer ${c.id}: ${preview}`, customerId: c.id })
          })
          dndSkipped.forEach(c => logAudit({ module: bulkMsgChannel, action: 'Edit', details: `Bulk ${bulkMsgChannel} skipped (DND) for ${c.id}`, customerId: c.id }))
          emailSkipped.forEach(c => logAudit({ module: bulkMsgChannel, action: 'Edit', details: `Bulk ${bulkMsgChannel} skipped (no email) for ${c.id}`, customerId: c.id }))
          addBroadcast({
            channel:        bulkMsgChannel,
            templateId:     selectedTmpl?.id ?? null,
            templateName:   selectedTmpl?.name ?? 'Custom',
            messageType:    selectedTmpl?.messageType ?? null,
            message:        text,
            recipients,
            skippedDnd:     dndSkipped.length,
            skippedNoEmail: emailSkipped.length,
            sentBy:         'admin@cityline.in',
          })
          setBulkMsgOpen(false)
        }

        return (
          <Modal isOpen onClose={() => setBulkMsgOpen(false)}
            title={`Send Message to ${selectedCustomers.length} customer${selectedCustomers.length !== 1 ? 's' : ''}`}
            size="md"
          >
            <div className="space-y-4">
              {/* Channel tabs */}
              <div className="flex gap-1 p-1 bg-gray-100 rounded-lg">
                {BULK_CHANNELS.map(ch => (
                  <button key={ch.key} onClick={() => handleChannelChange(ch.key)}
                    className={`flex-1 flex items-center justify-center gap-1.5 py-1.5 rounded-md text-xs font-medium transition-colors
                      ${bulkMsgChannel === ch.key ? 'bg-white shadow text-gray-900' : 'text-gray-500 hover:text-gray-700'}`}
                  >
                    <ch.icon size={12} className={bulkMsgChannel === ch.key ? ch.color : ''} />
                    {ch.key}
                  </button>
                ))}
              </div>

              {/* Template picker */}
              {templates.length > 0 && (
                <FormField label="Template (optional)">
                  <Select value={bulkMsgTemplateId} onChange={e => handleTemplateChange(e.target.value)}>
                    <option value="">— Select a template —</option>
                    {templates.map(t => (
                      <option key={t.id} value={t.id}>{t.name} ({t.messageType})</option>
                    ))}
                  </Select>
                </FormField>
              )}

              {/* Skip notices */}
              {dndSkipped.length > 0 && (
                <div className="flex items-start gap-2 p-3 bg-red-50 border border-red-200 rounded-lg">
                  <BellOff size={14} className="text-red-500 shrink-0 mt-0.5" />
                  <p className="text-xs text-red-700">
                    {dndSkipped.length} customer{dndSkipped.length !== 1 ? 's' : ''} on DND will be skipped (Promotional only).
                  </p>
                </div>
              )}
              {emailSkipped.length > 0 && (
                <div className="flex items-start gap-2 p-3 bg-amber-50 border border-amber-200 rounded-lg">
                  <AlertTriangle size={14} className="text-amber-500 shrink-0 mt-0.5" />
                  <p className="text-xs text-amber-700">
                    {emailSkipped.length} customer{emailSkipped.length !== 1 ? 's' : ''} have no email and will be skipped.
                  </p>
                </div>
              )}
              {toSend.length === 0 && (
                <div className="flex items-center gap-2 p-3 bg-amber-50 border border-amber-200 rounded-lg">
                  <AlertTriangle size={14} className="text-amber-500 shrink-0" />
                  <p className="text-xs text-amber-700">No eligible recipients. All selected customers will be skipped.</p>
                </div>
              )}

              {/* Message */}
              {bulkMsgChannel === 'Email' ? (
                <FormField label={`Message${previewCustomer ? ` (preview for ${previewCustomer.name})` : ''}`} required>
                  <Textarea rows={4} placeholder="Type a message…" value={bulkMsgText} onChange={e => setBulkMsgText(e.target.value)} />
                </FormField>
              ) : bulkMsgTemplateId ? (
                <FormField label={`Message preview (${previewCustomer?.name ?? ''})`}>
                  <Textarea rows={4} value={bulkMsgText} readOnly className="bg-gray-50 cursor-default" />
                </FormField>
              ) : (
                <div className="flex items-center gap-2 p-3 bg-blue-50 border border-blue-200 rounded-lg">
                  <Info size={14} className="text-blue-500 shrink-0" />
                  <p className="text-xs text-blue-700">Select an approved template above to compose the {bulkMsgChannel} message.</p>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-1">
                <Button variant="secondary" size="sm" onClick={() => setBulkMsgOpen(false)}>Cancel</Button>
                <Button size="sm" disabled={!bulkMsgText.trim() || toSend.length === 0} onClick={handleSend}>
                  Send to {toSend.length}
                </Button>
              </div>
            </div>
          </Modal>
        )
      })()}

    </div>
  )
}
