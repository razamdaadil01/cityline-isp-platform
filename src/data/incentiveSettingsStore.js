// Incentive settings store — fixed per-connection amounts for sales team.
// salesResidential: amount earned per new Residential connection (first payment received).
// salesCorporate:   amount earned per new Corporate connection (first payment received).

let _settings = {
  salesResidential: 200,
  salesCorporate: 1000,
  engineerTicket: 30,
  engineerInstallation: 150,
  engineerRecovery: 50,
}

const _listeners = []

function notify() { _listeners.forEach(fn => fn({ ..._settings })) }

export function getIncentiveSettings() { return { ..._settings } }

export function updateIncentiveSettings(patch) {
  _settings = { ..._settings, ...patch }
  notify()
}

export function subscribeIncentiveSettings(fn) {
  _listeners.push(fn)
  return () => {
    const i = _listeners.indexOf(fn)
    if (i !== -1) _listeners.splice(i, 1)
  }
}
