import { useState, useEffect, useMemo, useRef } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import Badge from '../../ui/Badge'
import { Select } from '../../ui/FormInputs'
import { getTowers, getShafts, getFat, subscribeFtth } from '../../../data/ftthStore'
import { buildRiserData, versionOptions } from './drawingData'
import { layoutRiser } from './riserLayout'
import RiserDrawing from './RiserDrawing'
import DrawingToolbar from './DrawingToolbar'

const PANEL_H = 560

function Stat({ label, value, tone }) {
  return (
    <div className="bg-white rounded-lg border border-surface-border px-3 py-2">
      <p className={`text-lg font-bold ${tone ?? 'text-gray-900'}`}>{value}</p>
      <p className="text-[11px] text-gray-500">{label}</p>
    </div>
  )
}

// Network sub-tab "Riser view": tower + shaft picker, version toggle, issue overlay, zoom, downloads.
export default function RiserView({ project }) {
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const towers = getTowers(project.id)
  const fatParam = params.get('fat')
  const fatRec = fatParam ? getFat(fatParam) : null

  const [towerId, setTowerId] = useState(() => (fatRec?.towerId ?? params.get('tower')) || towers[0]?.id || '')
  const [shaftId, setShaftId] = useState(() => (fatRec?.shaftId ?? params.get('shaft')) || '')
  const [version, setVersion] = useState('live')
  const [showIssues, setShowIssues] = useState(true)
  const [zoom, setZoom] = useState(1)
  const [, tick] = useState(0)
  const svgRef = useRef(null)
  useEffect(() => subscribeFtth(() => tick(n => n + 1)), [])

  const shafts = getShafts(towerId)
  const activeShaft = shafts.find(s => s.id === shaftId) ?? shafts[0] ?? null
  const versions = versionOptions(project.id)
  const data = buildRiserData(project.id, towerId, activeShaft?.id, version)

  const highlight = useMemo(() => {
    if (!data || !fatParam) return {}
    const f = data.fats.find(x => x.id === fatParam)
    if (!f) return {}
    return { fatId: f.id, riserId: f.riserId, coreNo: f.tapCores[0]?.no ?? null }
  }, [data, fatParam])

  const fit = () => {
    if (!data) return
    const L = layoutRiser(data, { showIssues })
    setZoom(Math.max(0.3, Math.min(1, (PANEL_H - 8) / L.height)))
  }

  const go = (type, id) => {
    const base = `/ftth/projects/${project.id}`
    if (type === 'fat') navigate(`${base}/fats-ports?fat=${id}`)
    else if (type === 'riser') navigate(`${base}/network?sub=passive&panel=cables&cable=${id}`)
    else if (type === 'fms') navigate(`${base}/network?sub=passive&panel=frames${id ? `&frame=${id}` : ''}`)
    else if (type === 'duct') navigate(`${base}/network?sub=passive&panel=ducts`)
    else if (type === 'circuit') navigate(`${base}/network?sub=ill`)
  }

  if (!towers.length) return <p className="text-sm text-gray-400">No towers yet — add towers and shafts first.</p>

  const S = data?.summary
  return (
    <div className="space-y-4">
      <DrawingToolbar versions={versions} version={version} onVersion={setVersion} zoom={zoom} onZoom={setZoom} onFit={fit} svgRef={svgRef}
        fileBase={`ftth-riser-${project.code}-${data?.tower.code ?? 'tower'}-${data?.shaft.code ?? 'shaft'}-${version}`} what={`riser drawing ${project.code} ${data?.tower.code ?? ''}`}>
        <div className="w-44">
          <label className="block text-xs font-medium text-gray-600 mb-1">Tower</label>
          <Select value={towerId} onChange={e => { setTowerId(e.target.value); setShaftId('') }}>
            {towers.map(t => <option key={t.id} value={t.id}>{t.code} · {t.name}</option>)}
          </Select>
        </div>
        <div className="w-36">
          <label className="block text-xs font-medium text-gray-600 mb-1">Shaft</label>
          <Select value={activeShaft?.id ?? ''} onChange={e => setShaftId(e.target.value)}>
            {shafts.length === 0 && <option value="">No shafts</option>}
            {shafts.map(s => <option key={s.id} value={s.id}>{s.code}</option>)}
          </Select>
        </div>
        <label className="flex items-center gap-2 text-sm text-gray-700 pb-2"><input type="checkbox" checked={showIssues} onChange={e => setShowIssues(e.target.checked)} />Show issues</label>
      </DrawingToolbar>

      {!data ? (
        <p className="text-sm text-gray-400 py-10 text-center">This tower has no shaft yet, so there is nothing to draw. Add a shaft in Towers &amp; Units.</p>
      ) : (
        <>
          <div className="grid grid-cols-2 md:grid-cols-6 gap-3">
            <Stat label="FATs on this shaft" value={S.fats} />
            <Stat label="Riser cores used" value={S.used} />
            <Stat label="Spare (dark / reserved)" value={S.spare} />
            <Stat label="Free cores" value={S.free} tone={S.free === 0 && data.risers.some(r => r.kind === 'BB') ? 'text-amber-600' : undefined} />
            <Stat label="Faulty cores" value={S.faulty} tone={S.faulty ? 'text-red-600' : undefined} />
            <Stat label="Max duct fill" value={`${S.ductFillPct}%`} tone={S.ductFillPct > data.limits.ductBlockPct ? 'text-red-600' : S.ductFillPct > data.limits.ductWarnPct ? 'text-amber-600' : undefined} />
          </div>
          {data.snapshotNote && <p className="text-xs text-amber-700">{data.snapshotNote}</p>}
          {version !== 'live' && <Badge variant="orange" size="sm">Viewing {data.versionLabel} — not the live design</Badge>}
          <div className="border border-surface-border rounded-xl bg-white overflow-auto" style={{ height: PANEL_H }}>
            <RiserDrawing ref={svgRef} data={data} showIssues={showIssues} highlight={highlight} zoom={zoom} onSelect={go} />
          </div>
          <p className="text-xs text-gray-400">Read-only. Click a FAT, riser cable, FMS or duct to open its detail; hover for numbers.</p>
        </>
      )}
    </div>
  )
}
