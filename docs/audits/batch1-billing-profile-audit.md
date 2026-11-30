# Batch 1 — Billing & Profile Feature Audit

**Date:** 2026-11-30  
**Scope:** Read-only pre-build audit of Cityline ISP Platform (React + Vite + Tailwind, in-memory stores)  
**Items audited:** 7 Batch 1 requirements  
**Method:** Full file reads + targeted grep on all relevant source files. No code was changed.

---

## Files Examined

| File | Lines | Purpose |
|------|-------|---------|
| `src/data/customersData.js` | ~350 | Core customer schema, `updateCustomer`, `effectiveStatus` |
| `src/data/invoicesStore.js` | ~220 | Invoice schema, `addInvoice`, `markInvoicesPaid`, `cancelInvoice` |
| `src/data/paymentsStore.js` | ~180 | Payment schema, `recordPayment`, `verifyPayment` |
| `src/utils/ledgerUtils.js` | 82 | `computeCustomerLedger` — running debit/credit balance |
| `src/utils/subscriptionUtils.js` | 281 | `renewSubscription`, `changePlan` |
| `src/utils/customerUtils.js` | 44 | `computeGst`, `getCustomerSubscription`, `computeExpiry` |
| `src/data/generalSettingsStore.js` | ~150 | App-level settings, notification toggles |
| `src/data/companyEntities.js` | ~120 | Two entities (both MH), invoice/receipt numbering |
| `src/data/auditLogStore.js` | ~200 | Global `logAudit()`, 120 seeded entries |
| `src/data/settlementStore.js` | ~60 | Final settlement gate before disconnection |
| `src/data/notificationStore.js` | 168 | `addNotification()`, no DND awareness |
| `src/data/packagesStore.js` | ~200 | Plans, tenures, pricing |
| `src/data/billingData.js` | small | `COMPANY_INFO`, `amountInWords` |
| `src/data/gstLookup.js` | small | GSTIN mock stub |
| `src/pages/CustomerDetail.jsx` | 4695 | Main customer page — all tabs |
| `src/pages/Settings.jsx` | 5941 | App settings including billing |
| `src/pages/Billing.jsx` | ~950 | Invoice generation, `computeGst` call, IGST display |
| `src/pages/AddPayment.jsx` | 226 | Standalone add-payment flow |

---

## Item 1 — Prepaid / Postpaid / Advance Billing Type

### a) Already exists
- `customer.payment.billingCycle` — a free-text string (e.g. `'1st of every month'`); **not** a type enum
- `customer.payment.advanceDeposit` — a scalar number (e.g. `₹1000`) in the fallback object at `makeCustomerFromBase`; displayed in CustomerDetail Profile tab Section 3 as "Advance Deposit" alongside `creditLimit`. This is a deposit amount, **not** a billing-type flag
- `customer.creditBalance` — excess payment balance, auto-applied to new invoices by `addInvoice()`. This is the closest thing to an "advance" balance but is not type-gated
- `renewSubscription` and `changePlan` in `subscriptionUtils.js` create invoices unconditionally regardless of any billing concept

### b) Gaps
- No `billingType: 'prepaid' | 'postpaid' | 'advance'` field on customer schema
- No conditional logic in `invoicesStore`, `subscriptionUtils`, or `paymentsStore` that branches by billing type
- No UI to display, set, or edit billing type anywhere (not in CustomerDetail Profile, not in customer creation)
- "Advance" billing as a distinct flow (auto-deduct from advance balance without raising an invoice, or raise invoice and auto-settle from balance) is not modelled at all

### c) Proposed changes
- Add `billingType: 'postpaid' | 'prepaid' | 'advance'` to customer schema (`customersData.js`), defaulting to `'postpaid'`
- Render and edit in CustomerDetail Profile tab Section 3 (Payment Info card) alongside `billingCycle`
- Seed data: mark residential customers `'prepaid'`, corporate `'postpaid'` as sensible defaults
- Logic branching (do in Batch C, after Item 3 is scoped):
  - Postpaid: current behaviour unchanged
  - Prepaid: service access gated on paid invoice
  - Advance: on renewal, auto-settle invoice from `creditBalance` if sufficient; flag in `renewSubscription`

### d) Dependencies & risks
- Display-only field: **Low risk** (schema + UI only)
- Logic branching: **Medium risk** — touches `renewSubscription`, `changePlan`, subscription status checks
- Must define "advance" precisely before coding logic (see Open Questions #1–2)

### e) Inter-item conflicts
- Directly prerequisite for Item 3 (auto-renew from advance balance only makes sense once billing type is defined)
- Build display-only first; hold logic branching until Item 3 is scoped

---

## Item 2 — Security Deposit (Collect / Adjust / Refund)

### a) Already exists
- `customer.payment.securityDeposit` — a plain scalar number on seed customer `RES-2026-0001` (`₹1000`)
- `GenerateSettlementModal` in CustomerDetail.jsx (line ~3544) reads `customer.payment?.securityDeposit ?? 0` as a one-line credit in the final settlement computation
- Profile tab Section 3 renders `advanceDeposit` and `creditLimit` but does **not** render `securityDeposit` — it appears only in the settlement modal

### b) Gaps
- No deposit collection flow — there is no "Collect Deposit" action or form; deposit amounts are hardcoded in seed data only
- No deposit adjustment or refund flow
- No deposit event/history log — the field is a scalar, not a ledger
- `computeCustomerLedger` in `ledgerUtils.js` does **not** include any deposit entry
- No receipt generated for deposit collection
- Settlement modal reads a single scalar and would miss partial refunds

### c) Proposed changes
- Extend customer schema: replace `payment.securityDeposit: number` with `payment.securityDeposit: number` (retained as the running balance) **plus** `payment.depositHistory: Array<{type, amount, date, by, reason, receiptNo}>`
- Add "Security Deposit" sub-section in CustomerDetail Finance tab with actions: Collect, Adjust, Refund (each opens a modal similar to AddPayment)
- Collect: appends `{type:'collect', …}` to `depositHistory`; increases `securityDeposit` scalar
- Adjust: appends `{type:'adjust', …}`; modifies scalar
- Refund: appends `{type:'refund', …}`; decreases scalar
- Extend `ledgerUtils.computeCustomerLedger` to include deposit events as credit/debit lines
- Settlement modal: compute from `depositHistory` sum (or directly from scalar, since scalar is kept in sync)

### d) Dependencies & risks
- Self-contained — no dependency on other batch items
- **Low risk** — scalar field already exists; wiring history is additive
- Receipt numbering: could reuse `getNextReceiptNumber()` from `companyEntities.js`

### e) Inter-item conflicts
- None; Item 2 is independently buildable and mergeable

---

## Item 3 — Auto-Renew (Per-Customer On/Off)

### a) Already exists
- `renewSubscription(customerId, { tenureDays, paymentCollected, paymentDetails })` in `subscriptionUtils.js` works correctly and handles all the renewal logic
- `customer.creditBalance` auto-applies to new invoices via `addInvoice()` — excess payment overage already flows to credit
- `changePlan` credits unused days to `creditBalance`

### b) Gaps
- No `autoRenew: boolean` field on customer schema
- No scheduling mechanism anywhere in the codebase — no `setInterval`, no `setTimeout`, no background worker, no server-side cron, no "run on page load" check
- `renewSubscription` does not read or check any `autoRenew` flag
- `renewSubscription` does not auto-pay from `creditBalance` — the `paymentCollected` flag is manually passed by the caller
- No UI toggle for per-customer auto-renew

### c) Proposed changes
- Add `autoRenew: boolean` to customer schema (default `false`)
- Add toggle in CustomerDetail Profile tab, Package Details tab, or a dedicated "Subscription Settings" card
- For the trigger mechanism — **business decision required** (see Open Questions #3):
  - Option A (simplest): On CustomerDetail page load, if `autoRenew=true` and `effectiveStatus==='expired'` and `creditBalance >= invoice amount`, call `renewSubscription` automatically
  - Option B: Admin action in Customers list — "Process Auto-Renewals" button that iterates all `autoRenew=true` expired customers
  - Option C: Note in UI only; staff manually renews but flag is recorded for reference
- Extend `renewSubscription`: add an `autoRenewMode` path that internally calls `recordPayment` using `creditBalance` as the source

### d) Dependencies & risks
- **High risk** — requires architectural decision on scheduler; in-memory store means renewals reset on page reload
- Prerequisite: Item 1 must define billing type first (auto-renew from advance balance = Item 1's advance type + Item 3's trigger)
- Do not build Item 3 until Items 1 and 2 are merged

### e) Inter-item conflicts
- Depends on Item 1 (advance billing type determines the balance source)
- Depends on Item 2 (if security deposit can be used for auto-renew, deposit ledger must exist first)

---

## Item 4 — IGST Settings and TDS Deduction

### a) Already exists

**IGST — fully implemented:**
- `computeGst(taxable, rate, entityState, customerState)` in `customerUtils.js` (lines 36–44): same state → CGST+SGST; different state → IGST. Logic is correct
- Invoice schema has `cgst`, `sgst`, `igst` fields
- `Billing.jsx` (line 643): calls `computeGst`; lines 939–942: conditionally renders an IGST row on the invoice PDF if `igst > 0`
- `renewSubscription` and `changePlan` both call `computeGst` with `entityState` and `customerState`
- In practice all seed data is MH→MH so `igst` is always `0`, but the full IGST path is **live and correct** — it will trigger automatically for any out-of-state customer

**TDS — nothing exists:**
- No TDS field on invoices, payments, or customers
- No TDS rate in `generalSettingsStore`, `companyEntities`, or customer schema
- No TDS computation in any invoice generation path
- No TDS line in invoice template or ledger

### b) Gaps
- IGST: functionally complete; gap is that there is no way to force inter-state treatment per entity or customer (e.g. SEZ export scenarios) — minor, likely out of scope
- TDS: entirely absent — rate, computation, invoice field, payment recording, ledger entry, and display all need to be built

### c) Proposed changes

**IGST (settings only, optional):**
- Add an "IGST Entity Override" toggle per entity in companyEntities if forced inter-state is needed — probably out of scope for Batch 1

**TDS:**
- Add `tdsRate: number` to `generalSettingsStore` (global default; `0` = disabled)
- Add `tdsApplicable: boolean` and optional `tdsRateOverride: number` to customer schema (applies to corporate customers)
- Add `tdsDeducted: number` and `tdsNet: number` fields to invoice schema
- In `addInvoice()` / invoice generation in `subscriptionUtils.js`: if `customer.tdsApplicable`, compute `tdsDeducted = taxable * tdsRate / 100`; set `tdsNet = totalAmount - tdsDeducted`
- Add TDS row to invoice template in `Billing.jsx`
- Add TDS entry to `ledgerUtils.computeCustomerLedger`
- Payment recording: net payable shown to customer is `tdsNet`; full invoice amount still tracked as receivable

### d) Dependencies & risks
- IGST: **no change needed** for standard usage — zero risk
- TDS: **Medium risk** — touches invoice generation in `subscriptionUtils.renewSubscription`, `subscriptionUtils.changePlan`, `invoicesStore.addInvoice`, `Billing.jsx` template, and `ledgerUtils`
- TDS only applies to corporate customers — requires reliable `customer.customerType === 'Corporate'` check (exists in `makeCustomerFromBase`)

### e) Inter-item conflicts
- None with other batch items; can be built independently

---

## Item 5 — Loyalty Badge (Gold/Silver/Bronze) and Manual Card/Note

### a) Already exists
- `customer.notes` field — present on the **fallback** object inside `makeCustomerFromBase` (line 67, CustomerDetail.jsx) but not on any seed customer in `customersData.js` and **not rendered** anywhere in the Profile tab view or edit mode
- `sales.remark` field — exists in Sales & Account Info Section 5 and is rendered/editable, but it is a sales-team note, not an internal agent note
- No `loyaltyBadge` field or loyalty logic anywhere

### b) Gaps
- No `loyaltyBadge: 'Gold' | 'Silver' | 'Bronze' | null` field on customer
- No loyalty scoring thresholds in `generalSettingsStore` or anywhere
- No auto-badge computation (from payment history, tenure, or on-time payments)
- No manual badge override flag
- No badge display in CustomerDetail header, customer list, or profile
- `customer.notes` / `internalNote` is not rendered in CustomerDetail — the notes field is dead code on the fallback only

### c) Proposed changes
- Add to customer schema:
  - `loyaltyBadge: 'Gold' | 'Silver' | 'Bronze' | null` (default `null`)
  - `loyaltyBadgeManual: boolean` (if `true`, skip auto-recompute)
  - `internalNote: string` (the per-customer staff note / manual card)
- Add loyalty thresholds to `generalSettingsStore`: `loyaltyGoldMonths`, `loyaltySilverMonths`, `loyaltyBronzeMonths` (or revenue thresholds — see Open Question #7)
- Auto-badge logic: compute in `computeCustomerLedger` or a new `computeLoyaltyBadge(customerId)` utility, triggered after `recordPayment` or `renewSubscription`
- If `loyaltyBadgeManual = true`: skip auto-compute; preserve current badge value
- Display badge: CustomerDetail header (near name), customer list table row
- Internal Note: add editable textarea in CustomerDetail Profile tab Section 1 or Section 5

### d) Dependencies & risks
- **Low risk** — schema additions + UI display; auto-badge logic only reads existing payment data
- Badge display in customer list requires passing the field through `Customers.jsx` — simple

### e) Inter-item conflicts
- None; independently buildable

---

## Item 6 — Monthly Service Rating (1–5) and DND Flag

### a) Already exists
- **Nothing** for either feature
- SMS modal in CustomerDetail.jsx (line ~3315) sends SMS with no DND check
- `notificationStore.addNotification()` has no per-customer DND check
- `generalSettingsStore` has per-event-type notification toggles (email/sms/whatsapp) but these are global, not per-customer
- No `dnd`, `dndFlag`, `serviceRating`, or `serviceRatings` fields anywhere in the codebase

### b) Gaps
- No `dnd: boolean` field on customer
- No DND check before sending SMS (CustomerDetail SMS modal, any whatsapp/broadcast dispatch)
- No service rating field or monthly rating history
- No rating UI (star picker or 1–5 input) in CustomerDetail
- No rating aggregation / display of average rating

### c) Proposed changes

**DND:**
- Add `dnd: boolean` to customer schema (default `false`)
- Display + toggle in CustomerDetail Profile tab (Communication Preferences card, near phone/email)
- DND check in CustomerDetail.jsx SMS modal `handleSendSms` handler — if `customer.dnd`, show warning and block or confirm
- DND check in any bulk/broadcast dispatch (requires clarification on scope — see Open Question #10)

**Service Rating:**
- Add `serviceRatings: Array<{year, month, rating: 1|2|3|4|5, comment, recordedBy, recordedAt}>` to customer schema
- Add rating UI in CustomerDetail Profile tab or a new "Feedback" card: current month's rating input (1–5 stars) + optional comment + "Save" button, with history list below
- Compute `averageRating` for display in header or profile summary
- Monthly uniqueness: one entry per year-month; editing replaces the existing entry for that month

### d) Dependencies & risks
- DND: **Medium risk** — must check every SMS/notification dispatch path; paths are spread across CustomerDetail.jsx (SMS modal), and potentially future broadcast flows
- Service rating: **Low risk** — pure data schema addition + UI

### e) Inter-item conflicts
- DND check affects SMS sending path, which is also touched when adding payment/invoice notifications — coordinate with any notification work in other items

---

## Item 7 — Activity Log Search and Date Filter on Customer Detail

### a) Already exists
- `ActivityTab` component in CustomerDetail.jsx (lines ~3655–3691): renders a simple `<div>` list of activity entries
- `activityLog` local React state: initialized from hardcoded `ACTIVITY` constant (line 249) — 7 fixed entries (PPPoE, invoice, payment, ticket events). Resets to this constant on every customer navigation (useState initializer runs fresh)
- `auditLogStore.js`: global audit log with `logAudit()` and 120 seeded random entries; `logAudit` is called by `subscriptionUtils.renewSubscription`, `subscriptionUtils.changePlan`, `AddPayment.handleSubmit`, and others — **but it is never wired to CustomerDetail's Activity tab**
- No search input, no date filter, no pagination anywhere on ActivityTab

### b) Gaps
- ActivityTab has no search or date-filter UI
- `activityLog` state is local and ephemeral — does not persist across navigations and contains only hardcoded seed events
- `auditLogStore` has real audit data tagged per module/action but NOT per customerId — filtering by customer is not currently possible
- There are two disconnected data sources: local state events and global auditLogStore; no unified view

### c) Proposed changes

Two approaches (pick one before building):
- **Option A (quick win):** Keep local `activityLog` state; add a `searchQuery` state and a `dateFrom`/`dateTo` state in ActivityTab; derive a filtered list via `useMemo` before rendering. Zero schema changes — purely UI. Limited to the hardcoded/session events.
- **Option B (recommended):** Wire ActivityTab to `auditLogStore`: (1) add optional `customerId` param to `logAudit()`; (2) update all customer-related `logAudit` calls in `subscriptionUtils`, `AddPayment`, CustomerDetail to pass `customerId`; (3) in ActivityTab, subscribe to `auditLogStore` and filter entries by `customerId`. Then add search + date filter on top.

Regardless of option: add search input (text match on `description`/`details`) and date range pickers (`from` / `to`) to ActivityTab. Derive filtered list before rendering.

### d) Dependencies & risks
- Option A: **Small effort / Low risk** — 1–2 days, no store changes
- Option B: **Medium effort / Low risk** — 3–4 days; requires touching all `logAudit` call sites but is additive

### e) Inter-item conflicts
- None; can be built first (Option A) or alongside other items (Option B)

---

## Summary Table

| # | Item | Already Exists | Gaps | Effort | Risk |
|---|------|---------------|------|--------|------|
| 1 | Prepaid/Postpaid/Advance billing type | `payment.billingCycle` string; `payment.advanceDeposit` scalar; `creditBalance` | No `billingType` enum; no logic branching; no UI | M | M |
| 2 | Security deposit (collect/adjust/refund) | `payment.securityDeposit` scalar; read in settlement modal | No deposit events/history; no UI flows; not in ledger | M | L |
| 3 | Auto-renew per customer | `renewSubscription()` works; `creditBalance` exists | No `autoRenew` flag; no scheduler; no advance-deduction logic | L | H |
| 4 | IGST settings + TDS deduction | IGST path fully coded and live in `computeGst`, invoice schema, `Billing.jsx` | No TDS anywhere — rate, logic, invoice field, ledger, display | M | M |
| 5 | Loyalty badge + manual card/note | `notes` field on fallback object (not rendered) | No badge field; no thresholds; no note UI; no auto-logic | M | L |
| 6 | Service rating (1–5) + DND flag | Nothing | No fields, no UI, no DND checks anywhere | M | M |
| 7 | Activity log search + date filter | ActivityTab renders list; `auditLogStore` has global data | No search/filter UI; auditLogStore not wired to per-customer view | S | L |

**Effort:** S = ≤1 day, M = 2–5 days, L = 1+ week  
**Risk:** L = additive/isolated, M = touches billing/notification paths, H = needs architectural decision

---

## Recommended Build Order

### Batch A — Zero-dependency quick wins (ship first, validate independently)

**A1. Item 7 — Activity log search + date filter (Option A: UI only)**
- Pure UI addition to `ActivityTab`; no schema changes; no store changes
- Search input + date range filter on existing local state
- Rationale: fastest to ship, zero risk of regression, unblocks user feedback on the tab

**A2. Item 5 — Loyalty badge + manual note**
- Schema additions only: `loyaltyBadge`, `loyaltyBadgeManual`, `internalNote` on customer
- Thresholds in `generalSettingsStore`
- Display in CustomerDetail header and profile; editable note textarea
- Rationale: self-contained, no billing logic, confirms the schema-extension pattern for later items

---

### Batch B — Schema extensions with moderate logic

**B1. Item 2 — Security deposit lifecycle**
- Extend `payment.depositHistory`; add Finance sub-section UI; extend `ledgerUtils`
- Rationale: settlement modal already reads this field; upgrading to history is low-risk and unblocks accurate final settlements

**B2. Item 6 — Service rating + DND flag**
- Add `dnd` and `serviceRatings` to schema; rating widget in profile; DND check in SMS modal
- Rationale: DND is high-value customer safety feature; rating is standalone; ship together as one "communication preferences" PR

---

### Batch C — Billing logic (requires business decisions resolved first)

**C1. Item 1 — Billing type (display only first)**
- Add `billingType` field + UI in ProfileTab; default all existing customers to `'postpaid'`
- Do NOT add logic branching yet — wait for Items 3 scope decisions
- Rationale: unblocks the data model; logic added in C3

**C2. Item 4 — TDS deduction**
- Add TDS rate setting, `tdsApplicable` on corporate customers, `tdsDeducted` on invoices
- Extend `addInvoice`, `renewSubscription`, `changePlan`, invoice template, ledger
- Rationale: IGST is already done; TDS is the remaining gap; independently mergeable from other billing items

**C3. Item 3 — Auto-renew**
- After Items 1 and 2 are merged; after scheduler approach is decided (see Open Questions #3–4)
- Add `autoRenew` toggle; implement agreed trigger mechanism; extend `renewSubscription` with balance-draw path
- Rationale: highest-risk item; depends on Items 1 and 2; build last

---

## Open Questions — Business Decisions Required Before Building

1. **Item 1 — What does "advance" billing mean exactly?**
   Three interpretations: (a) customer pre-pays into a balance consumed by auto-renewal (essentially advancing creditBalance); (b) invoice is generated *before* the billing period starts; (c) a separate advance deposit ledger distinct from `creditBalance`. Each leads to a different data model. Needs a decision before coding logic.

2. **Item 1 — Postpaid grace period?**
   After expiry, is there a configurable grace window before auto-suspension? `generalSettingsStore` has no `gracePeriodDays` field. Required for the postpaid flow spec.

3. **Item 3 — Auto-renew trigger mechanism?**
   The app has no background scheduler. Acceptable approaches: (a) check on CustomerDetail page load — simple but only triggers when someone opens that customer's page; (b) a manual admin "Process Auto-Renewals" button that iterates all eligible customers; (c) auto-renew as a flag that the renewal UI reads and pre-populates. Which is acceptable?

4. **Item 3 — Auto-renew failure handling?**
   If `creditBalance` is insufficient for auto-renew, should the system: (a) renew and leave the new invoice as unpaid (service resumes, payment outstanding); (b) skip renewal and send a notification; or (c) renew for a shorter available tenure?

5. **Item 4 — TDS applicability criteria?**
   TDS applies to all corporate customers automatically, or only those with a specific flag? Is the rate fixed (commonly 2% u/s 194J for internet services) or configurable per customer or entity?

6. **Item 4 — TDS in ledger: net payable or receivable?**
   Does TDS reduce the invoice's net payable (customer pays `totalAmount - TDS`, company recovers TDS via Form 26AS), or is TDS tracked separately as a receivable? This determines whether `tdsDeducted` reduces `totalAmount` or is a separate ledger line.

7. **Item 5 — Loyalty badge thresholds?**
   What criteria determine Gold/Silver/Bronze? Options: months as active customer, count of on-time payments, total revenue paid, or a composite score. Exact numeric thresholds needed before building auto-compute logic.

8. **Item 5 — Loyalty badge recompute frequency?**
   Recompute on every payment event, or only on a monthly schedule?

9. **Item 6 — Service rating collection channel?**
   Who enters the monthly rating — a staff member manually via CustomerDetail, or the customer via SMS/app link? This determines whether the UI is staff-facing (admin form) or customer-facing (survey link).

10. **Item 6 — DND scope?**
    Does DND block: (a) SMS only; (b) all channels (SMS + WhatsApp + email + calls); or (c) only bulk/broadcast (not transactional like payment receipts and invoices)? This determines how many dispatch paths need DND checks.

11. **Item 7 — Activity log data source?**
    Should ActivityTab show: (a) session-level local events only (current, ephemeral), (b) `auditLogStore` global entries filtered by `customerId` (requires back-tagging `logAudit` calls), or (c) both merged? Option A is fast; Option B is more valuable long-term.

12. **Item 2 — Receipt document type for security deposit?**
    Should deposit collections generate a standard payment receipt (using `getNextReceiptNumber()`), or a separate "Deposit Receipt" document type with its own numbering?

---

*Audit completed: 2026-11-30. No code was changed during this audit.*
