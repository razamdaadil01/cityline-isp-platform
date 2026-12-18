import { useState, useMemo, Fragment } from 'react'
import { visibleProjects } from '../../../utils/ftthAccess'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { ArrowLeft, Download, Copy, RefreshCw, ChevronRight, ChevronDown, ArrowUp, ArrowDown, Search, FileX2, Wrench } from 'lucide-react'
import Button from '../../../components/ui/Button'
import Badge from '../../../components/ui/Badge'
import { Input, Select } from '../../../components/ui/FormInputs'
import { getFtthProjects } from '../../../data/ftthStore'
import { useMicroPermission } from '../../../data/rolesStore'
import { getCurrentUser } from '../../../data/sessionStore'
import { logAudit } from '../../../data/auditLogStore'
import { exportWorkbook } from '../../../utils/excelExport'
import { formatDateTime } from '../ftthShared'
import { getReport, computeReport, towerOptions, toExportRows, canViewReport } from './ftthReportsModel'
import { CapacityChart, PonChart, CauseChart, PowerScatter, PenetrationHeatmap } from './ReportCharts'

const WITH_DATES = ['faults']

function cellText(c, r) {
  const v = r[c.key]
  if (v == null || v === '') return '—'
  return c.suffix ? `${v}${c.suffix}` : String(v)
}

const matches = (r, q) => {
  if (!q) return true
  const hay = Object.entries(r).filter(([k, v]) => k !== 'children' && !k.startsWith('_') && v != null && typeof v !== 'object').map(([, v]) => String(v)).join(' ').toLowerCase()
  return hay.includes(q) || (r.children ?? []).some(c => matches(c, q))
}

export default function FtthReport() {
  const { slug } = useParams()
  const [params] = useSearchParams()
  const report = getReport(slug)
  const canAll = useMicroPermission('FTTH', 'reports')
  const canSales = useMicroPermission('FTTH', 'reportsSales')
  const canView = canViewReport(slug, { all: canAll, sales: canSales })

  const projects = visibleProjects(getFtthProjects())
  const [projectIds, setProjectIds] = useState(() => (params.get('project') ? [params.get('project')] : []))
  const [towerId, setTowerId] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [view, setView] = useState('tickets')
  const [quick, setQuick] = useState([])
  const [search, setSearch] = useState('')
  const [sort, setSort] = useState(null)
  const [open, setOpen] = useState(() => new Set())
  const [refresh, setRefresh] = useState(0)
  const [copied, setCopied] = useState(false)

  const ctx = { projectIds, towerId, from, to, view }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const result = useMemo(() => (report && canView ? computeReport(slug, ctx) : null), [slug, canView, projectIds, towerId, from, to, view, refresh])
  const towers = useMemo(() => towerOptions({ projectIds }), [projectIds])

  if (!report) return <div className="p-6 text-sm text-gray-500">Unknown report. <Link className="text-brand-blue underline" to="/ftth/reports">Back to reports</Link></div>
  if (!canView) return <div className="p-6 text-sm text-gray-500">You do not have access to the {report.name} report. <Link className="text-brand-blue underline" to="/ftth/reports">Back to reports</Link></div>

  const toggleProject = id => { setProjectIds(p => (p.includes(id) ? p.filter(x => x !== id) : [...p, id])); setTowerId('') }
  const toggleQuick = k => setQuick(q => (q.includes(k) ? q.filter(x => x !== k) : [...q, k]))
  const toggleOpen = id => setOpen(o => { const n = new Set(o); n.has(id) ? n.delete(id) : n.add(id); return n })

  const q = search.trim().toLowerCase()
  const tests = (result.quick ?? []).filter(x => quick.includes(x.key)).map(x => x.test)
  const keep = r => tests.every(t => t(r)) && matches(r, q)
  let rows = result.rows.filter(keep)
  if (sort) {
    const c = result.columns.find(x => x.key === sort.key)
    const k = c?.sortKey ?? sort.key
    rows = [...rows].sort((a, b) => {
      const x = a[k], y = b[k]
      const cmp = typeof x === 'number' && typeof y === 'number' ? x - y : String(x ?? '').localeCompare(String(y ?? ''), undefined, { numeric: true })
      return sort.dir === 'asc' ? cmp : -cmp
    })
  }
  const onSort = key => setSort(s => (s?.key === key ? (s.dir === 'asc' ? { key, dir: 'desc' } : null) : { key, dir: 'asc' }))

  const doExport = () => {
    const out = toExportRows({ ...result, rows })
    exportWorkbook(`ftth-${slug}-${new Date().toISOString().slice(0, 10)}.xlsx`, [{ name: report.name, rows: out }, { name: 'KPIs', rows: result.kpis.map(k => ({ KPI: k.label, Value: k.value })) }])
    logAudit({ module: 'FTTH', action: 'Export', user: getCurrentUser()?.name ?? 'System', details: `Exported FTTH report "${report.name}" (${out.length} rows)` })
  }
  const doCopy = async () => {
    try { await navigator.clipboard.writeText(result.summary); setCopied(true); setTimeout(() => setCopied(false), 1800) } catch { /* clipboard unavailable */ }
  }

  const renderRow = (r, depth) => {
    const hasKids = !!r.children?.length
    const expanded = hasKids && (open.has(r.id) || !!q)
    const kids = hasKids ? r.children.filter(c => tests.every(t => t(c)) && matches(c, q)) : []
    return (
      <Fragment key={r.id}>
        <tr className={`hover:bg-gray-50/70 ${depth === 0 && hasKids ? 'bg-gray-50/40 font-medium' : ''}`}>
          {result.columns.map((c, i) => (
            <td key={c.key} className={`px-4 py-2.5 whitespace-nowrap ${c.num ? 'text-right tabular-nums' : ''}`} style={i === 0 ? { paddingLeft: 16 + depth * 20 } : undefined}>
              {i === 0 && hasKids && (
                <button type="button" onClick={() => toggleOpen(r.id)} className="mr-1 text-gray-400 hover:text-gray-700 align-middle" aria-label="Expand">
                  {expanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                </button>
              )}
              {c.link
                ? (r._link ? <Link to={r._link} className="inline-flex items-center gap-1 text-xs font-medium text-brand-blue hover:underline"><Wrench size={12} />Fix</Link> : '—')
                : c.key === 'status' || c.key === 'flag' || c.key === 'diversity'
                  ? (r[c.key] ? <Badge variant={/^(OK|Diverse|In use|Free|Active)$/.test(r[c.key]) ? 'green' : /Block|Full|Shared|Incomplete|No uplink|Over/.test(r[c.key]) ? 'red' : 'orange'}>{r[c.key]}</Badge> : '—')
                  : cellText(c, r)}
            </td>
          ))}
        </tr>
        {expanded && kids.map(k => renderRow(k, depth + 1))}
      </Fragment>
    )
  }

  const c = result.charts ?? {}
  const dateful = WITH_DATES.includes(slug)

  return (
    <div className="p-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link to="/ftth/reports" className="inline-flex items-center gap-1 text-xs text-gray-500 hover:text-gray-800 mb-1"><ArrowLeft size={12} />FTTH reports</Link>
          <h1 className="text-xl font-bold text-gray-900">{report.name}</h1>
          <p className="text-sm text-gray-500">{report.summary}</p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="secondary" size="sm" icon={<Copy size={14} />} onClick={doCopy}>{copied ? 'Copied' : 'Copy summary'}</Button>
          <Button variant="primary" size="sm" icon={<Download size={14} />} onClick={doExport}>Export Excel</Button>
        </div>
      </div>

      {/* Filters bar */}
      <div className="bg-white rounded-xl shadow-card border border-surface-border p-4 space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold text-gray-500 uppercase tracking-wide mr-1">Project</span>
          {projects.map(p => (
            <button key={p.id} type="button" onClick={() => toggleProject(p.id)}
              className={`px-2.5 py-1 rounded-full text-xs border transition-colors ${projectIds.includes(p.id) ? 'bg-brand-navy text-white border-brand-navy' : 'bg-white text-gray-600 border-surface-border hover:bg-gray-50'}`}>
              {p.code}
            </button>
          ))}
          {projectIds.length > 0 && <button type="button" className="text-xs text-gray-500 underline" onClick={() => setProjectIds([])}>All projects</button>}
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <div className="w-52">
            <label className="block text-xs font-medium text-gray-600 mb-1">Tower</label>
            <Select value={towerId} onChange={e => setTowerId(e.target.value)}>
              <option value="">All towers</option>
              {towers.map(t => <option key={t.id} value={t.id}>{t.label}</option>)}
            </Select>
          </div>
          {dateful && (
            <>
              <div><label className="block text-xs font-medium text-gray-600 mb-1">From</label><Input type="date" value={from} onChange={e => setFrom(e.target.value)} /></div>
              <div><label className="block text-xs font-medium text-gray-600 mb-1">To</label><Input type="date" value={to} onChange={e => setTo(e.target.value)} /></div>
            </>
          )}
          {result.views && (
            <div className="flex items-center gap-1 flex-wrap">
              {result.views.map(v => (
                <button key={v.key} type="button" onClick={() => setView(v.key)}
                  className={`px-2.5 py-1 rounded-md text-xs border ${result.view === v.key ? 'bg-brand-blue/10 text-brand-blue border-brand-blue/40 font-semibold' : 'bg-white text-gray-600 border-surface-border'}`}>{v.label}</button>
              ))}
            </div>
          )}
          {(result.quick ?? []).length > 0 && (
            <div className="flex items-center gap-1 flex-wrap">
              {result.quick.map(x => (
                <button key={x.key} type="button" onClick={() => toggleQuick(x.key)}
                  className={`px-2.5 py-1 rounded-md text-xs border ${quick.includes(x.key) ? 'bg-orange-50 text-orange-700 border-orange-300 font-semibold' : 'bg-white text-gray-600 border-surface-border'}`}>{x.label}</button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* KPI strip */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
        {result.kpis.map(k => (
          <div key={k.label} className="bg-white rounded-xl shadow-card border border-surface-border p-4">
            <p className="text-2xl font-bold text-gray-900">{k.value}</p>
            <p className="text-xs text-gray-500 mt-0.5">{k.label}</p>
          </div>
        ))}
      </div>

      {/* Charts */}
      {slug === 'capacity' && <CapacityChart data={c.capacity} />}
      {slug === 'pon-utilisation' && <PonChart data={c.pon} warnPct={c.warnPct} />}
      {slug === 'faults' && <CauseChart data={c.causes} />}
      {slug === 'power-exceptions' && <PowerScatter data={c.scatter} />}
      {slug === 'penetration' && <PenetrationHeatmap heat={result.heat} />}

      {/* Main table */}
      <div className="bg-white rounded-xl shadow-card border border-surface-border">
        <div className="flex flex-wrap items-center justify-between gap-3 p-4 border-b border-surface-border">
          <div className="relative w-72">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <Input className="pl-8" placeholder="Search this report…" value={search} onChange={e => setSearch(e.target.value)} />
          </div>
          <div className="flex items-center gap-2 text-xs text-gray-500">
            <span>Last computed at {formatDateTime(result.computedAt)}</span>
            <Button variant="ghost" size="xs" icon={<RefreshCw size={12} />} onClick={() => setRefresh(n => n + 1)}>Refresh</Button>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-surface-border bg-gray-50/60">
                {result.columns.map(col => (
                  <th key={col.key} className={`px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wide whitespace-nowrap ${col.num ? 'text-right' : 'text-left'}`}>
                    {col.link ? col.label : (
                      <button type="button" className="inline-flex items-center gap-1 uppercase hover:text-gray-800" onClick={() => onSort(col.key)}>
                        {col.label}
                        {sort?.key === col.key && (sort.dir === 'asc' ? <ArrowUp size={11} /> : <ArrowDown size={11} />)}
                      </button>
                    )}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-surface-border">
              {rows.length === 0 ? (
                <tr><td colSpan={result.columns.length} className="px-4 py-12 text-center text-sm text-gray-400">
                  <FileX2 size={22} className="mx-auto mb-2 text-gray-300" />
                  {result.emptyMessage ?? 'Nothing to report for the current filters.'}
                </td></tr>
              ) : rows.map(r => renderRow(r, 0))}
            </tbody>
          </table>
        </div>
      </div>

      {slug === 'penetration' && result.low.length > 0 && (
        <div className="bg-white rounded-xl shadow-card border border-surface-border">
          <p className="px-4 py-3 text-sm font-semibold text-gray-800 border-b border-surface-border">Low take-up floors (below 10% connected)</p>
          <table className="w-full text-sm">
            <thead><tr className="bg-gray-50/60 text-xs uppercase text-gray-500">
              {['Project', 'Tower', 'Floor', 'HP', 'Connected', '%'].map(h => <th key={h} className="px-4 py-2 text-left font-semibold">{h}</th>)}
            </tr></thead>
            <tbody className="divide-y divide-surface-border">
              {result.low.map(l => (
                <tr key={l.id}><td className="px-4 py-2">{l.project}</td><td className="px-4 py-2">{l.tower}</td><td className="px-4 py-2">{l.floor}</td><td className="px-4 py-2">{l.hp}</td><td className="px-4 py-2">{l.connected}</td><td className="px-4 py-2 font-medium text-red-700">{l.pct}%</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
