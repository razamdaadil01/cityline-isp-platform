let _settings = {
  gracePeriodDays: 2,
}

const _listeners = []

function notify() { _listeners.forEach(fn => fn(getBillingSettings())) }

export function getBillingSettings() {
  return { ..._settings }
}

export function saveBillingSettings(patch) {
  _settings = { ..._settings, ...patch }
  notify()
}

export function subscribeBillingSettings(fn) {
  _listeners.push(fn)
  return () => {
    const i = _listeners.indexOf(fn)
    if (i !== -1) _listeners.splice(i, 1)
  }
}
