export const EVENT_META = {
  invoiceGenerated:       { name: 'Invoice Generated',          messageType: 'Transactional' },
  paymentReceived:        { name: 'Payment Received',           messageType: 'Transactional' },
  paymentOverdue3:        { name: 'Payment Overdue (3 days)',   messageType: 'Transactional' },
  paymentOverdue7:        { name: 'Payment Overdue (7 days)',   messageType: 'Transactional' },
  autoSuspensionWarning:  { name: 'Auto-suspension Warning',    messageType: 'Transactional' },
  newConnectionActivated: { name: 'New Connection Activated',   messageType: 'Transactional' },
  serviceSuspended:       { name: 'Service Suspended',          messageType: 'Transactional' },
  serviceRestored:        { name: 'Service Restored',           messageType: 'Transactional' },
  planChanged:            { name: 'Plan Changed',               messageType: 'Transactional' },
  expiryReminder:         { name: 'Expiry Reminder',            messageType: 'Transactional' },
  ticketCreated:          { name: 'Ticket Created',             messageType: 'Transactional' },
  ticketAssigned:         { name: 'Ticket Assigned',            messageType: 'Transactional' },
  ticketResolved:         { name: 'Ticket Resolved',            messageType: 'Transactional' },
  slaBreach:              { name: 'SLA Breach Alert',           messageType: 'Transactional' },
  engineerTaskAssigned:   { name: 'Engineer Task Assigned',     messageType: 'Transactional' },
  cafIncompleteReminder:  { name: 'CAF Incomplete Reminder',    messageType: 'Transactional' },
}

const _RAW = [
  // ── invoiceGenerated ──────────────────────────────────────────────────────
  { eventKey: 'invoiceGenerated', channel: 'SMS',      dltTemplateId: 'DLT-INV-001',
    body: '{company_name}: Invoice #{invoice_no} of ₹{amount} generated for {customer_id}. Due: {due_date}. Pay: {payment_link}' },
  { eventKey: 'invoiceGenerated', channel: 'WhatsApp',
    body: '*{company_name}* 📶\n\nHi {customer_name}! Your invoice is ready.\n\n🧾 Invoice: #{invoice_no}\n💰 Amount: ₹{amount}\n📅 Due: {due_date}\n\nTap to pay 👉 {payment_link}' },
  { eventKey: 'invoiceGenerated', channel: 'Email',    subject: 'Invoice #{invoice_no} Generated — {company_name}',
    body: 'Dear {customer_name},\n\nYour invoice for account {customer_id} has been generated.\n\n  Invoice No : #{invoice_no}\n  Amount     : ₹{amount}\n  Due Date   : {due_date}\n\nPay online → {payment_link}\n\nRegards,\n{company_name} Support\n📞 022-4567-8900' },

  // ── paymentReceived ───────────────────────────────────────────────────────
  { eventKey: 'paymentReceived', channel: 'SMS',       dltTemplateId: 'DLT-PAY-001',
    body: '{company_name}: Payment of ₹{amount} received for {customer_id}. Thank you! Your account is updated.' },
  { eventKey: 'paymentReceived', channel: 'WhatsApp',
    body: '*{company_name}* ✅\n\nHi {customer_name}! We received your payment of ₹{amount}.\n\nYour account {customer_id} is now up to date. Thank you!' },
  { eventKey: 'paymentReceived', channel: 'Email',     subject: 'Payment Confirmed — ₹{amount} Received',
    body: 'Dear {customer_name},\n\nPayment of ₹{amount} has been received for account {customer_id}.\n\nThank you for choosing {company_name}!\n\nRegards,\n{company_name}' },

  // ── paymentOverdue3 ───────────────────────────────────────────────────────
  { eventKey: 'paymentOverdue3', channel: 'SMS',       dltTemplateId: 'DLT-OVD3-001',
    body: '{company_name}: Reminder — Invoice #{invoice_no} of ₹{amount} is 3 days overdue. Pay: {payment_link} to avoid suspension.' },
  { eventKey: 'paymentOverdue3', channel: 'WhatsApp',
    body: '*{company_name}* ⚠️ Payment Reminder\n\nHi {customer_name},\n\n🧾 Invoice: #{invoice_no}\n💰 Due: ₹{amount}\n📅 Was due: {due_date}\n\nPay now to avoid suspension 👉 {payment_link}' },
  { eventKey: 'paymentOverdue3', channel: 'Email',     subject: 'Payment Reminder — Invoice #{invoice_no} Overdue',
    body: 'Dear {customer_name},\n\nThis is a reminder that invoice #{invoice_no} for ₹{amount} is 3 days overdue.\n\nPlease pay before your service is interrupted.\n\nPay now: {payment_link}\n\nRegards,\n{company_name}' },

  // ── paymentOverdue7 ───────────────────────────────────────────────────────
  { eventKey: 'paymentOverdue7', channel: 'SMS',       dltTemplateId: 'DLT-OVD7-001',
    body: '{company_name}: URGENT! Invoice #{invoice_no} of ₹{amount} overdue 7 days. Pay immediately: {payment_link} or service may be suspended.' },
  { eventKey: 'paymentOverdue7', channel: 'WhatsApp',
    body: '*{company_name}* 🚨 URGENT\n\nHi {customer_name},\n\nInvoice #{invoice_no} of ₹{amount} is 7 days overdue. Your service may be suspended.\n\n👉 Pay now: {payment_link}' },
  { eventKey: 'paymentOverdue7', channel: 'Email',     subject: 'URGENT: Invoice #{invoice_no} Overdue — 7 Days',
    body: 'Dear {customer_name},\n\nUrgent reminder: invoice #{invoice_no} for ₹{amount} is 7 days overdue.\n\nYour service may be suspended if payment is not received immediately.\n\nPay now: {payment_link}\n\nRegards,\n{company_name}' },

  // ── autoSuspensionWarning ─────────────────────────────────────────────────
  { eventKey: 'autoSuspensionWarning', channel: 'SMS', dltTemplateId: 'DLT-SUSP-001',
    body: '{company_name}: FINAL WARNING — {customer_id} service will be auto-suspended for unpaid ₹{amount}. Pay: {payment_link}' },
  { eventKey: 'autoSuspensionWarning', channel: 'WhatsApp',
    body: '*{company_name}* 🔴 Final Warning\n\nHi {customer_name},\n\nYour service will be suspended for unpaid balance of ₹{amount}.\n\n👉 Pay immediately: {payment_link}' },
  { eventKey: 'autoSuspensionWarning', channel: 'Email', subject: 'Final Warning: Service Suspension for {customer_id}',
    body: 'Dear {customer_name},\n\nFinal warning: account {customer_id} has an unpaid balance of ₹{amount}.\n\nYour service will be suspended automatically if payment is not received.\n\nPay now: {payment_link}\n\nRegards,\n{company_name}' },

  // ── newConnectionActivated ────────────────────────────────────────────────
  { eventKey: 'newConnectionActivated', channel: 'SMS', dltTemplateId: 'DLT-ACT-001',
    body: '{company_name}: Welcome {customer_name}! Your {plan} connection ({customer_id}) is now active. Support: 022-4567-8900.' },
  { eventKey: 'newConnectionActivated', channel: 'WhatsApp',
    body: '*{company_name}* 🎉\n\nWelcome, {customer_name}!\n\n🌐 Plan: {plan}\n🏠 Customer ID: {customer_id}\n\nYour internet connection is now active. Enjoy blazing-fast speeds!\n\nSupport: 022-4567-8900' },
  { eventKey: 'newConnectionActivated', channel: 'Email', subject: 'Welcome to {company_name} — Connection Active!',
    body: 'Dear {customer_name},\n\nWelcome to {company_name}!\n\nYour {plan} connection has been activated.\n\n  Customer ID : {customer_id}\n  Plan        : {plan}\n\nFor support, call 022-4567-8900.\n\nRegards,\n{company_name}' },

  // ── serviceSuspended ──────────────────────────────────────────────────────
  { eventKey: 'serviceSuspended', channel: 'SMS',      dltTemplateId: 'DLT-SUSP-002',
    body: '{company_name}: Your service ({customer_id}) is suspended for non-payment. Pay ₹{amount}: {payment_link}' },
  { eventKey: 'serviceSuspended', channel: 'WhatsApp',
    body: '*{company_name}* 🔴\n\nHi {customer_name},\n\nYour internet service has been suspended for non-payment.\n\n💰 Amount due: ₹{amount}\n\n👉 Pay to restore: {payment_link}' },
  { eventKey: 'serviceSuspended', channel: 'Email',    subject: 'Service Suspended — {customer_id}',
    body: 'Dear {customer_name},\n\nYour internet service ({customer_id}) has been suspended due to non-payment of ₹{amount}.\n\nPlease pay to restore your service: {payment_link}\n\nRegards,\n{company_name}' },

  // ── serviceRestored ───────────────────────────────────────────────────────
  { eventKey: 'serviceRestored', channel: 'SMS',       dltTemplateId: 'DLT-REST-001',
    body: '{company_name}: Great news! Your service ({customer_id}) is restored. Thank you for your payment.' },
  { eventKey: 'serviceRestored', channel: 'WhatsApp',
    body: '*{company_name}* ✅\n\nGreat news, {customer_name}!\n\nYour internet service has been restored. Thank you for your payment.\n\n📶 Enjoy your {plan} connection!' },
  { eventKey: 'serviceRestored', channel: 'Email',     subject: 'Service Restored — {customer_id}',
    body: 'Dear {customer_name},\n\nYour internet service ({customer_id}) has been restored successfully.\n\nThank you for your payment. You can now browse on your {plan} plan.\n\nRegards,\n{company_name}' },

  // ── planChanged ───────────────────────────────────────────────────────────
  { eventKey: 'planChanged', channel: 'SMS',           dltTemplateId: 'DLT-PLAN-001',
    body: '{company_name}: Your plan has been updated to {plan}. Valid till {expiry_date}. Queries? 022-4567-8900.' },
  { eventKey: 'planChanged', channel: 'WhatsApp',
    body: '*{company_name}* 📶\n\nHi {customer_name}!\n\nYour plan has been updated:\n🌐 New plan: {plan}\n📅 Valid till: {expiry_date}\n\nFor queries, call 022-4567-8900.' },
  { eventKey: 'planChanged', channel: 'Email',         subject: 'Plan Changed — Now on {plan}',
    body: 'Dear {customer_name},\n\nYour internet plan has been changed to {plan}.\n\n  New Plan   : {plan}\n  Valid Till : {expiry_date}\n\nFor queries, call 022-4567-8900.\n\nRegards,\n{company_name}' },

  // ── expiryReminder ────────────────────────────────────────────────────────
  { eventKey: 'expiryReminder', channel: 'SMS',        dltTemplateId: 'DLT-EXP-001',
    body: '{company_name}: Your {plan} plan expires on {expiry_date}. Renew now: {payment_link}' },
  { eventKey: 'expiryReminder', channel: 'WhatsApp',
    body: '*{company_name}* 📅\n\nHi {customer_name}!\n\nYour {plan} plan expires on {expiry_date}.\n\nRenew now to stay connected: {payment_link}' },
  { eventKey: 'expiryReminder', channel: 'Email',      subject: 'Plan Expiry Reminder — {plan} expires {expiry_date}',
    body: 'Dear {customer_name},\n\nYour {plan} plan is expiring on {expiry_date}.\n\nPlease renew to avoid interruption: {payment_link}\n\nRegards,\n{company_name}' },

  // ── ticketCreated ─────────────────────────────────────────────────────────
  { eventKey: 'ticketCreated', channel: 'SMS',         dltTemplateId: 'DLT-TKT-001',
    body: '{company_name}: Ticket #{ticket_no} raised for your complaint. We will resolve at the earliest. 022-4567-8900.' },
  { eventKey: 'ticketCreated', channel: 'WhatsApp',
    body: '*{company_name}* 🎫\n\nHi {customer_name}!\n\nTicket #{ticket_no} has been raised. Our team will resolve it at the earliest.\n\nFor queries: 022-4567-8900.' },
  { eventKey: 'ticketCreated', channel: 'Email',       subject: 'Support Ticket #{ticket_no} Created',
    body: 'Dear {customer_name},\n\nSupport ticket #{ticket_no} has been created for your request.\n\nOur team will work on this and keep you updated.\n\nFor urgent matters, call 022-4567-8900.\n\nRegards,\n{company_name}' },

  // ── ticketAssigned ────────────────────────────────────────────────────────
  { eventKey: 'ticketAssigned', channel: 'SMS',        dltTemplateId: 'DLT-TKT-002',
    body: '{company_name}: Ticket #{ticket_no} assigned to our engineer. Expected resolution per SLA. 022-4567-8900.' },
  { eventKey: 'ticketAssigned', channel: 'WhatsApp',
    body: '*{company_name}* 👨‍🔧\n\nHi {customer_name}!\n\nTicket #{ticket_no} has been assigned to an engineer. Expected resolution per SLA.' },
  { eventKey: 'ticketAssigned', channel: 'Email',      subject: 'Ticket #{ticket_no} Assigned to Engineer',
    body: 'Dear {customer_name},\n\nTicket #{ticket_no} has been assigned to one of our engineers.\n\nExpected resolution time is as per SLA guidelines.\n\nFor urgent matters, call 022-4567-8900.\n\nRegards,\n{company_name}' },

  // ── ticketResolved ────────────────────────────────────────────────────────
  { eventKey: 'ticketResolved', channel: 'SMS',        dltTemplateId: 'DLT-TKT-003',
    body: '{company_name}: Ticket #{ticket_no} resolved. If the issue persists, call 022-4567-8900 or reopen your ticket.' },
  { eventKey: 'ticketResolved', channel: 'WhatsApp',
    body: '*{company_name}* ✅\n\nHi {customer_name}!\n\nTicket #{ticket_no} has been resolved. If the issue persists, call 022-4567-8900.' },
  { eventKey: 'ticketResolved', channel: 'Email',      subject: 'Ticket #{ticket_no} Resolved',
    body: 'Dear {customer_name},\n\nTicket #{ticket_no} has been resolved.\n\nIf you are still facing issues, please reopen or call 022-4567-8900.\n\nRegards,\n{company_name}' },

  // ── slaBreach ─────────────────────────────────────────────────────────────
  { eventKey: 'slaBreach', channel: 'SMS',             dltTemplateId: 'DLT-SLA-001',
    body: '{company_name}: ALERT — Ticket #{ticket_no} has breached SLA. Immediate action required. NOC: 022-4567-8900.' },
  { eventKey: 'slaBreach', channel: 'WhatsApp',
    body: '*{company_name}* 🚨 SLA Breach Alert\n\nTicket #{ticket_no} has breached its SLA threshold.\n\nImmediate escalation required. Contact NOC: 022-4567-8900.' },
  { eventKey: 'slaBreach', channel: 'Email',           subject: 'SLA Breach Alert — Ticket #{ticket_no}',
    body: 'SLA Breach Alert,\n\nTicket #{ticket_no} has breached its SLA threshold.\n\nImmediate action is required. Please escalate to the concerned team.\n\nCustomer: {customer_name} ({customer_id})\n\nRegards,\n{company_name} NOC' },

  // ── engineerTaskAssigned ──────────────────────────────────────────────────
  { eventKey: 'engineerTaskAssigned', channel: 'SMS',  dltTemplateId: 'DLT-ENG-001',
    body: '{company_name}: Engineer work order for {customer_id} assigned. Expected visit: {due_date}. 022-4567-8900.' },
  { eventKey: 'engineerTaskAssigned', channel: 'WhatsApp',
    body: '*{company_name}* 👨‍🔧\n\nHi {customer_name}!\n\nAn engineer has been assigned for your connection.\n\n📅 Expected visit: {due_date}\n\nFor queries: 022-4567-8900.' },
  { eventKey: 'engineerTaskAssigned', channel: 'Email', subject: 'Engineer Assigned — Visit on {due_date}',
    body: 'Dear {customer_name},\n\nAn engineer has been assigned to your connection request ({customer_id}).\n\nExpected visit: {due_date}\n\nFor queries, call 022-4567-8900.\n\nRegards,\n{company_name}' },

  // ── cafIncompleteReminder ─────────────────────────────────────────────────
  { eventKey: 'cafIncompleteReminder', channel: 'SMS', dltTemplateId: 'DLT-CAF-001',
    body: '{company_name}: Action required — CAF for {customer_id} is incomplete. Submit documents to avoid service disruption.' },
  { eventKey: 'cafIncompleteReminder', channel: 'WhatsApp',
    body: '*{company_name}* ⚠️\n\nHi {customer_name}!\n\nYour CAF for account {customer_id} is incomplete. Please submit all required documents to avoid service disruption.' },
  { eventKey: 'cafIncompleteReminder', channel: 'Email', subject: 'CAF Incomplete — Action Required for {customer_id}',
    body: 'Dear {customer_name},\n\nYour Customer Application Form (CAF) for account {customer_id} is incomplete.\n\nPlease submit all required documents at the earliest to avoid service disruption.\n\nRegards,\n{company_name}' },

  // ── Custom broadcast templates (eventKey: 'custom') ───────────────────────
  { eventKey: 'custom', name: 'Festive Offer',      channel: 'SMS',      messageType: 'Promotional',
    body: '{company_name}: 🎉 Festive Special! Upgrade to our premium plans at special rates this season. Limited time offer. Call 022-4567-8900.' },
  { eventKey: 'custom', name: 'Festive Offer',      channel: 'WhatsApp', messageType: 'Promotional',
    body: '*{company_name}* 🎉 Festive Special!\n\nHi {customer_name}!\n\nUpgrade your plan at unbeatable festive rates. Limited time offer.\n\n📞 022-4567-8900' },
  { eventKey: 'custom', name: 'Planned Maintenance', channel: 'SMS',     messageType: 'Transactional',
    body: '{company_name}: Scheduled maintenance on {due_date}. Brief service interruption possible. Apologies for inconvenience. 022-4567-8900.' },
  { eventKey: 'custom', name: 'Planned Maintenance', channel: 'WhatsApp', messageType: 'Transactional',
    body: '*{company_name}* 🔧 Planned Maintenance\n\nScheduled maintenance on {due_date}. Brief interruption possible. Apologies for inconvenience.' },
  { eventKey: 'custom', name: 'Outage Update',      channel: 'SMS',      messageType: 'Transactional',
    body: '{company_name}: Service outage reported in your area. Our team is working on it. Expected restoration: {due_date}.' },
  { eventKey: 'custom', name: 'Outage Update',      channel: 'WhatsApp', messageType: 'Transactional',
    body: '*{company_name}* ⚠️ Outage Update\n\nA service outage has been reported in your area. Our team is actively working to resolve it.\n\n⏰ Expected restoration: {due_date}\n\nApologies for the inconvenience.' },
  { eventKey: 'custom', name: 'Festive Offer',      channel: 'Email',    messageType: 'Promotional',
    subject: '🎉 Festive Special Offer — Upgrade Your Plan Today',
    body: 'Dear {customer_name},\n\nWe have an exclusive festive offer for you! Upgrade to our premium plans at special rates this season.\n\nThis is a limited time offer. Call 022-4567-8900 to know more.\n\nRegards,\n{company_name}' },
  { eventKey: 'custom', name: 'Planned Maintenance', channel: 'Email',   messageType: 'Transactional',
    subject: 'Scheduled Maintenance Notice — {company_name}',
    body: 'Dear {customer_name},\n\nWe would like to inform you of a scheduled maintenance on {due_date}. A brief service interruption may occur.\n\nWe apologize for any inconvenience.\n\nRegards,\n{company_name}' },
  { eventKey: 'custom', name: 'Outage Update',      channel: 'Email',    messageType: 'Transactional',
    subject: 'Service Outage Update — {company_name}',
    body: 'Dear {customer_name},\n\nA service outage has been reported in your area. Our team is actively working to resolve it.\n\nExpected restoration: {due_date}\n\nWe sincerely apologize for the inconvenience.\n\nRegards,\n{company_name}' },
]

let _nextId = 1
let _templates = _RAW.map(s => {
  const isProvider = s.channel === 'SMS' || s.channel === 'WhatsApp'
  let providerTemplateId = null
  if (s.channel === 'SMS') {
    providerTemplateId = s.dltTemplateId ?? null
  } else if (s.channel === 'WhatsApp') {
    const slug = (s.name ?? s.eventKey ?? 'custom')
      .toLowerCase().replace(/\s+/g, '_').replace(/[^a-z0-9_]/g, '')
    providerTemplateId = `wa_${slug}_v1`
  }
  return {
    id: `tmpl-${String(_nextId++).padStart(3, '0')}`,
    name: s.name ?? EVENT_META[s.eventKey]?.name ?? 'Custom',
    eventKey: s.eventKey,
    channel: s.channel,
    messageType: s.messageType ?? 'Transactional',
    subject: s.subject ?? null,
    body: s.body,
    dltTemplateId: s.dltTemplateId ?? null,
    active: true,
    source: isProvider ? 'provider' : 'platform',
    providerTemplateId,
    approvalStatus: isProvider ? 'Approved' : null,
    lastSyncedAt: isProvider ? '2026-12-01T09:00:00.000Z' : null,
    variableMap: null,
  }
})

const _listeners = []
function notify() { _listeners.forEach(fn => fn([..._templates])) }

export function getTemplates() { return [..._templates] }

export function getTemplatesForChannel(channel) {
  return _templates.filter(t => {
    if (t.channel !== channel || !t.active) return false
    if ((channel === 'SMS' || channel === 'WhatsApp') && t.approvalStatus !== 'Approved') return false
    return true
  })
}

export function getTemplateForEvent(eventKey, channel) {
  return _templates.find(t => {
    if (t.eventKey !== eventKey || t.channel !== channel || !t.active) return false
    if ((channel === 'SMS' || channel === 'WhatsApp') && t.approvalStatus !== 'Approved') return false
    return true
  }) ?? null
}

export function syncFromProvider() {
  const now = new Date().toISOString()
  _templates = _templates.map(t =>
    t.source === 'provider' ? { ...t, lastSyncedAt: now } : t
  )
  _templates = [..._templates,
    {
      id: `tmpl-${String(_nextId++).padStart(3, '0')}`,
      name: 'Bill Due Reminder',
      eventKey: null,
      channel: 'WhatsApp',
      messageType: 'Transactional',
      subject: null,
      body: 'Dear {{1}},\n\nYour bill of ₹{{2}} is due on {{3}}.\n\nPay now: {{4}}\n\n- Cityline Networks',
      dltTemplateId: null,
      active: true,
      source: 'provider',
      providerTemplateId: 'wa_bill_due_reminder_v2',
      approvalStatus: 'Approved',
      lastSyncedAt: now,
      variableMap: null,
    },
    {
      id: `tmpl-${String(_nextId++).padStart(3, '0')}`,
      name: 'Service Alert',
      eventKey: null,
      channel: 'SMS',
      messageType: 'Transactional',
      subject: null,
      body: 'Cityline Networks: Account {#var1#} has a service update. Amount: Rs {#var2#}. Due: {#var3#}. Help: 022-4567-8900.',
      dltTemplateId: 'DLT-SVC-002',
      active: true,
      source: 'provider',
      providerTemplateId: 'DLT-SVC-002',
      approvalStatus: 'Approved',
      lastSyncedAt: now,
      variableMap: null,
    },
  ]
  notify()
}

export function saveVariableMap(id, eventKey, variableMap) {
  _templates = _templates.map(t => {
    if (t.id !== id) return t
    let body = t.body
    if (variableMap) {
      Object.entries(variableMap).forEach(([placeholder, ourVar]) => {
        if (ourVar) {
          body = body.split(placeholder).join(`{${ourVar}}`)
        }
      })
    }
    return { ...t, eventKey: eventKey || null, variableMap, body }
  })
  notify()
}

export function subscribeTemplates(fn) {
  _listeners.push(fn)
  return () => { const i = _listeners.indexOf(fn); if (i >= 0) _listeners.splice(i, 1) }
}

export function saveTemplate(data) {
  if (data.id) {
    _templates = _templates.map(t => t.id === data.id ? { ...t, ...data } : t)
  } else {
    const newTmpl = {
      ...data,
      id: `tmpl-${String(_nextId++).padStart(3, '0')}`,
    }
    _templates = [..._templates, newTmpl]
  }
  notify()
}

export function deleteTemplate(id) {
  _templates = _templates.filter(t => t.id !== id)
  notify()
}

export function toggleTemplate(id) {
  _templates = _templates.map(t => t.id === id ? { ...t, active: !t.active } : t)
  notify()
}
