import { useState } from 'react'
import Button from '../../components/ui/Button'
import { getFtthSettings, saveFtthSettings } from '../../data/ftthStore'

const num = v => (v === '' || Number.isNaN(Number(v)) ? null : Number(v))

export default function FtthPowerSettingsCard({ canDesign }) {
  const P = getFtthSettings().power
  const [open, setOpen] = useState(false)
  const [d, setD] = useState(null)
  const [err, setErr] = useState('')
  const start = () => { setD(JSON.parse(JSON.stringify(P))); setErr(''); setOpen(true) }
  const set = (path, v) => setD(cur => {
    const n = JSON.parse(JSON.stringify(cur))
    let o = n
    path.slice(0, -1).forEach(k => { o = o[k] })
    o[path[path.length - 1]] = v
    return n
  })
  function save() {
    const out = JSON.parse(JSON.stringify(d))
    const walk = o => Object.keys(o).forEach(k => { if (typeof o[k] === 'object') walk(o[k]); else o[k] = num(o[k]) })
    walk(out)
    const bad = []
    const check = o => Object.keys(o).forEach(k => { if (typeof o[k] === 'object') check(o[k]); else if (o[k] == null) bad.push(k) })
    check(out)
    if (bad.length) return setErr(`Enter a number for: ${bad.join(', ')}.`)
    if (out.rxFaultDbm > out.rxWarnDbm) return setErr('The fault threshold must be worse (lower) than the warning threshold.')
    saveFtthSettings({ power: out })
    setOpen(false)
  }
  const field = (label, path, v, step = '0.1') => (
    <label key={path.join('.')} className="flex items-center justify-between gap-2 text-xs text-gray-600">
      <span>{label}</span>
      <input type="number" step={step} value={v} onChange={e => set(path, e.target.value)} className="w-20 border border-surface-border rounded px-1.5 py-1 text-right" />
    </label>
  )
  const Row = ({ l, v }) => <div className="flex justify-between px-5 py-2 text-xs"><span className="text-gray-500">{l}</span><span className="text-gray-800 font-mono">{v}</span></div>
  return (
    <div>
      <h3 className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">FTTH settings (optical)</h3>
      <div className="rounded-lg border border-surface-border divide-y divide-surface-border">
        {!open && <>
          <Row l="Splitter loss 1:8 / 1:16" v={`${P.splitterLossDb['1:8']} / ${P.splitterLossDb['1:16']} dB`} />
          <Row l="Fibre 1310 / 1490" v={`${P.fibreDbPerKm1310} / ${P.fibreDbPerKm1490} dB/km`} />
          <Row l="Connector / splice" v={`${P.connectorLossDb} / ${P.spliceLossDb} dB`} />
          <Row l="Safety margin" v={`${P.marginDb} dB`} />
          <Row l="Rx warn / fault" v={`${P.rxWarnDbm} / ${P.rxFaultDbm} dBm`} />
          <div className="px-5 py-2.5">{canDesign ? <Button size="xs" variant="secondary" onClick={start}>Edit settings</Button> : <span className="text-xs text-gray-400">Requires the design permission to edit.</span>}</div>
        </>}
        {open && d && (
          <div className="p-4 space-y-2">
            <div className="text-[11px] font-semibold text-gray-500 uppercase">Splitter insertion loss (dB)</div>
            {Object.keys(d.splitterLossDb).map(r => field(r, ['splitterLossDb', r], d.splitterLossDb[r]))}
            <div className="text-[11px] font-semibold text-gray-500 uppercase pt-1">Fibre &amp; joints (dB)</div>
            {field('Fibre 1310 nm (per km)', ['fibreDbPerKm1310'], d.fibreDbPerKm1310, '0.01')}
            {field('Fibre 1490 nm (per km)', ['fibreDbPerKm1490'], d.fibreDbPerKm1490, '0.01')}
            {field('Connector (mated pair)', ['connectorLossDb'], d.connectorLossDb)}
            {field('Splice', ['spliceLossDb'], d.spliceLossDb, '0.05')}
            {field('Safety margin', ['marginDb'], d.marginDb)}
            <div className="text-[11px] font-semibold text-gray-500 uppercase pt-1">Optics class budget (dB)</div>
            {Object.keys(d.classBudgetDb).map(c => field(c, ['classBudgetDb', c], d.classBudgetDb[c], '0.5'))}
            <div className="text-[11px] font-semibold text-gray-500 uppercase pt-1">Rx thresholds &amp; Tx (dBm)</div>
            {field('Warn worse than', ['rxWarnDbm'], d.rxWarnDbm)}
            {field('Fault worse than', ['rxFaultDbm'], d.rxFaultDbm)}
            {field('Default OLT Tx', ['defaultTxDbm'], d.defaultTxDbm)}
            {err && <div className="text-xs text-red-600">{err}</div>}
            <div className="flex gap-2 pt-1"><Button size="xs" variant="primary" onClick={save}>Save</Button><Button size="xs" variant="secondary" onClick={() => setOpen(false)}>Cancel</Button></div>
          </div>
        )}
      </div>
    </div>
  )
}
