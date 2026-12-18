import { useState, useMemo } from 'react'
import { assertFtthPerm } from '../../utils/ftthAccess'
import { useNavigate, useParams, useSearchParams, Link } from 'react-router-dom'
import { ArrowLeft } from 'lucide-react'
import Button from '../../components/ui/Button'
import { FormField, Input, Select, Textarea } from '../../components/ui/FormInputs'
import {
  getFtthProject, saveFtthProject, previewNextProjectCode, getFtthCityCodes, getFtthProjectBySiteProject,
  PROJECT_CATEGORIES, SERVICES_OFFERED, LIFECYCLE_STAGES,
} from '../../data/ftthStore'
import { getSiteProjects, getSiteProject, SITE_PROJECT_STATUSES } from '../../data/projectStore'
import { getPOPs } from '../../data/popStore'
import { getStates, getDistricts, getAreasList, getLocalities } from '../../data/areaMappingStore'
import { getCurrentUser } from '../../data/sessionStore'
import { useMicroPermission } from '../../data/rolesStore'

const SITE_TYPE_TO_CATEGORY = { Residential: 'Residential', Commercial: 'Commercial', 'Mixed-Use': 'Mixed' }

// ACQUIRED or any later Site Project status.
const FIRST_ELIGIBLE = SITE_PROJECT_STATUSES.indexOf('ACQUIRED')
const isEligibleSiteProject = sp => SITE_PROJECT_STATUSES.indexOf(sp.status) >= FIRST_ELIGIBLE

// Best-effort city guess from free-text address — longest city name wins so
// "Greater Noida West" resolves to GRN rather than NOI.
function guessCityCode(text) {
  const t = (text ?? '').toLowerCase()
  const hit = [...getFtthCityCodes()]
    .sort((a, b) => b.name.length - a.name.length)
    .find(c => t.includes(c.name.toLowerCase()))
  return hit?.code ?? ''
}

function totalHPFromSiteProject(sp) {
  const c = sp.capacity ?? {}
  if (c.homePasses != null) return c.homePasses
  if (c.shopUnits != null) return c.shopUnits
  return (Number(c.residentialUnits) || 0) + (Number(c.commercialUnits) || 0)
}

const EMPTY = {
  name: '', cityCode: '', category: '', developer: '',
  address: '', state: '', district: '', area: '', locality: '', lat: '', lng: '', homePopId: '',
  totalHP: '', services: 'Both',
  lifecycleStage: LIFECYCLE_STAGES[0], rfsDate: '',
  siteProjectId: '', legacyName: '', notes: '',
}

function initialForm(existing, siteProject) {
  if (existing) {
    return {
      name: existing.name, cityCode: existing.cityCode, category: existing.category, developer: existing.developer ?? '',
      address: existing.address ?? '',
      state: existing.areaRef?.state ?? '', district: existing.areaRef?.district ?? '',
      area: existing.areaRef?.area ?? '', locality: existing.areaRef?.locality ?? '',
      lat: existing.geo?.lat ?? '', lng: existing.geo?.lng ?? '', homePopId: existing.homePopId ?? '',
      totalHP: existing.totalHP ?? '', services: existing.services ?? 'Both',
      lifecycleStage: existing.lifecycleStage, rfsDate: existing.rfsDate ?? '',
      siteProjectId: existing.siteProjectId ?? '', legacyName: existing.legacyName ?? '', notes: existing.notes ?? '',
    }
  }
  if (siteProject) {
    return {
      ...EMPTY,
      name: siteProject.name,
      cityCode: guessCityCode(siteProject.address),
      category: SITE_TYPE_TO_CATEGORY[siteProject.siteType] ?? '',
      developer: siteProject.builderName ?? '',
      address: siteProject.address ?? '',
      lat: siteProject.geo?.lat ?? '', lng: siteProject.geo?.lng ?? '',
      totalHP: totalHPFromSiteProject(siteProject),
      siteProjectId: siteProject.id,
    }
  }
  return EMPTY
}

export default function FtthProjectForm() {
  const { id } = useParams()
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()
  const canCreate = useMicroPermission('FTTH', 'createProject')
  const canEdit = useMicroPermission('FTTH', 'editProject')

  const existing = id ? getFtthProject(id) : null
  const fromSiteId = !id ? searchParams.get('fromSite') : null
  const fromSite = fromSiteId ? getSiteProject(fromSiteId) : null

  const [form, setForm] = useState(() => initialForm(existing, fromSite))
  const [errors, setErrors] = useState({})
  const [submitError, setSubmitError] = useState('')

  const set = (k, v) => { setForm(f => ({ ...f, [k]: v })); setErrors(e => ({ ...e, [k]: undefined })); setSubmitError('') }

  const eligibleSiteProjects = useMemo(
    () => getSiteProjects().filter(sp => isEligibleSiteProject(sp) || sp.id === form.siteProjectId),
    [form.siteProjectId],
  )
  const pops = getPOPs()

  const states = getStates()
  const districts = form.state ? getDistricts(form.state) : []
  const areas = form.state && form.district ? getAreasList(form.state, form.district) : []
  const localities = form.state && form.district && form.area ? getLocalities(form.state, form.district, form.area) : []

  const allowed = id ? canEdit : canCreate
  if (!allowed) {
    return <div className="p-6"><p className="text-sm text-gray-500">You don't have permission to {id ? 'edit' : 'create'} FTTH projects.</p></div>
  }
  if (id && !existing) {
    return (
      <div className="p-6">
        <Link to="/ftth/projects" className="text-sm text-brand-blue hover:underline">← FTTH Projects</Link>
        <p className="text-sm text-gray-500 mt-3">Project not found.</p>
      </div>
    )
  }

  const codePreview = existing ? existing.code : previewNextProjectCode(form.cityCode)
  const linkedAlready = form.siteProjectId && !existing ? getFtthProjectBySiteProject(form.siteProjectId) : null

  function handleSubmit() {
    const errs = {}
    if (!form.name.trim()) errs.name = 'Name is required.'
    if (!form.cityCode) errs.cityCode = 'City is required.'
    if (!form.category) errs.category = 'Category is required.'
    if (form.totalHP !== '' && (Number.isNaN(Number(form.totalHP)) || Number(form.totalHP) < 0)) errs.totalHP = 'Enter a valid number.'
    if (form.lat !== '' && Number.isNaN(Number(form.lat))) errs.lat = 'Invalid latitude.'
    if (form.lng !== '' && Number.isNaN(Number(form.lng))) errs.lng = 'Invalid longitude.'
    if (linkedAlready) errs.siteProjectId = `Already linked to FTTH project ${linkedAlready.code}.`
    if (Object.keys(errs).length) { setErrors(errs); return }

    const payload = {
      ...(existing ? { id: existing.id } : {}),
      name: form.name.trim(),
      cityCode: form.cityCode,
      category: form.category,
      developer: form.developer.trim(),
      address: form.address.trim(),
      areaRef: { state: form.state, district: form.district, area: form.area, locality: form.locality },
      geo: {
        lat: form.lat === '' ? null : Number(form.lat),
        lng: form.lng === '' ? null : Number(form.lng),
      },
      totalHP: form.totalHP === '' ? 0 : Number(form.totalHP),
      services: form.services,
      rfsDate: form.rfsDate || null,
      homePopId: form.homePopId || null,
      siteProjectId: form.siteProjectId || null,
      legacyName: form.legacyName.trim(),
      notes: form.notes.trim(),
      // The creator joins the team so a planner (no all-projects scope) can see what they just created.
      ...(existing ? {} : { lifecycleStage: form.lifecycleStage, team: getCurrentUser() ? [{ userId: getCurrentUser().id, name: getCurrentUser().name, role: 'Planner' }] : [] }),
    }
    if (!assertFtthPerm(existing ? 'editProject' : 'createProject', existing ? 'edit projects' : 'create projects')) return
    try {
      const saved = saveFtthProject(payload, getCurrentUser()?.name ?? 'System')
      navigate(`/ftth/projects/${saved.id}`)
    } catch (err) {
      if (err.errors) setErrors(err.errors)
      setSubmitError(err.message)
    }
  }

  const section = 'bg-white rounded-xl shadow-card border border-surface-border p-6 space-y-4'
  const sectionTitle = 'text-sm font-semibold text-gray-800'

  return (
    <div className="p-6 space-y-5">
      <button
        onClick={() => navigate(existing ? `/ftth/projects/${existing.id}` : '/ftth/projects')}
        className="flex items-center gap-1.5 text-sm text-gray-500 hover:text-gray-700"
      >
        <ArrowLeft size={15} /> Back
      </button>
      <div>
        <h1 className="text-2xl font-bold text-gray-900">{existing ? `Edit ${existing.code}` : 'New FTTH Project'}</h1>
        {fromSite && <p className="text-sm text-gray-500 mt-0.5">Prefilled from Site Project {fromSite.name} ({fromSite.id}). Review and complete the details.</p>}
      </div>

      {/* Basics */}
      <div className={section}>
        <h2 className={sectionTitle}>Basics</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          <FormField label="Project name" required error={errors.name}>
            <Input value={form.name} onChange={e => set('name', e.target.value)} placeholder="e.g. Andheri Heights" error={errors.name} />
          </FormField>
          <FormField
            label="City" required error={errors.cityCode}
            hint={existing ? 'City is fixed once the project code has been issued.' : undefined}
          >
            <Select value={form.cityCode} onChange={e => set('cityCode', e.target.value)} disabled={!!existing} error={errors.cityCode}>
              <option value="">Select city</option>
              {getFtthCityCodes().map(c => <option key={c.code} value={c.code}>{c.name} ({c.code})</option>)}
            </Select>
          </FormField>
          <FormField label="Project code">
            <div className="px-3 py-2 text-sm border border-surface-border rounded-lg bg-gray-50 font-mono text-gray-700">
              {existing
                ? existing.code
                : form.cityCode ? <>Project code will be: <span className="font-semibold text-brand-blue">{codePreview}</span></> : <span className="text-gray-400 font-sans">Select a city to preview the code</span>}
            </div>
          </FormField>
          <FormField label="Category" required error={errors.category}>
            <Select value={form.category} onChange={e => set('category', e.target.value)} error={errors.category}>
              <option value="">Select category</option>
              {PROJECT_CATEGORIES.map(c => <option key={c}>{c}</option>)}
            </Select>
          </FormField>
          <FormField label="Developer / builder">
            <Input value={form.developer} onChange={e => set('developer', e.target.value)} placeholder="e.g. Skyline Developers" />
          </FormField>
        </div>
      </div>

      {/* Location */}
      <div className={section}>
        <h2 className={sectionTitle}>Location</h2>
        <FormField label="Address">
          <Input value={form.address} onChange={e => set('address', e.target.value)} placeholder="Street, locality, city" />
        </FormField>
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
          <FormField label="State">
            <Select value={form.state} onChange={e => setForm(f => ({ ...f, state: e.target.value, district: '', area: '', locality: '' }))}>
              <option value="">Select state</option>
              {states.map(s => <option key={s}>{s}</option>)}
            </Select>
          </FormField>
          <FormField label="District">
            <Select value={form.district} disabled={!form.state} onChange={e => setForm(f => ({ ...f, district: e.target.value, area: '', locality: '' }))}>
              <option value="">Select district</option>
              {districts.map(d => <option key={d}>{d}</option>)}
            </Select>
          </FormField>
          <FormField label="Area">
            <Select value={form.area} disabled={!form.district} onChange={e => setForm(f => ({ ...f, area: e.target.value, locality: '' }))}>
              <option value="">Select area</option>
              {areas.map(a => <option key={a}>{a}</option>)}
            </Select>
          </FormField>
          <FormField label="Locality">
            <Select value={form.locality} disabled={!form.area} onChange={e => set('locality', e.target.value)}>
              <option value="">Select locality</option>
              {localities.map(l => <option key={l}>{l}</option>)}
            </Select>
          </FormField>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <FormField label="Latitude" error={errors.lat}>
            <Input value={form.lat} onChange={e => set('lat', e.target.value)} placeholder="e.g. 19.1136" error={errors.lat} />
          </FormField>
          <FormField label="Longitude" error={errors.lng}>
            <Input value={form.lng} onChange={e => set('lng', e.target.value)} placeholder="e.g. 72.8697" error={errors.lng} />
          </FormField>
          <FormField label="Home POP (optional)">
            <Select value={form.homePopId} onChange={e => set('homePopId', e.target.value)}>
              <option value="">None</option>
              {pops.map(p => <option key={p.id} value={p.id}>{p.name} ({p.id})</option>)}
            </Select>
          </FormField>
        </div>
      </div>

      {/* Capacity & services */}
      <div className={section}>
        <h2 className={sectionTitle}>Capacity & services</h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <FormField label="Total homes passed (expected)" error={errors.totalHP}>
            <Input type="number" min="0" value={form.totalHP} onChange={e => set('totalHP', e.target.value)} placeholder="e.g. 320" error={errors.totalHP} />
          </FormField>
          <FormField label="Services offered">
            <Select value={form.services} onChange={e => set('services', e.target.value)}>
              {SERVICES_OFFERED.map(s => <option key={s}>{s}</option>)}
            </Select>
          </FormField>
        </div>
      </div>

      {/* Lifecycle */}
      <div className={section}>
        <h2 className={sectionTitle}>Lifecycle</h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <FormField label="Lifecycle stage" hint={existing ? 'Change the stage from the project page so it is recorded in history.' : undefined}>
            <Select value={form.lifecycleStage} onChange={e => set('lifecycleStage', e.target.value)} disabled={!!existing}>
              {LIFECYCLE_STAGES.map(s => <option key={s}>{s}</option>)}
            </Select>
          </FormField>
          <FormField label="RFS date">
            <Input type="date" value={form.rfsDate} onChange={e => set('rfsDate', e.target.value)} />
          </FormField>
        </div>
      </div>

      {/* Links */}
      <div className={section}>
        <h2 className={sectionTitle}>Links</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <FormField
            label="Created from Site Project (optional)" error={errors.siteProjectId}
            hint="Only Site Projects that are ACQUIRED or later are listed."
          >
            <Select value={form.siteProjectId} onChange={e => set('siteProjectId', e.target.value)} error={errors.siteProjectId}>
              <option value="">None</option>
              {eligibleSiteProjects.map(sp => <option key={sp.id} value={sp.id}>{sp.name} ({sp.id}) — {sp.status}</option>)}
            </Select>
          </FormField>
        </div>
      </div>

      {/* Notes */}
      <div className={section}>
        <h2 className={sectionTitle}>Notes & legacy name</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <FormField label="Legacy name" hint="Name this project went by in older sheets or systems.">
            <Input value={form.legacyName} onChange={e => set('legacyName', e.target.value)} />
          </FormField>
        </div>
        <FormField label="Notes">
          <Textarea rows={3} value={form.notes} onChange={e => set('notes', e.target.value)} />
        </FormField>
      </div>

      {submitError && <p className="text-sm text-red-600">{submitError}</p>}
      <div className="flex justify-end gap-2">
        <Button variant="secondary" size="sm" onClick={() => navigate(existing ? `/ftth/projects/${existing.id}` : '/ftth/projects')}>Cancel</Button>
        <Button size="sm" onClick={handleSubmit}>{existing ? 'Save Changes' : 'Create Project'}</Button>
      </div>
    </div>
  )
}
