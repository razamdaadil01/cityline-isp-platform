let _broadcasts = []
let _nextSeq = 1
const _listeners = []

function notify() { _listeners.forEach(fn => fn([..._broadcasts])) }

export function getBroadcasts() { return [..._broadcasts] }

export function subscribeBroadcasts(fn) {
  _listeners.push(fn)
  return () => { const i = _listeners.indexOf(fn); if (i >= 0) _listeners.splice(i, 1) }
}

export function addBroadcast({ channel, templateId, templateName, message, recipients, skippedDnd, skippedNoEmail, sentBy }) {
  const record = {
    id: `BC-${String(_nextSeq++).padStart(4, '0')}`,
    date: new Date().toISOString().replace('T', ' ').slice(0, 19),
    channel,
    templateId: templateId ?? null,
    templateName: templateName ?? 'Custom',
    message,
    sentCount: recipients.filter(r => !r.skipped).length,
    skippedDnd: skippedDnd ?? 0,
    skippedNoEmail: skippedNoEmail ?? 0,
    sentBy: sentBy ?? 'admin@cityline.in',
    recipients,
  }
  _broadcasts = [record, ..._broadcasts]
  notify()
  return record
}
