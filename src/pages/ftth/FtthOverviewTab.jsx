import { useState, Fragment } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { FolderKanban, MapPin, Layers, Users, Trash2, Plus, ChevronDown, ChevronRight } from 'lucide-react'
import Button from '../../components/ui/Button'
import { Select } from '../../components/ui/FormInputs'
import ProjectMapCard from '../../components/ftth/map/ProjectMapCard'
import DrawingThumbnails from '../../components/ftth/drawings/DrawingThumbnails'
import {
  getCityName, getProjectCapacity, getProjectFatSummary, getDataQuality, getPonSummaries, getPassiveSummary, getBudgetSummary,
  setProjectTeam, validateProject,
} from '../../data/ftthStore'
import { getSiteProject } from '../../data/projectStore'
import { getPOP } from '../../data/popStore'
import hierarchyStore from '../../data/hierarchyStore'
import { getActiveUsers } from '../../data/userStore'
import { assertFtthPerm } from '../../utils/ftthAccess'
import { DesignCard, ValidationCard } from './FtthDesignUi'
import { buildGridModel } from './towerGridModel'
import { formatDate, formatDateTime } from './ftthShared'

const TEAM_ROLES = ['Planner', 'Project head', 'Installation engineer', 'Support engineer', 'NOC', 'Stores', 'Sales']
const CARD = 'h-full rounded-lg border border-surface-border bg-white flex flex-col'
const SMALL_LINK = 'text-xs text-brand-blue hover:underline'

// Dashboard card: title + "Open →" in the header, compact scrolling body.
function Panel({ title, to, linkLabel = 'Open →', extra, bodyClass = 'px-4 py-3 space-y-1.5', children }) {
  return (
    <div className={CARD}>
      <div className="px-4 py-2.5 flex items-center justify-between gap-3 border-b border-surface-border shrink-0">
        <span className="text-sm font-semibold text-gray-800">{title}</span>
        <span className="flex items-center gap-3">{extra}{to && <Link to={to} className={SMALL_LINK}>{linkLabel}</Link>}</span>
      </div>
      <div className={`${bodyClass} flex-1 min-h-0 overflow-auto max-h-[280px] text-sm`}>{children}</div>
    </div>
  )
}

const Stat = ({ label, children }) => (
  <div className="flex justify-between gap-3 text-xs"><span className="text-gray-500">{label}</span><span className="text-gray-800 font-medium text-right">{children ?? '—'}</span></div>
)

function Bar({ pct, warn }) {
  return <div className="h-1.5 bg-gray-100 rounded-full overflow-hidden"><div className={`h-full ${warn ? 'bg-amber-500' : 'bg-brand-blue'}`} style={{ width: `${Math.min(100, pct)}%` }} /></div>
}

function Kpi({ value, label, to }) {
  const navigate = useNavigate()
  return (
    <button type="button" onClick={() => to && navigate(to)} className="text-left bg-white rounded-lg border border-surface-border px-3 py-2.5 hover:border-brand-blue hover:bg-brand-blue/5 transition-colors">
      <p className="text-xl font-semibold text-gray-900 leading-tight">{value}</p>
      <p className="text-xs text-gray-500 mt-0.5 truncate">{label}</p>
    </button>
  )
}

// Overview preview of the Tower Grid: one column per tower, one dot per floor.
function MiniGrid({ model }) {
  if (model.towers.length === 0) return <p className="text-sm text-gray-400">No towers defined yet.</p>
  const dot = cell => {
    if (!cell) return null
    if (cell.mounted.length) return <span className="inline-block w-3 h-3 rounded-sm bg-brand-blue" title="FAT mounted" />
    if (cell.uncovered) return <span className="inline-block w-3 h-3 rounded-full bg-red-500" title="Units, not covered by any FAT" />
    if (cell.servedBy.length) return <span className="inline-block w-3 h-3 rounded-full bg-emerald-500" title="Covered by a FAT" />
    return <span className="inline-block w-2 h-2 rounded-full border border-gray-300" title="No units" />
  }
  return (
    <div>
      <div className="inline-grid gap-x-4 gap-y-1 items-center" style={{ gridTemplateColumns: `2rem repeat(${model.towers.length}, minmax(2.5rem, auto))` }}>
        <span />
        {model.towers.map(t => <span key={t.tower.id} className="font-mono text-xs font-bold text-gray-700 text-center">{t.tower.code}</span>)}
        {model.floorCodes.map(code => (
          <Fragment key={code}>
            <span className="font-mono text-[10px] text-gray-400">{code}</span>
            {model.towers.map(t => <span key={t.tower.id} className="flex justify-center">{dot(t.cells.get(code))}</span>)}
          </Fragment>
        ))}
      </div>
      <div className="flex flex-wrap gap-3 mt-3 text-[10px] text-gray-500">
        <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm bg-brand-blue" />FAT</span>
        <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />Covered</span>
        <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-red-500" />Uncovered</span>
        <span className="inline-flex items-center gap-1"><span className="w-2 h-2 rounded-full border border-gray-300" />Empty</span>
      </div>
    </div>
  )
}

// Project team (spec §7.4): drives scoping for users without the all-projects permission. Editable with editProject.
function ProjectTeamCard({ project, canEdit }) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState([])
  const [error, setError] = useState('')
  const team = project.team ?? []
  const users = getActiveUsers()
  const start = () => { setDraft(team.map(t => ({ ...t }))); setError(''); setEditing(true) }
  const save = () => {
    if (!assertFtthPerm('editProject', 'edit the project team')) return
    try { setProjectTeam(project.id, draft); setEditing(false) } catch (e) { setError(e.message) }
  }
  const pick = (i, userId) => {
    const u = users.find(x => x.id === userId)
    setDraft(d => d.map((t, k) => (k === i ? { ...t, userId, name: u?.name ?? '' } : t)))
  }
  return (
    <Panel title={<span className="inline-flex items-center gap-1.5"><Users size={13} />Project team</span>}
      extra={canEdit && !editing && <button type="button" onClick={start} className={SMALL_LINK}>Edit team</button>} bodyClass="px-4 py-2 space-y-1">
      {!editing && team.length === 0 && <p className="text-sm text-gray-400">No one is assigned. Only users who can view all projects see this project.</p>}
      {!editing && team.slice(0, 5).map((t, i) => (
        <div key={i} className="flex justify-between text-sm py-0.5"><span className="text-gray-800">{t.name}</span><span className="text-xs text-gray-500">{t.role}</span></div>
      ))}
      {!editing && team.length > 5 && <p className="text-xs text-gray-400">+{team.length - 5} more</p>}
      {editing && draft.map((t, i) => (
        <div key={i} className="flex gap-2 items-center">
          <div className="flex-1"><Select value={t.userId ?? ''} onChange={e => pick(i, e.target.value)}><option value="">Select user…</option>{users.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}</Select></div>
          <div className="w-36"><Select value={t.role} onChange={e => setDraft(d => d.map((x, k) => (k === i ? { ...x, role: e.target.value } : x)))}>{TEAM_ROLES.map(r => <option key={r}>{r}</option>)}</Select></div>
          <button type="button" aria-label="Remove member" className="text-gray-400 hover:text-red-600" onClick={() => setDraft(d => d.filter((_, k) => k !== i))}><Trash2 size={14} /></button>
        </div>
      ))}
      {editing && (
        <div className="flex items-center gap-2 pt-1">
          <Button size="xs" variant="secondary" icon={<Plus size={12} />} onClick={() => setDraft(d => [...d, { userId: '', name: '', role: 'Planner' }])}>Add</Button>
          {error && <span className="text-xs text-red-600">{error}</span>}
          <span className="ml-auto flex gap-2"><Button size="xs" variant="secondary" onClick={() => setEditing(false)}>Cancel</Button><Button size="xs" onClick={save}>Save</Button></span>
        </div>
      )}
    </Panel>
  )
}

const Def = ({ label, children }) => (
  <div className="min-w-0"><p className="text-[11px] text-gray-400">{label}</p><p className="text-sm text-gray-800 break-words">{children || '—'}</p></div>
)

function LinkChip({ to, icon: Icon, children }) {
  return (
    <Link to={to} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border border-surface-border text-xs text-brand-blue hover:border-brand-blue hover:bg-brand-blue/5 transition-colors">
      <Icon size={12} /> {children}
    </Link>
  )
}

export default function FtthOverviewTab({ project, canNet, canDesign, canEdit, canImport }) {
  const [detailsOpen, setDetailsOpen] = useState(false)
  const [allStages, setAllStages] = useState(false)

  const base = `/ftth/projects/${project.id}`
  const capacity = getProjectCapacity(project.id)
  const fatSum = getProjectFatSummary(project.id)
  const gridModel = buildGridModel(project.id)
  const area = project.areaRef ?? {}
  const areaText = [area.locality, area.area, area.district, area.state].filter(Boolean).join(', ')
  const siteProject = project.siteProjectId ? getSiteProject(project.siteProjectId) : null
  const pop = project.homePopId ? getPOP(project.homePopId) : null
  const hSite = project.hierarchySiteId ? hierarchyStore.getSites().find(s => s.id === project.hierarchySiteId) : null

  // Network-only figures are computed only when the role may see them.
  const pons = canNet ? getPonSummaries(project.id).filter(p => p.s1).sort((a, b) => b.pct - a.pct) : []
  const budget = canNet ? getBudgetSummary(project.id) : null
  const passive = canNet ? getPassiveSummary(project.id) : null
  const quality = canNet ? getDataQuality(project.id) : null
  const val = canNet ? validateProject(project.id).counts : null

  const hp = capacity.hp > 0 ? capacity.hp : (Number(project.totalHP) || 0)
  const summary = [project.category, project.developer, [area.locality, getCityName(project.cityCode)].filter(Boolean).join(', '), project.rfsDate ? `RFS ${formatDate(project.rfsDate)}` : ''].filter(Boolean).join(' · ')
  const stages = [...project.stageHistory].reverse()
  const shownStages = allStages ? stages : stages.slice(0, 4)
  const busiest = pons[0]

  return (
    <div className="p-6 space-y-6">
      {/* 1. KPI strip */}
      <div className={`grid grid-cols-2 md:grid-cols-4 gap-3 ${canNet ? 'xl:grid-cols-8' : 'xl:grid-cols-6'}`}>
        <Kpi value={hp.toLocaleString('en-IN')} label={`Homes passed${Number(project.totalHP) ? ` · planned ${Number(project.totalHP).toLocaleString('en-IN')}` : ''}`} to={`${base}/tower-grid`} />
        <Kpi value={`${capacity.penetrationPct}%`} label={`Connected · ${capacity.connected} homes`} to={`${base}/tower-grid`} />
        <Kpi value={fatSum.fats} label="FATs" to={canNet ? `${base}/fats-ports` : `${base}/tower-grid`} />
        <Kpi value={`${fatSum.utilPct}%`} label={`Ports used · ${fatSum.used}/${fatSum.totalPorts}`} to={canNet ? `${base}/fats-ports` : `${base}/tower-grid`} />
        <Kpi value={fatSum.free} label="Free ports" to={canNet ? `${base}/fats-ports` : `${base}/tower-grid`} />
        {canNet ? (
          <>
            <Kpi value={busiest ? `${busiest.pct}%` : '—'} label={busiest ? `Busiest PON · ${busiest.label}` : 'Busiest PON'} to={`${base}/network?sub=olt`} />
            <Kpi value={<span><span className="text-green-700">{budget.counts.Pass}</span> · <span className="text-orange-600">{budget.counts.Marginal}</span> · <span className="text-red-600">{budget.counts.Fail}</span></span>} label="Power budget P · M · F" to={`${base}/network?sub=trace`} />
            <Kpi value={<span className={val.block ? 'text-red-600' : ''}>{val.block}</span>} label="Blocking validation" to={`${base}/validation`} />
          </>
        ) : (
          <Kpi value={capacity.leads} label="Leads in pipeline" to={`${base}/tower-grid`} />
        )}
      </div>

      {/* 2. Health cards */}
      <div className={`grid grid-cols-1 md:grid-cols-2 gap-4 items-stretch ${canNet ? 'xl:grid-cols-3' : ''}`}>
        <Panel title="FAT usage" to={canNet ? `${base}/fats-ports` : null}>
          <Stat label="Ports used / total">{fatSum.used} / {fatSum.totalPorts} ({fatSum.utilPct}%)</Stat>
          <Bar pct={fatSum.utilPct} warn={fatSum.utilPct >= 80} />
          {canNet ? (
            <>
              <Stat label="Free · Faulty">{fatSum.free} · {fatSum.faulty}</Stat>
              <Stat label="FATs at warning (≥ 80%)">{fatSum.fatsWarn}</Stat>
              <Stat label="Drops over limit">{fatSum.dropsOver}</Stat>
            </>
          ) : <Stat label="Free ports">{fatSum.free}</Stat>}
        </Panel>

        {!canNet && (
          <Panel title="Connections" to={`${base}/tower-grid`} linkLabel="Tower Grid →">
            <Stat label="Connected homes">{capacity.byStatus.Connected ?? 0}</Stat>
            <Stat label="Leads">{capacity.byStatus.Lead ?? 0}</Stat>
            <Stat label="Passed (available)">{capacity.byStatus.Passed ?? 0}</Stat>
            <Stat label="Disconnected">{capacity.byStatus.Disconnected ?? 0}</Stat>
          </Panel>
        )}

        {canNet && (
          <>
            <Panel title="PON utilisation" to={`${base}/network?sub=olt`}>
              {pons.length === 0 && <p className="text-sm text-gray-400">No S1 splitter is attached to a PON yet.</p>}
              {pons.slice(0, 3).map(p => (
                <div key={p.ponPortId} className="space-y-1">
                  <div className="flex justify-between text-xs text-gray-800"><span className="truncate">{p.label}</span><span className="text-gray-500 shrink-0">{p.used}/{p.effective} ({p.pct}%)</span></div>
                  <Bar pct={p.pct} warn={p.pct >= 80} />
                </div>
              ))}
              {pons.length > 3 && <p className="text-xs text-gray-400">+{pons.length - 3} more</p>}
            </Panel>

            <Panel title="Power budget" to={`${base}/network?sub=trace`}
              extra={canDesign && <Link to={`${base}/network?sub=trace&settings=1`} className={SMALL_LINK}>Optical settings →</Link>}>
              <Stat label="Pass / Marginal / Fail"><span><span className="text-green-700">{budget.counts.Pass}</span> / <span className="text-orange-600">{budget.counts.Marginal}</span> / <span className="text-red-600 font-medium">{budget.counts.Fail}</span></span></Stat>
              {budget.worst.filter(w => w.trace.budget.result !== 'Pass').slice(0, 2).map(w => (
                <div key={w.fat.id} className="flex justify-between gap-2 text-xs">
                  <Link to={`${base}/network?sub=trace&fat=${w.fat.id}`} className="text-brand-blue hover:underline shrink-0">{w.fat.shortLabel}</Link>
                  <span className="text-gray-500 text-right truncate">{w.trace.missing[0] ?? `${w.trace.budget.marginDb.toFixed(1)} dB margin`} · {w.trace.budget.result}</span>
                </div>
              ))}
              {budget.worst.every(w => w.trace.budget.result === 'Pass') && <p className="text-xs text-gray-400">All FATs are within budget.</p>}
            </Panel>

            <DesignCard project={project} compact />
            <ValidationCard project={project} compact />

            <Panel title="Passive plant" to={`${base}/network?sub=passive`}>
              <Stat label="Frames (ODF / FMS)">{passive.frames}</Stat>
              <Stat label="Cables">{passive.cables}</Stat>
              <Stat label="Cores used / total">{passive.used} / {passive.cores} ({passive.usedPct}%)</Stat>
              <Stat label="Faulty cores"><span className={passive.faulty ? 'text-red-600' : ''}>{passive.faulty}</span></Stat>
            </Panel>

            <Panel title="Data quality" to={`${base}/fats-ports?unverified=1`} linkLabel="Unverified →">
              <Stat label="FATs verified">{quality.fatVerified} / {quality.fatTotal} ({quality.fatPct}%)</Stat>
              <Stat label="Used ports verified">{quality.portVerified} / {quality.portTotal} ({quality.portPct}%)</Stat>
              <Stat label="Unmatched import rows">{quality.unmatched}</Stat>
              {canImport && <Link to={`${base}/import`} className={`${SMALL_LINK} inline-block pt-0.5`}>Open import →</Link>}
            </Panel>
          </>
        )}
      </div>

      {/* 3. Visuals row */}
      <div className={`grid grid-cols-1 gap-4 ${canNet ? 'xl:grid-cols-3' : ''}`}>
        <Panel title="Tower grid" to={`${base}/tower-grid`} linkLabel="Open Tower Grid →" bodyClass="px-4 py-3 h-72 max-h-none">
          <MiniGrid model={gridModel} />
        </Panel>
        {canNet && (
          <>
            <Panel title="Map" bodyClass="p-2 h-72 max-h-none"><ProjectMapCard project={project} /></Panel>
            <Panel title="Network drawings" bodyClass="p-2 h-72 max-h-none"><DrawingThumbnails project={project} /></Panel>
          </>
        )}
      </div>

      {/* 4. Project details (collapsed by default) */}
      <div className="rounded-lg border border-surface-border bg-white">
        <button type="button" onClick={() => setDetailsOpen(o => !o)} className="w-full px-4 py-3 flex items-center gap-2 text-left" aria-expanded={detailsOpen}>
          {detailsOpen ? <ChevronDown size={16} className="text-gray-400" /> : <ChevronRight size={16} className="text-gray-400" />}
          <span className="text-sm font-semibold text-gray-800">Project details</span>
          <span className="text-xs text-gray-500 truncate">{summary}</span>
        </button>
        {detailsOpen && (
          <div className="px-4 pb-4 pt-1 border-t border-surface-border space-y-4">
            <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-x-6 gap-y-3 pt-3">
              <Def label="Code"><span className="font-mono">{project.code}</span></Def>
              <Def label="Name">{project.name}</Def>
              <Def label="City">{getCityName(project.cityCode)} ({project.cityCode})</Def>
              <Def label="Category">{project.category}</Def>
              <Def label="Developer">{project.developer}</Def>
              <Def label="Services">{project.services}</Def>
              <Def label="Planned HP">{(Number(project.totalHP) || 0).toLocaleString('en-IN')}</Def>
              <Def label="Actual HP (units)">{capacity.hp.toLocaleString('en-IN')}</Def>
              <Def label="RFS date">{project.rfsDate ? formatDate(project.rfsDate) : ''}</Def>
              <Def label="Legacy name">{project.legacyName}</Def>
              <Def label="Notes">{project.notes}</Def>
            </div>
            <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-x-6 gap-y-3 border-t border-surface-border pt-3">
              <Def label="Address">{project.address}</Def>
              <Def label="Area">{areaText}</Def>
              <Def label="Coordinates">{project.geo?.lat != null && project.geo?.lng != null ? `${project.geo.lat}, ${project.geo.lng}` : ''}</Def>
            </div>
          </div>
        )}
      </div>

      {/* 5. Bottom row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-stretch">
        <ProjectTeamCard project={project} canEdit={canEdit} />
        <Panel title="Links" bodyClass="px-4 py-3">
          <div className="flex flex-wrap gap-2">
            {siteProject && <LinkChip to={`/projects/site/${siteProject.id}`} icon={FolderKanban}>Site Project: {siteProject.name}</LinkChip>}
            {pop && <LinkChip to={`/network/pops/${pop.id}`} icon={MapPin}>Home POP: {pop.name}</LinkChip>}
            {hSite && <LinkChip to={`/network/hierarchy/sites/${hSite.id}`} icon={Layers}>Hierarchy Site: {hSite.name}</LinkChip>}
            {!siteProject && !pop && !hSite && <p className="text-sm text-gray-400">No linked Site Project, POP or hierarchy site.</p>}
          </div>
        </Panel>
        <Panel title="Stage history" extra={stages.length > 4 && <button type="button" onClick={() => setAllStages(a => !a)} className={SMALL_LINK}>{allStages ? 'Show less' : `Show all (${stages.length})`}</button>}>
          <ol className="space-y-2">
            {shownStages.map((h, i) => (
              <li key={`${h.at}-${i}`} className="flex gap-2.5">
                <span className="mt-1.5 w-2 h-2 rounded-full bg-brand-blue shrink-0" />
                <div className="min-w-0">
                  <p className="text-sm font-medium text-gray-800 leading-tight">{h.stage} <span className="text-xs font-normal text-gray-400">{formatDateTime(h.at)} · {h.by}</span></p>
                  {h.note && <p className="text-xs text-gray-600 truncate" title={h.note}>{h.note}</p>}
                </div>
              </li>
            ))}
          </ol>
        </Panel>
      </div>
    </div>
  )
}
