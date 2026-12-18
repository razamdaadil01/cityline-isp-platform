import { useState, useEffect, useMemo, useRef } from 'react'
import { assertFtthPerm } from '../../utils/ftthAccess'
import { useParams, Link } from 'react-router-dom'
import { Upload, Download, FileSpreadsheet, Check, ArrowLeft, Undo2, Search } from 'lucide-react'
import Button from '../../components/ui/Button'
import Badge from '../../components/ui/Badge'
import Modal from '../../components/ui/Modal'
import { Select } from '../../components/ui/FormInputs'
import {
  subscribeFtth, getFtthProject, IMPORT_TYPES, IMPORT_TYPE_ORDER, dryRunImport, startImportBatch, importChunk, finishImportBatch,
  getImportBatches, getImportQueue, getQueueRowContext, matchQueueFat, matchQueueCustomer, createQueueUnit, discardQueueRow,
  canUndoImportBatch, undoImportBatch, getDataQuality,
} from '../../data/ftthStore'
import { getAllCustomers } from '../../data/customersData'
import { getCurrentUser } from '../../data/sessionStore'
import { useMicroPermission } from '../../data/rolesStore'
import { readImportFile, autoMapColumns, buildImportRows, downloadImportTemplate, downloadErrorReport } from '../../utils/ftthImportIO'
import { formatDateTime } from './ftthShared'

const by = () => getCurrentUser()?.name ?? 'System'
const STEPS = ['Upload', 'Map columns', 'Dry run', 'Import', 'Result']
const STATUS_PILL = { New: 'green', Update: 'blue', Unchanged: 'gray', Duplicate: 'yellow', Error: 'red', Unmatched: 'orange', Imported: 'green' }
const CHUNK = 40
const MAX_SHOWN = 300

function Stepper({ step }) {
  return (
    <ol className="flex items-center gap-2 overflow-x-auto">
      {STEPS.map((s, i) => (
        <li key={s} className="flex items-center gap-2">
          <span className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium border ${
            i < step ? 'bg-emerald-50 border-emerald-200 text-emerald-700' : i === step ? 'bg-brand-blue text-white border-brand-blue' : 'bg-white border-surface-border text-gray-400'}`}>
            {i < step ? <Check size={12} /> : <span>{i + 1}</span>} {s}
          </span>
          {i < STEPS.length - 1 && <span className="w-4 h-px bg-gray-200" />}
        </li>
      ))}
    </ol>
  )
}

// ── Unmatched queue ──────────────────────────────────────────────────────

function QueueRow({ row, onDone }) {
  const ctx = getQueueRowContext(row.id)
  const [fatId, setFatId] = useState('')
  const [q, setQ] = useState('')
  const [msg, setMsg] = useState('')
  const [error, setError] = useState('')
  const matches = useMemo(() => {
    const t = q.trim().toLowerCase()
    if (t.length < 2) return []
    return getAllCustomers().filter(c => String(c.name ?? '').toLowerCase().includes(t) || String(c.id).toLowerCase().includes(t)).slice(0, 6)
  }, [q])
  const run = fn => {
    try { const r = fn(); setError(''); setMsg(r?.message ?? ''); onDone() } catch (e) { setError(e.message) }
  }
  const v = row.values
  return (
    <div className="rounded-lg border border-surface-border p-4 space-y-3">
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-gray-800">
            Row {row.rowNo} · {v.towerCode} / {v.floorCode} / <span className="font-mono">{v.unitCode}</span> · port {v.portNo}
          </p>
          <p className="text-xs text-gray-500">FAT: {v.fatRef || '—'} · Customer: {v.customerRef || '—'} · batch {row.batchId}</p>
          <p className="text-xs text-orange-700 mt-1">{row.reason}</p>
        </div>
        <Button size="sm" variant="ghost" onClick={() => run(() => discardQueueRow(row.id, by()))}>Discard</Button>
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
        <div className="space-y-1.5">
          <p className="text-xs font-medium text-gray-500">Match FAT {ctx?.floor ? `(floor ${ctx.floor.code})` : ''}</p>
          <div className="flex gap-2">
            <div className="flex-1 min-w-0">
              <Select value={fatId} onChange={e => setFatId(e.target.value)}>
                <option value="">Pick a FAT…</option>
                {(ctx?.fats ?? []).map(f => <option key={f.id} value={f.id}>{f.shortLabel}</option>)}
              </Select>
            </div>
            <Button size="sm" disabled={!fatId} onClick={() => run(() => matchQueueFat(row.id, fatId, by()))}>Match</Button>
          </div>
        </div>
        <div className="space-y-1.5">
          <p className="text-xs font-medium text-gray-500">Match customer</p>
          <div className="relative">
            <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400" />
            <input value={q} onChange={e => setQ(e.target.value)} placeholder="Search name or ID…"
              className="w-full pl-8 pr-3 py-2 text-sm border border-surface-border rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-brand-blue/30" />
          </div>
          {matches.length > 0 && (
            <ul className="border border-surface-border rounded-lg divide-y divide-surface-border max-h-40 overflow-y-auto">
              {matches.map(c => (
                <li key={c.id} className="flex items-center justify-between gap-2 px-3 py-1.5 text-xs">
                  <span className="truncate">{c.name} · <span className="text-gray-400">{c.id}</span></span>
                  <button className="text-brand-blue font-medium hover:underline shrink-0" onClick={() => run(() => matchQueueCustomer(row.id, c.id, by()))}>Use</button>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="space-y-1.5">
          <p className="text-xs font-medium text-gray-500">Unit</p>
          <Button size="sm" variant="secondary" disabled={row.kind !== 'unit'} onClick={() => run(() => createQueueUnit(row.id, by()))}>Create unit {v.unitCode}</Button>
          {row.kind !== 'unit' && <p className="text-[11px] text-gray-400">Only for rows whose unit was not found.</p>}
        </div>
      </div>
      {error && <p className="text-xs text-red-600">{error}</p>}
      {msg && <p className="text-xs text-emerald-700">{msg}</p>}
    </div>
  )
}

// ── Page ─────────────────────────────────────────────────────────────────

export default function FtthImport() {
  const { id } = useParams()
  const canImport = useMicroPermission('FTTH', 'importData')
  const [, tick] = useState(0)
  useEffect(() => subscribeFtth(() => tick(n => n + 1)), [])

  const [type, setType] = useState('units')
  const [step, setStep] = useState(0)
  const [file, setFile] = useState(null) // { name, sheets }
  const [sheetIdx, setSheetIdx] = useState(0)
  const [colMap, setColMap] = useState([]) // per header index → field key or ''
  const [skipErrors, setSkipErrors] = useState(true)
  const [filter, setFilter] = useState('')
  const [progress, setProgress] = useState(0)
  const [result, setResult] = useState(null)
  const [error, setError] = useState('')
  const [dragOver, setDragOver] = useState(false)
  const [undoTarget, setUndoTarget] = useState(null)
  const [undoError, setUndoError] = useState('')
  const inputRef = useRef(null)
  const project = getFtthProject(id)

  const sheet = file?.sheets[sheetIdx]
  const headers = sheet ? (sheet.rows[0] ?? []).map(h => String(h ?? '').trim()) : []
  const cols = IMPORT_TYPES[type].columns
  const mapping = useMemo(() => {
    const m = Object.fromEntries(cols.map(c => [c.key, -1]))
    colMap.forEach((key, i) => { if (key) m[key] = i })
    return m
  }, [colMap, cols])
  const missingRequired = cols.filter(c => c.required && mapping[c.key] < 0)

  const rows = useMemo(() => (step >= 2 && sheet ? buildImportRows(type, sheet.rows, mapping) : []), [step, sheet, type, mapping])
  const dry = useMemo(() => (step === 2 ? dryRunImport(id, type, rows) : null), [step, id, type, rows])

  if (!canImport) return <div className="p-6"><p className="text-sm text-gray-500">You don't have permission to import FTTH data.</p></div>
  if (!project) {
    return <div className="p-6"><Link to="/ftth/projects" className="text-sm text-brand-blue hover:underline">← FTTH Projects</Link><p className="text-sm text-gray-500 mt-3">Project not found.</p></div>
  }

  function reset() { setStep(0); setFile(null); setSheetIdx(0); setColMap([]); setResult(null); setProgress(0); setError(''); setFilter('') }

  async function onFile(f) {
    if (!f) return
    setError('')
    if (!/\.(xlsx|xls|csv)$/i.test(f.name)) { setError('Upload an .xlsx or .csv file.'); return }
    try {
      const sheets = await readImportFile(f)
      if (!sheets.length) { setError('The file has no data.'); return }
      setFile({ name: f.name, sheets }); setSheetIdx(0)
    } catch { setError('Could not read this file.') }
  }

  function toMapping() {
    const hs = (sheet.rows[0] ?? []).map(h => String(h ?? '').trim())
    const auto = autoMapColumns(type, hs)
    const arr = hs.map(() => '')
    Object.entries(auto).forEach(([key, idx]) => { if (idx >= 0) arr[idx] = key })
    setColMap(arr)
    setStep(1)
  }
  const setCol = (i, key) => setColMap(prev => prev.map((k, j) => (j === i ? key : key && k === key ? '' : k)))

  function runImport() {
    if (!assertFtthPerm('importData', 'run a bulk import')) return
    setStep(3); setProgress(0); setError('')
    const items = rows.map(r => ({ rowNo: r.rowNo, values: r.values }))
    let batch
    try { batch = startImportBatch(id, type, file.name, by()) } catch (e) { setError(e.message); return }
    let pos = 0
    const failures = []
    const next = () => {
      try {
        const done = importChunk(batch.id, items.slice(pos, pos + CHUNK), by())
        done.forEach(d => { if (d.status === 'Error') failures.push(d) })
      } catch (e) { setError(e.message); return }
      pos += CHUNK
      setProgress(Math.min(100, Math.round((pos / Math.max(1, items.length)) * 100)))
      if (pos < items.length) setTimeout(next, 0)
      else {
        const fin = finishImportBatch(batch.id, by())
        setResult({ batch: fin, failures }); setStep(4)
      }
    }
    setTimeout(next, 0)
  }

  const counts = dry?.counts ?? {}
  const writable = (counts.New ?? 0) + (counts.Update ?? 0) + (counts.Unmatched ?? 0)
  const blockedByErrors = !skipErrors && (counts.Error ?? 0) > 0
  const queue = getImportQueue(id)
  const batches = getImportBatches(id)
  const quality = getDataQuality(id)
  const shown = (dry?.results ?? []).filter(r => !filter || r.status === filter)

  function confirmUndo() {
    try { undoImportBatch(undoTarget.id, by()); setUndoTarget(null); setUndoError('') } catch (e) { setUndoError(e.message) }
  }

  return (
    <div className="p-6 space-y-5">
      <div>
        <Link to={`/ftth/projects/${project.id}`} className="text-sm text-brand-blue hover:underline inline-flex items-center gap-1"><ArrowLeft size={13} /> {project.code} · {project.name}</Link>
        <h1 className="text-xl font-semibold text-gray-900 mt-1">Import from Excel</h1>
        <p className="text-sm text-gray-500">Everything imported is marked <Badge variant="orange" size="sm">Unverified</Badge> until a FAT label is scanned at installation or someone clicks “Mark verified”.</p>
      </div>

      {/* Type picker */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-3">
        {IMPORT_TYPE_ORDER.map((k, i) => {
          const t = IMPORT_TYPES[k]
          const active = k === type
          return (
            <div key={k} onClick={() => { if (step === 0 || step === 4) { setType(k); if (step === 4) reset() } }}
              className={`rounded-xl border p-4 space-y-2 ${step === 0 || step === 4 ? 'cursor-pointer' : 'opacity-60'} ${active ? 'border-brand-blue bg-blue-50/40 ring-1 ring-brand-blue/30' : 'border-surface-border bg-white hover:border-gray-300'}`}>
              <p className="text-sm font-semibold text-gray-800 flex items-center gap-2"><FileSpreadsheet size={15} className="text-brand-blue" /> {i + 1}. {t.label}</p>
              <p className="text-xs text-gray-500 min-h-[2.5rem]">{t.hint}</p>
              <Button size="sm" variant="secondary" icon={<Download size={13} />} onClick={e => { e.stopPropagation(); downloadImportTemplate(k, id) }}>Download template</Button>
            </div>
          )
        })}
      </div>

      <div className="rounded-xl border border-surface-border bg-white p-5 space-y-5">
        <Stepper step={step} />
        {error && <p className="text-sm text-red-600">{error}</p>}

        {step === 0 && (
          <div className="space-y-4">
            <div
              onDragOver={e => { e.preventDefault(); setDragOver(true) }} onDragLeave={() => setDragOver(false)}
              onDrop={e => { e.preventDefault(); setDragOver(false); onFile(e.dataTransfer.files?.[0]) }}
              onClick={() => inputRef.current?.click()}
              className={`border-2 border-dashed rounded-xl p-8 text-center cursor-pointer ${dragOver ? 'border-brand-blue bg-blue-50/40' : 'border-gray-200 hover:border-gray-300'}`}>
              <Upload size={22} className="mx-auto text-gray-400" />
              <p className="text-sm text-gray-700 mt-2">Drop your {IMPORT_TYPES[type].label} file here, or <span className="text-brand-blue font-medium">browse</span></p>
              <p className="text-xs text-gray-400">.xlsx or .csv — the first row must be the header row</p>
              <input ref={inputRef} type="file" accept=".xlsx,.xls,.csv" className="hidden" onChange={e => { onFile(e.target.files?.[0]); e.target.value = '' }} />
            </div>
            {file && sheet && (
              <div className="space-y-2">
                <div className="flex items-center gap-3 flex-wrap">
                  <p className="text-sm font-medium text-gray-800">{file.name}</p>
                  {file.sheets.length > 1 && (
                    <div className="w-56"><Select value={sheetIdx} onChange={e => setSheetIdx(Number(e.target.value))}>
                      {file.sheets.map((s, i) => <option key={s.name} value={i}>Sheet: {s.name}</option>)}
                    </Select></div>
                  )}
                  <span className="text-xs text-gray-400">{sheet.rows.length - 1} data row(s)</span>
                </div>
                <div className="overflow-x-auto border border-surface-border rounded-lg">
                  <table className="w-full text-xs">
                    <tbody className="divide-y divide-surface-border">
                      {sheet.rows.slice(0, 6).map((r, i) => (
                        <tr key={i} className={i === 0 ? 'bg-gray-50 font-semibold text-gray-600' : 'text-gray-700'}>
                          {headers.map((_, c) => <td key={c} className="px-3 py-1.5 whitespace-nowrap">{String(r[c] ?? '')}</td>)}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="flex justify-end"><Button onClick={toMapping}>Next: map columns</Button></div>
              </div>
            )}
          </div>
        )}

        {step === 1 && sheet && (
          <div className="space-y-4">
            <p className="text-sm text-gray-600">Match each column of your file to a field. Columns set to <em>Ignore</em> are skipped.</p>
            <div className="border border-surface-border rounded-lg divide-y divide-surface-border">
              {headers.map((h, i) => (
                <div key={i} className="flex items-center gap-4 px-4 py-2">
                  <span className="text-sm text-gray-800 w-64 truncate">{h || <em className="text-gray-400">(blank header)</em>}</span>
                  <span className="text-xs text-gray-400 w-48 truncate">e.g. {String(sheet.rows[1]?.[i] ?? '') || '—'}</span>
                  <div className="w-64">
                    <Select value={colMap[i] ?? ''} onChange={e => setCol(i, e.target.value)}>
                      <option value="">Ignore</option>
                      {cols.map(c => <option key={c.key} value={c.key}>{c.label}{c.required ? ' *' : ''}</option>)}
                    </Select>
                  </div>
                </div>
              ))}
            </div>
            {missingRequired.length > 0 && (
              <p className="text-sm text-red-600">Map the required column(s): {missingRequired.map(c => c.label).join(', ')}.</p>
            )}
            <div className="flex justify-between">
              <Button variant="secondary" onClick={() => setStep(0)}>Back</Button>
              <Button disabled={missingRequired.length > 0} onClick={() => setStep(2)}>Next: dry run</Button>
            </div>
          </div>
        )}

        {step === 2 && dry && (
          <div className="space-y-4">
            <div className="flex items-center gap-2 flex-wrap">
              <button onClick={() => setFilter('')} className={`text-xs px-2.5 py-1 rounded-full border ${filter === '' ? 'border-brand-blue text-brand-blue' : 'border-surface-border text-gray-500'}`}>All {rows.length}</button>
              {Object.entries(counts).filter(([, n]) => n > 0).map(([k, n]) => (
                <button key={k} onClick={() => setFilter(filter === k ? '' : k)} className={`rounded-full border px-1 ${filter === k ? 'border-brand-blue' : 'border-transparent'}`}>
                  <Badge variant={STATUS_PILL[k]} size="sm">{k} {n}</Badge>
                </button>
              ))}
              <div className="flex-1" />
              <Button size="sm" variant="secondary" icon={<Download size={13} />} disabled={!(counts.Error || counts.Duplicate || counts.Unmatched)}
                onClick={() => downloadErrorReport(type, dry.results, file.name)}>Download error report</Button>
            </div>
            <div className="overflow-x-auto border border-surface-border rounded-lg max-h-[28rem] overflow-y-auto">
              <table className="w-full text-xs">
                <thead className="sticky top-0 bg-gray-50">
                  <tr>
                    <th className="px-3 py-2 text-left font-semibold text-gray-500">Row #</th>
                    {cols.map(c => <th key={c.key} className="px-3 py-2 text-left font-semibold text-gray-500 whitespace-nowrap">{c.label}</th>)}
                    <th className="px-3 py-2 text-left font-semibold text-gray-500">Status</th>
                    <th className="px-3 py-2 text-left font-semibold text-gray-500">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-surface-border">
                  {shown.slice(0, MAX_SHOWN).map(r => (
                    <tr key={r.rowNo} className="align-top">
                      <td className="px-3 py-1.5 text-gray-400">{r.rowNo}</td>
                      {cols.map(c => <td key={c.key} className="px-3 py-1.5 text-gray-700 whitespace-nowrap">{r.values[c.key]}</td>)}
                      <td className="px-3 py-1.5"><Badge variant={STATUS_PILL[r.status]} size="sm">{r.status}</Badge></td>
                      <td className="px-3 py-1.5 text-gray-600 min-w-[18rem]">
                        {r.status === 'Update' && <p>Changes: {r.changed.join(', ')}</p>}
                        {r.reasons.map((x, i) => <p key={i} className={r.status === 'Error' ? 'text-red-600' : ''}>{x}</p>)}
                        {r.warnings.map((x, i) => <p key={`w${i}`} className="text-amber-700">⚠ {x}</p>)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {shown.length > MAX_SHOWN && <p className="text-xs text-gray-400">Showing the first {MAX_SHOWN} of {shown.length} rows. The error report has them all.</p>}
            <label className="flex items-center gap-2 text-sm text-gray-700 cursor-pointer">
              <input type="checkbox" checked={skipErrors} onChange={e => setSkipErrors(e.target.checked)} />
              Skip rows with errors and import the rest
            </label>
            {blockedByErrors && <p className="text-sm text-red-600">Fix the {counts.Error} error row(s) or turn on “Skip rows with errors” to import.</p>}
            <div className="flex justify-between">
              <Button variant="secondary" onClick={() => setStep(1)}>Back</Button>
              <Button disabled={writable === 0 || blockedByErrors} onClick={runImport}>
                Import {(counts.New ?? 0) + (counts.Update ?? 0)} row(s){counts.Unmatched ? ` · ${counts.Unmatched} to queue` : ''}
              </Button>
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="space-y-2 py-4">
            <p className="text-sm text-gray-700">Importing…</p>
            <div className="h-2.5 bg-gray-100 rounded-full overflow-hidden"><div className="h-full bg-brand-blue transition-all" style={{ width: `${progress}%` }} /></div>
            <p className="text-xs text-gray-400">{progress}%</p>
          </div>
        )}

        {step === 4 && result && (
          <div className="space-y-4">
            <p className="text-sm font-semibold text-gray-800">Import {result.batch.id} finished — {IMPORT_TYPES[result.batch.type].label}</p>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              {[['Created', result.batch.counts.created], ['Updated', result.batch.counts.updated], ['Skipped', result.batch.counts.skipped], ['Unmatched', result.batch.counts.unmatched]].map(([l, n]) => (
                <div key={l} className="rounded-lg border border-surface-border p-3"><p className="text-xs text-gray-500">{l}</p><p className="text-xl font-semibold text-gray-900">{n}</p></div>
              ))}
            </div>
            {result.failures.length > 0 && <p className="text-xs text-red-600">{result.failures.length} row(s) failed while writing: {result.failures.slice(0, 3).map(f => `row ${f.rowNo}: ${f.reasons[0]}`).join('; ')}</p>}
            <div className="flex items-center gap-4 flex-wrap">
              <Link to={`/ftth/projects/${id}/tower-grid`} className="text-sm text-brand-blue hover:underline">Open Tower Grid →</Link>
              <Link to={`/ftth/projects/${id}/fats-ports?unverified=1`} className="text-sm text-brand-blue hover:underline">Open FATs &amp; Ports (unverified) →</Link>
              <div className="flex-1" />
              <Button variant="secondary" onClick={reset}>Import another file</Button>
            </div>
          </div>
        )}
      </div>

      {/* Unmatched queue */}
      <div className="rounded-xl border border-surface-border bg-white p-5 space-y-3">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <h2 className="text-sm font-semibold text-gray-800">Unmatched ({queue.length})</h2>
          <p className="text-xs text-gray-500">Data quality: {quality.fatPct}% of FATs verified · {quality.portPct}% of used ports verified</p>
        </div>
        {queue.length === 0
          ? <p className="text-sm text-gray-400">Nothing waiting. Connection rows that can’t be matched to a FAT, customer or unit land here.</p>
          : queue.map(r => <QueueRow key={r.id} row={r} onDone={() => tick(n => n + 1)} />)}
      </div>

      {/* History */}
      <div className="rounded-xl border border-surface-border bg-white overflow-hidden">
        <div className="px-5 py-3 border-b border-surface-border"><h2 className="text-sm font-semibold text-gray-800">Import history</h2></div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-gray-50/60 border-b border-surface-border">
                {['Batch', 'Date', 'By', 'Type', 'File', 'Created', 'Updated', 'Skipped', 'Unmatched', 'Status', ''].map(h => <th key={h} className="px-4 py-2 text-left text-xs font-semibold text-gray-500 uppercase tracking-wide whitespace-nowrap">{h}</th>)}
              </tr>
            </thead>
            <tbody className="divide-y divide-surface-border">
              {batches.length === 0 ? (
                <tr><td colSpan={11} className="px-4 py-8 text-center text-sm text-gray-400">No imports yet.</td></tr>
              ) : batches.map(b => {
                const can = canUndoImportBatch(b.id)
                return (
                  <tr key={b.id}>
                    <td className="px-4 py-2 font-mono text-xs text-brand-blue">{b.id}</td>
                    <td className="px-4 py-2 text-xs text-gray-600 whitespace-nowrap">{formatDateTime(b.at)}</td>
                    <td className="px-4 py-2 text-xs text-gray-600">{b.by}</td>
                    <td className="px-4 py-2 text-xs text-gray-600">{IMPORT_TYPES[b.type].label}</td>
                    <td className="px-4 py-2 text-xs text-gray-600">{b.fileName}</td>
                    <td className="px-4 py-2 text-xs">{b.counts.created}</td>
                    <td className="px-4 py-2 text-xs">{b.counts.updated}</td>
                    <td className="px-4 py-2 text-xs">{b.counts.skipped}</td>
                    <td className="px-4 py-2 text-xs">{b.counts.unmatched}</td>
                    <td className="px-4 py-2"><Badge variant={b.status === 'Completed' ? 'green' : b.status === 'Undone' ? 'gray' : 'yellow'} size="sm">{b.status}</Badge></td>
                    <td className="px-4 py-2 text-right">
                      <Button size="xs" variant="secondary" icon={<Undo2 size={12} />} disabled={!can.ok} title={can.ok ? 'Undo this batch' : can.reason}
                        onClick={() => { setUndoError(''); setUndoTarget(b) }}>Undo batch</Button>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </div>

      <Modal
        isOpen={!!undoTarget} onClose={() => setUndoTarget(null)} title={`Undo batch ${undoTarget?.id ?? ''}`} size="sm"
        footer={<>
          <Button variant="secondary" size="sm" onClick={() => setUndoTarget(null)}>Cancel</Button>
          <Button variant="danger" size="sm" onClick={confirmUndo}>Undo batch</Button>
        </>}
      >
        <div className="space-y-2 text-sm text-gray-700">
          <p>This deletes the records created by <strong>{undoTarget?.fileName}</strong> and reverts the fields it updated. Nothing from this batch has changed since the import.</p>
          <p className="text-xs text-gray-500">{undoTarget?.counts.created} created · {undoTarget?.counts.updated} updated</p>
          {undoError && <p className="text-red-600">{undoError}</p>}
        </div>
      </Modal>
    </div>
  )
}
