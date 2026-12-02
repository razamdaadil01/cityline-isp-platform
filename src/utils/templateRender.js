export const TEMPLATE_VARS = [
  'customer_name', 'customer_id', 'plan', 'amount', 'invoice_no',
  'due_date', 'expiry_date', 'ticket_no', 'payment_link', 'company_name',
]

export function render(body, vars = {}) {
  if (!body) return ''
  return TEMPLATE_VARS.reduce(
    (text, key) => text.replaceAll(`{${key}}`, vars[key] ?? `{${key}}`),
    body
  )
}
