import { getGeneralSettings } from '../data/generalSettingsStore'
import { getTemplateForEvent } from '../data/notificationTemplatesStore'
import { logAudit } from '../data/auditLogStore'
import { logMessage } from '../data/messageLogStore'
import { canSend } from './dndUtils'
import { render } from './templateRender'

const CHANNELS = ['SMS', 'WhatsApp', 'Email']

function channelKey(ch) {
  if (ch === 'SMS') return 'sms'
  if (ch === 'WhatsApp') return 'whatsapp'
  return 'email'
}

export function dispatchNotification(eventKey, customer, vars = {}, source = 'Trigger') {
  if (!customer) return
  const settings = getGeneralSettings()
  const channelToggles = settings.notifications?.[eventKey] ?? {}

  const mergedVars = {
    customer_name: customer.name ?? '',
    customer_id: customer.id ?? '',
    plan: customer.plan ?? '',
    area: customer.area ?? customer.zone ?? '',
    expiry: customer.expiry ?? '',
    ...vars,
  }

  CHANNELS.forEach(channel => {
    const toggleKey = channelKey(channel)
    if (!channelToggles[toggleKey]) {
      logMessage({
        eventKey, channel,
        customerId: customer.id,
        customerName: customer.name ?? '',
        body: '',
        subject: '',
        status: 'Skipped – channel off',
        source,
      })
      return
    }

    const tmpl = getTemplateForEvent(eventKey, channel)
    if (!tmpl) {
      logMessage({
        eventKey, channel,
        customerId: customer.id,
        customerName: customer.name ?? '',
        body: '',
        subject: '',
        status: 'Skipped – no approved template',
        source,
      })
      return
    }

    if (channel === 'Email' && !customer.email) {
      logMessage({
        eventKey, channel,
        customerId: customer.id,
        customerName: customer.name ?? '',
        body: '',
        subject: tmpl.subject ?? '',
        status: 'Skipped – no email',
        source,
      })
      return
    }

    const { allowed, reason } = canSend(customer, tmpl.messageType ?? 'Transactional')
    if (!allowed) {
      logMessage({
        eventKey, channel,
        customerId: customer.id,
        customerName: customer.name ?? '',
        body: '',
        subject: tmpl.subject ?? '',
        status: 'Skipped – DND',
        source,
      })
      return
    }

    const body = render(tmpl.body ?? '', mergedVars)
    const subject = tmpl.subject ? render(tmpl.subject, mergedVars) : ''

    logAudit({
      module: channel,
      action: channel,
      details: `${channel} sent to ${customer.name} (${customer.id}) — event: ${eventKey}`,
      customerId: customer.id,
    })

    logMessage({
      eventKey, channel,
      customerId: customer.id,
      customerName: customer.name ?? '',
      body,
      subject,
      status: 'Sent',
      source,
    })
  })
}
