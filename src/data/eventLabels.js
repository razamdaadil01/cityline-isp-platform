export const EVENT_LABELS = {
  invoiceGenerated:      'Invoice Generated',
  paymentReceived:       'Payment Received',
  paymentOverdue3:       'Payment Overdue (3 days)',
  paymentOverdue7:       'Payment Overdue (7 days)',
  autoSuspensionWarning: 'Auto-suspension Warning',
  newConnectionActivated:'New Connection Activated',
  serviceSuspended:      'Service Suspended',
  serviceRestored:       'Service Restored',
  planChanged:           'Plan Upgraded / Downgraded',
  expiryReminder:        'Expiry Reminder',
  ticketCreated:         'Ticket Created',
  ticketAssigned:        'Ticket Assigned',
  ticketResolved:        'Ticket Resolved',
  slaBreach:             'SLA Breach Alert',
  engineerTaskAssigned:  'Engineer Task Assigned',
  cafIncompleteReminder: 'CAF Incomplete Reminder',
  ekycExpiring:          'eKYC Expiring',
}

export function eventLabel(key) {
  return EVENT_LABELS[key] ?? key
}
