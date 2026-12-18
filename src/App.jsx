import { BrowserRouter, Routes, Route, Navigate, useParams } from 'react-router-dom'

function RedirectTicket() {
  const { id } = useParams()
  return <Navigate to={`/support/tickets/${id}`} replace />
}
import Layout from './components/layout/Layout'
// RequireAuth import kept but unused while the auth gate is paused — see
// the comment block below, above the <Route element={<Layout />}> block,
// for how to re-wire it back in.
// eslint-disable-next-line no-unused-vars
import RequireAuth from './components/RequireAuth'
import Login from './pages/Login'
import ForgotPassword from './pages/ForgotPassword'
import ResetPassword from './pages/ResetPassword'
import Dashboard from './pages/Dashboard'
import Customers from './pages/Customers'
import CustomerDetail from './pages/CustomerDetail'
import CustomerHardwareRecovery from './pages/CustomerHardwareRecovery'
import AddPayment from './pages/AddPayment'
import AddCustomer from './pages/AddCustomer'
import Sales from './pages/Sales'
import SalesToday from './pages/SalesToday'
import SalesFollowups from './pages/SalesFollowups'
import SalesPipelines from './pages/SalesPipelines'
import SalesHwAssignment from './pages/SalesHwAssignment'
import SalesFormBuilder from './pages/SalesFormBuilder'
import SalesProposals from './pages/SalesProposals'
import SalesAnalytics from './pages/SalesAnalytics'
import SalesNewLead from './pages/SalesNewLead'
import SalesLeadDetail from './pages/SalesLeadDetail'
import SalesEditLead from './pages/SalesEditLead'
import IntercomDashboard from './pages/IntercomDashboard'
import IntercomLeads from './pages/IntercomLeads'
import IntercomLeadNew from './pages/IntercomLeadNew'
import IntercomLeadNewForm from './pages/IntercomLeadNewForm'
import IntercomLeadDetail from './pages/IntercomLeadDetail'
import IntercomCustomerNew from './pages/IntercomCustomerNew'
import IntercomCustomers from './pages/IntercomCustomers'
import IntercomCustomerDetail from './pages/IntercomCustomerDetail'
import IntercomInstallationDetail from './pages/IntercomInstallationDetail'
import IntercomHardwareRecovery from './pages/IntercomHardwareRecovery'
import IntercomBilling from './pages/IntercomBilling'
import IntercomReports from './pages/IntercomReports'
import FeasibilityRequests from './pages/FeasibilityRequests'
import FeasibilityDetail from './pages/FeasibilityDetail'
import Installations from './pages/Installations'
import InstallationDetail from './pages/InstallationDetail'
import TechnicianDashboard from './pages/TechnicianDashboard'
import Approvals from './pages/Approvals'
import ApprovalDetail from './pages/ApprovalDetail'
import Billing from './pages/Billing'
import Payments from './pages/Payments'
import Collection from './pages/Collection'
import InvoicePDF from './pages/InvoicePDF'
import PaymentReceipt from './pages/PaymentReceipt'
import DepositReceipt from './pages/DepositReceipt'
import CreditNotePDF from './pages/CreditNotePDF'
import Support from './pages/Support'
import TicketList from './pages/TicketList'
import TicketCreate from './pages/TicketCreate'
import SupportTicketDetail from './pages/SupportTicketDetail'
import OutageList from './pages/OutageList'
import OutageCreate from './pages/OutageCreate'
import OutageDetail from './pages/OutageDetail'
import SupportDashboard from './pages/SupportDashboard'
import SupportReports from './pages/SupportReports'
import Packages from './pages/Packages'
import Discounts from './pages/Discounts'
import PackageAdd from './pages/PackageAdd'
import PackageDetail from './pages/PackageDetail'
import PackageEdit from './pages/PackageEdit'
import OTTManagement from './pages/OTTManagement'
import IPTVManagement from './pages/IPTVManagement'
import Network from './pages/Network'
import NetworkServers from './pages/NetworkServers'
import TR069Management from './pages/TR069Management'
import TR069Detail from './pages/TR069Detail'
import POPManagement from './pages/POPManagement'
import POPDashboard from './pages/POPDashboard'
import POPDetail from './pages/POPDetail'
import POPView from './pages/POPView'
import POPWorkOrders from './pages/POPWorkOrders'
import POPWorkOrderDetail from './pages/POPWorkOrderDetail'
import POPWorkOrderView from './pages/POPWorkOrderView'
import POPReports from './pages/POPReports'
import FibreNetwork from './pages/FibreNetwork'
import FtthProjects from './pages/ftth/FtthProjects'
import FtthProjectForm from './pages/ftth/FtthProjectForm'
import FtthProjectDetail from './pages/ftth/FtthProjectDetail'
import FtthImport from './pages/ftth/FtthImport'
import FtthMap from './pages/ftth/FtthMap'
import FtthField from './pages/ftth/FtthField'
import FtthReportsHome from './pages/ftth/reports/FtthReportsHome'
import FtthReport from './pages/ftth/reports/FtthReport'
import NetworkHierarchy from './pages/NetworkHierarchy'
import NetworkHierarchyRegion from './pages/NetworkHierarchyRegion'
import NetworkHierarchySite from './pages/NetworkHierarchySite'
import NetworkHierarchyOLT from './pages/NetworkHierarchyOLT'
import ProductList from './pages/inventory/ProductList'
import ProductTaxonomy from './pages/inventory/ProductTaxonomy'
import VendorList from './pages/inventory/VendorList'
import VendorDetail from './pages/inventory/VendorDetail'
import StoreList from './pages/inventory/StoreList'
import PurchaseOrders from './pages/inventory/PurchaseOrders'
import CreatePO from './pages/inventory/CreatePO'
import PODetail from './pages/inventory/PODetail'
import Purchases from './pages/inventory/Purchases'
import CreatePurchase from './pages/inventory/CreatePurchase'
import PurchaseDetail from './pages/inventory/PurchaseDetail'
import PurchaseInvoiceView from './pages/inventory/PurchaseInvoiceView'
import QAInspection from './pages/inventory/QAInspection'
import QADetail from './pages/inventory/QADetail'
import InventoryOverview from './pages/inventory/InventoryOverview'
import Assignments from './pages/inventory/Assignments'
import CreateAssignment from './pages/inventory/CreateAssignment'
import AssignToUser from './pages/inventory/AssignToUser'
import CreateUserAssignment from './pages/inventory/CreateUserAssignment'
import StockVerification from './pages/inventory/StockVerification'
import StoreTransfer from './pages/inventory/StoreTransfer'
import CreateStoreTransfer from './pages/inventory/CreateStoreTransfer'
import DeliveryChallanView from './pages/inventory/DeliveryChallanView'
import ProjectList from './pages/projects/ProjectList'
import CreateHDDProject from './pages/projects/CreateHDDProject'
import CreateSiteProject from './pages/projects/CreateSiteProject'
import HDDProjectDetail from './pages/projects/HDDProjectDetail'
import CreateHDDWorkOrder from './pages/projects/CreateHDDWorkOrder'
import SiteProjectDetail from './pages/projects/SiteProjectDetail'
import CreateSiteWorkOrder from './pages/projects/CreateSiteWorkOrder'
import ProjectPDFView from './pages/projects/ProjectPDFView'
import AssetList from './pages/assets/AssetList'
import AddAsset from './pages/assets/AddAsset'
import AssetDetail from './pages/assets/AssetDetail'
import AssetReports from './pages/assets/AssetReports'
import Reports from './pages/Reports'
import Settings from './pages/Settings'
import AreaMapping from './pages/AreaMapping'
import Resellers from './pages/Resellers'
import ResellerDetail from './pages/ResellerDetail'
import AuditLog from './pages/AuditLog'
import BandwidthMonitoring from './pages/BandwidthMonitoring'
import NotificationSettings from './pages/NotificationSettings'
import MessageTemplates from './pages/MessageTemplates'
import BroadcastHistory from './pages/BroadcastHistory'
import MessageLog from './pages/MessageLog'
import AutomationRules from './pages/AutomationRules'
import AutomationRuleBuilder from './pages/AutomationRuleBuilder'
import Tasks from './pages/Tasks'
import TaskDetail from './pages/TaskDetail'
import DocumentTemplates from './pages/DocumentTemplates'
import DocumentTemplateEditor from './pages/DocumentTemplateEditor'
import CafPDF from './pages/CafPDF'
import SalesTargetsSettings from './pages/SalesTargetsSettings'
import FormSubmit from './pages/FormSubmit'
import LeadTrackLogin from './pages/LeadTrackLogin'
import LeadTrackStatus from './pages/LeadTrackStatus'
import UserManagement from './pages/UserManagement'
import UserAdd from './pages/UserAdd'
import UserEdit from './pages/UserEdit'
import UserDepartments from './pages/UserDepartments'
import NotFoundPage from './pages/NotFoundPage'

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        {/* /login, /forgot-password, /reset-password stay routed and fully
            functional below — Login.jsx, ForgotPassword.jsx and
            ResetPassword.jsx are untouched, just no longer required to
            reach the app. */}
        <Route path="/login" element={<Login />} />
        <Route path="/forgot-password" element={<ForgotPassword />} />
        <Route path="/reset-password" element={<ResetPassword />} />
        {/* ── Auth gate paused per client request ──────────────────────
            App defaults to Admin access with no login required (see
            sessionStore.js's matching comment — _currentUserId is
            bootstrapped to the Super Admin seed user at module load).
            The <RequireAuth /> wrapper that used to sit around <Layout />
            here has been removed so routes are reachable directly, without
            a login redirect. RequireAuth.jsx itself is untouched.
            To re-enable: wrap the <Route element={<Layout />}> block below
            back in <Route element={<RequireAuth />}> ... </Route>, and
            revert sessionStore.js's _currentUserId back to `null`. */}
        <Route element={<Layout />}>
          <Route path="/" element={<Dashboard />} />
          <Route path="/customers" element={<Customers />} />
          <Route path="/customers/new" element={<AddCustomer />} />
          <Route path="/customers/hardware-recovery" element={<CustomerHardwareRecovery />} />
          <Route path="/customers/:id" element={<CustomerDetail />} />
          <Route path="/customers/:id/:tab" element={<CustomerDetail />} />
          <Route path="/customers/:customerId/finance/payments/add" element={<AddPayment />} />
          <Route path="/customers/:id/:tab/:subTab" element={<CustomerDetail />} />
          <Route path="/customers/:id/caf" element={<CafPDF />} />
          <Route path="/sales" element={<Sales />} />
          <Route path="/sales/today" element={<SalesToday />} />
          <Route path="/sales/followups" element={<SalesFollowups />} />
          <Route path="/sales/pipelines" element={<SalesPipelines />} />
          <Route path="/sales/hw-assignment" element={<SalesHwAssignment />} />
          <Route path="/sales/form-builder" element={<SalesFormBuilder />} />
          <Route path="/sales/proposals" element={<SalesProposals />} />
          <Route path="/sales/analytics" element={<SalesAnalytics />} />
          <Route path="/sales/leads/new" element={<SalesNewLead />} />
          <Route path="/sales/leads/:id/edit" element={<SalesEditLead />} />
          <Route path="/sales/leads/:id" element={<SalesLeadDetail />} />
          <Route path="/sales/leads/:id/:tab" element={<SalesLeadDetail />} />
          <Route path="/sales/feasibility-requests" element={<FeasibilityRequests />} />
          <Route path="/sales/feasibility-requests/:id" element={<FeasibilityDetail />} />
          <Route path="/intercom" element={<Navigate to="/intercom/dashboard" replace />} />
          <Route path="/intercom/dashboard" element={<IntercomDashboard />} />
          <Route path="/intercom/leads" element={<IntercomLeads />} />
          <Route path="/intercom/leads/new" element={<IntercomLeadNew />} />
          <Route path="/intercom/leads/new/existing" element={<IntercomLeadNewForm />} />
          <Route path="/intercom/leads/new/intercom-only" element={<IntercomLeadNewForm />} />
          <Route path="/intercom/leads/:id" element={<IntercomLeadDetail />} />
          <Route path="/intercom/leads/:id/:tab" element={<IntercomLeadDetail />} />
          <Route path="/intercom/customers/new" element={<IntercomCustomerNew />} />
          <Route path="/intercom/customers/:id" element={<IntercomCustomerDetail />} />
          <Route path="/intercom/customers/:id/:tab" element={<IntercomCustomerDetail />} />
          <Route path="/intercom/customers/:id/:tab/:subTab" element={<IntercomCustomerDetail />} />
          <Route path="/intercom/customers" element={<IntercomCustomers />} />
          <Route path="/intercom/installations/:id" element={<IntercomInstallationDetail />} />
          <Route path="/intercom/hardware-recovery" element={<IntercomHardwareRecovery />} />
          <Route path="/intercom/billing" element={<IntercomBilling />} />
          <Route path="/intercom/billing/recharge" element={<IntercomBilling />} />
          <Route path="/intercom/billing/payments" element={<IntercomBilling />} />
          <Route path="/intercom/reports" element={<IntercomReports />} />
          <Route path="/installations" element={<Installations />} />
          <Route path="/installations/:id" element={<InstallationDetail />} />
          <Route path="/technicians" element={<TechnicianDashboard />} />
          <Route path="/tasks" element={<Tasks />} />
          <Route path="/tasks/:taskId" element={<TaskDetail />} />
          <Route path="/approvals" element={<Approvals />} />
          <Route path="/approvals/:approvalId" element={<ApprovalDetail />} />
          <Route path="/billing" element={<Billing />} />
          <Route path="/billing/package-recharge" element={<Billing />} />
          <Route path="/billing/tax-invoice" element={<Billing />} />
          <Route path="/billing/payment-history" element={<Billing />} />
          <Route path="/billing/invoice/:id" element={<InvoicePDF />} />
          <Route path="/billing/credit-note/:id" element={<CreditNotePDF />} />
          <Route path="/payments" element={<Payments />} />
          <Route path="/payments/receipt/:id" element={<PaymentReceipt />} />
          <Route path="/deposit-receipt/:depositId" element={<DepositReceipt />} />
          <Route path="/collection" element={<Collection />} />
          <Route path="/support" element={<Support />} />
          <Route path="/support/ticket/:id" element={<RedirectTicket />} />
          <Route path="/support/tickets" element={<TicketList />} />
          <Route path="/support/tickets/new" element={<TicketCreate />} />
          <Route path="/support/tickets/:id" element={<SupportTicketDetail />} />
          <Route path="/support/tickets/:id/:tab" element={<SupportTicketDetail />} />
          <Route path="/support/outages" element={<OutageList />} />
          <Route path="/support/outages/new" element={<OutageCreate />} />
          <Route path="/support/outages/:id" element={<OutageDetail />} />
          <Route path="/support/dashboard" element={<SupportDashboard />} />
          <Route path="/support/reports" element={<SupportReports />} />
          <Route path="/packages" element={<Packages />} />
          <Route path="/discounts" element={<Navigate to="/settings?section=coupons" replace />} />
          <Route path="/ott" element={<OTTManagement />} />
          <Route path="/iptv" element={<IPTVManagement />} />
          <Route path="/packages/add" element={<PackageAdd />} />
          <Route path="/packages/:packageId/edit" element={<PackageEdit />} />
          <Route path="/packages/:packageId/:tab" element={<PackageDetail />} />
          <Route path="/packages/:packageId" element={<PackageDetail />} />
          <Route path="/network" element={<Network />} />
          <Route path="/network/servers" element={<NetworkServers />} />
          <Route path="/network/tr069"        element={<TR069Management />} />
          <Route path="/network/tr069/:id"      element={<TR069Detail />} />
          <Route path="/network/tr069/:id/:tab" element={<TR069Detail />} />
          <Route path="/network/fibre" element={<FibreNetwork />} />
          <Route path="/ftth/projects" element={<FtthProjects />} />
          <Route path="/ftth/map" element={<FtthMap />} />
          <Route path="/ftth/field" element={<FtthField />} />
          <Route path="/ftth/reports" element={<FtthReportsHome />} />
          <Route path="/ftth/reports/:slug" element={<FtthReport />} />
          <Route path="/ftth/projects/new" element={<FtthProjectForm />} />
          <Route path="/ftth/projects/:id/edit" element={<FtthProjectForm />} />
          <Route path="/ftth/projects/:id/import" element={<FtthImport />} />
          <Route path="/ftth/projects/:id" element={<FtthProjectDetail />} />
          <Route path="/ftth/projects/:id/:tab" element={<FtthProjectDetail />} />
          <Route path="/network/hierarchy" element={<NetworkHierarchy />} />
          <Route path="/network/hierarchy/:regionId" element={<NetworkHierarchyRegion />} />
          <Route path="/network/hierarchy/sites/:siteId" element={<NetworkHierarchySite />} />
          <Route path="/network/hierarchy/olts/:oltId" element={<NetworkHierarchyOLT />} />
          <Route path="/network/pops" element={<POPManagement />} />
          <Route path="/network/pops/dashboard" element={<POPDashboard />} />
          <Route path="/network/pops/new" element={<POPDetail />} />
          <Route path="/network/pops/work-orders" element={<Navigate to="/network/pops" replace />} />
          <Route path="/network/pops/work-orders/new" element={<POPWorkOrderDetail />} />
          <Route path="/network/pops/work-orders/:id" element={<POPWorkOrderView />} />
          <Route path="/network/pops/work-orders/:id/edit" element={<POPWorkOrderDetail />} />
          <Route path="/network/pops/reports" element={<POPReports />} />
          <Route path="/network/pops/:id/edit" element={<POPDetail />} />
          <Route path="/network/pops/:id/:tab" element={<POPView />} />
          <Route path="/network/pops/:id" element={<Navigate to="overview" replace />} />
          <Route path="/inventory" element={<Navigate to="/inventory/products" replace />} />
          <Route path="/inventory/overview" element={<InventoryOverview />} />
          <Route path="/inventory/products" element={<ProductList />} />
          <Route path="/inventory/product-taxonomy" element={<ProductTaxonomy />} />
          <Route path="/inventory/vendors" element={<VendorList />} />
          <Route path="/inventory/vendors/:id" element={<VendorDetail />} />
          <Route path="/inventory/vendors/:id/:tab" element={<VendorDetail />} />
          <Route path="/inventory/stores" element={<StoreList />} />
          <Route path="/inventory/settings" element={<Navigate to="/settings?section=general" replace />} />
          <Route path="/inventory/purchase-orders" element={<PurchaseOrders />} />
          <Route path="/inventory/purchase-orders/new" element={<CreatePO />} />
          <Route
            path="/inventory/purchase-orders/new/asset"
            element={<AddAsset returnTo="/inventory/purchase-orders" />}
          />
          <Route path="/inventory/purchase-orders/:id/edit" element={<CreatePO />} />
          <Route path="/inventory/purchase-orders/:id" element={<PODetail />} />
          <Route path="/inventory/purchases" element={<Purchases />} />
          <Route path="/inventory/purchases/new" element={<CreatePurchase />} />
          <Route path="/inventory/purchases/:id/edit" element={<CreatePurchase />} />
          <Route path="/inventory/purchases/:id/invoice" element={<PurchaseInvoiceView />} />
          <Route path="/inventory/purchases/:id" element={<PurchaseDetail />} />
          <Route path="/inventory/qa" element={<QAInspection />} />
          <Route path="/inventory/qa/:id" element={<QADetail />} />
          <Route path="/inventory/assign" element={<Assignments />} />
          <Route path="/inventory/assign/new" element={<CreateAssignment />} />
          <Route path="/inventory/assign/:id/edit" element={<CreateAssignment />} />
          <Route path="/inventory/assign-to-user" element={<AssignToUser />} />
          <Route path="/inventory/assign-to-user/new" element={<CreateUserAssignment />} />
          <Route path="/inventory/assign-to-user/:id/edit" element={<CreateUserAssignment />} />
          <Route path="/inventory/stock-verification" element={<StockVerification />} />
          <Route path="/inventory/store-transfer" element={<StoreTransfer />} />
          <Route path="/inventory/store-transfer/new" element={<CreateStoreTransfer />} />
          <Route path="/inventory/store-transfer/:id/edit" element={<CreateStoreTransfer />} />
          <Route path="/inventory/store-transfer/:id/challan" element={<DeliveryChallanView />} />
          <Route path="/projects" element={<ProjectList />} />
          <Route path="/projects/new/hdd" element={<CreateHDDProject />} />
          <Route path="/projects/new/site" element={<CreateSiteProject />} />
          <Route path="/projects/hdd/:id" element={<HDDProjectDetail />} />
          <Route path="/projects/hdd/:id/:tab" element={<HDDProjectDetail />} />
          <Route path="/projects/hdd/:id/work-orders/new" element={<CreateHDDWorkOrder />} />
          <Route path="/projects/site/:id" element={<SiteProjectDetail />} />
          <Route path="/projects/site/:id/:tab" element={<SiteProjectDetail />} />
          <Route path="/projects/site/:id/work-orders/new" element={<CreateSiteWorkOrder />} />
          {/* Static "pdf" prefix, not /projects/:type/:id/pdf — that shape
              tied in route specificity with /projects/hdd/:id/:tab and
              /projects/site/:id/:tab (same 2-static+2-dynamic segment
              count), and those detail routes being declared first won the
              tie, so a Download PDF click actually rendered the detail
              page with tab="pdf". Prefixing with "pdf" makes the first
              segment diverge from "hdd"/"site" entirely, so there's no
              longer any ambiguity to break a tie on. */}
          <Route path="/projects/pdf/:type/:id" element={<ProjectPDFView />} />
          <Route path="/assets" element={<AssetList />} />
          <Route path="/assets/reports" element={<AssetReports />} />
          <Route path="/assets/:id" element={<AssetDetail />} />
          {/* Reports is a single report-library page (grid/list of
              downloadable report cards) — no per-report detail routes
              anymore; the old dashboard-style detail views/routes for
              Revenue/CAF/Churn/Collection/Partner-Store/Inventory were
              removed along with that UI. */}
          <Route path="/reports" element={<Reports />} />
          <Route path="/settings" element={<Settings />} />
          <Route path="/settings/master-config" element={<Settings />} />
          <Route path="/settings/master-config/:tab" element={<Settings />} />
          <Route path="/settings/area-mapping" element={<AreaMapping />} />
          <Route path="/settings/area-mapping/state" element={<AreaMapping />} />
          <Route path="/settings/area-mapping/district" element={<AreaMapping />} />
          <Route path="/settings/area-mapping/area" element={<AreaMapping />} />
          <Route path="/settings/area-mapping/locality" element={<AreaMapping />} />
          <Route path="/settings/area-mapping/sub-locality" element={<AreaMapping />} />
          <Route path="/notification-settings" element={<NotificationSettings />} />
          <Route path="/settings/message-templates" element={<MessageTemplates />} />
          <Route path="/broadcasts" element={<BroadcastHistory />} />
          <Route path="/messages" element={<MessageLog />} />
          <Route path="/automation-rules" element={<AutomationRules />} />
          <Route path="/automation-rules/new" element={<AutomationRuleBuilder />} />
          <Route path="/automation-rules/:id" element={<AutomationRuleBuilder />} />
          <Route path="/form-templates" element={<Navigate to="/settings/document-templates" replace />} />
          <Route path="/settings/document-templates" element={<DocumentTemplates />} />
          <Route path="/settings/document-templates/:id" element={<DocumentTemplateEditor />} />
          <Route path="/settings/sales-targets" element={<SalesTargetsSettings />} />
          <Route path="/notifications" element={<Navigate to="/settings?section=general" replace />} />
          <Route path="/resellers" element={<Resellers />} />
          <Route path="/resellers/:id" element={<ResellerDetail />} />
          <Route path="/users" element={<UserManagement />} />
          <Route path="/users/new" element={<UserAdd />} />
          <Route path="/users/departments" element={<UserDepartments />} />
          <Route path="/users/:id/edit" element={<UserEdit />} />
          <Route path="/audit" element={<AuditLog />} />
          <Route path="/bandwidth" element={<BandwidthMonitoring />} />
          <Route path="*" element={<NotFoundPage />} />
        </Route>
        <Route path="/forms/:moduleKey" element={<FormSubmit />} />
        <Route path="/track" element={<LeadTrackLogin />} />
        <Route path="/track/:leadId" element={<LeadTrackStatus />} />
      </Routes>
    </BrowserRouter>
  )
}
