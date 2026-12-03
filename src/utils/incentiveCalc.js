// computeSalesIncentive — computes a sales exec's incentive for a given month.
// A connection counts for the month its activationDate falls in.
// Earned = customer has at least one payment record.
// Pending = customer activated but no payment yet.

import { getAllCustomers } from '../data/customersData'
import { getPaymentsForCustomer } from '../data/paymentsStore'
import { getIncentiveSettings } from '../data/incentiveSettingsStore'
import { getTickets } from '../data/ticketsStore'
import { getInstallations } from '../data/installationsStore'
import { getRecoveries } from '../data/customerRecoveryStore'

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

// computeEngineerIncentive — monthly incentive for a technician.
// Ticket resolved = ₹engineerTicket (not eligible if reopened or same customer
//   raised a new ticket within 7 days of resolution).
// Installation completed = ₹engineerInstallation.
// Hardware recovery completed = ₹engineerRecovery.
export function computeEngineerIncentive(technicianName, period) {
  const settings = getIncentiveSettings()
  const allTickets = getTickets()
  const installations = getInstallations()
  const recoveries = getRecoveries()

  // Build set of ticket ids that are ineligible (follow-up within 7 days)
  const resolvedInPeriod = allTickets.filter(t =>
    t.assignedTechnician === technicianName &&
    t.resolution?.resolvedAt?.slice(0, 7) === period
  )
  const ineligibleIds = new Set(
    resolvedInPeriod.filter(t => {
      if (t.reopened === true) return true
      const resolvedMs = new Date(t.resolution.resolvedAt).getTime()
      const sevenDays = 7 * 24 * 3600 * 1000
      return allTickets.some(other =>
        other.id !== t.id &&
        other.customerId &&
        other.customerId === t.customerId &&
        new Date(other.createdAt).getTime() > resolvedMs &&
        new Date(other.createdAt).getTime() <= resolvedMs + sevenDays
      )
    }).map(t => t.id)
  )

  const ticketRows = resolvedInPeriod.map(t => {
    const eligible = !ineligibleIds.has(t.id)
    const reason = !eligible
      ? (t.reopened ? 'Reopened' : 'Follow-up ticket within 7 days')
      : null
    return {
      id: t.id,
      type: 'ticket',
      label: t.subject ?? `${t.category} — ${t.subcategory}`,
      date: t.resolution.resolvedAt.slice(0, 10),
      eligible,
      reason,
      amount: eligible ? settings.engineerTicket : 0,
    }
  })

  // Completed installations: check engineerName (comma-separated) and timeline Completed date
  const installRows = installations
    .filter(i => {
      if (i.status !== 'Completed') return false
      const names = (i.engineerName ?? '').split(',').map(s => s.trim())
      if (!names.includes(technicianName)) return false
      const completedEntry = (i.timeline ?? []).find(e => e.status === 'Completed')
      return completedEntry?.date?.slice(0, 7) === period
    })
    .map(i => {
      const completedEntry = i.timeline.find(e => e.status === 'Completed')
      return {
        id: i.id,
        type: 'install',
        label: `${i.customerName} — ${i.area}`,
        date: completedEntry.date,
        eligible: true,
        reason: null,
        amount: settings.engineerInstallation,
      }
    })

  // Completed recoveries: technician match, status 'completed', date in period
  const recoveryRows = recoveries
    .filter(r => {
      if (r.technician !== technicianName) return false
      if (r.status !== 'completed') return false
      const dateStr = r.completedDate ?? r.scheduledDate
      if (!dateStr) return false
      const parts = dateStr.split('-')
      const periodDerived = `${parts[2]}-${parts[1]}`
      return periodDerived === period
    })
    .map(r => {
      const dateStr = r.completedDate ?? r.scheduledDate
      const [d, m, y] = dateStr.split('-')
      return {
        id: r.id,
        type: 'recovery',
        label: `${r.customer} — hardware recovery`,
        date: `${y}-${m}-${d}`,
        eligible: true,
        reason: null,
        amount: settings.engineerRecovery,
      }
    })

  const rows = [...ticketRows, ...installRows, ...recoveryRows]
  const earnedAmount = rows.reduce((s, r) => s + r.amount, 0)
  const notEligibleCount = ticketRows.filter(r => !r.eligible).length
  const ticketEarnedAmount = ticketRows.filter(r => r.eligible).reduce((s, r) => s + r.amount, 0)
  const installEarnedAmount = installRows.reduce((s, r) => s + r.amount, 0)
  const recoveryEarnedAmount = recoveryRows.reduce((s, r) => s + r.amount, 0)

  return {
    earnedAmount,
    notEligibleCount,
    ticketEarnedAmount,
    installEarnedAmount,
    recoveryEarnedAmount,
    rows,
    ticketRows,
    installRows,
    recoveryRows,
  }
}

// computeMTTR — average hours from ticket creation to resolution for a technician
// in the given period. Returns null if no resolved tickets.
export function computeMTTR(technicianName, period) {
  const tickets = getTickets()
  const resolved = tickets.filter(t =>
    t.assignedTechnician === technicianName &&
    t.resolution?.resolvedAt?.slice(0, 7) === period
  )
  if (resolved.length === 0) return null
  const totalHours = resolved.reduce((s, t) => {
    const ms = new Date(t.resolution.resolvedAt).getTime() - new Date(t.createdAt).getTime()
    return s + ms / 3_600_000
  }, 0)
  return Math.round(totalHours / resolved.length)
}
