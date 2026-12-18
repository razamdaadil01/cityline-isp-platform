// Small presentation helpers shared by the FTTH pages.

export const STAGE_BADGE = {
  'Lead / Agreement': 'gray',
  'Survey': 'indigo',
  'Design': 'purple',
  'Approval': 'yellow',
  'Build': 'orange',
  'QC / As-built': 'cyan',
  'RFS': 'blue',
  'Live / Expansion': 'green',
  'Decommission': 'black',
}

export const SERVICES_BADGE = { BB: 'blue', ILL: 'purple', Both: 'green' }

export function formatDate(iso) {
  if (!iso) return '—'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
}

export function formatDateTime(iso) {
  if (!iso) return '—'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
}

// Power readings: one decimal, real minus sign — "−15.8 dBm".
export const fmtDbmNum = v => (Math.round(Number(v) * 10) / 10).toFixed(1).replace('-', '−')
export const fmtDbm = v => `${fmtDbmNum(v)} dBm`
