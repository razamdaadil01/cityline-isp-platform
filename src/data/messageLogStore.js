let _log = []
let _seq = 1
let _listeners = []

function notify() { _listeners.forEach(fn => fn(_log)) }

export function getMessageLog() { return _log }

export function logMessage(entry) {
  const id = `MSG-${String(_seq++).padStart(5, '0')}`
  const time = new Date(Date.now() + 5.5 * 60 * 60 * 1000).toISOString().replace('T', ' ').slice(0, 19)
  const record = { id, time, ...entry }
  _log = [record, ..._log]
  notify()
  return record
}

export function subscribeMessageLog(fn) {
  _listeners.push(fn)
  return () => { _listeners = _listeners.filter(l => l !== fn) }
}
