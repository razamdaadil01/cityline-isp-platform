import { useState, useEffect, useMemo } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Plus, Building2, Search, Home, Hammer, Radio } from 'lucide-react'
import Button from '../../components/ui/Button'
import Badge from '../../components/ui/Badge'
import { Select } from '../../components/ui/FormInputs'
import {
  getFtthProjects, subscribeFtth, getFtthCityCodes, getProjectCapacity, getProjectFatSummary, getCityName,
  PROJECT_CATEGORIES, SERVICES_OFFERED, LIFECYCLE_STAGES, LIVE_STAGES,
} from '../../data/ftthStore'
import { useMicroPermission } from '../../data/rolesStore'
import { useSession } from '../../data/sessionStore'
import { visibleProjects, ftthScopeMode } from '../../utils/ftthAccess'
import { STAGE_BADGE, SERVICES_BADGE, formatDate } from './ftthShared'

function Kpi({ label, value, icon: Icon, color }) {
  return (
    <div className="bg-white rounded-xl shadow-card border border-surface-border p-4 flex items-center gap-4">
      <div className={`w-10 h-10 rounded-lg flex items-center justify-center shrink-0 ${color}`}>
        <Icon size={18} className="text-white" />
      </div>
      <div>
        <p className="text-2xl font-bold text-gray-900">{value}</p>
        <p className="text-xs text-gray-500 mt-0.5">{label}</p>
      </div>
    </div>
  )
}

export default function FtthProjects() {
  const navigate = useNavigate()
  const canView = useMicroPermission('FTTH', 'viewProjects')
  const canCreate = useMicroPermission('FTTH', 'createProject')

  // Location-tree changes don't replace the projects array, so re-read on every store change.
  const [tick, setTick] = useState(0)
  useEffect(() => subscribeFtth(() => setTick(n => n + 1)), [])
  // Scope (spec §7.4): all projects / only the user's team projects / RFS-and-later for sales.
  const user = useSession()
  const scopeMode = ftthScopeMode()
  const projects = useMemo(() => visibleProjects(getFtthProjects()), [tick, user?.id, scopeMode]) // eslint-disable-line react-hooks/exhaustive-deps

  // Actual HP = units in the location tree; falls back to the planned figure until towers exist.
  const hpOf = p => {
    const actual = getProjectCapacity(p.id).hp
    return actual > 0 ? actual : (Number(p.totalHP) || 0)
  }

  const [search, setSearch] = useState('')
  const [fCity, setFCity] = useState('')
  const [fCategory, setFCategory] = useState('')
  const [fStage, setFStage] = useState('')
  const [fServices, setFServices] = useState('')

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return projects.filter(p => {
      if (q && !(p.code.toLowerCase().includes(q) || p.name.toLowerCase().includes(q) || (p.developer ?? '').toLowerCase().includes(q))) return false
      if (fCity && p.cityCode !== fCity) return false
      if (fCategory && p.category !== fCategory) return false
      if (fStage && p.lifecycleStage !== fStage) return false
      if (fServices && p.services !== fServices) return false
      return true
    })
  }, [projects, search, fCity, fCategory, fStage, fServices])

  const kpis = useMemo(() => ({
    total: projects.length,
    live: projects.filter(p => LIVE_STAGES.includes(p.lifecycleStage)).length,
    hp: projects.reduce((s, p) => s + hpOf(p), 0),
    build: projects.filter(p => p.lifecycleStage === 'Build').length,
  }), [projects, tick]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!canView) {
    return (
      <div className="p-6">
        <p className="text-sm text-gray-500">You don't have permission to view FTTH projects.</p>
      </div>
    )
  }

  const hasFilters = search || fCity || fCategory || fStage || fServices

  return (
    <div className="p-6 space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">FTTH Projects</h1>
          <p className="text-sm text-gray-500 mt-0.5">Every FTTH network element, by project</p>
        </div>
        {canCreate && (
          <Button size="sm" icon={<Plus size={14} />} onClick={() => navigate('/ftth/projects/new')}>New FTTH Project</Button>
        )}
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Kpi label="Projects"    value={kpis.total} icon={Building2} color="bg-brand-blue" />
        <Kpi label="Live (RFS or later)" value={kpis.live} icon={Radio} color="bg-emerald-600" />
        <Kpi label="Total HP"    value={kpis.hp.toLocaleString('en-IN')} icon={Home} color="bg-purple-500" />
        <Kpi label="Under Build" value={kpis.build} icon={Hammer} color="bg-brand-orange" />
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative w-72">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Search code, name or developer…"
            className="w-full pl-9 pr-3 py-2 text-sm border border-surface-border rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-brand-blue/30 focus:border-brand-blue"
          />
        </div>
        <div className="w-40">
          <Select value={fCity} onChange={e => setFCity(e.target.value)}>
            <option value="">All cities</option>
            {getFtthCityCodes().map(c => <option key={c.code} value={c.code}>{c.name}</option>)}
          </Select>
        </div>
        <div className="w-44">
          <Select value={fCategory} onChange={e => setFCategory(e.target.value)}>
            <option value="">All categories</option>
            {PROJECT_CATEGORIES.map(c => <option key={c}>{c}</option>)}
          </Select>
        </div>
        <div className="w-48">
          <Select value={fStage} onChange={e => setFStage(e.target.value)}>
            <option value="">All lifecycle stages</option>
            {LIFECYCLE_STAGES.map(s => <option key={s}>{s}</option>)}
          </Select>
        </div>
        <div className="w-36">
          <Select value={fServices} onChange={e => setFServices(e.target.value)}>
            <option value="">All services</option>
            {SERVICES_OFFERED.map(s => <option key={s}>{s}</option>)}
          </Select>
        </div>
        {hasFilters && (
          <button
            onClick={() => { setSearch(''); setFCity(''); setFCategory(''); setFStage(''); setFServices('') }}
            className="text-xs text-gray-400 hover:text-gray-600"
          >
            Clear
          </button>
        )}
      </div>

      <div className="bg-white rounded-xl shadow-card border border-surface-border overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-surface-border bg-gray-50/60">
                {['Code', 'Project', 'City', 'Category', 'Services', 'Lifecycle', 'HP', ...(scopeMode === 'rfs' ? ['Free ports'] : []), 'RFS Date', 'Updated'].map(h => (
                  <th key={h} className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wide whitespace-nowrap">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-surface-border">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={10} className="px-4 py-14 text-center text-sm text-gray-400">
                    <Building2 size={32} className="mx-auto mb-2 text-gray-200" />
                    {projects.length === 0 ? (scopeMode === 'all' ? 'No FTTH projects yet.' : 'No FTTH projects are assigned to you yet.') : 'No projects match these filters.'}
                  </td>
                </tr>
              ) : filtered.map(p => (
                <tr key={p.id} onClick={() => navigate(`/ftth/projects/${p.id}`)} className="cursor-pointer hover:bg-blue-50/40 transition-colors">
                  <td className="px-4 py-3 whitespace-nowrap" onClick={e => e.stopPropagation()}>
                    <Link to={`/ftth/projects/${p.id}`} className="font-mono text-xs font-semibold text-brand-blue hover:underline">{p.code}</Link>
                  </td>
                  <td className="px-4 py-3">
                    <p className="font-medium text-gray-800">{p.name}</p>
                    {p.developer && <p className="text-xs text-gray-400">{p.developer}</p>}
                  </td>
                  <td className="px-4 py-3 text-gray-600 text-xs whitespace-nowrap">{getCityName(p.cityCode)}</td>
                  <td className="px-4 py-3 text-gray-600 text-xs whitespace-nowrap">{p.category}</td>
                  <td className="px-4 py-3"><Badge variant={SERVICES_BADGE[p.services] ?? 'gray'} size="sm">{p.services}</Badge></td>
                  <td className="px-4 py-3"><Badge variant={STAGE_BADGE[p.lifecycleStage] ?? 'gray'} dot size="sm">{p.lifecycleStage}</Badge></td>
                  <td className="px-4 py-3 text-gray-700 text-xs" title={`Planned HP: ${(Number(p.totalHP) || 0).toLocaleString('en-IN')}`}>{hpOf(p).toLocaleString('en-IN')}</td>
                  {scopeMode === 'rfs' && <td className="px-4 py-3 text-gray-700 text-xs">{getProjectFatSummary(p.id).free.toLocaleString('en-IN')}</td>}
                  <td className="px-4 py-3 text-gray-600 text-xs whitespace-nowrap">{formatDate(p.rfsDate)}</td>
                  <td className="px-4 py-3 text-gray-500 text-xs whitespace-nowrap">{formatDate(p.updatedAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
