import { useState, useEffect } from 'react'
import Modal from '../../ui/Modal'
import Button from '../../ui/Button'
import { FormField, Input } from '../../ui/FormInputs'
import MiniGisPicker from './MiniGisPicker'
import { setFatGis, getFatGis, getFtthProject, getTower, getPopGeo } from '../../../data/ftthStore'
import { getCurrentUser } from '../../../data/sessionStore'

// "Set GIS point" for a FAT: click the mini map or type lat / lng. The store audits it under module FTTH.
export default function GisPointModal({ fat, isOpen, onClose, onSaved }) {
  const [pt, setPt] = useState({ lat: '', lng: '' })
  const [error, setError] = useState('')
  useEffect(() => {
    if (!isOpen || !fat) return
    const g = getFatGis(fat)
    setPt(g ? { lat: g.lat, lng: g.lng } : { lat: '', lng: '' })
    setError('')
  }, [isOpen, fat?.id]) // eslint-disable-line react-hooks/exhaustive-deps
  if (!fat) return null
  const project = getFtthProject(fat.projectId)
  const tower = getTower(fat.towerId)
  const fallback = tower?.entryGeo?.lat != null ? [Number(tower.entryGeo.lat), Number(tower.entryGeo.lng)]
    : project?.geo?.lat != null ? [Number(project.geo.lat), Number(project.geo.lng)]
      : getPopGeo(fat.projectId) ? [getPopGeo(fat.projectId).lat, getPopGeo(fat.projectId).lng] : [19.12, 72.85]

  const save = () => {
    try { setFatGis(fat.id, pt, getCurrentUser()?.name ?? 'System'); onSaved?.(); onClose() } catch (e) { setError(e.message) }
  }
  return (
    <Modal isOpen={isOpen} onClose={onClose} title={`Set GIS point — ${fat.shortLabel}`} size="lg"
      footer={<><Button variant="secondary" size="sm" onClick={onClose}>Cancel</Button><Button size="sm" onClick={save}>Save GIS point</Button></>}>
      <div className="space-y-3">
        {error && <p className="text-sm text-red-600">{error}</p>}
        <p className="text-xs text-gray-500">Click the map to drop the point, or type the coordinates.</p>
        <MiniGisPicker value={pt} center={fallback} onPick={p => setPt(p)} />
        <div className="grid grid-cols-2 gap-3">
          <FormField label="Latitude"><Input type="number" step="any" value={pt.lat} onChange={e => setPt(p => ({ ...p, lat: e.target.value === '' ? '' : Number(e.target.value) }))} /></FormField>
          <FormField label="Longitude"><Input type="number" step="any" value={pt.lng} onChange={e => setPt(p => ({ ...p, lng: e.target.value === '' ? '' : Number(e.target.value) }))} /></FormField>
        </div>
      </div>
    </Modal>
  )
}
