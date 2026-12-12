// Fields, operators and event keys catalogue for the automation rule builder.

export const MODULE_LIST = ['Customer', 'Lead', 'Ticket', 'Invoice', 'Payment', 'Task']

export const MODULE_COLORS = {
  Customer: 'bg-blue-100 text-blue-700',
  Lead:     'bg-purple-100 text-purple-700',
  Ticket:   'bg-amber-100 text-amber-700',
  Invoice:  'bg-emerald-100 text-emerald-700',
  Payment:  'bg-orange-100 text-orange-700',
  Task:     'bg-gray-100 text-gray-600',
}

export const DATE_FIELDS_BY_MODULE = {
  Customer: [
    { key: 'expiry',          label: 'Expiry Date'         },
    { key: 'activationDate',  label: 'Activation Date'     },
    { key: 'kyc.validTill',   label: 'KYC Valid Till'      },
  ],
  Lead: [
    { key: 'createdAt',       label: 'Created Date'        },
    { key: 'followUpDate',    label: 'Follow-up Date'      },
  ],
  Ticket: [
    { key: 'createdAt',       label: 'Created Date'        },
    { key: 'slaDeadline',     label: 'SLA Deadline'        },
    { key: 'updatedAt',       label: 'Last Updated'        },
  ],
  Invoice: [
    { key: 'dueDate',         label: 'Due Date'            },
    { key: 'issueDate',       label: 'Issue Date'          },
  ],
  Payment: [
    { key: 'dueDate',         label: 'Due Date'            },
    { key: 'paymentDate',     label: 'Payment Date'        },
  ],
  Task: [
    { key: 'dueDate',         label: 'Due Date'            },
    { key: 'createdAt',       label: 'Created Date'        },
  ],
}

export const EVENT_KEYS_BY_MODULE = {
  Customer: [
    { key: 'newConnectionActivated', label: 'New Connection Activated' },
    { key: 'planChanged',            label: 'Plan Changed'             },
    { key: 'serviceSuspended',       label: 'Service Suspended'        },
    { key: 'serviceRestored',        label: 'Service Restored'         },
    { key: 'ekycExpiring',           label: 'eKYC Expiring'            },
    { key: 'cafIncompleteReminder',  label: 'CAF Incomplete'           },
    { key: 'expiryReminder',         label: 'Expiry Reminder'          },
  ],
  Lead: [
    { key: 'lead.created',           label: 'Lead Created'             },
    { key: 'lead.stageChanged',      label: 'Lead Stage Changed'       },
    { key: 'lead.assigned',          label: 'Lead Assigned'            },
  ],
  Ticket: [
    { key: 'ticketCreated',          label: 'Ticket Created'           },
    { key: 'ticketAssigned',         label: 'Ticket Assigned'          },
    { key: 'ticketResolved',         label: 'Ticket Resolved'          },
    { key: 'slaBreach',              label: 'SLA Breach'               },
  ],
  Invoice: [
    { key: 'invoiceGenerated',       label: 'Invoice Generated'        },
  ],
  Payment: [
    { key: 'paymentReceived',        label: 'Payment Received'         },
    { key: 'paymentOverdue3',        label: 'Payment Overdue (3 days)' },
    { key: 'paymentOverdue7',        label: 'Payment Overdue (7 days)' },
  ],
  Task: [
    { key: 'task.created',           label: 'Task Created'             },
    { key: 'task.overdue',           label: 'Task Overdue'             },
  ],
}

export const FIELDS_BY_MODULE = {
  Customer: [
    { key: 'area',           label: 'Area',            type: 'text'   },
    { key: 'branch',         label: 'Branch',          type: 'text'   },
    { key: 'plan',           label: 'Plan',            type: 'text'   },
    { key: 'customerType',   label: 'Customer Type',   type: 'list',  options: ['Residential', 'Corporate', 'SME'] },
    { key: 'billingType',    label: 'Billing Type',    type: 'list',  options: ['Postpaid', 'Prepaid', 'Advance'] },
    { key: 'status',         label: 'Status',          type: 'list',  options: ['Active', 'Inactive', 'Suspended', 'Terminated'] },
    { key: 'dnd',            label: 'DND',             type: 'list',  options: ['true', 'false'] },
    { key: 'loyaltyBadge',   label: 'Loyalty Badge',   type: 'list',  options: ['Bronze', 'Silver', 'Gold', 'Platinum'] },
    { key: 'outstandingAmt', label: 'Outstanding',     type: 'number' },
    { key: 'tenureMonths',   label: 'Tenure (months)', type: 'number' },
    { key: 'kycState',       label: 'KYC State',       type: 'list',  options: ['verified', 'expiring', 'expired', 'not_verified'] },
    { key: 'cafStatus',      label: 'CAF Status',      type: 'list',  options: ['Complete', 'Pending', 'Missing'] },
    { key: 'online',         label: 'Online',          type: 'list',  options: ['true', 'false'] },
  ],
  Lead: [
    { key: 'stage',          label: 'Stage',           type: 'list',  options: ['New', 'Contacted', 'Follow-up', 'Site Survey', 'Quotation', 'Negotiation', 'Won', 'Lost'] },
    { key: 'source',         label: 'Source',          type: 'text'   },
    { key: 'area',           label: 'Area',            type: 'text'   },
    { key: 'pipeline',       label: 'Pipeline',        type: 'text'   },
    { key: 'assignedExec',   label: 'Assigned Exec',   type: 'text'   },
  ],
  Ticket: [
    { key: 'category',       label: 'Category',        type: 'list',  options: ['Technical', 'Billing', 'Account', 'Network', 'Other'] },
    { key: 'priority',       label: 'Priority',        type: 'list',  options: ['P1', 'P2', 'P3', 'P4'] },
    { key: 'status',         label: 'Status',          type: 'list',  options: ['New', 'Assigned', 'In Progress', 'Resolved', 'Closed', 'Cancelled'] },
    { key: 'slaState',       label: 'SLA State',       type: 'list',  options: ['On Track', 'At Risk', 'Breached'] },
  ],
  Invoice: [
    { key: 'amount',         label: 'Amount',          type: 'number' },
    { key: 'status',         label: 'Status',          type: 'list',  options: ['Draft', 'Sent', 'Paid', 'Overdue', 'Cancelled'] },
    { key: 'mode',           label: 'Mode',            type: 'text'   },
  ],
  Payment: [
    { key: 'amount',         label: 'Amount',          type: 'number' },
    { key: 'status',         label: 'Status',          type: 'list',  options: ['Paid', 'Pending', 'Failed', 'Refunded'] },
    { key: 'mode',           label: 'Mode',            type: 'list',  options: ['Cash', 'UPI', 'Bank Transfer', 'Cheque', 'Online'] },
  ],
  Task: [
    { key: 'taskType',       label: 'Type',            type: 'text'   },
    { key: 'priority',       label: 'Priority',        type: 'list',  options: ['Low', 'Medium', 'High', 'Critical'] },
    { key: 'status',         label: 'Status',          type: 'list',  options: ['Pending', 'In Progress', 'Done', 'Cancelled'] },
  ],
}

export const OPERATORS_BY_TYPE = {
  text:   [ { key: 'is', label: 'is' }, { key: 'is_not', label: 'is not' }, { key: 'contains', label: 'contains' } ],
  number: [ { key: 'eq', label: '=' }, { key: 'neq', label: '≠' }, { key: 'gt', label: '>' }, { key: 'lt', label: '<' }, { key: 'between', label: 'between' } ],
  date:   [ { key: 'before', label: 'before' }, { key: 'after', label: 'after' }, { key: 'within_last', label: 'within last N days' } ],
  list:   [ { key: 'is', label: 'is' }, { key: 'is_not', label: 'is not' }, { key: 'is_any_of', label: 'is any of' }, { key: 'is_none_of', label: 'is none of' } ],
}

export const ACTION_TYPES = [
  { key: 'sendMessage',  label: 'Send Message',   icon: 'Mail'        },
  { key: 'createTicket', label: 'Create Ticket',  icon: 'Ticket'      },
  { key: 'createTask',   label: 'Create Task',    icon: 'CheckSquare' },
  { key: 'updateField',  label: 'Update Field',   icon: 'PenLine'     },
  { key: 'assignTo',     label: 'Assign To',      icon: 'UserCheck'   },
  { key: 'wait',         label: 'Wait (Delay)',    icon: 'Clock'       },
  { key: 'notifyStaff',  label: 'Notify Staff',   icon: 'BellRing'    },
]

// Helpers used by both list page and builder
export function allDateFields() {
  return Object.values(DATE_FIELDS_BY_MODULE).flat()
}

export function allEventKeys() {
  return Object.values(EVENT_KEYS_BY_MODULE).flat()
}
