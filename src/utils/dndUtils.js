export function canSend(customer, messageType) {
  if (!customer?.dnd?.enabled) return { allowed: true, reason: null }
  if (messageType !== 'Promotional') {
    return { allowed: true, reason: 'Transactional messages are always delivered even on DND.' }
  }
  return {
    allowed: false,
    reason: `${customer.name ?? 'Customer'} is on DND — promotional messages are blocked.`,
  }
}
