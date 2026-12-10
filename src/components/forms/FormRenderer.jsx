import { useState, useEffect } from 'react'
import { getStates, getDistricts, getAreasList, getLocalities, getLocalityInfo } from '../../data/areaMappingStore'
import { getPlans } from '../../data/packagesStore'

// ── Installation Request form body ────────────────────────────────────────────

function InstallationRequestBody({ mode, onSubmit }) {
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [email, setEmail] = useState('')
  const [address, setAddress] = useState('')
  const [notes, setNotes] = useState('')
  const [connType, setConnType] = useState('')
  const [selState, setSelState] = useState('')
  const [selDistrict, setSelDistrict] = useState('')
  const [selArea, setSelArea] = useState('')
  const [selLocality, setSelLocality] = useState('')
  const [selPlan, setSelPlan] = useState('')
  const [consent, setConsent] = useState(false)
  const [errors, setErrors] = useState({})

  const states = getStates()
  const districts = selState ? getDistricts(selState) : []
  const areas = selState && selDistrict ? getAreasList(selState, selDistrict) : []
  const localities = selState && selDistrict && selArea ? getLocalities(selState, selDistrict, selArea) : []
  const localityInfo = selLocality ? getLocalityInfo(selState, selDistrict, selArea, selLocality) : null

  const allPlans = getPlans()
  const filteredPlans = connType
    ? allPlans.filter(p => p.status === 'Active' && (connType === 'Business' ? p.zone === 'Enterprise' : p.zone === 'Residential'))
    : []

  const isPreview = mode === 'preview'

  function validate() {
    const errs = {}
    if (!name.trim()) errs.name = 'Name is required'
    if (!phone.trim() || !/^\d{10}$/.test(phone.trim())) errs.phone = 'Valid 10-digit mobile number is required'
    if (!connType) errs.connType = 'Connection type is required'
    if (!selState) errs.selState = 'State is required'
    if (!selDistrict) errs.selDistrict = 'District is required'
    if (!selArea) errs.selArea = 'Area is required'
    if (!selLocality) errs.selLocality = 'Locality is required'
    if (!selPlan) errs.selPlan = 'Please select a plan'
    if (!consent) errs.consent = 'Please accept the consent checkbox to submit'
    return errs
  }

  function handleSubmit(e) {
    e.preventDefault()
    if (isPreview) return
    const errs = validate()
    if (Object.keys(errs).length > 0) { setErrors(errs); return }
    onSubmit?.({ name, phone, email, address, notes, connType, selState, selDistrict, selArea, selLocality, selPlan, consent, localityInfo })
  }

  return (
    <form onSubmit={handleSubmit} className="p-6 space-y-4">

      {/* Connection Type */}
      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1.5">
          Connection Type <span className="text-red-500">*</span>
        </label>
        <div className="flex gap-3">
          {['Home', 'Business'].map(type => (
            <button
              key={type}
              type="button"
              onClick={() => { setConnType(type); setSelPlan('') }}
              className={`flex-1 py-2.5 rounded-lg border text-sm font-medium transition-all ${
                connType === type
                  ? 'bg-brand-blue text-white border-brand-blue shadow-sm'
                  : 'border-gray-200 text-gray-700 hover:border-brand-blue/50 hover:bg-blue-50/60'
              }`}
            >
              {type === 'Home' ? '🏠 Home' : '🏢 Business'}
            </button>
          ))}
        </div>
        {errors.connType && <p className="text-xs text-red-500 mt-1">{errors.connType}</p>}
      </div>

      {/* Name */}
      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1">
          Full Name <span className="text-red-500">*</span>
        </label>
        <input
          type="text" value={name} onChange={e => setName(e.target.value)}
          placeholder="Enter your full name"
          className="w-full border border-gray-200 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#0A8DCD]/30"
        />
        {errors.name && <p className="text-xs text-red-500 mt-1">{errors.name}</p>}
      </div>

      {/* Phone */}
      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1">
          Mobile Number <span className="text-red-500">*</span>
        </label>
        <input
          type="tel" value={phone} onChange={e => setPhone(e.target.value)}
          placeholder="10-digit mobile number"
          className="w-full border border-gray-200 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#0A8DCD]/30"
        />
        {errors.phone && <p className="text-xs text-red-500 mt-1">{errors.phone}</p>}
      </div>

      {/* Email */}
      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1">Email Address</label>
        <input
          type="email" value={email} onChange={e => setEmail(e.target.value)}
          placeholder="your@email.com"
          className="w-full border border-gray-200 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#0A8DCD]/30"
        />
      </div>

      {/* State */}
      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1">
          State <span className="text-red-500">*</span>
        </label>
        <select
          value={selState}
          onChange={e => { setSelState(e.target.value); setSelDistrict(''); setSelArea(''); setSelLocality('') }}
          className="w-full border border-gray-200 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#0A8DCD]/30"
        >
          <option value="">Select State…</option>
          {states.map(s => <option key={s} value={s}>{s}</option>)}
        </select>
        {errors.selState && <p className="text-xs text-red-500 mt-1">{errors.selState}</p>}
      </div>

      {/* District */}
      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1">
          District <span className="text-red-500">*</span>
        </label>
        <select
          value={selDistrict}
          onChange={e => { setSelDistrict(e.target.value); setSelArea(''); setSelLocality('') }}
          disabled={!selState}
          className="w-full border border-gray-200 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#0A8DCD]/30 disabled:bg-gray-50 disabled:text-gray-400"
        >
          <option value="">Select District…</option>
          {districts.map(d => <option key={d} value={d}>{d}</option>)}
        </select>
        {errors.selDistrict && <p className="text-xs text-red-500 mt-1">{errors.selDistrict}</p>}
      </div>

      {/* Area */}
      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1">
          Area <span className="text-red-500">*</span>
        </label>
        <select
          value={selArea}
          onChange={e => { setSelArea(e.target.value); setSelLocality('') }}
          disabled={!selDistrict}
          className="w-full border border-gray-200 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#0A8DCD]/30 disabled:bg-gray-50 disabled:text-gray-400"
        >
          <option value="">Select Area…</option>
          {areas.map(a => <option key={a} value={a}>{a}</option>)}
        </select>
        {errors.selArea && <p className="text-xs text-red-500 mt-1">{errors.selArea}</p>}
      </div>

      {/* Locality */}
      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1">
          Locality <span className="text-red-500">*</span>
        </label>
        <select
          value={selLocality}
          onChange={e => setSelLocality(e.target.value)}
          disabled={!selArea}
          className="w-full border border-gray-200 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#0A8DCD]/30 disabled:bg-gray-50 disabled:text-gray-400"
        >
          <option value="">Select Locality…</option>
          {localities.map(l => <option key={l} value={l}>{l}</option>)}
        </select>
        {errors.selLocality && <p className="text-xs text-red-500 mt-1">{errors.selLocality}</p>}
        {selLocality && (
          <p className={`text-xs mt-1.5 font-medium ${(localityInfo && localityInfo.branchCode) ? 'text-emerald-600' : 'text-amber-600'}`}>
            {(localityInfo && localityInfo.branchCode)
              ? `✓ Service available in ${selLocality} (${localityInfo.siteType || 'FTTH'})`
              : "⚠ We'll check feasibility for your address and call you back"}
          </p>
        )}
      </div>

      {/* Full Address */}
      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1">Full Address</label>
        <textarea
          value={address} onChange={e => setAddress(e.target.value)}
          placeholder="House/flat no., street, landmark…"
          rows={2}
          className="w-full border border-gray-200 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#0A8DCD]/30 resize-none"
        />
      </div>

      {/* Plan Selection */}
      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1">
          Interested Plan <span className="text-red-500">*</span>
        </label>
        {!connType ? (
          <p className="text-xs text-gray-400 italic py-1">Select a connection type above to see available plans</p>
        ) : filteredPlans.length === 0 ? (
          <p className="text-xs text-gray-400 italic py-1">No plans available</p>
        ) : (
          <select
            value={selPlan}
            onChange={e => setSelPlan(e.target.value)}
            className="w-full border border-gray-200 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#0A8DCD]/30"
          >
            <option value="">Select a plan…</option>
            {filteredPlans.map(p => (
              <option key={p.id ?? p.name} value={p.name}>
                {p.name} — {p.speed} · ₹{p.price}/mo
              </option>
            ))}
          </select>
        )}
        {errors.selPlan && <p className="text-xs text-red-500 mt-1">{errors.selPlan}</p>}
      </div>

      {/* Notes */}
      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1">Additional Notes</label>
        <textarea
          value={notes} onChange={e => setNotes(e.target.value)}
          placeholder="Any specific requirements or questions…"
          rows={2}
          className="w-full border border-gray-200 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#0A8DCD]/30 resize-none"
        />
      </div>

      {/* Consent */}
      <div className="bg-gray-50 rounded-lg p-3 border border-gray-200">
        <label className="flex items-start gap-2.5 cursor-pointer">
          <input
            type="checkbox" checked={consent} onChange={e => setConsent(e.target.checked)}
            className="mt-0.5 rounded border-gray-300 accent-brand-blue"
          />
          <span className="text-xs text-gray-600 leading-relaxed">
            I consent to being contacted by the sales team regarding my new connection request and agree to the processing of my personal information for this purpose.
          </span>
        </label>
        {errors.consent && <p className="text-xs text-red-500 mt-1.5">{errors.consent}</p>}
      </div>

      <button
        type="submit"
        disabled={isPreview}
        title={isPreview ? 'Preview only' : undefined}
        className="w-full bg-brand-blue text-white rounded-lg py-2.5 text-sm font-semibold hover:bg-opacity-90 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
      >
        Submit Request
      </button>
    </form>
  )
}

// ── Generic field body (complaint and other modules) ──────────────────────────

function GenericFormBody({ fields, mode, onSubmit, highlightFieldId, onFieldClick }) {
  const [values, setValues] = useState({})
  const [errors, setErrors] = useState({})
  const isPreview = mode === 'preview'

  useEffect(() => {
    if (!highlightFieldId) return
    document.getElementById(`pf-${highlightFieldId}`)?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
  }, [highlightFieldId])

  if (fields.length === 0) {
    return (
      <div className="p-6 text-center">
        <p className="text-sm text-gray-400 italic">No fields added yet.</p>
      </div>
    )
  }

  function validate() {
    const errs = {}
    fields.forEach(f => {
      if (f.required && !values[f.id]?.trim()) {
        errs[f.id] = `${f.label || 'This field'} is required`
      }
    })
    return errs
  }

  function handleSubmit(e) {
    e.preventDefault()
    if (isPreview) return
    const errs = validate()
    if (Object.keys(errs).length > 0) { setErrors(errs); return }
    onSubmit?.({ values })
  }

  return (
    <form onSubmit={handleSubmit} className="p-6 space-y-4">
      {fields.map(field => (
        <div
          key={field.id}
          id={`pf-${field.id}`}
          onClick={() => isPreview && onFieldClick?.(field.id)}
          className={`transition-all rounded-lg ${isPreview ? 'cursor-pointer hover:bg-sky-50/40' : ''} ${
            highlightFieldId === field.id ? 'ring-2 ring-blue-300 p-2 -mx-2' : ''
          }`}
        >
          <label className="block text-sm font-medium text-gray-700 mb-1">
            {field.label || <span className="text-gray-400 italic">Untitled field</span>}
            {field.required && <span className="text-red-500 ml-0.5">*</span>}
          </label>
          {field.type === 'Textarea' ? (
            <textarea
              value={values[field.id] ?? ''}
              onChange={e => setValues(v => ({ ...v, [field.id]: e.target.value }))}
              onClick={e => e.stopPropagation()}
              placeholder={field.placeholder}
              rows={3}
              className="w-full border border-gray-200 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#0A8DCD]/30 resize-none"
            />
          ) : field.type === 'Dropdown' ? (
            <select
              value={values[field.id] ?? ''}
              onChange={e => setValues(v => ({ ...v, [field.id]: e.target.value }))}
              onClick={e => e.stopPropagation()}
              className="w-full border border-gray-200 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#0A8DCD]/30"
            >
              <option value="">Select…</option>
              {(field.options ?? []).map(opt => <option key={opt} value={opt}>{opt}</option>)}
            </select>
          ) : field.type === 'Yes/No Toggle' ? (
            <div className="flex items-center gap-3">
              {['Yes', 'No'].map(opt => (
                <label key={opt} className="flex items-center gap-2 text-sm cursor-pointer" onClick={e => e.stopPropagation()}>
                  <input type="radio" name={`pf-${field.id}`} value={opt}
                    checked={values[field.id] === opt}
                    onChange={() => setValues(v => ({ ...v, [field.id]: opt }))} />
                  {opt}
                </label>
              ))}
            </div>
          ) : field.type === 'File Upload' ? (
            <input
              type="file"
              onChange={e => setValues(v => ({ ...v, [field.id]: e.target.files[0]?.name ?? '' }))}
              onClick={e => e.stopPropagation()}
              className="w-full text-sm text-gray-500 file:mr-3 file:py-2 file:px-3 file:rounded-lg file:border-0 file:text-sm file:font-medium file:bg-brand-blue/10 file:text-brand-blue hover:file:bg-brand-blue/20"
            />
          ) : (
            <input
              type={field.type === 'Email' ? 'email' : field.type === 'Number' ? 'number' : field.type === 'Date' ? 'date' : 'text'}
              value={values[field.id] ?? ''}
              onChange={e => setValues(v => ({ ...v, [field.id]: e.target.value }))}
              onClick={e => e.stopPropagation()}
              placeholder={field.placeholder}
              className="w-full border border-gray-200 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#0A8DCD]/30"
            />
          )}
          {errors[field.id] && <p className="text-xs text-red-500 mt-1">{errors[field.id]}</p>}
        </div>
      ))}
      <button
        type="submit"
        disabled={isPreview}
        title={isPreview ? 'Preview only' : undefined}
        className="w-full bg-brand-blue text-white rounded-lg py-2.5 text-sm font-semibold hover:bg-opacity-90 transition-colors disabled:opacity-50 disabled:cursor-not-allowed mt-2"
      >
        Submit
      </button>
    </form>
  )
}

// ── Main FormRenderer ─────────────────────────────────────────────────────────

export function FormRenderer({ moduleKey, fields = [], formName, mode = 'live', onSubmit, highlightFieldId, onFieldClick }) {
  return (
    <div className="bg-white rounded-2xl shadow-sm border border-gray-200 overflow-hidden">
      <div className="bg-brand-blue px-6 py-5">
        <h1 className="text-lg font-bold text-white">{formName || 'Form'}</h1>
        <p className="text-sm text-blue-200 mt-0.5">
          {mode === 'preview' ? 'Preview — no data is saved' : 'Please fill in all required fields'}
        </p>
      </div>
      {moduleKey === 'installationRequest'
        ? <InstallationRequestBody mode={mode} onSubmit={onSubmit} />
        : <GenericFormBody fields={fields} mode={mode} onSubmit={onSubmit} highlightFieldId={highlightFieldId} onFieldClick={onFieldClick} />
      }
    </div>
  )
}
