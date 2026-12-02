// computeSalesIncentive — computes a sales exec's incentive for a given month.
// A connection counts for the month its activationDate falls in.
// Earned = customer has at least one payment record.
// Pending = customer activated but no payment yet.

import { getAllCustomers } from '../data/customersData'
import { getPaymentsForCustomer } from '../data/paymentsStore'
import { getIncentiveSettings } from '../data/incentiveSettingsStore'

export function computeSalesIncentive(salesExecutive, period) {
  const settings = getIncentiveSettings()
  const customers = getAllCustomers()

  const rows = customers
    .filter(c => c.salesExecutive === salesExecutive && c.activationDate?.slice(0, 7) === period)
    .map(c => {
      const isCorporate = c.customerType === 'Corporate' || c.billingType === 'Postpaid'
      const amount = isCorporate ? settings.salesCorporate : settings.salesResidential
      const payments = getPaymentsForCustomer(c.id)
      const firstPayment = payments.length > 0
        ? payments.reduce((a, b) => (a.date < b.date ? a : b))
        : null
      return {
        customerId: c.id,
        customer: c.name,
        type: isCorporate ? 'Corporate' : 'Residential',
        activationDate: c.activationDate,
        firstPaymentDate: firstPayment?.paymentDate ?? null,
        amount,
        earned: firstPayment !== null,
      }
    })

  const earnedRows  = rows.filter(r => r.earned)
  const pendingRows = rows.filter(r => !r.earned)

  return {
    activated:     rows.length,
    earnedCount:   earnedRows.length,
    pendingCount:  pendingRows.length,
    earnedAmount:  earnedRows.reduce((s, r) => s + r.amount, 0),
    pendingAmount: pendingRows.reduce((s, r) => s + r.amount, 0),
    rows,
  }
}
