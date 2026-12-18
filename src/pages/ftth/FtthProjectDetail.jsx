import { useState, useEffect, Fragment } from 'react'
import ProjectMapCard from '../../components/ftth/map/ProjectMapCard'
import DrawingThumbnails from '../../components/ftth/drawings/DrawingThumbnails'
import { useParams, useNavigate, Link } from 'react-router-dom'
import { ArrowLeft, Pencil, ChevronRight, Check, FolderKanban, MapPin, Layers, Construction, FileSpreadsheet, BarChart2 } from 'lucide-react'
import Button from '../../components/ui/Button'
import Badge from '../../components/ui/Badge'
import Modal from '../../components/ui/Modal'
import { FormField, Textarea } from '../../components/ui/FormInputs'
import {
  getFtthProject, subscribeFtth, setLifecycleStage, getCityName, LIFECYCLE_STAGES,
  getProjectCapacity, getProjectFatSummary, getDataQuality, getPonSummaries, getPassiveSummary, getBudgetSummary,
} from '../../data/ftthStore'
import { getSiteProject } from '../../data/projectStore'
import { getPOP } from '../../data/popStore'
import hierarchyStore from '../../data/hierarchyStore'
import { getCurrentUser } from '../../data/sessionStore'
import { useMicroPermission } from '../../data/rolesStore'
import FtthTowersTab from './FtthTowersTab'
import FtthFatsTab from './FtthFatsTab'
import FtthTowerGridTab from './FtthTowerGridTab'
import FtthNetworkTab from './FtthNetworkTab'
import FtthPowerSettingsCard from './FtthPowerSettingsCard'
import FtthValidationTab from './FtthValidationTab'
import FtthBomTab from './FtthBomTab'
import FtthHistoryTab from './FtthHistoryTab'
import { DesignCard, ValidationCard, DesignToast, DesignGate } from './FtthDesignUi'
import { buildGridModel } from './towerGridModel'
import { STAGE_BADGE, SERVICES_BADGE, formatDate, formatDateTime } from './ftthShared'

const TABS = [
  { label: 'Overview',        slug: 'overview' },
  { label: 'Tower Grid',      slug: 'tower-grid' },
  { label: 'Towers & Units',  slug: 'towers-units' },
  { label: 'FATs & Ports',    slug: 'fats-ports' },
  { label: 'Network',         slug: 'network' },
  { label: 'Validation',      slug: 'validation' },
  { label: 'BoM & Materials', slug: 'bom' },
  { label: 'Documents',       slug: 'documents' },
  { label: 'History',         slug: 'history' },
]

function InfoRow({ label, children }) {
  return (
    <div className="flex items-start gap-6 px-5 py-3">
      <span className="text-xs text-gray-500 w-40 shrink-0 pt-0.5">{label}</span>
      <span className="text-sm text-gray-800 min-w-0">{children || '—'}</span>
    </div>
  )
}

function LinkChip({ to, icon: Icon, children }) {
  return (
    <Link to={to} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border border-surface-border text-xs text-brand-blue hover:border-brand-blue hover:bg-brand-blue/5 transition-colors">
      <Icon size={12} /> {children}
    </Link>
  )
}

function StageStepper({ current }) {
  const idx = LIFECYCLE_STAGES.indexOf(current)
  return (
    <div className="overflow-x-auto">
      <ol className="flex items-center min-w-max gap-1">
        {LIFECYCLE_STAGES.map((stage, i) => {
          const done = i < idx
          const active = i === idx
          return (
            <li key={stage} className="flex items-center gap-1">
              <div className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium border ${
                active ? 'bg-brand-blue text-white border-brand-blue'
                  : done ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  : 'bg-white text-gray-400 border-surface-border'
              }`}>
                {done ? <Check size={12} /> : <span className="text-[10px] opacity-70">{i + 1}</span>}
                {stage}
              </div>
              {i < LIFECYCLE_STAGES.length - 1 && <ChevronRight size={12} className="text-gray-300 shrink-0" />}
            </li>
          )
        })}
      </ol>
    </div>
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
    <div className="rounded-lg border border-surface-border p-3 overflow-auto max-h-72">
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

function ComingNext({ title }) {
  return (
    <div className="py-16 text-center">
      <Construction size={32} className="mx-auto mb-2 text-gray-200" />
      <p className="text-sm font-medium text-gray-500">{title}</p>
      <p className="text-xs text-gray-400 mt-1">Coming in the next step</p>
    </div>
  )
}

export default function FtthProjectDetail() {
  const { id, tab } = useParams()
  const navigate = useNavigate()
  const canView = useMicroPermission('FTTH', 'viewProjects')
  const canEdit = useMicroPermission('FTTH', 'editProject')
  const canImport = useMicroPermission('FTTH', 'importData')
  const canReports = useMicroPermission('FTTH', 'reports')
  const canReportsSales = useMicroPermission('FTTH', 'reportsSales')
  const canDesign = useMicroPermission('FTTH', 'design')

  const [, forceRerender] = useState(0)
  useEffect(() => subscribeFtth(() => forceRerender(n => n + 1)), [])

  const [stageModalOpen, setStageModalOpen] = useState(false)
  const [stageNote, setStageNote] = useState('')
  const [stageError, setStageError] = useState('')

  const project = getFtthProject(id)
  const activeSlug = TABS.some(t => t.slug === tab) ? tab : 'overview'

  if (!canView) {
    return <div className="p-6"><p className="text-sm text-gray-500">You don't have permission to view FTTH projects.</p></div>
  }
  if (!project) {
    return (
      <div className="p-6">
        <Link to="/ftth/projects" className="text-sm text-brand-blue hover:underline">← FTTH Projects</Link>
        <p className="text-sm text-gray-500 mt-3">Project not found.</p>
      </div>
    )
  }

  const stageIdx = LIFECYCLE_STAGES.indexOf(project.lifecycleStage)
  const nextStage = stageIdx >= 0 && stageIdx < LIFECYCLE_STAGES.length - 1 ? LIFECYCLE_STAGES[stageIdx + 1] : null

  const siteProject = project.siteProjectId ? getSiteProject(project.siteProjectId) : null
  const pop = project.homePopId ? getPOP(project.homePopId) : null
  const hSite = project.hierarchySiteId ? hierarchyStore.getSites().find(s => s.id === project.hierarchySiteId) : null

  function confirmStageMove() {
    try {
      setLifecycleStage(project.id, nextStage, { by: getCurrentUser()?.name ?? 'System', note: stageNote })
    } catch (e) { setStageError(e.message); return }
    setStageError('')
    setStageModalOpen(false)
    setStageNote('')
  }

  const capacity = getProjectCapacity(project.id)
  const fatSum = getProjectFatSummary(project.id)
  const quality = getDataQuality(project.id)
  const passive = getPassiveSummary(project.id)
  const budget = getBudgetSummary(project.id)
  const busiestPons = getPonSummaries(project.id).filter(p => p.s1).sort((a, b) => b.pct - a.pct).slice(0, 3)
  const gridModel = buildGridModel(project.id)
  const area = project.areaRef ?? {}
  const areaText = [area.locality, area.area, area.district, area.state].filter(Boolean).join(', ')

  return (
    <div className="p-6 space-y-5">
      {/* Header */}
      <div className="bg-white rounded-xl border border-surface-border shadow-card overflow-hidden">
        <div className="h-1.5 bg-gradient-to-r from-navy via-brand-blue to-brand-orange" />
        <div className="px-6 pt-3 pb-3 flex items-center gap-1.5 text-[12px]">
          <button onClick={() => navigate('/ftth/projects')} className="text-gray-400 hover:underline transition-colors">FTTH Projects</button>
          <span className="text-gray-300">›</span>
          <span className="text-gray-500 truncate">{project.code}</span>
        </div>
        <div className="border-t border-surface-border" />
        <div className="p-6 space-y-5">
          <div className="flex items-start justify-between gap-4 flex-wrap">
            <div>
              <div className="flex flex-wrap items-center gap-2 mb-1">
                <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-bold bg-gray-100 text-gray-700 font-mono">{project.code}</span>
                <h1 className="text-xl font-bold text-gray-900">{project.name}</h1>
                <Badge variant="slate" size="sm">{project.category}</Badge>
                <Badge variant={SERVICES_BADGE[project.services] ?? 'gray'} size="sm">{project.services}</Badge>
                <Badge variant={STAGE_BADGE[project.lifecycleStage] ?? 'gray'} dot size="sm">{project.lifecycleStage}</Badge>
              </div>
              <p className="text-sm text-gray-500">
                {[project.developer, getCityName(project.cityCode)].filter(Boolean).join(' · ')}
                {' · '}{(capacity.hp > 0 ? capacity.hp : (Number(project.totalHP) || 0)).toLocaleString('en-IN')} homes passed
                {project.rfsDate ? ` · RFS ${formatDate(project.rfsDate)}` : ''}
              </p>
            </div>
            <div className="flex items-center gap-2">
              {(canReports || canReportsSales) && (
                <Button variant="secondary" size="sm" icon={<BarChart2 size={13} />} onClick={() => navigate(`/ftth/reports?project=${project.id}`)}>Reports</Button>
              )}
              {canImport && (
                <Button variant="secondary" size="sm" icon={<FileSpreadsheet size={13} />} onClick={() => navigate(`/ftth/projects/${project.id}/import`)}>Import from Excel</Button>
              )}
              {canEdit && (
                <Button variant="secondary" size="sm" icon={<Pencil size={13} />} onClick={() => navigate(`/ftth/projects/${project.id}/edit`)}>Edit</Button>
              )}
              {canEdit && nextStage && (
                <Button size="sm" iconRight={<ChevronRight size={14} />} onClick={() => { setStageNote(''); setStageModalOpen(true) }}>
                  Move to next stage
                </Button>
              )}
            </div>
          </div>
          <StageStepper current={project.lifecycleStage} />
        </div>
      </div>

      {/* Tabs */}
      <div className="bg-white rounded-xl border border-surface-border shadow-card overflow-hidden">
        <div className="flex overflow-x-auto border-b border-surface-border">
          {TABS.map(t => (
            <button
              key={t.slug}
              onClick={() => navigate(`/ftth/projects/${project.id}/${t.slug}`)}
              className={`px-4 py-3 text-sm font-medium whitespace-nowrap border-b-2 -mb-px transition-colors ${
                activeSlug === t.slug ? 'border-brand-blue text-brand-blue' : 'border-transparent text-gray-500 hover:text-gray-700'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {activeSlug === 'overview' && (
          <div className="p-6 grid grid-cols-1 xl:grid-cols-2 gap-6 items-start">
            <div className="space-y-6">
              <div>
                <h3 className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">Basics</h3>
                <div className="rounded-lg border border-surface-border divide-y divide-surface-border">
                  <InfoRow label="Code"><span className="font-mono">{project.code}</span></InfoRow>
                  <InfoRow label="Name">{project.name}</InfoRow>
                  <InfoRow label="City">{getCityName(project.cityCode)} ({project.cityCode})</InfoRow>
                  <InfoRow label="Category">{project.category}</InfoRow>
                  <InfoRow label="Developer">{project.developer}</InfoRow>
                  <InfoRow label="Services">{project.services}</InfoRow>
                  <InfoRow label="Planned HP">{(Number(project.totalHP) || 0).toLocaleString('en-IN')}</InfoRow>
                  <InfoRow label="Actual HP (units)">{capacity.hp.toLocaleString('en-IN')}</InfoRow>
                  <InfoRow label="RFS date">{project.rfsDate ? formatDate(project.rfsDate) : ''}</InfoRow>
                  <InfoRow label="Legacy name">{project.legacyName}</InfoRow>
                  <InfoRow label="Notes">{project.notes}</InfoRow>
                </div>
              </div>
              <div>
                <h3 className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">Location</h3>
                <div className="rounded-lg border border-surface-border divide-y divide-surface-border">
                  <InfoRow label="Address">{project.address}</InfoRow>
                  <InfoRow label="Area">{areaText}</InfoRow>
                  <InfoRow label="Coordinates">{project.geo?.lat != null && project.geo?.lng != null ? `${project.geo.lat}, ${project.geo.lng}` : ''}</InfoRow>
                </div>
              </div>
            </div>

            <div className="space-y-6">
              <div>
                <h3 className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">Tower grid</h3>
                <MiniGrid model={gridModel} />
                <Link to={`/ftth/projects/${project.id}/tower-grid`} className="inline-block mt-2 text-xs text-brand-blue hover:underline">Open Tower Grid →</Link>
              </div>
              <div>
                <h3 className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">Network drawings</h3>
                <DrawingThumbnails project={project} />
              </div>
              <div>
                <h3 className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">Map</h3>
                <ProjectMapCard project={project} />
              </div>
              <div>
                <h3 className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">FAT usage</h3>
                <div className="rounded-lg border border-surface-border divide-y divide-surface-border">
                  <InfoRow label="FATs">{fatSum.fats}</InfoRow>
                  <InfoRow label="Ports used / total">{fatSum.used} / {fatSum.totalPorts} ({fatSum.utilPct}%)</InfoRow>
                  <InfoRow label="Free · Faulty">{fatSum.free} · {fatSum.faulty}</InfoRow>
                  <InfoRow label="FATs at warning">{fatSum.fatsWarn}</InfoRow>
                  <InfoRow label="Drops over limit">{fatSum.dropsOver}</InfoRow>
                  <div className="px-5 py-2.5">
                    <Link to={`/ftth/projects/${project.id}/fats-ports`} className="text-xs text-brand-blue hover:underline">Open FATs &amp; Ports →</Link>
                  </div>
                </div>
              </div>
              <div>
                <h3 className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">PON utilisation</h3>
                <div className="rounded-lg border border-surface-border divide-y divide-surface-border">
                  {busiestPons.length === 0 && <p className="px-5 py-3 text-sm text-gray-400">No S1 splitter is attached to a PON yet.</p>}
                  {busiestPons.map(p => (
                    <div key={p.ponPortId} className="px-5 py-2.5">
                      <div className="flex justify-between text-sm text-gray-800"><span>{p.label}</span><span className="text-xs text-gray-500">{p.used}/{p.effective} used ({p.pct}%)</span></div>
                      <div className="h-1.5 bg-gray-100 rounded-full mt-1.5 overflow-hidden"><div className={`h-full ${p.pct >= 80 ? 'bg-amber-500' : 'bg-brand-blue'}`} style={{ width: `${Math.min(100, p.pct)}%` }} /></div>
                    </div>
                  ))}
                  <div className="px-5 py-2.5"><Link to={`/ftth/projects/${project.id}/network`} className="text-xs text-brand-blue hover:underline">Open Network →</Link></div>
                </div>
              </div>
              <div>
                <h3 className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">Passive plant</h3>
                <div className="rounded-lg border border-surface-border divide-y divide-surface-border">
                  <InfoRow label="Frames (ODF / FMS)">{passive.frames}</InfoRow>
                  <InfoRow label="Cables">{passive.cables}</InfoRow>
                  <InfoRow label="Cores used / total">{passive.used} / {passive.cores} ({passive.usedPct}%)</InfoRow>
                  <InfoRow label="Faulty cores"><span className={passive.faulty ? 'text-red-600 font-medium' : ''}>{passive.faulty}</span></InfoRow>
                  <div className="px-5 py-2.5"><Link to={`/ftth/projects/${project.id}/network?sub=passive`} className="text-xs text-brand-blue hover:underline">Open Passive plant →</Link></div>
                </div>
              </div>
              <DesignCard project={project} />
              <ValidationCard project={project} />
              <div>
                <h3 className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">Power budget</h3>
                <div className="rounded-lg border border-surface-border divide-y divide-surface-border">
                  <InfoRow label="Pass / Marginal / Fail"><span><span className="text-green-700">{budget.counts.Pass}</span> / <span className="text-orange-600">{budget.counts.Marginal}</span> / <span className="text-red-600 font-medium">{budget.counts.Fail}</span></span></InfoRow>
                  {budget.worst.filter(w => w.trace.budget.result !== 'Pass').map(w => (
                    <div key={w.fat.id} className="px-5 py-2 text-xs flex justify-between gap-2">
                      <Link to={`/ftth/projects/${project.id}/network?sub=trace&fat=${w.fat.id}`} className="text-brand-blue hover:underline">{w.fat.shortLabel}</Link>
                      <span className="text-gray-500 text-right">{w.trace.missing[0] ?? `${w.trace.budget.marginDb.toFixed(1)} dB margin`} · {w.trace.budget.result}</span>
                    </div>
                  ))}
                  <div className="px-5 py-2.5"><Link to={`/ftth/projects/${project.id}/network?sub=trace`} className="text-xs text-brand-blue hover:underline">Open Trace &amp; budget →</Link></div>
                </div>
              </div>
              <FtthPowerSettingsCard canDesign={canDesign} />
              <div>
                <h3 className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">Data quality</h3>
                <div className="rounded-lg border border-surface-border divide-y divide-surface-border">
                  <InfoRow label="FATs verified">{quality.fatVerified} / {quality.fatTotal} ({quality.fatPct}%)</InfoRow>
                  <InfoRow label="Used ports verified">{quality.portVerified} / {quality.portTotal} ({quality.portPct}%)</InfoRow>
                  <InfoRow label="Unmatched import rows">{quality.unmatched}</InfoRow>
                  <div className="px-5 py-2.5 flex gap-4">
                    <Link to={`/ftth/projects/${project.id}/fats-ports?unverified=1`} className="text-xs text-brand-blue hover:underline">Show unverified FATs →</Link>
                    {canImport && <Link to={`/ftth/projects/${project.id}/import`} className="text-xs text-brand-blue hover:underline">Open import →</Link>}
                  </div>
                </div>
              </div>
              <div>
                <h3 className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">Links</h3>
                <div className="flex flex-wrap gap-2">
                  {siteProject && <LinkChip to={`/projects/site/${siteProject.id}`} icon={FolderKanban}>Site Project: {siteProject.name}</LinkChip>}
                  {pop && <LinkChip to={`/network/pops/${pop.id}`} icon={MapPin}>Home POP: {pop.name}</LinkChip>}
                  {hSite && <LinkChip to={`/network/hierarchy/sites/${hSite.id}`} icon={Layers}>Hierarchy Site: {hSite.name}</LinkChip>}
                  {!siteProject && !pop && !hSite && <p className="text-sm text-gray-400">No linked Site Project, POP or hierarchy site.</p>}
                </div>
              </div>
              <div>
                <h3 className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">Stage history</h3>
                <ol className="space-y-3">
                  {[...project.stageHistory].reverse().map((h, i) => (
                    <li key={`${h.at}-${i}`} className="flex gap-3">
                      <span className="mt-1.5 w-2 h-2 rounded-full bg-brand-blue shrink-0" />
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-gray-800">{h.stage}</p>
                        <p className="text-xs text-gray-400">{formatDateTime(h.at)} · {h.by}</p>
                        {h.note && <p className="text-xs text-gray-600 mt-0.5">{h.note}</p>}
                      </div>
                    </li>
                  ))}
                </ol>
              </div>
            </div>
          </div>
        )}
        {activeSlug === 'tower-grid' && <FtthTowerGridTab project={project} />}
        {activeSlug === 'towers-units' && <FtthTowersTab project={project} />}
        {activeSlug === 'fats-ports' && <DesignGate project={project}><FtthFatsTab project={project} /></DesignGate>}
        {activeSlug === 'network' && <DesignGate project={project}><FtthNetworkTab project={project} /></DesignGate>}
        {activeSlug === 'validation' && <FtthValidationTab project={project} />}
        {activeSlug === 'bom' && <FtthBomTab project={project} />}
        {activeSlug === 'documents' && <ComingNext title="Project documents" />}
        {activeSlug === 'history' && <FtthHistoryTab project={project} />}
        <DesignToast projectId={project.id} />
      </div>

      <Modal
        isOpen={stageModalOpen}
        onClose={() => setStageModalOpen(false)}
        title="Move to next stage"
        size="sm"
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={() => setStageModalOpen(false)}>Cancel</Button>
            <Button size="sm" onClick={confirmStageMove}>Move to {nextStage}</Button>
          </>
        }
      >
        <div className="space-y-3">
          <p className="text-sm text-gray-600">
            <span className="font-medium">{project.lifecycleStage}</span> → <span className="font-medium">{nextStage}</span>
          </p>
          {stageError && <p className="text-sm text-red-600">{stageError}</p>}
          <FormField label="Note (optional)">
            <Textarea rows={3} value={stageNote} onChange={e => setStageNote(e.target.value)} placeholder="e.g. Design approved by society committee" />
          </FormField>
        </div>
      </Modal>
    </div>
  )
}
