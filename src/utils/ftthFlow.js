// Cross-store wiring for the FTTH lead → installation → customer flow.
// ftthStore never imports leadsStore consumers' siblings and no existing store
// imports ftthStore, so everything that needs both sides lives here.
import {
  checkUnitFeasibility, getUnit, getUnitPort, getFat, getFatPort, getFatPorts, getFloor, getTower, getShafts, getFtthProject, describePonPort,
  reservePort, activatePort, swapPort, freePort, saveUnit, addPowerReading, setFatLabelVerified, getFtthSettings,
  suspendPort, resumePort, vacatePort, movePortToFat, reportPortFault,
} from '../data/ftthStore'
import { getLeads, saveLead } from '../data/leadsStore'
import { updateCustomer } from '../data/customersData'

const CLOSED_STAGES = ['Lost', 'Won']

// Another open lead already on this unit (for the "already has lead" warning).
export function findOpenLeadForUnit(unitId, exceptLeadId = null) {
  return getLeads().find(l => l.ftth?.unitId === unitId && l.id !== exceptLeadId && !CLOSED_STAGES.includes(l.stage)) ?? null
}

// Structured ftth block stored on a lead (feasibility snapshot included).
export function buildLeadFtth(unitId, service = 'BB', prev = null) {
  const unit = getUnit(unitId)
  if (!unit) return null
  const fe = checkUnitFeasibility(unitId, service)
  const keep = prev?.unitId === unitId
  return {
    projectId: unit.projectId, towerId: unit.towerId, floorId: unit.floorId, unitId,
    feasibility: { result: fe.result, reasons: fe.reasons, checkedAt: new Date().toISOString() },
    reservedPortId: keep ? prev.reservedPortId ?? null : null,
    reservedUntil: keep ? prev.reservedUntil ?? null : null,
  }
}

// Called when a lead is saved with (or without) an FTTH unit. Moves the unit to
// Lead (unless Connected) and releases whatever the lead held on a previous unit.
export function syncLeadUnit(prevFtth, nextFtth, by = 'System') {
  if (prevFtth?.unitId && prevFtth.unitId !== nextFtth?.unitId) {
    if (prevFtth.reservedPortId) {
      const p = getFatPort(prevFtth.reservedPortId)
      if (p?.state === 'Reserved' && p.unitId === prevFtth.unitId) { try { freePort(p.id, 'Lead moved to another unit', by) } catch { /* already released */ } }
    }
    const old = getUnit(prevFtth.unitId)
    if (old?.status === 'Lead' && !findOpenLeadForUnit(old.id)) saveUnit({ id: old.id, status: 'Passed' })
  }
  if (nextFtth?.unitId) {
    const u = getUnit(nextFtth.unitId)
    if (u && u.status !== 'Connected' && u.status !== 'Lead') saveUnit({ id: u.id, status: 'Lead' })
  }
}

export function recheckLeadFeasibility(lead, service = 'BB') {
  if (!lead?.ftth?.unitId) return lead
  const next = { ...lead, ftth: { ...lead.ftth, feasibility: { ...buildLeadFtth(lead.ftth.unitId, service).feasibility } } }
  saveLead(next)
  return next
}

// Lead → installation: re-run feasibility, reserve the suggested port and
// return the block to copy onto the installation. { none:true } when the lead
// has no FTTH unit; { ok:false, reasons } blocks the hand-off.
export function reserveForLead(leadIn, by = 'System') {
  const lead = getLeads().find(l => l.id === leadIn?.id) ?? leadIn // never work from a stale copy
  const f = lead?.ftth
  if (!f?.unitId) return { ok: true, none: true }
  const unit = getUnit(f.unitId)
  if (!unit) return { ok: false, reasons: ['The FTTH unit on this lead no longer exists.'] }

  // A still-valid reservation (also covers re-saving the same installation).
  let port = f.reservedPortId ? getFatPort(f.reservedPortId) : null
  if (!(port && port.state === 'Reserved' && port.unitId === f.unitId)) {
    const held = getUnitPort(f.unitId)
    port = held?.state === 'Reserved' ? held : null
  }
  if (!(port && port.state === 'Reserved' && port.unitId === f.unitId)) {
    // Own reservation may have expired → feasibility treats the port as Free again.
    const fe = checkUnitFeasibility(f.unitId, 'BB')
    if (fe.result === 'Not feasible') {
      saveLead({ ...lead, ftth: { ...f, feasibility: { result: fe.result, reasons: fe.reasons, checkedAt: new Date().toISOString() } } })
      return { ok: false, reasons: fe.reasons }
    }
    // A Vacant port holding this unit's drop is reserved as-is (drop kept).
    const portId = fe.suggestedPortId
    try {
      port = reservePort(portId, { leadId: lead.id, unitId: f.unitId }, by)
    } catch (e) {
      return { ok: false, reasons: [e.message] }
    }
  }
  const fat = getFat(port.fatId)
  const ftth = { projectId: f.projectId, unitId: f.unitId, fatId: fat.id, portId: port.id, ponLabel: describePonPort(fat.linkedPonPortId) }
  const leadFtth = { ...f, reservedPortId: port.id, reservedUntil: port.reservedUntil }
  saveLead({ ...lead, ftth: leadFtth })
  return { ok: true, ftth, leadFtth }
}

// ── Installation side ────────────────────────────────────────────────────

export function describeInstallationFtth(inst) {
  const f = inst?.ftth
  if (!f?.fatId) return null
  const fat = getFat(f.fatId)
  if (!fat) return null
  const tower = getTower(fat.towerId)
  const mount = getFloor(fat.mountFloorId)
  const unit = getUnit(f.unitId)
  const port = getFatPort(f.portId)
  return {
    fat, tower, mountFloor: mount, unit, shaftCode: getShafts(fat.towerId).find(x => x.id === fat.shaftId)?.code ?? '—', port, project: getFtthProject(fat.projectId),
    otherFree: getFatPorts(fat.id).filter(p => p.state === 'Free'),
    lastReading: fat.powerReadings.length ? fat.powerReadings[fat.powerReadings.length - 1] : null,
    ponLabel: describePonPort(fat.linkedPonPortId),
  }
}

// Throws a readable Error when the completion fields are not acceptable.
export function validateFtthCompletion(inst, v) {
  const f = inst?.ftth
  if (!f) return
  if (!v.qrScanned) throw new Error('Scan the FAT QR label (tick "FAT QR scanned") before completing.')
  if (v.dropLengthM === '' || v.dropLengthM == null || Number.isNaN(Number(v.dropLengthM))) throw new Error('Enter the drop length (m).')
  const max = getFtthSettings().maxDropLengthM
  if (Number(v.dropLengthM) > max && !String(v.reason ?? '').trim()) throw new Error(`Drop length is over ${max} m — a reason is required.`)
  if (!String(v.ontSerial ?? '').trim()) throw new Error('Enter the ONT serial number.')
  if (v.rxDbm === '' || v.rxDbm == null || Number.isNaN(Number(v.rxDbm))) throw new Error('Enter the ONT Rx power (dBm).')
  const port = getFatPort(v.portId || f.portId)
  if (!port || port.fatId !== f.fatId) throw new Error('Choose a port on the FAT.')
  if (!['Reserved', 'Free'].includes(port.state)) throw new Error(`Port ${port.portNo} is ${port.state} and can't be activated.`)
}

// After the customer exists: swap if the engineer used another port, activate
// the port, record the Rx reading, verify the label, tag the customer.
export function completeFtthInstallation(inst, customer, v, by = 'System') {
  const f = inst?.ftth
  if (!f || !customer) return null
  let portId = v.portId || f.portId
  if (portId !== f.portId) {
    const reserved = getFatPort(f.portId)
    if (reserved?.state === 'Reserved') swapPort(f.portId, portId, v.swapReason || 'Engineer used a different port', by)
  }
  activatePort(portId, {
    customerId: customer.id, unitId: f.unitId, dropLengthM: Number(v.dropLengthM), ontSerial: v.ontSerial, rxDbm: Number(v.rxDbm), reason: v.reason ?? '',
  }, by)
  addPowerReading(f.fatId, { dbm: Number(v.rxDbm), wavelengthNm: 1490, meter: 'ONT Rx', engineer: by }, by)
  if (v.qrScanned) setFatLabelVerified(f.fatId, true, by)
  const ftth = { projectId: f.projectId, unitId: f.unitId, fatId: f.fatId, portId }
  updateCustomer(customer.id, { ftth })
  return ftth
}

// Admin "Add Customer" flow: no lead/installation, activate the suggested port straight away.
export function activateForCustomer(customer, unitId, by = 'System') {
  const fe = checkUnitFeasibility(unitId, 'BB')
  if (fe.result === 'Not feasible') throw new Error(fe.reasons[0])
  const portId = fe.suggestedPortId
  // Re-using a Vacant drop: reserve it first (keeps the drop), then activate.
  if (getFatPort(portId)?.state === 'Vacant') reservePort(portId, { unitId }, by)
  const port = activatePort(portId, { customerId: customer.id, unitId, dropLengthM: fe.estDropLengthM, reason: fe.estDropLengthM > getFtthSettings().maxDropLengthM ? 'Estimated drop over limit — admin onboarding' : '' }, by)
  const ftth = { projectId: fe.unit.projectId, unitId, fatId: port.fatId, portId: port.id }
  updateCustomer(customer.id, { ftth })
  return ftth
}

// ── Customer lifecycle → port state ──────────────────────────────────────

// Called from CustomerDetail on suspend / reactivate / terminate / disconnect.
// Idempotent: acts only when the port is in the matching state. Never throws.
export function syncPortToCustomerStatus(customer, event, reason = '', by = 'System') {
  const portId = customer?.ftth?.portId
  if (!portId) return { ok: true, none: true }
  const port = getFatPort(portId)
  if (!port) return { ok: true, none: true }
  try {
    if (event === 'suspend' && port.state === 'Active') suspendPort(portId, reason, by)
    else if (event === 'reactivate' && port.state === 'Suspended') resumePort(portId, reason, by)
    else if ((event === 'terminate' || event === 'disconnected') && (port.state === 'Active' || port.state === 'Suspended')) vacatePort(portId, reason || 'Customer disconnected', by)
    return { ok: true }
  } catch (e) {
    return { ok: false, error: e.message }
  }
}

// Network-tab actions; each keeps customer.ftth pointing at the live port.
export function changeCustomerPort(customer, toPortId, reason, by = 'System') {
  const f = customer.ftth
  swapPort(f.portId, toPortId, reason, by)
  const next = { ...f, portId: toPortId }
  updateCustomer(customer.id, { ftth: next })
  return next
}

export function moveCustomerToFat(customer, toPortId, reason, by = 'System') {
  const f = customer.ftth
  const port = movePortToFat(f.portId, toPortId, reason, by)
  const next = { ...f, fatId: port.fatId, portId: port.id }
  updateCustomer(customer.id, { ftth: next })
  return next
}

export function reportCustomerFault(customer, reason, moveToPortId = null, by = 'System') {
  const f = customer.ftth
  const port = reportPortFault(f.portId, reason, moveToPortId, by)
  const next = { ...f, portId: port.id }
  updateCustomer(customer.id, { ftth: next })
  return next
}
