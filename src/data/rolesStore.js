// Roles & Permissions store — module-level pub/sub pattern (mirrors
// productStore.js). Extracted from RolesSettings.jsx, which previously held
// this as local component state (`useState(INITIAL_ROLES)`) with no export
// — nothing else in the app could read a role's permissions because there
// was nothing to import. This is the same data, moved so other modules can
// actually gate on it.

import { useState, useEffect } from 'react'
import { getCurrentUser as getSessionUser, subscribeSession } from './sessionStore'

// 'Technicians' gates TechnicianDashboard.jsx (/technicians) — added here
// rather than reusing an existing module so it can be granted/revoked
// independently. Because this array is read by every role's buildPerms()
// call in SEED below at module-load time, adding it here is enough on its
// own: Super Admin/Admin (buildPerms(true) base) get it automatically,
// Read Only (its own forEach grants View on every module) gets View
// automatically, and Billing Manager/Support Agent/Field Engineer
// (buildPerms(false) base, only specific modules explicitly granted) stay
// without access by default — a manager-level tool a Field Engineer isn't
// meant to see their own aggregated data through by default, consistent
// with everyone else's data on this dashboard also not being self-service.
export const MODULES = [
  'Dashboard', 'Customers', 'Sales', 'Billing', 'Support', 'Technicians',
  'Network', 'Inventory', 'Projects', 'Reports', 'Settings', 'Resellers', 'Audit Log', 'Tasks', 'FTTH',
]

export const ACTIONS = ['View', 'Create', 'Edit', 'Delete']

// Build a full permissions object (every module × action) at a single
// default value — used both by the seed below and by Settings.jsx's Roles
// tab (its Add Role / Reset flows).
export function buildPerms(defaultVal = false) {
  return Object.fromEntries(
    MODULES.map((m) => [m, Object.fromEntries(ACTIONS.map((a) => [a, defaultVal]))])
  )
}

// ── Micro-permissions ────────────────────────────────────────────────────
// A second, separate permission structure alongside the View/Create/Edit/
// Delete matrix above, for named permissions that don't map to generic CRUD
// (e.g. Support's "My tickets only" or "Send technician"). Keyed by module,
// then by a short camelCase key -> boolean — one level deeper than
// buildPerms()'s own module->action->bool shape, and intentionally separate
// from `permissions` rather than folded into it. A module not listed here
// (if any remain) keeps using only the matrix above, untouched; every
// module currently in this app has migrated to a list below, most recently
// Inventory/Projects/Technicians, whose real button-hides/page-blocks now
// read these via useMicroPermission()/hasMicroPermission() instead of
// usePermission()/hasPermission().
//
// Only modules listed here get a granular checklist in Settings.jsx's Roles
// & Permissions tab; adding another module's micro-permissions later is
// just adding one more entry to this object — nothing else in this file,
// or in Settings.jsx's rendering, needs to change to pick it up.
export const MODULE_MICRO_PERMISSIONS = {
  Support: [
    { key: 'viewTicket',               label: 'View ticket' },
    { key: 'editTicketDetails',        label: 'Edit ticket details' },
    { key: 'addComment',               label: 'Add comment' },
    { key: 'addCustomerComments',      label: 'Add customer comments' },
    { key: 'sendTechnician',           label: 'Send technician' },
    { key: 'addHardware',              label: 'Add hardware' },
    { key: 'assignStaffAndDepartment', label: 'Assign staff and department' },
    { key: 'myTicketsOnly',            label: 'My tickets only' },
    { key: 'assignTickets',            label: 'Assign tickets' },
  ],
  Sales: [
    { key: 'leadCreate',       label: 'Lead Create' },
    { key: 'viewLead',         label: 'View Lead' },
    { key: 'myLeadOnly',       label: 'My Lead only' },
    { key: 'editLead',         label: 'Edit Lead' },
    { key: 'moveLead',         label: 'Move Lead' },
    { key: 'addManualPayment', label: 'Add manual payment' },
    { key: 'doEkyc',           label: 'Do eKYC' },
    { key: 'viewEkyc',         label: 'View eKYC' },
    { key: 'packageView',      label: 'Package view' },
    { key: 'addComments',      label: 'Add comments' },
  ],
  // Proposed lists reviewed and approved by the client before this pass
  // (see the earlier investigation/proposal). Inventory, Projects and
  // Technicians deliberately have no entry here — those three already have
  // real View/Create/Edit/Delete enforcement wired into their actual pages
  // and are handled in a separate follow-up, not this one.
  Dashboard: [
    { key: 'viewRevenueOverviewWidget',    label: 'View Revenue Overview Widget' },
    { key: 'viewConnectionMixWidget',      label: 'View Connection Mix Widget' },
    { key: 'viewRenewalForecastWidget',    label: 'View Renewal Forecast Widget' },
    { key: 'viewTodaysCollectionsWidget',  label: "View Today's Collections Widget" },
    { key: 'viewSalesLeadPipelineWidget',  label: 'View Sales Lead Pipeline Widget' },
    { key: 'viewCafComplianceWidget',      label: 'View CAF Compliance Widget' },
    { key: 'viewJazeNetworkStatusWidget',  label: 'View Jaze Network Status Widget' },
    { key: 'viewSupportOverviewWidget',    label: 'View Support Overview Widget' },
    { key: 'viewRecentOpenTicketsWidget',  label: 'View Recent Open Tickets Widget' },
  ],
  Customers: [
    { key: 'viewCustomerList',           label: 'View Customer List' },
    { key: 'viewCustomerDetails',        label: 'View Customer Details' },
    { key: 'addNewCustomer',             label: 'Add New Customer' },
    { key: 'editCustomerProfile',        label: 'Edit Customer Profile' },
    { key: 'suspendMarkInactiveCustomer',label: 'Suspend / Mark Inactive Customer' },
    { key: 'terminateDisconnectCustomer',label: 'Terminate / Disconnect Customer' },
    { key: 'scheduleHardwareRecovery',   label: 'Schedule Hardware Recovery' },
    { key: 'generateFinalSettlement',    label: 'Generate Final Settlement' },
    { key: 'raiseTicket',                label: 'Raise Ticket' },
    { key: 'sendSms',                    label: 'Send SMS' },
    { key: 'uploadViewKycDocuments',     label: 'Upload/View KYC Documents' },
    { key: 'exportCustomerList',         label: 'Export Customer List' },
    { key: 'myCustomersOnly',            label: 'My Customers Only' },
  ],
  Billing: [
    { key: 'viewInvoicesAndPaymentReceipts', label: 'View Invoices & Payment Receipts' },
    { key: 'recordPayment',                  label: 'Record Payment' },
    { key: 'addManualPayment',                label: 'Add Manual Payment' },
    { key: 'generateViewTaxInvoice',          label: 'Generate/View Tax Invoice' },
    { key: 'packageRecharge',                 label: 'Package Recharge' },
    { key: 'emailInvoice',                    label: 'Email Invoice' },
    { key: 'removeInvoice',                   label: 'Remove Invoice' },
    { key: 'viewPaymentHistory',              label: 'View Payment History' },
    { key: 'exportBillingData',               label: 'Export Billing Data' },
  ],
  Network: [
    { key: 'viewNetworkTopology',    label: 'View Network Topology' },
    { key: 'addOlt',                 label: 'Add OLT' },
    { key: 'addSwitch',              label: 'Add Switch' },
    { key: 'pingRunNodeDiagnostics', label: 'Ping / Run Node Diagnostics' },
    { key: 'viewJazeServers',        label: 'View Jaze Servers' },
    { key: 'syncJazeServer',         label: 'Sync Jaze Server' },
    { key: 'syncAllJazeServers',     label: 'Sync All Jaze Servers' },
    { key: 'viewBandwidthMonitoring',label: 'View Bandwidth Monitoring' },
  ],
  Reports: [
    { key: 'viewRevenueReport',                label: 'View Revenue Report' },
    { key: 'viewCafComplianceReport',          label: 'View CAF Compliance Report' },
    { key: 'viewChurnReport',                   label: 'View Churn Report' },
    { key: 'viewCollectionReport',              label: 'View Collection Report' },
    { key: 'viewPartnerStoreCollectionReport',  label: 'View Partner & Store-wise Collection Report' },
    { key: 'viewInventoryReport',               label: 'View Inventory Report' },
    // POP Management Reports & Analytics (PRD Phase 3, Feature 6,
    // src/pages/POPReports.jsx) — added to this existing module rather than
    // a new one, since these are still Reports-shaped granular view
    // permissions and reuse this module's own exportReportsToExcel below
    // for their Export Excel action, same as every other report here.
    { key: 'viewWorkOrderTATReport',            label: 'View Work Order TAT Report' },
    { key: 'viewTechnicianPerformanceReport',   label: 'View Technician Performance Report' },
    { key: 'viewPOPDowntimeReport',             label: 'View POP-wise Downtime Report' },
    { key: 'viewCleaningComplianceReport',      label: 'View Cleaning Compliance Report' },
    { key: 'viewInventoryConsumptionReport',    label: 'View Inventory Consumption & Cost Report' },
    // Added for the Reports library's new card sections that had no
    // Reports-module permission of their own before (Customers/Technicians/
    // Support/Sales report cards) — Resellers' own card reuses
    // viewPartnerStoreCollectionReport above (same underlying computation),
    // and 2 of the 3 Network/POP cards reuse viewWorkOrderTATReport/
    // viewCleaningComplianceReport above, so neither needed a new key.
    { key: 'viewCustomerReports',               label: 'View Customer Reports' },
    { key: 'viewTechnicianReports',             label: 'View Technician Reports' },
    { key: 'viewSupportReports',                label: 'View Support Reports' },
    { key: 'viewSalesReports',                  label: 'View Sales Reports' },
    { key: 'exportReportsToExcel',              label: 'Export Reports to Excel' },
  ],
  // Settings is self-referential — "Manage Roles & Permissions" itself
  // lives in this list, since it's one of Settings.jsx's own tabs. See the
  // SEED role defaults below: this one key is seeded far more
  // conservatively than the rest of the module (Super Admin/Admin only),
  // since granting it lets someone re-grant themselves anything else.
  Settings: [
    { key: 'manageGeneralSettings',           label: 'Manage General Settings' },
    { key: 'manageBillingSettings',           label: 'Manage Billing Settings' },
    { key: 'manageNotificationTemplates',     label: 'Manage Notification Templates' },
    { key: 'manageSlaConfiguration',          label: 'Manage SLA Configuration' },
    { key: 'manageSupportConfiguration',      label: 'Manage Support Configuration' },
    { key: 'manageComplaintCategories',       label: 'Manage Support Categories' },
    { key: 'manageOutageConfiguration',       label: 'Manage Outage Configuration' },
    { key: 'manageJazeServersConfiguration',  label: 'Manage Jaze Servers Configuration' },
    { key: 'manageRolesAndPermissions',       label: 'Manage Roles & Permissions' },
    { key: 'manageAreaMapping',                label: 'Manage Area Mapping' },
    { key: 'manageZoneIntegration',            label: 'Manage Radius Integration' },
    { key: 'manageMasterConfiguration',        label: 'Manage Master Configuration' },
    { key: 'manageCustomerTypeConfiguration', label: 'Manage Customer Type Configuration' },
    { key: 'manageCompanyEntity',              label: 'Manage Company / Entity' },
    { key: 'managePartnerConfiguration',       label: 'Manage Partner Configuration' },
  ],
  Resellers: [
    { key: 'viewResellerList',        label: 'View Reseller List' },
    { key: 'viewResellerDetail',      label: 'View Reseller Detail' },
    { key: 'addReseller',             label: 'Add Reseller' },
    { key: 'suspendActivateReseller', label: 'Suspend / Activate Reseller' },
    { key: 'viewCommission',          label: 'View Commission' },
    { key: 'viewPaymentHistory',      label: 'View Payment History' },
    { key: 'viewOutstandingDues',     label: 'View Outstanding Dues' },
    { key: 'managePriceBook',         label: 'Manage Price Book' },
    { key: 'exportResellerData',      label: 'Export Reseller Data' },
  ],
  'Audit Log': [
    { key: 'viewAuditLog',                label: 'View Audit Log' },
    { key: 'filterByModuleUserAction',    label: 'Filter by Module / User / Action' },
    { key: 'exportAuditLogToExcel',       label: 'Export Audit Log to Excel' },
    { key: 'viewSecuritySensitiveEntries',label: 'View Security-Sensitive Entries (logins, password resets, role changes)' },
  ],
  // Inventory/Projects/Technicians migrated off the View/Create/Edit/Delete
  // matrix last — real usePermission()/hasPermission() button-hides and
  // TechnicianDashboard.jsx's page-level block now read these via
  // useMicroPermission()/hasMicroPermission() instead. "Send PO Reminder"
  // and "Approve Purchase Order" used to share one Inventory:Edit flag;
  // "Upload/Replace Project Documents", "Edit CAPEX & Revenue Share" and
  // "Log Labour Cost" used to share one Projects:Edit flag — all now
  // independently grantable. "View Projects List", "View Live Location Map"
  // and "View Technician Detail Drill-down" had no prior enforcement at all
  // (see SEED below for how those were seeded).
  Inventory: [
    { key: 'addProduct',                  label: 'Add Product' },
    { key: 'editProductActivateDeactivate', label: 'Edit Product / Activate-Deactivate Product' },
    { key: 'addVendor',                   label: 'Add Vendor' },
    { key: 'editVendorActivateDeactivate',label: 'Edit Vendor / Activate-Deactivate Vendor' },
    { key: 'addStore',                    label: 'Add Store' },
    { key: 'editStoreActivateDeactivate', label: 'Edit Store / Activate-Deactivate Store' },
    { key: 'createStoreTransfer',         label: 'Create Store Transfer' },
    { key: 'createPurchaseOrder',         label: 'Create Purchase Order' },
    { key: 'sendPoReminder',              label: 'Send PO Reminder' },
    { key: 'approvePurchaseOrder',        label: 'Approve Purchase Order' },
    { key: 'addOutsidePoHardware',        label: 'Add Outside-PO Hardware' },
    { key: 'addPurchase',                 label: 'Add Purchase' },
    { key: 'assignInventoryToEngineer',   label: 'Assign Inventory to Engineer' },
    { key: 'assignInventoryToUser',       label: 'Assign Inventory to User' },
  ],
  Projects: [
    { key: 'viewProjectsList',              label: 'View Projects List' },
    { key: 'createNewProject',              label: 'Create New Project' },
    { key: 'addWorkOrder',                  label: 'Add Work Order' },
    { key: 'uploadReplaceProjectDocuments', label: 'Upload/Replace Project Documents' },
    { key: 'editCapexRevenueShare',         label: 'Edit CAPEX & Revenue Share' },
    { key: 'logLabourCost',                 label: 'Log Labour Cost' },
  ],
  Technicians: [
    { key: 'viewTechnicianMonitoringDashboard', label: 'View Technician Monitoring Dashboard' },
    { key: 'viewLiveLocationMap',               label: 'View Live Location Map' },
    { key: 'viewTechnicianDetailDrillDown',     label: 'View Technician Detail Drill-down' },
  ],
  Tasks: [
    { key: 'viewTasks',         label: 'View tasks' },
    { key: 'createTask',        label: 'Create task' },
    { key: 'editTask',          label: 'Edit task' },
    { key: 'changeTaskStatus',  label: 'Change task status' },
    { key: 'cancelTask',        label: 'Cancel task' },
    { key: 'myTasksOnly',       label: 'My tasks only' },
  ],
  // FTTH Projects module (src/data/ftthStore.js). Super Admin / Admin get all
  // of these via buildMicroPerms(true); every other role gets only what
  // FTTH_ROLE_PRESETS (below) lists for it — one name per action.
  FTTH: [
    { key: 'viewProjects',      label: 'View FTTH projects (scope: see viewAllProjects)' },
    { key: 'viewAllProjects',   label: 'View all projects (otherwise only assigned projects)' },
    { key: 'viewNetworkDetail', label: 'View network detail (Network, Validation, BoM tabs, paths)' },
    { key: 'createProject',     label: 'Create FTTH project' },
    { key: 'editProject',       label: 'Edit FTTH project & project team' },
    { key: 'manageMasterData',  label: 'Manage master data' },
    { key: 'manageFat',         label: 'Manage FAT boxes & ports' },
    { key: 'design',            label: 'Edit network design (towers, OLT / PON, splitters, cores)' },
    { key: 'approve',           label: 'Approve design versions, RFS & change requests; override V3 (project head)' },
    { key: 'setRfs',            label: 'Set RFS' },
    { key: 'install',           label: 'Installation: install details, ONT serial, power reading, photos, port swap' },
    { key: 'faultOps',          label: 'Fault operations: fault closure, root cause, core swap to spare' },
    { key: 'noc',               label: 'NOC: incidents, PON / OLT status, NMS data' },
    { key: 'stores',            label: 'Record BoM material issues & returns (stores)' },
    { key: 'importData',        label: 'Bulk import data' },
    { key: 'manageSettings',    label: 'Manage FTTH settings (caps, losses, timers)' },
    { key: 'reports',           label: 'View FTTH reports (all 10)' },
    { key: 'reportsSales',      label: 'View FTTH reports 1 & 4 only (sales)' },
  ],
}

export const MICRO_PERMISSION_MODULES = Object.keys(MODULE_MICRO_PERMISSIONS)

// Keys that restrict what a user can see rather than granting access — a
// "grant all" (defaultVal=true) must never turn these on, because enabling
// them narrows scope to the current user's own records, which is a
// restriction, not a capability. All fully-privileged roles (Super Admin,
// Admin) and any role that can create/edit records must keep these false.
const RESTRICTION_MICRO_KEYS = new Set([
  'myTasksOnly', 'myTicketsOnly', 'myLeadOnly', 'myCustomersOnly',
])

// One module's micro-permissions at a single default value.
export function buildModuleMicroPerms(module, defaultVal = false) {
  const perms = MODULE_MICRO_PERMISSIONS[module] ?? []
  return Object.fromEntries(perms.map((p) => [
    p.key,
    defaultVal && RESTRICTION_MICRO_KEYS.has(p.key) ? false : defaultVal,
  ]))
}

// Every MODULE_MICRO_PERMISSIONS module's permissions at a single default
// value — the microPermissions counterpart to buildPerms() above, used the
// same way (seed below, and Settings.jsx's Add Role / Reset flows).
export function buildMicroPerms(defaultVal = false) {
  return Object.fromEntries(
    MICRO_PERMISSION_MODULES.map((m) => [m, buildModuleMicroPerms(m, defaultVal)])
  )
}

// The 6 roles Settings.jsx's Roles & Permissions tab has always shown
// (Super Admin, Admin, Billing Manager, Support Agent, Field Engineer,
// Read Only). This seed briefly carried 3 extra roles (Network Engineer,
// Reseller, and a differently-named "Field Technician") inherited from
// RolesSettings.jsx's own broader role set — invisible in the app until
// that tab started reading straight from this store and surfaced them.
// Trimmed back to the original 6 here; add roles going forward via the
// tab's own Add Role flow instead of editing this array directly.
// ── FTTH role matrix (spec §7.4) — the ONE place role → FTTH keys is mapped ──
// Super Admin / Admin are not listed: they get every key from
// buildMicroPerms(true). Roles listed here have the keys ticked on top of an
// otherwise-empty base, shown in Settings → Roles & Permissions → FTTH.
// Scope notes (enforced in src/utils/ftthAccess.js): without `viewAllProjects`
// a user sees only projects whose `team` lists them; a role that has only
// `reportsSales` and no `viewNetworkDetail` (Sales) sees RFS-and-later projects
// without any network columns.
const PLANNER_KEYS = ['viewProjects', 'viewNetworkDetail', 'createProject', 'editProject', 'manageMasterData', 'manageFat', 'design', 'importData', 'reports']
export const FTTH_ROLE_PRESETS = {
  'Sales Executive':   ['viewProjects', 'reportsSales'],
  'Planner':           PLANNER_KEYS,
  'Project Head':      [...PLANNER_KEYS, 'approve', 'setRfs', 'viewAllProjects'],
  'Field Engineer':    ['viewProjects', 'install'],            // Installation engineer
  'Support Agent':     ['viewProjects', 'viewNetworkDetail', 'faultOps'], // Support engineer
  'NOC Engineer':      ['viewProjects', 'viewAllProjects', 'viewNetworkDetail', 'noc', 'reports'],
  'Stores':            ['viewProjects', 'viewAllProjects', 'stores'],
}

function ftthOnlyRole(id, name, description, color) {
  const permissions = buildPerms(false)
  permissions['Dashboard']['View'] = true
  return { id, name, description, usersCount: 1, color, permissions, microPermissions: buildMicroPerms(false) }
}

const SEED = [
  {
    id: 1,
    name: 'Super Admin',
    description: 'Full system access with no restrictions',
    usersCount: 2,
    color: 'navy',
    permissions: buildPerms(true),
    microPermissions: buildMicroPerms(true),
  },
  {
    id: 2,
    name: 'Admin',
    description: 'Full access except system-level settings and audit log',
    usersCount: 5,
    color: 'blue',
    permissions: (() => {
      const p = buildPerms(true)
      p['Settings']['Delete'] = false
      p['Audit Log']['Create'] = false
      p['Audit Log']['Edit'] = false
      p['Audit Log']['Delete'] = false
      return p
    })(),
    // Support/Sales/Dashboard/Customers/Billing/Network/Reports/Settings/
    // Resellers aren't system-level, so Admin's broad access carries
    // through to the granular checklist the same way it does everywhere
    // else in `permissions` above — including Settings' own
    // manageRolesAndPermissions, per the same "Admin gets everything except
    // Audit Log deletes" signal the CRUD matrix already encodes above. Audit
    // Log is the one deliberate exception, matching this role's own
    // description ("...except system-level settings and audit log") more
    // literally than the CRUD matrix alone does: viewing/filtering/exporting
    // the log stays on (there's no real create/edit/delete action on an
    // audit trail to withhold), but the most sensitive slice — security
    // events like logins, password resets, role changes — is held back.
    microPermissions: (() => {
      const p = buildMicroPerms(true)
      p['Audit Log']['viewSecuritySensitiveEntries'] = false
      return p
    })(),
  },
  {
    id: 3,
    name: 'Billing Manager',
    description: 'Manage invoices, payments, and billing reports',
    usersCount: 3,
    color: 'green',
    permissions: (() => {
      const p = buildPerms(false)
      p['Dashboard']['View'] = true
      p['Billing']['View'] = true
      p['Billing']['Create'] = true
      p['Billing']['Edit'] = true
      p['Billing']['Delete'] = true
      p['Customers']['View'] = true
      p['Reports']['View'] = true
      return p
    })(),
    // No Support/Sales/Network/Settings/Resellers/Audit Log/Inventory/
    // Projects/Technicians module access at all above, so nothing granted
    // for those here either. Dashboard/
    // Customers/Reports only have a bare View grant above (no per-widget or
    // per-report detail to derive from), so the specific items picked below
    // are the ones a Billing Manager's own job description ("Manage
    // invoices, payments, and billing reports") actually touches — same
    // "let a partial/ambiguous module-level signal be filled in with
    // domain judgement" approach already used for Support Agent's Support
    // grants above. Billing itself is full CRUD above, so every Billing
    // item is granted here too.
    microPermissions: (() => {
      const p = buildMicroPerms(false)
      p['Dashboard']['viewRevenueOverviewWidget'] = true
      p['Dashboard']['viewTodaysCollectionsWidget'] = true
      p['Dashboard']['viewCafComplianceWidget'] = true
      p['Dashboard']['viewRenewalForecastWidget'] = true
      p['Customers']['viewCustomerList'] = true
      p['Customers']['viewCustomerDetails'] = true
      // Final Settlement is a billing/financial calculation tied to
      // disconnection — squarely this role's own domain even though it's
      // filed under the Customers module's permission list.
      p['Customers']['generateFinalSettlement'] = true
      p['Billing'] = buildModuleMicroPerms('Billing', true)
      p['Reports']['viewRevenueReport'] = true
      p['Reports']['viewCollectionReport'] = true
      p['Reports']['viewPartnerStoreCollectionReport'] = true
      p['Tasks']['viewTasks'] = true
      return p
    })(),
  },
  {
    id: 4,
    name: 'Support Agent',
    description: 'Handle customer support tickets and inquiries',
    usersCount: 8,
    color: 'cyan',
    permissions: (() => {
      const p = buildPerms(false)
      p['Dashboard']['View'] = true
      p['Support']['View'] = true
      p['Support']['Create'] = true
      p['Support']['Edit'] = true
      p['Customers']['View'] = true
      p['Customers']['Edit'] = true
      return p
    })(),
    // Support-relevant day-to-day actions granted; supervisory actions
    // (assigning staff/departments, assigning tickets to others, touching
    // hardware records) and all of Sales stay off by default. Dashboard/
    // Customers below mirror the same partial View(/Edit) signal above,
    // filled in with the day-to-day actions a Support Agent's own ticket
    // work actually needs — same reasoning as Support's own picks.
    microPermissions: (() => {
      const p = buildMicroPerms(false)
      p['Support']['viewTicket'] = true
      p['Support']['editTicketDetails'] = true
      p['Support']['addComment'] = true
      p['Support']['addCustomerComments'] = true
      p['Support']['sendTechnician'] = true
      p['Support']['myTicketsOnly'] = true
      // Support-domain report cards (Ticket Summary, SLA Breach, Complaint
      // Category-wise, Outage) squarely match this role's own ticket work.
      p['Reports']['viewSupportReports'] = true
      p['Dashboard']['viewSupportOverviewWidget'] = true
      p['Dashboard']['viewRecentOpenTicketsWidget'] = true
      p['Customers']['viewCustomerList'] = true
      p['Customers']['viewCustomerDetails'] = true
      p['Customers']['editCustomerProfile'] = true
      p['Customers']['raiseTicket'] = true
      p['Customers']['sendSms'] = true
      // Mirrors Support's own "My tickets only" scoping — a Support Agent
      // works the customers tied to their assigned tickets, not the whole
      // book.
      p['Customers']['myCustomersOnly'] = true
      p['Tasks']['viewTasks'] = true
      p['Tasks']['changeTaskStatus'] = true
      p['Tasks']['myTasksOnly'] = true
      return p
    })(),
  },
  {
    id: 5,
    name: 'Field Engineer',
    description: 'On-site installations, repairs, and inventory updates',
    usersCount: 12,
    color: 'orange',
    permissions: (() => {
      const p = buildPerms(false)
      p['Dashboard']['View'] = true
      p['Network']['View'] = true
      p['Network']['Edit'] = true
      p['Inventory']['View'] = true
      p['Inventory']['Edit'] = true
      p['Customers']['View'] = true
      return p
    })(),
    // No Support/Sales/Billing/Reports/Settings/Resellers/Audit Log/Projects/
    // Technicians module access above either. Dashboard/Network/Customers
    // below fill in the partial View(/Edit) signal above with the specific
    // on-site actions this role's own description ("On-site installations,
    // repairs...") covers — provisioning new network hardware (Add OLT/
    // Switch) and Jaze/NAS server administration stay out of scope for a
    // field role. Inventory below preserves this role's pre-migration
    // Inventory:Edit=true exactly: every action that flag used to gate
    // (editing/activating Products/Vendors/Stores, PO reminders, PO
    // approval) stays grantable — even PO approval, which is broader than
    // a field role strictly needs, since narrowing it here would be a
    // silent access loss the migration isn't supposed to cause.
    // Inventory:Create stayed false above, so nothing Create-shaped
    // (Add Product/Vendor/Store, Create Store Transfer/Purchase Order,
    // Add Purchase, Assign to Engineer/User) is granted.
    microPermissions: (() => {
      const p = buildMicroPerms(false)
      p['Dashboard']['viewJazeNetworkStatusWidget'] = true
      p['Network']['viewNetworkTopology'] = true
      p['Network']['pingRunNodeDiagnostics'] = true
      p['Network']['viewBandwidthMonitoring'] = true
      p['Customers']['viewCustomerList'] = true
      p['Customers']['viewCustomerDetails'] = true
      p['Inventory']['editProductActivateDeactivate'] = true
      p['Inventory']['editVendorActivateDeactivate'] = true
      p['Inventory']['editStoreActivateDeactivate'] = true
      p['Inventory']['sendPoReminder'] = true
      p['Inventory']['approvePurchaseOrder'] = true
      p['Tasks']['viewTasks'] = true
      p['Tasks']['changeTaskStatus'] = true
      p['Tasks']['myTasksOnly'] = true
      return p
    })(),
  },
  {
    id: 6,
    name: 'Read Only',
    description: 'View-only access across all modules',
    usersCount: 3,
    color: 'gray',
    permissions: (() => {
      const p = buildPerms(false)
      MODULES.forEach((m) => { p[m]['View'] = true })
      return p
    })(),
    // Mirrors the module-level "View only, everywhere" signal: just the
    // view-shaped granular permissions, nothing that creates/changes data —
    // extended the same way for the 8 new modules below. Dashboard's own
    // list is entirely "View X Widget" already, so every key there is
    // granted; two deliberately-withheld exceptions elsewhere: Ping/Run
    // Node Diagnostics (an active check, not passive viewing) and View
    // Security-Sensitive Entries (the most sensitive slice of the audit
    // trail — held back from the base view-only role same as Admin's own
    // exception above). Settings gets nothing: every one of its permissions
    // is a "Manage X" action, and a view-only role manages nothing.
    // Inventory also gets nothing: pre-migration Inventory:Create/Edit were
    // both false for this role (only View was true, and nothing ever
    // enforced on Inventory:View), so every Inventory action stays
    // ungranted — the base buildMicroPerms(false) above already covers
    // that correctly with no override needed. Projects/Technicians below
    // are the two modules with genuinely "no prior enforcement" permissions
    // (View Projects List, View Live Location Map, View Technician Detail
    // Drill-down) — seeded true here since this role's pre-migration
    // Projects:View and Technicians:View were both true (this role did
    // have *some* real access to both pages before), per the "seed true
    // for any role that currently has [Module]:View=true" instruction.
    microPermissions: (() => {
      const p = buildMicroPerms(false)
      p['Support']['viewTicket'] = true
      p['Sales']['viewLead'] = true
      p['Sales']['viewEkyc'] = true
      p['Sales']['packageView'] = true
      p['Dashboard'] = buildModuleMicroPerms('Dashboard', true)
      p['Customers']['viewCustomerList'] = true
      p['Customers']['viewCustomerDetails'] = true
      p['Billing']['viewInvoicesAndPaymentReceipts'] = true
      p['Billing']['viewPaymentHistory'] = true
      p['Network']['viewNetworkTopology'] = true
      p['Network']['viewJazeServers'] = true
      p['Network']['viewBandwidthMonitoring'] = true
      p['Reports']['viewRevenueReport'] = true
      p['Reports']['viewCafComplianceReport'] = true
      p['Reports']['viewChurnReport'] = true
      p['Reports']['viewCollectionReport'] = true
      p['Reports']['viewPartnerStoreCollectionReport'] = true
      p['Reports']['viewInventoryReport'] = true
      p['Reports']['viewWorkOrderTATReport'] = true
      p['Reports']['viewTechnicianPerformanceReport'] = true
      p['Reports']['viewPOPDowntimeReport'] = true
      p['Reports']['viewCleaningComplianceReport'] = true
      p['Reports']['viewInventoryConsumptionReport'] = true
      p['Reports']['viewCustomerReports'] = true
      p['Reports']['viewTechnicianReports'] = true
      p['Reports']['viewSupportReports'] = true
      p['Reports']['viewSalesReports'] = true
      p['Resellers']['viewResellerList'] = true
      p['Resellers']['viewResellerDetail'] = true
      p['Projects']['viewProjectsList'] = true
      p['Technicians']['viewTechnicianMonitoringDashboard'] = true
      p['Technicians']['viewLiveLocationMap'] = true
      p['Technicians']['viewTechnicianDetailDrillDown'] = true
      p['Resellers']['viewCommission'] = true
      p['Resellers']['viewPaymentHistory'] = true
      p['Resellers']['viewOutstandingDues'] = true
      p['Audit Log']['viewAuditLog'] = true
      p['Audit Log']['filterByModuleUserAction'] = true
      p['Tasks']['viewTasks'] = true
      return p
    })(),
  },
]

SEED.push(
  ftthOnlyRole(7,  'Sales Executive', 'FTTH: feasibility, RFS projects and free port counts (no network detail)', 'green'),
  ftthOnlyRole(8,  'Planner',         'FTTH: plans assigned projects — towers, designs, FATs, splitters, cores (cannot approve)', 'blue'),
  ftthOnlyRole(9,  'Project Head',    'FTTH: all projects; approves designs, RFS and change requests', 'navy'),
  ftthOnlyRole(10, 'NOC Engineer',    'FTTH: all network views and NMS data; incidents, PON / OLT status', 'cyan'),
  ftthOnlyRole(11, 'Stores',          'FTTH: inventory & BoM; stock receipt, issue and returns', 'orange'),
)
for (const r of SEED) {
  const keys = FTTH_ROLE_PRESETS[r.name]
  if (keys) keys.forEach(k => { r.microPermissions.FTTH[k] = true })
}

let _roles = [...SEED]
const _listeners = []

function notify() { _listeners.forEach(fn => fn([..._roles])) }

export function getRoles() { return _roles }
export function getRole(id) { return _roles.find(r => r.id === id) ?? null }

export function subscribeRoles(fn) {
  _listeners.push(fn)
  return () => { const i = _listeners.indexOf(fn); if (i >= 0) _listeners.splice(i, 1) }
}

// Create or update — same convention as productStore.js's saveProduct():
// callers pass an `id` to update an existing role, omit it to create a new
// one. Role ids in this seed are small sequential integers rather than a
// PRD-###-style prefix, so new roles keep using Date.now() (matching
// RolesSettings.jsx's pre-refactor behavior exactly — no id-scheme change).
export function saveRole(role) {
  if (role.id && _roles.find(r => r.id === role.id)) {
    _roles = _roles.map(r => r.id === role.id ? { ...r, ...role } : r)
  } else {
    const id = Date.now()
    _roles = [..._roles, { usersCount: 0, color: 'blue', ...role, id }]
  }
  notify()
}

export function deleteRole(id) {
  _roles = _roles.filter(r => r.id !== id)
  notify()
}

export function hasPermission(role, module, action) {
  return !!role?.permissions?.[module]?.[action]
}

// Read by Settings.jsx's checklist, and (for Inventory/Projects/
// Technicians) by the real page-level gates below — see
// useMicroPermission() just below getCurrentUserRole().
export function hasMicroPermission(role, module, key) {
  return !!role?.microPermissions?.[module]?.[key]
}

// ── Current user / role resolution ──────────────────────────────────────
// Bridges userStore.js's role slugs (its own `role` field values, unrelated
// to this store's ids/names for historical reasons) to this store's role
// names, so a logged-in user's slug can resolve to an actual role record.
const SLUG_TO_ROLE_NAME = {
  super_admin: 'Super Admin',
  admin: 'Admin',
  billing: 'Billing Manager',
  support: 'Support Agent',
  engineer: 'Field Engineer',
  readonly: 'Read Only',
  ftth_sales: 'Sales Executive',
  ftth_planner: 'Planner',
  ftth_head: 'Project Head',
  ftth_noc: 'NOC Engineer',
  ftth_stores: 'Stores',
}

// Resolves through sessionStore.js's demo-grade session (see that file's
// top-of-file comment) instead of any hardcoded role: nobody logged in, or
// their role slug/name doesn't resolve to a live role, means no permissions
// — a safe default, not a broken lookup. _roles.find() re-reads the actual
// live array on every call, never a snapshot taken once and cached, so
// editing a role's permissions in Settings.jsx's Roles & Permissions tab is
// reflected the next time anything calls usePermission() for whoever is
// currently logged in.
export function getCurrentUserRole() {
  const user = getSessionUser()
  if (!user) return null
  return _roles.find(r => r.name === SLUG_TO_ROLE_NAME[user.role]) ?? null
}

// Reactive permission check for gating UI — re-renders the caller whenever
// roles change (e.g. an admin edits the current user's role live in
// Settings.jsx's Roles & Permissions tab) so a gated button never needs a
// page reload to show or hide itself.
export function usePermission(module, action) {
  const [, forceRerender] = useState(0)
  useEffect(() => {
    const a = subscribeRoles(() => forceRerender(n => n + 1)), b = subscribeSession(() => forceRerender(n => n + 1))
    return () => { a(); b() }
  }, [])
  return hasPermission(getCurrentUserRole(), module, action)
}

// Same reactive shape as usePermission() above, one level deeper — the
// granular-permission equivalent real call sites switch to when their
// module migrates off the View/Create/Edit/Delete matrix (Inventory,
// Projects, Technicians so far).
export function useMicroPermission(module, key) {
  const [, forceRerender] = useState(0)
  useEffect(() => {
    const a = subscribeRoles(() => forceRerender(n => n + 1)), b = subscribeSession(() => forceRerender(n => n + 1))
    return () => { a(); b() }
  }, [])
  return hasMicroPermission(getCurrentUserRole(), module, key)
}
