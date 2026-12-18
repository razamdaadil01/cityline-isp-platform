import { useState, useEffect, useMemo } from 'react'
import { useSearchParams, Link } from 'react-router-dom'
import { Download } from 'lucide-react'
import Button from '../../components/ui/Button'
import { subscribeFtth, getFat, getFtthSettings, describePonPort, getFatBudget } from '../../data/ftthStore'
import { useMicroPermission } from '../../data/rolesStore'
import { exportWorkbook } from '../../utils/excelExport'
import { FatDrawer, FatModal } from './FtthFatsTab'
import { buildGridModel, unitRows, fmtDbm, cellText } from './towerGridModel'
import { fmtDbmNum } from './ftthShared'

const CHIP = {
  green: 'bg-emerald-50 border-emerald-300 text-emerald-800',
  amber: 'bg-amber-50 border-amber-400 text-amber-800',
  red: 'bg-red-50 border-red-400 text-red-700',
}
const BAR = { green: 'bg-emerald-500', amber: 'bg-amber-500', red: 'bg-red-500' }
const HATCH = { backgroundImage: 'repeating-linear-gradient(45deg, #e5e7eb 0, #e5e7eb 1px, transparent 1px, transparent 7px)' }
const UNIT_DOT = { Passed: 'bg-gray-300', Lead: 'bg-amber-400', Connected: 'bg-emerald-500', Disconnected: 'bg-red-500' }

function fatTooltip(i, net = true) {
  const f = i.fat
  if (!net) return `${f.shortLabel ?? f.code}\n${i.usage.used} of ${i.usage.capacity} ports used\nFree: ${i.usage.capacity - i.usage.used}`
  const b = getFatBudget(f.id)
  return [
    f.code,
    `${describePonPort(f.linkedPonPortId) || 'No PON'}${f.linkedS1Label ? ` · ${f.linkedS1Label}` : ''}`,
    `${f.splitterRatio} · ${i.usage.used} of ${i.usage.capacity} ports used`,
    `Status: ${f.status}`,
    i.reading ? `Power: ${fmtDbm(i.reading.dbm)} @ ${i.reading.wavelengthNm} nm` : 'Power: no reading',
    b ? `Expected at FAT: ${fmtDbm(b.expectedRxDbm)} · measured ${i.reading ? fmtDbm(i.reading.dbm) : 'none'} · budget ${b.result} (${b.marginDb.toFixed(1)} dB)` : '',
    i.dropsOver ? `Drops >${getFtthSettings().maxDropLengthM} m: ${i.dropsOver}` : '',
  ].filter(Boolean).join('\n')
}

function Toggle({ label, checked, onChange }) {
  return (
    <label className="inline-flex items-center gap-1.5 text-sm text-gray-700 cursor-pointer">
      <input type="checkbox" checked={checked} onChange={e => onChange(e.target.checked)} /> {label}
    </label>
  )
}

export default function FtthTowerGridTab({ project }) {
  const canManage = useMicroPermission('FTTH', 'manageFat')
  // Without viewNetworkDetail (e.g. sales) the grid shows counts only: no PON, power or FAT drawer.
  const net = useMicroPermission('FTTH', 'viewNetworkDetail')
  const [params, setParams] = useSearchParams()
  const [, tick] = useState(0)
  useEffect(() => subscribeFtth(() => tick(n => n + 1)), [])

  const [showPowerOpt, setShowPower] = useState(true)
  const showPower = net && showPowerOpt
  const [showConn, setShowConn] = useState(true)
  const [highlight, setHighlight] = useState(false)
  const [hidden, setHidden] = useState([]) // tower ids switched off
  const [pop, setPop] = useState(null) // { towerCode, code, cell, x, y }
  const [fatModal, setFatModal] = useState({ open: false, fat: null })

  const model = buildGridModel(project.id)
  const towers = model.towers.filter(t => !hidden.includes(t.tower.id))
  const openId = params.get('fat')
  const openFat = id => { if (net) setParams(id ? { fat: id } : {}, { replace: true }) }
  const warnPct = getFtthSettings().fatWarnPct
  const dim = ok => (highlight && !ok ? 'opacity-25' : '')

  const toggleTower = id => setHidden(h => h.includes(id) ? h.filter(x => x !== id) : [...h, id])

  function exportExcel() {
    const rows = model.floorCodes.map(code => {
      const row = { Floor: code }
      towers.forEach(t => {
        const cell = t.cells.get(code)
        row[t.tower.code] = cell ? cellText(cell) : ''
        if (t.shafts.length > 1) {
          t.shafts.forEach(s => {
            row[`${t.tower.code} ${s.code}`] = cell
              ? cell.mounted.filter(i => i.fat.shaftId === s.id)
                  .map(i => `FAT ${i.fat.shortLabel} ${i.usage.used}/${i.usage.capacity}${i.reading ? ` · ${fmtDbmNum(i.reading.dbm)}` : ' · no reading'}`).join(' · ')
              : ''
          })
        }
      })
      return row
    })
    exportWorkbook(`${project.code}-tower-grid.xlsx`, [{ name: 'Tower Grid', rows }])
  }

  function FatChip({ i }) {
    return (
      <button type="button" title={fatTooltip(i, net)} onClick={e => { e.stopPropagation(); openFat(i.fat.id) }}
        className={`w-full text-left rounded border px-1.5 py-1 ${CHIP[i.color]} ${dim(i.issue)} ${openId === i.fat.id ? 'ring-2 ring-brand-blue' : ''}`}>
        <span className="block font-mono text-[11px] font-bold leading-tight">{i.fat.shortLabel}</span>
        <span className="flex items-center justify-between gap-1 mt-0.5">
          <span className="text-[11px]">{i.usage.used}/{i.usage.capacity}</span>
          {showPower && (i.reading
            ? <span className="px-1.5 rounded bg-yellow-300 text-yellow-900 text-[10px] font-semibold">{fmtDbm(i.reading.dbm)}</span>
            : <span className="px-1.5 rounded bg-gray-200 text-gray-500 text-[10px]">no reading</span>)}
        </span>
      </button>
    )
  }

  const shaftCols = t => Math.max(1, t.shafts.length)

  return (
    <div className="p-6 space-y-4">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
        {net && <Toggle label="Show power readings" checked={showPower} onChange={setShowPower} />}
        <Toggle label="Show connected counts" checked={showConn} onChange={setShowConn} />
        <Toggle label="Highlight issues" checked={highlight} onChange={setHighlight} />
        <div className="flex items-center gap-1.5 flex-wrap">
          <span className="text-xs text-gray-500">Towers:</span>
          {model.towers.map(t => {
            const on = !hidden.includes(t.tower.id)
            return (
              <button key={t.tower.id} type="button" onClick={() => toggleTower(t.tower.id)}
                className={`px-2 py-0.5 rounded border text-xs font-mono ${on ? 'bg-brand-blue text-white border-brand-blue' : 'bg-white text-gray-500 border-surface-border'}`}>{t.tower.code}</button>
            )
          })}
        </div>
        <div className="flex-1" />
        <Button size="sm" variant="secondary" icon={<Download size={13} />} onClick={exportExcel}>Export to Excel</Button>
      </div>

      <div className="flex flex-wrap items-center gap-4 text-xs text-gray-500">
        <span className="inline-flex items-center gap-1.5"><span className="w-3 h-3 rounded border border-emerald-300 bg-emerald-50" />&lt; {warnPct}%</span>
        <span className="inline-flex items-center gap-1.5"><span className="w-3 h-3 rounded border border-amber-400 bg-amber-50" />≥ {warnPct}%</span>
        <span className="inline-flex items-center gap-1.5"><span className="w-3 h-3 rounded border border-red-400 bg-red-50" />Full</span>
        <span className="inline-flex items-center gap-1.5"><span className="px-1 rounded bg-yellow-300 text-yellow-900 text-[10px] font-semibold">−17.2 dBm</span>Latest power</span>
        <span className="inline-flex items-center gap-1.5"><span className="w-3 h-3 border border-dashed border-red-500 bg-red-50/50" />Floor with units, no FAT</span>
        <span className="inline-flex items-center gap-1.5"><span className="w-1.5 h-3 bg-emerald-500" />Floors served by a FAT</span>
        <span className="inline-flex items-center gap-1.5"><span className="w-3 h-3 border border-surface-border" style={HATCH} />No such floor</span>
      </div>

      {model.towers.length === 0 ? (
        <p className="text-sm text-gray-400 py-16 text-center">No towers yet. Add them on the Towers &amp; Units tab.</p>
      ) : (
        <div className="overflow-auto rounded-xl border border-surface-border bg-white max-h-[70vh]">
          <table className="border-collapse text-xs">
            <thead>
              <tr>
                <th rowSpan={2} className="sticky left-0 top-0 z-30 bg-gray-50 border-b border-r border-surface-border px-3 py-2 text-left text-gray-500 w-16">Floor</th>
                {towers.map(t => (
                  <th key={t.tower.id} colSpan={1 + shaftCols(t)} className="sticky top-0 z-20 bg-gray-50 border-b border-l border-surface-border px-3 py-2 text-left align-top">
                    <p className="text-sm font-bold text-gray-800"><span className="font-mono">{t.tower.code}</span> <span className="font-medium text-gray-600">{t.tower.name}</span></p>
                    <p className="text-[11px] font-normal text-gray-500">{t.units.length} units · {t.fats.length} FATs · {t.used}/{t.total} ports</p>
                    <div className="mt-1 h-1.5 w-40 rounded-full bg-gray-200 overflow-hidden"><div className={`h-full ${t.pct >= 100 ? 'bg-red-500' : t.pct >= warnPct ? 'bg-amber-500' : 'bg-emerald-500'}`} style={{ width: `${Math.min(100, t.pct)}%` }} /></div>
                  </th>
                ))}
              </tr>
              <tr>
                {towers.map(t => (
                  <FragmentHead key={t.tower.id} t={t} />
                ))}
              </tr>
            </thead>
            <tbody>
              {model.floorCodes.map(code => (
                <tr key={code}>
                  <td className="sticky left-0 z-10 bg-white border-b border-r border-surface-border px-3 py-2 font-mono font-bold text-gray-700">{code}</td>
                  {towers.map(t => {
                    const cell = t.cells.get(code)
                    if (!cell) {
                      return <td key={t.tower.id} colSpan={1 + shaftCols(t)} className="border-b border-l border-surface-border" style={HATCH} />
                    }
                    const unc = cell.uncovered
                    const uncCls = unc ? 'bg-red-50/60 outline outline-1 -outline-offset-1 outline-dashed outline-red-400' : ''
                    return [
                      <td key={`${t.tower.id}-u`} title={unc ? 'Not covered by any FAT' : ''}
                        onClick={e => cell.units.length && setPop({ towerCode: t.tower.code, code, cell, x: e.clientX, y: e.clientY })}
                        className={`border-b border-l border-surface-border px-2 py-1.5 align-top w-28 ${cell.units.length ? 'cursor-pointer hover:bg-blue-50/50' : ''} ${uncCls}`}>
                        <div className={highlight && !unc ? 'opacity-25' : ''}>
                          {cell.units.length === 0 ? <span className="text-gray-300">—</span> : (
                            <>
                              <p className="text-gray-700">{cell.units.length} {cell.units.every(u => u.type === 'Flat') ? 'flats' : 'units'}</p>
                              {showConn && <p className="text-[10px] text-gray-400">{cell.connected} conn</p>}
                            </>
                          )}
                        </div>
                      </td>,
                      ...(t.shafts.length === 0 ? [<td key={`${t.tower.id}-0`} className={`border-b border-surface-border w-44 ${uncCls}`} />] : t.shafts.map(s => {
                        const mounted = cell.mounted.filter(i => i.fat.shaftId === s.id)
                        const serving = cell.servedBy.filter(i => i.fat.shaftId === s.id && i.fat.mountFloorId !== cell.floor.id)
                        const bar = [...mounted, ...serving][0]
                        return (
                          <td key={`${t.tower.id}-${s.id}`} className={`relative border-b border-surface-border pl-3 pr-1.5 py-1.5 align-top w-44 ${uncCls}`}>
                            {bar && <span className={`absolute left-0 top-0 bottom-0 w-1.5 ${BAR[bar.color]} ${dim(bar.issue)}`} title={`Served by ${bar.fat.shortLabel}`} />}
                            <div className="space-y-1">
                              {mounted.map(i => <FatChip key={i.fat.id} i={i} />)}
                              {mounted.length === 0 && serving.map(i => (
                                <p key={i.fat.id} className={`text-[10px] text-gray-400 ${dim(i.issue)}`}>served by {i.fat.shortLabel}</p>
                              ))}
                            </div>
                          </td>
                        )
                      })),
                    ]
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {pop && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setPop(null)} />
          <div className="fixed z-50 w-80 max-h-72 overflow-y-auto bg-white rounded-lg shadow-2xl border border-surface-border p-3"
            style={{ left: Math.max(8, Math.min(pop.x, window.innerWidth - 336)), top: Math.max(8, Math.min(pop.y, window.innerHeight - 300)) }}>
            <p className="text-sm font-semibold text-gray-800 mb-2">{pop.towerCode} · floor {pop.code} <span className="font-normal text-gray-400">({pop.cell.units.length} units)</span></p>
            <table className="w-full text-[11px]">
              <thead><tr className="text-gray-400 text-left"><th className="pb-1">Unit</th><th>Status</th><th>FAT</th><th>Port</th><th>Customer</th></tr></thead>
              <tbody>
                {unitRows(pop.cell).sort((a, b) => a.unit.code.localeCompare(b.unit.code, undefined, { numeric: true })).map(r => (
                  <tr key={r.unit.id} className="border-t border-surface-border">
                    <td className="py-1 font-mono">{r.unit.code}</td>
                    <td><span className="inline-flex items-center gap-1"><span className={`w-2 h-2 rounded-full ${UNIT_DOT[r.unit.status]}`} />{r.unit.status}</span></td>
                    <td>{r.fat ? <button className="text-brand-blue hover:underline font-mono" onClick={() => { openFat(r.fat); setPop(null) }}>{getFat(r.fat)?.shortLabel}</button> : <span className="text-red-500">none</span>}</td>
                    <td>{r.port ? `#${r.port.portNo} ${r.port.state}` : '—'}</td>
                    <td>{(r.port?.customerId ?? r.port?.lastCustomerId) ? <Link className="text-brand-blue hover:underline" to={`/customers/${r.port.customerId ?? r.port.lastCustomerId}`}>{r.port.customerId ?? r.port.lastCustomerId}</Link> : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {net && openId && getFat(openId) && (
        <FatDrawer fatId={openId} canManage={canManage} onClose={() => openFat(null)} onEdit={fat => setFatModal({ open: true, fat })} onDeleted={() => openFat(null)} />
      )}
      <FatModal project={project} fat={fatModal.fat} isOpen={fatModal.open} onClose={() => setFatModal({ open: false, fat: null })} onSaved={f => openFat(f.id)} />
    </div>
  )
}

// Second header row: "Units | S1 | S2" per tower.
function FragmentHead({ t }) {
  return (
    <>
      <th className="bg-gray-50 border-b border-l border-surface-border px-2 py-1 text-left font-medium text-gray-400">Units</th>
      {t.shafts.length === 0
        ? <th className="bg-gray-50 border-b border-surface-border px-2 py-1 text-left font-medium text-gray-400">FATs</th>
        : t.shafts.map(s => <th key={s.id} className="bg-gray-50 border-b border-surface-border px-2 py-1 text-left font-mono font-medium text-gray-500">{s.code}</th>)}
    </>
  )
}
