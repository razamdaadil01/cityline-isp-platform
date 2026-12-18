import { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import { Building2, RefreshCw } from 'lucide-react'
import { getFtthProject, getTower, getFloor, getUnit, getFatPort, subscribeFtth } from '../../data/ftthStore'
import { recheckLeadFeasibility } from '../../utils/ftthFlow'
import { FeasibilityCard } from './FtthUnitPicker'

function countdown(iso) {
  const ms = Date.parse(iso) - Date.now()
  if (Number.isNaN(ms)) return ''
  if (ms <= 0) return 'expired'
  const d = Math.floor(ms / 864e5)
  const h = Math.floor((ms % 864e5) / 36e5)
  return d > 0 ? `${d}d ${h}h left` : `${h}h left`
}

// Right-column FTTH card on the lead detail page.
export default function FtthLeadCard({ lead }) {
  const [, tick] = useState(0)
  useEffect(() => subscribeFtth(() => tick(n => n + 1)), [])
  const f = lead.ftth
  const project = getFtthProject(f.projectId)
  const tower = getTower(f.towerId)
  const floor = getFloor(f.floorId)
  const unit = getUnit(f.unitId)
  const port = f.reservedPortId ? getFatPort(f.reservedPortId) : null
  const live = port && port.state === 'Reserved' && port.unitId === f.unitId
  const checked = f.feasibility?.checkedAt ? new Date(f.feasibility.checkedAt).toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—'

  return (
    <div className="bg-white rounded-xl border border-surface-border shadow-card py-5 px-4 space-y-3">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="w-7 h-7 bg-emerald-50 rounded-lg flex items-center justify-center shrink-0"><Building2 size={14} className="text-emerald-600" /></div>
          <p className="text-xs font-bold text-gray-800 uppercase tracking-wider">FTTH</p>
        </div>
        <button onClick={() => recheckLeadFeasibility(lead)} className="inline-flex items-center gap-1 text-xs text-brand-blue hover:underline"><RefreshCw size={11} />Re-check</button>
      </div>
      <div className="text-xs text-gray-600 space-y-0.5">
        <p>Project: {project ? <Link className="text-brand-blue hover:underline" to={`/ftth/projects/${project.id}`}>{project.code} · {project.name}</Link> : '—'}</p>
        <p>Tower {tower?.code ?? '—'} · Floor {floor?.code ?? '—'} · Unit <span className="font-mono">{unit?.code ?? '—'}</span></p>
        <p className="text-gray-400">Checked {checked}</p>
      </div>
      <FeasibilityCard unitId={f.unitId} result={f.feasibility?.checkedAt} exceptLeadId={lead.id} compact />
      <div className="text-xs text-gray-600 border-t border-gray-100 pt-2">
        {live
          ? <>Reserved port <b>#{port.portNo}</b> · until {new Date(port.reservedUntil).toLocaleDateString('en-GB', { day: '2-digit', month: 'short' })} <span className="text-amber-700">({countdown(port.reservedUntil)})</span></>
          : f.reservedPortId ? <span className="text-gray-500">Reservation released or expired — it is re-made when the lead moves to installation.</span>
          : <span className="text-gray-500">No port reserved yet — reserved when the lead advances to installation.</span>}
      </div>
    </div>
  )
}
