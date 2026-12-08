let _settings = {
  kycValidityMonths: 24,
}

const _listeners = []

function notify() { _listeners.forEach(fn => fn(getKycSettings())) }

export function getKycSettings() {
  return { ..._settings }
}

export function saveKycSettings(patch) {
  _settings = { ..._settings, ...patch }
  notify()
}

export function subscribeKycSettings(fn) {
  _listeners.push(fn)
  return () => {
    const i = _listeners.indexOf(fn)
    if (i !== -1) _listeners.splice(i, 1)
  }
}
