# Batch 2 — Comms & Incentives Feature Audit

**Date:** 2026-12-02  
**Scope:** Read-only pre-build audit of Cityline ISP Platform (React + Vite + Tailwind, in-memory stores)  
**Items audited:** 4 Batch 2 requirements  
**Method:** Full file reads + targeted grep on all relevant source files. No code was changed.

---

## Files Examined

| File | Lines | Purpose |
|------|-------|---------|
| `src/pages/NotificationSettings.jsx` | 440 | Per-event, per-channel notification toggles + template preview modal |
| `src/data/generalSettingsStore.js` | 100 | App-level settings including `notifications` object + `smsProvider`/`whatsappBusinessNumber` |
| `src/pages/CustomerDetail.jsx` | ~5520 | Per-customer SMS modal with DND check + Transactional/Promotional type |
| `src/pages/Customers.jsx` | ~900 | Bulk SMS modal — sends to selected customers, skips DND-flagged |
| `src/pages/SalesFormBuilder.jsx` | ~400 | Full CRUD for sales lead form fields per pipeline |
| `src/data/customFormStore.js` | 65 | Form module store: B2C (10 fields) and B2B (12 fields) form templates |
| `src/data/escalationStore.js` | 34 | Two escalation trigger rules (SLA-breach escalation matrix + repeat-complaint threshold) |
| `src/pages/SalesAnalytics.jsx` | ~500 | Sales funnel, top-exec leaderboard, revenue vs forecast charts |
| `src/pages/TechnicianDashboard.jsx` | ~600 | Technician workload map, stats derived from real stores |
| `src/data/ticketsStore.js` | ~875 | Ticket schema, `technicianWorkload(name)`, `resolvedAt` field |

---

## Item 1 — Channels, Templates & Broadcast

### a) Already exists

**Channel toggles (NotificationSettings.jsx — full page):**
- `src/pages/NotificationSettings.jsx` lines 28–32: three channels defined — Email (`Mail`), SMS (`Smartphone`), WhatsApp (`MessageSquare`)
- Lines 99–190: `INITIAL_SETTINGS` constant — 14 event types grouped into three sections: Billing (5 events: invoice generated, payment received, overdue ×2, auto-suspension warning), Customer (5 events: new connection activated, service suspended/restored, plan changed, expiry reminder), Support (4 events: ticket created/assigned/resolved, SLA breach)
- Lines 346–439: `NotificationSettings` page component — per-event per-channel toggle grid, `handleToggle` updates local state, `handleSave` shows a toast but **does not persist**

**Template preview (NotificationSettings.jsx):**
- Lines 61–96: `TEMPLATE_SAMPLES` — one hardcoded email template (subject + body) and one SMS/WhatsApp body for `invoice_generated`, using `{customer_name}`, `{invoice_no}`, `{amount}`, `{due_date}`, `{month}`, `{payment_link}` placeholders
- Lines 194–253: `TemplateModal` — read-only preview of the sample template, opened per-channel from each section header; has no edit mode

**Provider config (generalSettingsStore.js):**
- `src/data/generalSettingsStore.js` line 42: `whatsappBusinessNumber: '+91 98765 43210'`
- Line 43: `smsProvider: 'msg91'`
- Lines 43–60: `notifications` object with 15 event keys (camelCase: `invoiceGenerated`, `paymentReceived`, etc.) each carrying `{email, sms, whatsapp}` booleans

**Per-customer SMS (CustomerDetail.jsx):**
- `src/pages/CustomerDetail.jsx` lines 4056–4059: `SMS_TEMPLATES` — 2 quick-fill templates ("Payment Reminder", "Service Update")
- Lines 4061–4120: `SendSmsModal` — recipient, message type (Transactional/Promotional), DND check blocks Promotional if `customer.dnd.enabled`; free-text message area
- Lines 5079–5094: `handleSendSms` — logs to audit log; **no actual gateway call**

**Bulk SMS (Customers.jsx):**
- `src/pages/Customers.jsx` line 174: `bulkSmsOpen` / `bulkSmsMessage` state
- Lines 836–878: modal shown when customers are selected; shows DND-skipped count; logs each send to audit; **no actual gateway call**

### b) Gaps

- **No real dispatch** — all SMS/WhatsApp/email sends log to `auditLogStore` only; no HTTP call to any gateway (MSG91, Twilio, WhatsApp Business API, SMTP). This is by design currently but is the primary blocker for live notifications
- **NotificationSettings.jsx is disconnected from the store** — `INITIAL_SETTINGS` is a local constant; `handleSave` calls `setSaved(true)` only; changes are never written to `generalSettingsStore`. There are also different event-key naming conventions: NotificationSettings uses `snake_case` IDs (`invoice_generated`) while `generalSettingsStore` uses `camelCase` keys (`invoiceGenerated`)
- **No editable templates** — `TEMPLATE_SAMPLES` is hardcoded in NotificationSettings.jsx; there is no UI to write, edit or save per-event per-channel message bodies; variables are display-only
- **No per-customer WhatsApp UI** — only SMS has a customer-level send modal; WhatsApp send is not exposed anywhere in CustomerDetail
- **Bulk broadcast is SMS-only** — no email or WhatsApp broadcast in Customers.jsx; no group/segment targeting (beyond the existing customer filter)
- **No campaign history** — no store or display for past broadcast runs (sent count, timestamp, message, DND skipped)
- **No scheduling** — no "send at" time picker; all sends are immediate

### c) Proposed changes

1. **Wire NotificationSettings.jsx to `generalSettingsStore`**: on `handleSave`, call `saveGeneralSettings({ notifications: ... })`. Normalise event key naming to one convention (camelCase recommended to match the store)
2. **Add template store** (`src/data/notificationTemplatesStore.js`): one record per `{eventKey, channel}` with `subject`, `body`, `variables[]`. Seed with the existing `TEMPLATE_SAMPLES` content. Add full CRUD to NotificationSettings.jsx (edit icon per row → modal with textarea + variable-chip inserter)
3. **Add WhatsApp send modal** to CustomerDetail (clone of `SendSmsModal`) wired to `customer.phone` as WhatsApp number
4. **Extend bulk broadcast** in Customers.jsx: add channel selector (SMS/WhatsApp/Email) in the bulk-send modal; template picker pulls from the new template store
5. **Gateway integration** (backend task, out of scope for in-memory app): provider config in `generalSettingsStore` (`smsProvider`, `whatsappBusinessNumber`) is already in place as the hook

### d) Dependencies & risks

- NotificationSettings persistence: **Low risk** — store already exists; just wire `handleSave`
- Template store: **Low risk** — purely additive
- WhatsApp modal: **Low risk** — mirrors existing SMS modal
- DND is already implemented for per-customer and bulk SMS; any new channel send must carry the same `customer.dnd.enabled` check

### e) Inter-item conflicts

- DND check is shared with Item 2 (trigger-fired notifications must also honour DND); build DND check as a utility function before adding more channels
- Template store created here is consumed by Item 2 (triggered messages pull their body from the same store)

---

## Item 2 — Triggers & Form Templates

### a) Already exists

**Event definitions (generalSettingsStore.js):**
- `src/data/generalSettingsStore.js` lines 43–60: `notifications` object lists 15 events (`invoiceGenerated`, `paymentReceived`, `paymentOverdue3`, `paymentOverdue7`, `autoSuspensionWarning`, `newConnectionActivated`, `serviceSuspended`, `serviceRestored`, `planChanged`, `expiryReminder`, `ticketCreated`, `ticketAssigned`, `ticketResolved`, `slaBreach`, `engineerTaskAssigned`, `cafIncompleteReminder`) with channel booleans — these define **which** events exist, but are not wired to any execution

**Escalation triggers (escalationStore.js):**
- `src/data/escalationStore.js` lines 1–12: `trigger1` — SLA-breach escalation: 3 levels at 4/8/24 hours, each with a notify-user list. `trigger2` — repeat-complaint threshold: fires when a customer has ≥ N tickets in D days; notifies a user list
- Lines 19–25: `saveEscalationMatrix()` — persists changes; wired to Settings.jsx (Support section → Escalation Matrix UI)

**Sales lead form templates (customFormStore.js + SalesFormBuilder.jsx):**
- `src/data/customFormStore.js` lines 2–35: B2C Lead Form (10 fields: name, phone, email, area, plan, source, notes, Aadhaar, PAN, photo) and B2B Lead Form (12 fields: company name, contact, phone, email, GST, employees, bandwidth, contract period, notes, reg cert, GST cert, director Aadhaar)
- Lines 40–64: `setFormModule(key, fields)`, `setFormModuleConfig`, `removeFormModule`, `subscribeFormModules` — full CRUD
- `src/pages/SalesFormBuilder.jsx` lines 35–50: modules list auto-builds from pipelines + default B2C; full field management UI (add, delete, reorder, label, placeholder, required, type, linked data source)

### b) Gaps

- **No trigger execution engine** — `generalSettingsStore.notifications` is a configuration object; nothing reads it at runtime to actually fire notifications. For example, when `invoicesStore.addInvoice()` runs, it does not call any notification dispatch path
- **No automation rule builder** — there is no "IF event THEN send template via channel TO [this customer / this role]" UI. Triggers are either boolean (notify or not) or escalation-specific (escalationStore); there is no general-purpose rule with configurable delay, target segment, or message template
- **No trigger-to-template binding** — the escalation triggers in `escalationStore.js` notify specific user IDs (admin/supervisor) but carry no message text; they define escalation levels, not the message content to send
- **No customer-facing event templates for triggered messages** — `notificationStore.addNotification()` creates in-app notifications but has no SMS/email body template attached, no DND check, and no per-customer addressee
- **Form templates scope is Sales-only** — `customFormStore.js` serves sales lead capture forms only; there are no reusable form templates for other modules (installation request, complaint form, service-change request, payment arrangement form)
- **No form-submission trigger** — submitting a lead form does not auto-fire any notification to the customer or admin; the form and the notification system are completely decoupled
- **`engineerTaskAssigned` and `cafIncompleteReminder` in generalSettingsStore** — present as keys but have no corresponding event source that would fire them; the engineer assignment flow in `installationsStore.js` does not read the notifications object

### c) Proposed changes

1. **Notification dispatch helper** (`src/utils/notificationDispatch.js`): `dispatchNotification(eventKey, customer, extraVars)` — reads `generalSettingsStore.notifications[eventKey]`, checks `customer.dnd`, renders template from the new template store (Item 1), and logs the outbound record. Call from `invoicesStore.addInvoice`, `paymentsStore.recordPayment`, `subscriptionUtils.renewSubscription`, `installationsStore.assignEngineer`
2. **Automation rule store** (`src/data/automationRulesStore.js`): rule shape `{id, event, channel, templateKey, delayMinutes, segment, active}`. Settings tab "Automation Rules" with rule builder UI
3. **Extend form templates** to non-sales modules: add `complaint`, `installation-request`, `service-change` modules to `customFormStore`; reuse `SalesFormBuilder`'s field-row component in a generic "Form Builder" Settings tab
4. **Wire form submission to notification dispatch**: on lead form submit (SalesNewLead), call `dispatchNotification('leadReceived', {phone, email, name})` as a staff notification

### d) Dependencies & risks

- Dispatch helper: **Medium risk** — requires touching `invoicesStore`, `paymentsStore`, `subscriptionUtils`, and `installationsStore`; safest to add as an opt-in call with a feature flag in `generalSettingsStore`
- Automation rule store: **Low risk** — purely additive; no existing code needs to change until dispatch helper reads the rules
- Form template extension: **Low risk** — `customFormStore` supports arbitrary keys; adding new keys is additive

### e) Inter-item conflicts

- Template store from Item 1 is a prerequisite: build Item 1's template store first, then reference it in the dispatch helper built here
- DND check must be implemented once (Item 1) and reused in every dispatch path here

---

## Item 3 — Sales Targets & Incentives Management

### a) Already exists

**Hardcoded "My Target" widget (SalesAnalytics.jsx):**
- `src/pages/SalesAnalytics.jsx` lines 364–366: `ExecView` function — `target = 15` and `achieved = 9` are **JavaScript literals**, not state, not fetched from any store
- Lines 403–434: "My Target vs Achievement" card renders a progress bar, `{achieved} of {target} target conversions`, plus hardcoded KPI tiles (conversion rate, avg deal cycle, revenue, leads)

**Hardcoded team performance table (SalesAnalytics.jsx):**
- Lines 50–63: `TOP_EXECS` and `TEAM_DATA` — static arrays with mock names, leads, won, lost, conversion rate, overdue counts
- Lines 65–72: `TEAM_CONVERSION`, `FOLLOWUP_RATE` — further derived mock constants
- Lines 141–361: `OwnerView` renders team performance table and all charts from these constants; no store subscription

**No targets store anywhere** — `src/data/` has no `salesTargetsStore.js`, `incentivesStore.js`, or `commissionsStore.js`. Confirmed by grep across all 80 files in `src/data/`.

### b) Gaps

- **No configurable target** — the `target = 15` literal at SalesAnalytics.jsx line 365 is the only target reference in the entire codebase; it cannot be set per person, per team, or per period
- **No targets store** — no schema for `{salesPersonId, period, targetType, targetValue, achievedValue}`
- **No incentive rules** — no concept of "₹X per won deal", "₹Y per ₹1L revenue over target", tiered slabs, or team vs individual targets
- **No payout calculation** — no function to compute earned incentive from target achievement
- **No period management** — no monthly/quarterly target cycle; the hardcoded `achieved = 9` has no associated time window
- **Team leaderboard** (`TOP_EXECS`, `TEAM_DATA`) is fabricated data; it is not derived from `leadsStore` or any real source — `leadsStore` has real pipeline data but it is not read by `SalesAnalytics.jsx`

### c) Proposed changes

1. **Sales targets store** (`src/data/salesTargetsStore.js`): target schema `{id, assigneeId, assigneeType: 'person'|'team', period: 'YYYY-MM', targetType: 'wonDeals'|'revenue', targetValue, unit}`. CRUD with pub/sub. Settings tab "Sales Targets" for create/edit/delete.
2. **Connect SalesAnalytics.jsx** to real data: replace `TOP_EXECS`/`TEAM_DATA` constants with derived values from `leadsStore` grouped by `assigned` field; replace `target = 15` literal with a lookup from the new targets store for the current user + current month
3. **Incentive rules store** (`src/data/salesIncentivesStore.js`): rule schema `{id, name, condition: 'above_target'|'per_won'|'tiered', slabs: [{from, to, amount}], currency}`. Linked to a target by `targetId`.
4. **Payout calculation utility** (`src/utils/incentiveCalc.js`): `computeSalesIncentive(assigneeId, period)` — reads targets + rules + leadsStore; returns earned amount breakdown
5. **SalesAnalytics display**: add "Incentive Earned" stat to `ExecView` KPI row; add "Team Incentives" table to `OwnerView`

### d) Dependencies & risks

- Targets store: **Low risk** — purely additive; no existing code changes
- Connecting SalesAnalytics to real data: **Medium risk** — `leadsStore` data must be aggregated by assignee; aggregation logic is new but isolated to SalesAnalytics
- Incentive calculation: **Low risk** as a utility (pure function); **Medium risk** if wired to payroll export

### e) Inter-item conflicts

- None with Items 1–2; can be built in parallel
- Item 4 (engineer incentives) shares the incentive rule and payout pattern — build a shared `incentiveCalc.js` that works for both sales and engineer contexts

---

## Item 4 — Engineer Ticket Incentives Configuration

### a) Already exists

**Technician workload (ticketsStore.js):**
- `src/data/ticketsStore.js` line 871–872: `technicianWorkload(name)` — counts open tickets assigned to a named technician; used by `TechnicianDashboard.jsx`
- Lines 502, 543, 574: seed tickets have `resolvedAt` ISO timestamps on already-resolved tickets
- Line 814: `resolveTicket()` sets `resolvedAt: now` on the resolution object — the field exists and is populated on resolution

**TechnicianDashboard.jsx (locked placeholders):**
- `src/pages/TechnicianDashboard.jsx` lines 48–52 (comment): explicitly notes that "Attendance/shift status and performance ratings or resolution-time metrics … stay as locked 'coming later' placeholders" — there is no `shift`, `attendanceStatus`, or `performanceScore` field anywhere in `userStore`, `ticketsStore`, or `installationsStore`

**No incentive configuration anywhere** — `src/data/` has no `engineerIncentivesStore.js`, `engineerTargetsStore.js`, or equivalent. Confirmed by grep.

### b) Gaps

- **No incentive rule configuration** — no schema for "₹X per ticket closed within SLA", "₹Y per installation completed", "₹Z bonus for zero reworks this month"
- **No resolution-time calculation exposed** — `resolvedAt` and `createdAt` both exist on tickets, so MTTR (mean time to resolution) *can* be computed, but no utility does so; `TechnicianDashboard` does not display it; it is not used in any report
- **No engineer performance score** — no field on user/technician schema; TechnicianDashboard has locked "coming later" placeholders for performance metrics
- **No attendance/shift data** — no shift schedule, no clock-in/out store; mentioned explicitly in TechnicianDashboard comment; prevents time-based incentive rules (e.g. "on-call bonus")
- **No payout ledger for engineers** — no `engineerEarnings` store or ledger; nothing to show an engineer their accrued incentive or export for payroll

### c) Proposed changes

1. **Engineer incentive rules store** (`src/data/engineerIncentivesStore.js`): rule schema `{id, name, event: 'ticketClosed'|'installationDone'|'recoveryDone', condition: {withinSla?: boolean, priority?: string[]}, amount, unit: 'per_event'|'bonus', active}`. Settings tab "Engineer Incentives" for create/edit/delete.
2. **MTTR utility** (`src/utils/engineerMetrics.js`): `computeMTTR(engineerId, period)` — filters resolved tickets by `assignedTechnician` name within date range; computes average of `(resolvedAt - createdAt)` in hours
3. **Incentive calculation** (`src/utils/incentiveCalc.js` — shared with Item 3): `computeEngineerIncentive(engineerId, period)` — walks ticket resolutions, installations, and recoveries for the period; applies matching rules; returns earned amount with an event-by-event breakdown
4. **TechnicianDashboard display**: unlock the performance-metric placeholders; replace them with real MTTR from the new utility and "Incentive Earned this month" from `computeEngineerIncentive`
5. **Engineer earnings ledger** (optional): `src/data/engineerEarningsStore.js` — append-only log of computed payouts per engineer per period; used for payroll export

### d) Dependencies & risks

- Incentive rules store: **Low risk** — purely additive
- MTTR utility: **Low risk** — `resolvedAt` and `createdAt` already exist; pure computation
- TechnicianDashboard unlock: **Low risk** — replaces placeholder UI with real data
- Shared `incentiveCalc.js` with Item 3: **Low risk** — a pure function; both callers import it independently

### e) Inter-item conflicts

- Shares `incentiveCalc.js` with Item 3 — build that utility in one PR covering both sales and engineer use-cases
- Attendance/shift data (for time-based bonuses) is a separate prerequisite not covered by this batch; engineer incentives scoped here are event-based only (tickets, installations, recoveries), not time-based

---

## Known UI Issues

The following toggles use the wrong knob positioning. The `<span>` knob does not carry an explicit `left-0.5` offset class, so when `translate-x-0` is applied the knob sits flush at the left edge of the pill rather than having the same visual inset as the right position.

| File | Component | Line(s) | Actual classes | Should be |
|------|-----------|---------|---------------|-----------|
| `src/pages/NotificationSettings.jsx` | `Toggle` component | 19 | `absolute top-0.5 w-4 h-4 … translate-x-5 / translate-x-0.5` | Add `left-0.5`; replace `translate-x-0.5` with `translate-x-0` to match intent |
| `src/pages/Settings.jsx` | `LoyaltyBadgesTab` active toggle (badge table rows) | (added this session) | `absolute top-0.5 w-4 h-4 … translate-x-5 / translate-x-0.5` | Add `left-0.5`; replace `translate-x-0.5` with `translate-x-0` |

The correct pattern (used correctly in CustomerDetail.jsx line 1244 for the DND toggle) is:  
`absolute top-0.5 left-0.5 w-4 h-4 … translate-x-5 / translate-x-0`

---

## Summary Table

| # | Item | Already Exists | Gaps | Effort | Risk |
|---|------|---------------|------|--------|------|
| 1 | Channels, templates & broadcast | 3-channel toggle grid in NotificationSettings.jsx (local state only); hardcoded template preview; per-customer SMS modal; bulk SMS in Customers list | NotificationSettings not wired to store; no template editor; no WhatsApp UI; no campaign history | M | L |
| 2 | Triggers & form templates | 15-event definitions in generalSettingsStore; escalation matrix in escalationStore; full lead form builder (B2C/B2B via customFormStore + SalesFormBuilder) | No dispatch engine; no event-to-template binding; no automation rule builder; no non-sales form templates | M | M |
| 3 | Sales targets & incentives | Hardcoded `target=15` literal + mock `TEAM_DATA` in SalesAnalytics.jsx | No targets store; no incentive rules; no payout calc; no real data in analytics | M | L |
| 4 | Engineer ticket incentives | `resolvedAt` on tickets; `technicianWorkload()`; placeholder UI in TechnicianDashboard | No incentive rules store; no MTTR utility exposed; no engineer earnings ledger | M | L |

**Effort:** S = ≤1 day, M = 2–5 days, L = 1+ week  
**Risk:** L = additive/isolated, M = touches notification/billing paths, H = needs architectural decision

---

## Recommended Build Order

### Batch A — Foundation (no dependencies)

**A1. Item 3 — Sales targets store + wire SalesAnalytics to real data**
- Create `salesTargetsStore.js` and "Sales Targets" Settings tab
- Replace `TOP_EXECS`/`TEAM_DATA` mock constants with live aggregation from `leadsStore`
- Rationale: entirely self-contained; no existing code paths are modified; immediate visible value

**A2. Item 4 — Engineer incentive rules + MTTR utility**
- Create `engineerIncentivesStore.js` and "Engineer Incentives" Settings tab
- Write `computeMTTR` using existing `resolvedAt`/`createdAt` ticket fields
- Unlock TechnicianDashboard performance placeholders with real data
- Rationale: `resolvedAt` already exists; computation is pure; zero risk of regression

---

### Batch B — Communications (requires Item 1 → Item 2)

**B1. Item 1 — Notification template store + wire NotificationSettings to generalSettingsStore**
- Create `notificationTemplatesStore.js`; seed from existing `TEMPLATE_SAMPLES` content
- Wire `NotificationSettings.handleSave` to `saveGeneralSettings`
- Add editable template modal per event per channel
- Add WhatsApp send modal to CustomerDetail (mirror of SMS modal)
- Extend Customers.jsx bulk broadcast with channel selector
- Rationale: storage and UI are purely additive; wiring save is a one-line change

**B2. Item 2 — Notification dispatch helper + automation rules**
- Write `notificationDispatch.js` calling the new template store; plug into `addInvoice`, `recordPayment`, `renewSubscription`, `assignEngineer`
- Create `automationRulesStore.js` and rule-builder Settings tab
- Add non-sales form templates to `customFormStore` (complaint, installation request)
- Rationale: depends on B1 template store being merged first; medium risk touches billing/subscription paths

---

### Batch C — Incentive calculation (requires A1 + A2)

**C1. Shared `incentiveCalc.js` utility — sales + engineer**
- After A1 and A2 stores are merged, write `computeSalesIncentive` and `computeEngineerIncentive`
- Add "Incentive Earned" KPI to SalesAnalytics `ExecView` and TechnicianDashboard
- Rationale: depends on both target stores being in place; pure function; low risk

---

## Open Questions — Business Decisions Required Before Building

1. **Item 1 — Real gateway integration scope?**
   The app currently logs all sends to audit only. Is adding a real SMS/WhatsApp gateway (MSG91, Twilio, WhatsApp Business API) in scope for the next batch, or is the toggle-and-template UI shipped first without delivery?

2. **Item 1 — Template variable set per event?**
   The current preview uses `{customer_name}`, `{invoice_no}`, `{amount}`, `{due_date}`, `{payment_link}`. Should each event type have a fixed, documented variable contract (what variables are injected and from which fields), or a free-text body with no variable validation?

3. **Item 2 — Trigger delay support?**
   Should automation rules support delayed sends (e.g. "send overdue reminder 3 days after due date")? If so, the in-memory app needs a scheduler mechanism (same question raised in Batch 1 Item 3 for auto-renew). Without a scheduler, only immediate triggers are supportable.

4. **Item 2 — Non-sales form submission workflow?**
   For the new complaint/installation-request form templates: when submitted, should the form auto-create a ticket, an installation record, or just a notification? The form-to-entity mapping needs a decision before the dispatcher is built.

5. **Item 3 — Target hierarchy?**
   Are targets per individual salesperson only, or also per team, per branch, or per entity? Does an exec's individual target roll up into a team target, or are they set independently?

6. **Item 3 — Incentive slab structure?**
   Is incentive calculated as (a) a flat amount per won deal, (b) a percentage of deal revenue, (c) a tiered slab based on % of target achieved, or (d) a combination? The store schema differs significantly between these options.

7. **Item 3 — Target period?**
   Monthly targets only, or quarterly/annual as well? Does a target automatically reset at period start, or is it manually recreated each period?

8. **Item 4 — Installation and recovery incentives?**
   Should completed installations and hardware recoveries (from `installationsStore`, `customerRecoveryStore`) also count toward engineer incentives, or is it tickets only? This determines which event types the rules store needs to support.

9. **Item 4 — SLA-condition incentive?**
   Should "within SLA" be a boolean condition on ticket-close incentives? If so, `ticketsStore.checkSla(ticket)` already computes SLA status (line 265: returns `'Met'` for closed tickets) and can be used directly.

10. **Item 4 — Attendance/shift incentives?**
    Is an "on-call bonus" or shift-based incentive in scope? If yes, a shift schedule store must be built first (noted as absent in TechnicianDashboard). If event-based incentives only, this can be deferred.

---

*Audit completed: 2026-12-02. No code was changed during this audit.*
