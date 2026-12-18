import { useState, useMemo } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Search, Copy, Download, ChevronRight, Zap } from 'lucide-react'
import Button from '../../components/ui/Button'
import Badge from '../../components/ui/Badge'
import { getFats, getFat, traceFat, traceAllFats, getBudgetSummary, traceCustomer } from '../../data/ftthStore'
import { getAllCustomers } from '../../data/customersData'
import { exportWorkbook } from '../../utils/excelExport'

export const RESULT_BADGE = { Pass: 'green', Marginal: 'orange', Fail: 'red' }
const TONE = {
  ok: 'border-green-300 bg-green-50', warn: 'border-orange-300 bg-orange-50', fault: 'border-red-300 bg-red-50',
}
const fmt = v => (v == null ? '—' : `${v < 0 ? '−' : ''}${Math.abs(v).toFixed(1)}`)

function reportText(t, title) {
  const lines = [`Optical path — ${title}`, `Result: ${t.budget.result} · loss ${t.totals.totalLossDb.toFixed(1)} dB · ${t.budget.class} budget ${t.budget.budgetDb} dB · margin ${t.budget.marginDb.toFixed(1)} dB (required ${t.budget.requiredMarginDb} dB)`,
    `Expected Rx ${fmt(t.expectedRxDbm)} dBm · measured ${t.measuredRxDbm != null ? `${fmt(t.measuredRxDbm)} dBm (${t.measuredAt})` : 'no reading'}`, '']
  t.hops.forEach(h => lines.push(`${h.seq}. ${h.type} ${h.code} — ${h.detail} — ${h.lossDb.toFixed(2)} dB [${h.status}]`))
  if (t.missing.length) lines.push('', 'Missing:', ...t.missing.map(m => `- ${m}`))
  if (t.reasons.length) lines.push('', ...t.reasons.map(r => `- ${r}`))
  return lines.join('\n')
}

function exportTrace(t, title) {
  exportWorkbook(`trace-${title.replace(/[^\w-]+/g, '_')}.xlsx`, [
    { name: 'Hops', rows: t.hops.map(h => ({ Seq: h.seq, Type: h.type, Code: h.code, Detail: h.detail, 'Loss dB': h.lossDb, Connectors: h.counts.connectors, Splices: h.counts.splices, Status: h.status })) },
    { name: 'Budget', rows: [{ 'Fibre km': t.totals.fibreKm, 'Fibre dB': t.totals.fibreLossDb, 'Splitter dB': t.totals.splitterLossDb, 'Connector dB': t.totals.connectorLossDb, 'Splice dB': t.totals.spliceLossDb, 'Total dB': t.totals.totalLossDb, Class: t.budget.class, 'Budget dB': t.budget.budgetDb, 'Margin dB': t.budget.marginDb, Result: t.budget.result, 'Expected Rx': t.expectedRxDbm, 'Measured Rx': t.measuredRxDbm ?? '' }] },
    { name: 'Missing', rows: t.missing.map(m => ({ Issue: m })) },
  ])
}

function HopStrip({ hops }) {
  return (
    <div className="flex items-stretch gap-1 overflow-x-auto pb-2">
      {hops.map((h, i) => (
        <div key={h.seq} className="flex items-center gap-1 shrink-0">
          <div className={`w-40 rounded-lg border p-2.5 ${TONE[h.status] ?? TONE.ok}`}>
            <div className="text-[10px] font-semibold uppercase tracking-wide text-gray-500">{h.type}</div>
            {h.link ? <Link to={h.link} className="text-sm font-semibold text-brand-blue hover:underline break-all">{h.code}</Link> : <div className="text-sm font-semibold text-gray-800 break-all">{h.code}</div>}
            <div className="text-[11px] text-gray-500 mt-0.5 leading-snug">{h.detail}</div>
            <div className="text-xs font-mono text-gray-700 mt-1">{h.lossDb.toFixed(2)} dB</div>
          </div>
          {i < hops.length - 1 && <ChevronRight size={14} className="text-gray-300 shrink-0" />}
        </div>
      ))}
    </div>
  )
}

function TraceView({ t, title }) {
  const T = t.totals
  const rows = [['Fibre', `${T.fibreKm.toFixed(3)} km`, T.fibreLossDb], ['Splitters', '', T.splitterLossDb], ['Connectors', `${t.hops.reduce((s, h) => s + h.counts.connectors, 0)}`, T.connectorLossDb], ['Splices', `${t.hops.reduce((s, h) => s + h.counts.splices, 0)}`, T.spliceLossDb]]
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-4 rounded-xl border border-surface-border bg-white p-4">
        <Badge variant={RESULT_BADGE[t.budget.result]} size="md">{t.budget.result}</Badge>
        <div className="text-3xl font-bold text-gray-800">{t.budget.marginDb >= 0 ? '+' : '−'}{Math.abs(t.budget.marginDb).toFixed(1)} dB <span className="text-sm font-normal text-gray-500">margin (required {t.budget.requiredMarginDb} dB)</span></div>
        <div className="text-sm text-gray-600">Expected Rx <b>{fmt(t.expectedRxDbm)} dBm</b> · Measured <b>{t.measuredRxDbm != null ? `${fmt(t.measuredRxDbm)} dBm (${t.measuredAt})` : 'no reading'}</b>{t.deltaDb != null && <> · Δ {t.deltaDb > 0 ? '+' : ''}{t.deltaDb.toFixed(1)} dB</>}</div>
        <div className="ml-auto flex gap-2">
          <Button size="sm" variant="secondary" icon={<Copy size={13} />} onClick={() => navigator.clipboard?.writeText(reportText(t, title))}>Copy report</Button>
          <Button size="sm" variant="secondary" icon={<Download size={13} />} onClick={() => exportTrace(t, title)}>Export Excel</Button>
        </div>
      </div>
      {(t.missing.length > 0 || t.reasons.length > 0) && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700 space-y-1">
          {t.missing.map(m => <div key={m}>• {m}</div>)}
          {t.reasons.map(m => <div key={m}>• {m}</div>)}
        </div>
      )}
      <HopStrip hops={t.hops} />
      <div className="rounded-xl border border-surface-border bg-white overflow-hidden max-w-xl">
        <table className="w-full text-sm">
          <thead><tr className="bg-gray-50/60 border-b border-surface-border text-xs text-gray-500 uppercase"><th className="px-4 py-2 text-left">Loss item</th><th className="px-4 py-2 text-left">Qty</th><th className="px-4 py-2 text-right">dB</th></tr></thead>
          <tbody className="divide-y divide-surface-border">
            {rows.map(([l, q, v]) => <tr key={l}><td className="px-4 py-2">{l}</td><td className="px-4 py-2 text-gray-500">{q}</td><td className="px-4 py-2 text-right font-mono">{v.toFixed(2)}</td></tr>)}
            <tr className="font-semibold bg-gray-50/60"><td className="px-4 py-2">Total loss</td><td /><td className="px-4 py-2 text-right font-mono">{T.totalLossDb.toFixed(2)}</td></tr>
            <tr><td className="px-4 py-2">Budget ({t.budget.class}) · Tx {fmt(t.txDbm)} dBm</td><td /><td className="px-4 py-2 text-right font-mono">{t.budget.budgetDb.toFixed(2)}</td></tr>
          </tbody>
        </table>
      </div>
    </div>
  )
}

function BudgetAll({ project, onPick }) {
  const [filter, setFilter] = useState('All')
  const rows = traceAllFats(project.id)
  const shown = rows.filter(r => filter === 'All' || (filter === 'Problems' ? r.trace.budget.result !== 'Pass' : r.trace.budget.result === filter))
  const th = 'px-4 py-2.5 text-left text-xs font-semibold text-gray-500 uppercase tracking-wide'
  return (
    <div className="space-y-3">
      <div className="flex gap-2 items-center">
        {['All', 'Problems', 'Fail', 'Marginal', 'Pass'].map(f => <Button key={f} size="xs" variant={filter === f ? 'primary' : 'secondary'} onClick={() => setFilter(f)}>{f}</Button>)}
        <Button size="xs" variant="secondary" icon={<Download size={11} />} className="ml-auto" onClick={() => exportWorkbook('fat-budget.xlsx', [{ name: 'FAT budget', rows: rows.map(r => ({ FAT: r.fat.shortLabel, 'Total loss dB': r.trace.totals.totalLossDb, 'Margin dB': r.trace.budget.marginDb, Result: r.trace.budget.result, Reason: r.trace.missing.join('; ') })) }])}>Export</Button>
      </div>
      <div className="rounded-xl border border-surface-border bg-white overflow-hidden">
        <table className="w-full text-sm">
          <thead><tr className="bg-gray-50/60 border-b border-surface-border">{['FAT', 'Status', 'Total loss', 'Margin', 'Result', 'Reason'].map(h => <th key={h} className={th}>{h}</th>)}</tr></thead>
          <tbody className="divide-y divide-surface-border">
            {shown.map(({ fat, trace }) => (
              <tr key={fat.id} className="hover:bg-gray-50 cursor-pointer" onClick={() => onPick(fat.id)}>
                <td className="px-4 py-2 font-medium text-gray-800">{fat.shortLabel}</td>
                <td className="px-4 py-2 text-gray-600">{fat.status}</td>
                <td className="px-4 py-2 font-mono">{trace.totals.totalLossDb.toFixed(1)} dB</td>
                <td className="px-4 py-2 font-mono">{trace.budget.marginDb.toFixed(1)} dB</td>
                <td className="px-4 py-2"><Badge variant={RESULT_BADGE[trace.budget.result]} size="sm">{trace.budget.result}</Badge></td>
                <td className="px-4 py-2 text-xs text-gray-600">{trace.missing[0] ?? trace.reasons[0] ?? ''}</td>
              </tr>
            ))}
            {shown.length === 0 && <tr><td colSpan={6} className="px-4 py-8 text-center text-sm text-gray-400">Nothing matches.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  )
}

export default function FtthTraceTab({ project }) {
  const [params] = useSearchParams()
  const [mode, setMode] = useState(params.get('customer') ? 'customer' : 'fat')
  const [fatId, setFatId] = useState(params.get('fat') ?? '')
  const [portId, setPortId] = useState(params.get('port') ?? '')
  const [q, setQ] = useState('')
  const [all, setAll] = useState(false)
  const fats = getFats(project.id)
  const customers = useMemo(() => getAllCustomers().filter(c => c.ftth?.projectId === project.id && c.ftth?.portId), [project.id])
  const ql = q.trim().toLowerCase()
  const customerHits = ql ? customers.filter(c => `${c.id} ${c.name ?? ''}`.toLowerCase().includes(ql)).slice(0, 8) : []
  const fatHits = fats.filter(f => !ql || f.shortLabel.toLowerCase().includes(ql) || f.code.toLowerCase().includes(ql)).slice(0, ql ? 12 : 8)

  let trace = null, title = ''
  if (mode === 'fat' && fatId) { trace = traceFat(fatId); title = getFat(fatId)?.shortLabel ?? '' }
  if (mode === 'customer' && portId) {
    const c = customers.find(x => x.ftth.portId === portId)
    if (c) { trace = traceCustomer(c.ftth); title = `${c.id} · ${c.name ?? ''}` }
  }
  const summary = getBudgetSummary(project.id)
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        {[['fat', 'FAT'], ['customer', 'Customer']].map(([k, l]) => <Button key={k} size="sm" variant={mode === k ? 'primary' : 'secondary'} onClick={() => { setMode(k); setAll(false) }}>{l}</Button>)}
        <div className="relative">
          <Search size={13} className="absolute left-2.5 top-2.5 text-gray-400" />
          <input value={q} onChange={e => setQ(e.target.value)} placeholder={mode === 'fat' ? 'Search FAT…' : 'Search customer id / name…'} className="pl-8 pr-3 py-1.5 text-sm border border-surface-border rounded-lg w-64" />
        </div>
        <Button size="sm" variant="orange" icon={<Zap size={13} />} className="ml-auto" onClick={() => setAll(a => !a)}>Budget check all FATs</Button>
        <span className="text-xs text-gray-500">{summary.counts.Pass} pass · {summary.counts.Marginal} marginal · {summary.counts.Fail} fail</span>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {mode === 'fat' && fatHits.map(f => <button key={f.id} onClick={() => { setFatId(f.id); setAll(false) }} className={`px-2.5 py-1 rounded-md text-xs border ${fatId === f.id ? 'bg-brand-blue text-white border-brand-blue' : 'bg-white border-surface-border text-gray-700 hover:bg-gray-50'}`}>{f.shortLabel}</button>)}
        {mode === 'customer' && customerHits.map(c => <button key={c.id} onClick={() => { setPortId(c.ftth.portId); setAll(false) }} className={`px-2.5 py-1 rounded-md text-xs border ${portId === c.ftth.portId ? 'bg-brand-blue text-white border-brand-blue' : 'bg-white border-surface-border text-gray-700 hover:bg-gray-50'}`}>{c.id} · {c.name}</button>)}
        {mode === 'customer' && !ql && <span className="text-xs text-gray-400">Type a customer id or name.</span>}
      </div>
      {all ? <BudgetAll project={project} onPick={id => { setMode('fat'); setFatId(id); setAll(false) }} />
        : trace ? <TraceView t={trace} title={title} />
        : <div className="rounded-xl border border-dashed border-surface-border p-10 text-center text-sm text-gray-400">Pick a FAT or customer to trace its path from OLT to ONT.</div>}
    </div>
  )
}
