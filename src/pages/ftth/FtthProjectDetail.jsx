import { useState, useEffect } from 'react'
import { useParams, useNavigate, Link } from 'react-router-dom'
import { Pencil, ChevronRight, Check, Construction, FileSpreadsheet, BarChart2, Lock } from 'lucide-react'
import Button from '../../components/ui/Button'
import Badge from '../../components/ui/Badge'
import Modal from '../../components/ui/Modal'
import { FormField, Textarea } from '../../components/ui/FormInputs'
import {
  getFtthProject, subscribeFtth, setLifecycleStage, getCityName, LIFECYCLE_STAGES, getProjectCapacity,
} from '../../data/ftthStore'
import { getCurrentUser } from '../../data/sessionStore'
import { projectVisible, assertFtthPerm } from '../../utils/ftthAccess'
import { useMicroPermission } from '../../data/rolesStore'
import FtthTowersTab from './FtthTowersTab'
import FtthFatsTab from './FtthFatsTab'
import FtthTowerGridTab from './FtthTowerGridTab'
import FtthNetworkTab from './FtthNetworkTab'
import FtthValidationTab from './FtthValidationTab'
import FtthBomTab from './FtthBomTab'
import FtthHistoryTab from './FtthHistoryTab'
import FtthOverviewTab from './FtthOverviewTab'
import { DesignToast, DesignGate } from './FtthDesignUi'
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

// Tabs that need network detail (Sales / counts-only roles don't get them).
const NET_TABS = ['towers-units', 'fats-ports', 'network', 'validation', 'history']
function NoAccess({ what }) {
  return (
    <div className="py-16 text-center">
      <Lock size={32} className="mx-auto mb-2 text-gray-200" />
      <p className="text-sm font-medium text-gray-600">You don't have access to {what}</p>
      <p className="text-xs text-gray-400 mt-1">Ask a project head or admin if you need this for your work.</p>
    </div>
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
  const canNet = useMicroPermission('FTTH', 'viewNetworkDetail')
  const canStores = useMicroPermission('FTTH', 'stores')
  const canInstall = useMicroPermission('FTTH', 'install')
  const canSetRfs = useMicroPermission('FTTH', 'setRfs')

  const [, forceRerender] = useState(0)
  useEffect(() => subscribeFtth(() => forceRerender(n => n + 1)), [])

  const [stageModalOpen, setStageModalOpen] = useState(false)
  const [stageNote, setStageNote] = useState('')
  const [stageError, setStageError] = useState('')

  const project = getFtthProject(id)
  const activeSlug = TABS.some(t => t.slug === tab) ? tab : 'overview'
  // Tab access: network-detail tabs need viewNetworkDetail; BoM is also open to stores.
  const tabAllowed = slug => (slug === 'bom' ? canNet || canStores : slug === 'fats-ports' ? canNet || canInstall : NET_TABS.includes(slug) ? canNet : true)

  if (!canView) {
    return <div className="p-6"><p className="text-sm text-gray-500">You don't have permission to view FTTH projects.</p></div>
  }
  if (!project || !projectVisible(project)) {
    return (
      <div className="p-6">
        <Link to="/ftth/projects" className="text-sm text-brand-blue hover:underline">← FTTH Projects</Link>
        <p className="text-sm text-gray-500 mt-3">{project ? "You're not on this project's team, so you can't open it." : 'Project not found.'}</p>
      </div>
    )
  }

  const stageIdx = LIFECYCLE_STAGES.indexOf(project.lifecycleStage)
  const nextStage = stageIdx >= 0 && stageIdx < LIFECYCLE_STAGES.length - 1 ? LIFECYCLE_STAGES[stageIdx + 1] : null

  function confirmStageMove() {
    if (!assertFtthPerm('editProject', 'change the lifecycle stage')) return
    if (nextStage === 'RFS' && !assertFtthPerm('setRfs', 'set RFS')) return
    try {
      setLifecycleStage(project.id, nextStage, { by: getCurrentUser()?.name ?? 'System', note: stageNote })
    } catch (e) { setStageError(e.message); return }
    setStageError('')
    setStageModalOpen(false)
    setStageNote('')
  }

  const capacity = getProjectCapacity(project.id)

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
              {canEdit && nextStage && (nextStage !== 'RFS' || canSetRfs) && (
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
          {TABS.filter(t => tabAllowed(t.slug)).map(t => (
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

        {activeSlug === 'overview' && <FtthOverviewTab project={project} canNet={canNet} canDesign={canDesign} canEdit={canEdit} canImport={canImport} />}
        {activeSlug !== 'overview' && !tabAllowed(activeSlug) && <NoAccess what="network detail" />}
        {activeSlug === 'tower-grid' && <FtthTowerGridTab project={project} />}
        {activeSlug === 'towers-units' && canNet && <FtthTowersTab project={project} />}
        {activeSlug === 'fats-ports' && tabAllowed('fats-ports') && <DesignGate project={project}><FtthFatsTab project={project} /></DesignGate>}
        {activeSlug === 'network' && canNet && <DesignGate project={project}><FtthNetworkTab project={project} /></DesignGate>}
        {activeSlug === 'validation' && canNet && <FtthValidationTab project={project} />}
        {activeSlug === 'bom' && tabAllowed('bom') && <FtthBomTab project={project} />}
        {activeSlug === 'documents' && <ComingNext title="Project documents" />}
        {activeSlug === 'history' && canNet && <FtthHistoryTab project={project} />}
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
