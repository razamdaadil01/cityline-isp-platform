import { useState, useEffect } from 'react'
import { Target, CheckCircle2, ChevronLeft, ChevronRight, Copy, Plus, Pencil, X, BarChart2 } from 'lucide-react'
import Button from '../components/ui/Button'
import Modal from '../components/ui/Modal'
import { getIncentiveSettings, updateIncentiveSettings, subscribeIncentiveSettings } from '../data/incentiveSettingsStore'
import {
  getSalesTargets, getSalesTargetsForPeriod, upsertSalesTarget, ensureMonth, subscribeSalesTargets, SALES_TEAM,
  getPlans, upsertPlan, closePlan, duplicatePlan, subscribePlans, formatPlanPeriod,
} from '../data/salesTargetsStore'
import { computeSalesIncentive } from '../utils/incentiveCalc'
import { logAudit } from '../data/auditLogStore'
import { CURRENT_USER } from '../data/salesPermissionStore'

const PERIOD_TYPE_LABELS = {
  monthly: 'Monthly', quarterly: 'Quarterly', 'half-yearly': 'Half-Yearly', yearly: 'Yearly',
}

const METRIC_LABELS = {
  leadsWon: 'Leads Won', leadsCreated: 'Leads Created', revenueCollected: 'Revenue Collected (₹)',
}

const STATUS_COLORS = {
  Active: 'bg-emerald-100 text-emerald-700',
  Draft:  'bg-gray-100 text-gray-600',
  Closed: 'bg-red-100 text-red-700',
}

function emptyPlan() {
  const now = new Date()
  const periodStart = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
  return {
    id: null,
    name: '',
    periodType: 'monthly',
    periodStart,
    metrics: {
      leadsWon:        { enabled: true,  target: 10 },
      leadsCreated:    { enabled: false, target: 0  },
      revenueCollected:{ enabled: false, target: 0  },
    },
    appliesTo: { mode: 'all', userIds: [], branches: [] },
    overrides: SALES_TEAM.map(n => ({ execName: n, leadsWon: 3, leadsCreated: 0, revenueCollected: 0 })),
    status: 'Active',
  }
}

function PlanModal({ initPlan, onSave, onClose }) {
  const [form, setForm] = useState(() =>
    initPlan
      ? {
          ...initPlan,
          metrics: {
            leadsWon:        { ...initPlan.metrics.leadsWon },
            leadsCreated:    { ...initPlan.metrics.leadsCreated },
            revenueCollected:{ ...initPlan.metrics.revenueCollected },
          },
          appliesTo: { ...initPlan.appliesTo, userIds: [...initPlan.appliesTo.userIds] },
          overrides: initPlan.overrides.map(o => ({ ...o })),
        }
      : emptyPlan()
  )
  const [err, setErr] = useState('')

  function set(path, value) {
    setErr('')
    setForm(prev => {
      const copy = JSON.parse(JSON.stringify(prev))
      const parts = path.split('.')
      let obj = copy
      for (let i = 0; i < parts.length - 1; i++) obj = obj[parts[i]]
      obj[parts[parts.length - 1]] = value
      return copy
    })
  }

  function toggleUser(name) {
    const ids = form.appliesTo.userIds
    const next = ids.includes(name) ? ids.filter(n => n !== name) : [...ids, name]
    set('appliesTo.userIds', next)
  }

  function setOverride(execName, field, value) {
    setForm(prev => ({
      ...prev,
      overrides: prev.overrides.map(o =>
        o.execName === execName ? { ...o, [field]: Math.max(0, parseInt(value, 10) || 0) } : o
      ),
    }))
  }

  function handleSave() {
    if (!form.name.trim()) { setErr('Plan name is required.'); return }
    if (!form.periodStart.match(/^\d{4}-\d{2}$/)) { setErr('Period start must be YYYY-MM.'); return }
    const id = form.id ?? `PLAN-${Date.now()}`
    onSave({ ...form, id })
  }

  const enabledMetricKeys = Object.entries(form.metrics)
    .filter(([, m]) => m.enabled).map(([k]) => k)
  const isNew = !initPlan?.id

  return (
    <div className="space-y-5 p-1">

      {/* Basic info */}
      <div className="grid grid-cols-2 gap-4">
        <div className="col-span-2">
          <label className="block text-xs font-semibold text-gray-600 mb-1">Plan Name</label>
          <input
            type="text" value={form.name} onChange={e => set('name', e.target.value)}
            placeholder="e.g. December 2026 Monthly Targets"
            className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#0A8DCD]/30"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold text-gray-600 mb-1">Period Type</label>
          <select
            value={form.periodType} onChange={e => set('periodType', e.target.value)}
            className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#0A8DCD]/30"
          >
            {Object.entries(PERIOD_TYPE_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </div>
        <div>
          <label className="block text-xs font-semibold text-gray-600 mb-1">Period Start (YYYY-MM)</label>
          <input
            type="month" value={form.periodStart}
            onChange={e => set('periodStart', e.target.value)}
            className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#0A8DCD]/30"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold text-gray-600 mb-1">Status</label>
          <select
            value={form.status} onChange={e => set('status', e.target.value)}
            className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#0A8DCD]/30"
          >
            <option>Active</option>
            <option>Draft</option>
            <option>Closed</option>
          </select>
        </div>
      </div>

      {/* Metrics */}
      <div>
        <h3 className="text-xs font-bold text-gray-700 mb-2 uppercase tracking-wide">Metrics</h3>
        <div className="space-y-2 border border-gray-200 rounded-lg overflow-hidden">
          {Object.entries(METRIC_LABELS).map(([key, label]) => (
            <div key={key} className="flex items-center gap-4 px-4 py-3 border-b last:border-0 border-gray-100">
              <input
                type="checkbox"
                checked={form.metrics[key].enabled}
                onChange={e => set(`metrics.${key}.enabled`, e.target.checked)}
                className="w-4 h-4 accent-[#0A8DCD]"
              />
              <span className="text-sm font-medium text-gray-700 w-44">{label}</span>
              <div className="flex items-center gap-2">
                <span className="text-xs text-gray-500">Team target:</span>
                <input
                  type="number" min={0}
                  value={form.metrics[key].target}
                  onChange={e => set(`metrics.${key}.target`, Math.max(0, parseInt(e.target.value, 10) || 0))}
                  disabled={!form.metrics[key].enabled}
                  className="w-24 border border-gray-200 rounded px-2 py-1 text-sm text-center focus:outline-none focus:ring-2 focus:ring-[#0A8DCD]/30 disabled:bg-gray-50 disabled:text-gray-400"
                />
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Applies to */}
      <div>
        <h3 className="text-xs font-bold text-gray-700 mb-2 uppercase tracking-wide">Applies To</h3>
        <div className="flex gap-4">
          {['all', 'selected'].map(mode => (
            <label key={mode} className="flex items-center gap-2 cursor-pointer">
              <input
                type="radio" name="appliesTo" value={mode}
                checked={form.appliesTo.mode === mode}
                onChange={() => set('appliesTo.mode', mode)}
                className="accent-[#0A8DCD]"
              />
              <span className="text-sm text-gray-700">{mode === 'all' ? 'All team members' : 'Selected members'}</span>
            </label>
          ))}
        </div>
        {form.appliesTo.mode === 'selected' && (
          <div className="mt-2 flex flex-wrap gap-2">
            {SALES_TEAM.map(name => (
              <label key={name} className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-xs cursor-pointer transition-colors ${
                form.appliesTo.userIds.includes(name)
                  ? 'bg-brand-blue/10 border-brand-blue text-brand-blue font-semibold'
                  : 'bg-gray-50 border-gray-200 text-gray-600'
              }`}>
                <input type="checkbox" className="sr-only"
                  checked={form.appliesTo.userIds.includes(name)}
                  onChange={() => toggleUser(name)} />
                {name}
              </label>
            ))}
          </div>
        )}
      </div>

      {/* Per-user overrides */}
      {enabledMetricKeys.length > 0 && (
        <div>
          <h3 className="text-xs font-bold text-gray-700 mb-2 uppercase tracking-wide">Per-person Targets (overrides team target)</h3>
          <div className="border border-gray-200 rounded-lg overflow-hidden">
            <table className="w-full text-sm">
              <thead className="bg-gray-50 border-b border-gray-100">
                <tr>
                  <th className="px-3 py-2 text-left text-xs font-semibold text-gray-500">Person</th>
                  {enabledMetricKeys.map(k => (
                    <th key={k} className="px-3 py-2 text-center text-xs font-semibold text-gray-500">{METRIC_LABELS[k]}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {SALES_TEAM.map(name => {
                  const ovr = form.overrides.find(o => o.execName === name)
                  if (!ovr) return null
                  return (
                    <tr key={name}>
                      <td className="px-3 py-2 font-medium text-gray-800">{name}</td>
                      {enabledMetricKeys.map(k => (
                        <td key={k} className="px-3 py-2 text-center">
                          <input
                            type="number" min={0}
                            value={ovr[k]}
                            onChange={e => setOverride(name, k, e.target.value)}
                            className="w-20 border border-gray-200 rounded px-2 py-1 text-sm text-center focus:outline-none focus:ring-2 focus:ring-[#0A8DCD]/30"
                          />
                        </td>
                      ))}
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {err && <p className="text-sm text-red-600">{err}</p>}

      <div className="flex justify-end gap-2 pt-1 border-t border-gray-100">
        <Button variant="secondary" onClick={onClose}>Cancel</Button>
        <Button onClick={handleSave} icon={<CheckCircle2 size={14} />}>
          {isNew ? 'Create Plan' : 'Save Changes'}
        </Button>
      </div>
    </div>
  )
}

function currentPeriod() {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

function prevPeriod(period) {
  const [y, m] = period.split('-').map(Number)
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`
}

function nextPeriod(period) {
  const [y, m] = period.split('-').map(Number)
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`
}

function formatPeriod(period) {
  const [y, m] = period.split('-')
  return new Date(Number(y), Number(m) - 1, 1).toLocaleString('default', { month: 'long', year: 'numeric' })
}

export default function SalesTargetsSettings() {
  const [settings, setSettings] = useState(getIncentiveSettings)
  const [form, setForm] = useState({ ...getIncentiveSettings() })
  const [saved, setSaved] = useState(false)
  const [engSaved, setEngSaved] = useState(false)

  const [period, setPeriod] = useState(currentPeriod)
  const [targets, setTargets] = useState(() => {
    ensureMonth(currentPeriod())
    return getSalesTargets()
  })

  const [plans, setPlans] = useState(getPlans)
  const [planModal, setPlanModal] = useState(null) // null | { plan } (plan=null means new)

  const [editingExec, setEditingExec] = useState(null)
  const [editValue, setEditValue] = useState('')
  const [detailExec, setDetailExec] = useState(null)

  useEffect(() => subscribeIncentiveSettings(setSettings), [])
  useEffect(() => subscribeSalesTargets(setTargets), [])
  useEffect(() => subscribePlans(setPlans), [])

  useEffect(() => {
    setForm({ ...settings })
  }, [settings])

  function handlePeriodChange(newPeriod) {
    ensureMonth(newPeriod)
    setPeriod(newPeriod)
  }

  function handleSaveSettings() {
    const patch = {
      salesResidential: Number(form.salesResidential),
      salesCorporate: Number(form.salesCorporate),
    }
    updateIncentiveSettings(patch)
    logAudit({
      user: CURRENT_USER,
      action: 'Edit',
      module: 'Settings',
      details: `Updated incentive amounts: Residential ₹${patch.salesResidential}, Corporate ₹${patch.salesCorporate}`,
    })
    setSaved(true)
    setTimeout(() => setSaved(false), 3000)
  }

  function handleSaveEngSettings() {
    const patch = {
      engineerTicket: Number(form.engineerTicket),
      engineerInstallation: Number(form.engineerInstallation),
      engineerRecovery: Number(form.engineerRecovery),
    }
    updateIncentiveSettings(patch)
    logAudit({
      user: CURRENT_USER,
      action: 'Edit',
      module: 'Settings',
      details: `Updated engineer incentive amounts: Ticket ₹${patch.engineerTicket}, Installation ₹${patch.engineerInstallation}, Recovery ₹${patch.engineerRecovery}`,
    })
    setEngSaved(true)
    setTimeout(() => setEngSaved(false), 3000)
  }

  function handleStartEdit(exec) {
    const row = targets.find(t => t.salesExecutive === exec && t.period === period)
    setEditingExec(exec)
    setEditValue(String(row?.targetConnections ?? 3))
  }

  function handleSaveTarget(exec) {
    const val = Math.max(0, parseInt(editValue, 10) || 0)
    upsertSalesTarget(exec, period, val)
    logAudit({
      user: CURRENT_USER,
      action: 'Edit',
      module: 'Settings',
      details: `Set sales target for ${exec} in ${period}: ${val} connections`,
    })
    setEditingExec(null)
  }

  function handleCopyFromLastMonth() {
    const prev = prevPeriod(period)
    const prevTargets = getSalesTargetsForPeriod(prev)
    if (prevTargets.length === 0) return
    prevTargets.forEach(t => {
      upsertSalesTarget(t.salesExecutive, period, t.targetConnections)
    })
    logAudit({
      user: CURRENT_USER,
      action: 'Edit',
      module: 'Settings',
      details: `Copied sales targets from ${prev} to ${period}`,
    })
  }

  function handleSavePlan(plan) {
    upsertPlan(plan)
    logAudit({
      user: CURRENT_USER,
      action: planModal?.plan?.id ? 'Edit' : 'Add',
      module: 'Settings',
      details: `${planModal?.plan?.id ? 'Updated' : 'Created'} sales target plan: ${plan.name}`,
    })
    setPlanModal(null)
  }

  function handleClosePlan(id) {
    closePlan(id)
    logAudit({ user: CURRENT_USER, action: 'Edit', module: 'Settings', details: `Closed sales target plan ${id}` })
  }

  function handleDuplicatePlan(id) {
    duplicatePlan(id)
    logAudit({ user: CURRENT_USER, action: 'Add', module: 'Settings', details: `Duplicated sales target plan ${id}` })
  }

  const periodTargets = targets.filter(t => t.period === period)

  const rows = SALES_TEAM.map(exec => {
    const tgt = periodTargets.find(t => t.salesExecutive === exec)
    const target = tgt?.targetConnections ?? 0
    const inc = computeSalesIncentive(exec, period)
    const pct = target > 0 ? Math.round((inc.activated / target) * 100) : 0
    return { exec, target, achieved: inc.activated, pct, earnedAmt: inc.earnedAmount, pendingAmt: inc.pendingAmount, inc }
  })

  const detailInc = detailExec ? computeSalesIncentive(detailExec, period) : null

  return (
    <div className="p-6 space-y-6">
      <div>
        <h1 className="text-xl font-bold text-gray-900">Targets &amp; Incentives</h1>
        <p className="text-sm text-gray-500 mt-0.5">Configure incentive amounts and monthly connection targets</p>
      </div>

      {/* ── Sales Target Plans ───────────────────────────────────────────── */}
      <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100">
          <div className="flex items-center gap-2">
            <BarChart2 size={16} className="text-brand-blue" />
            <h2 className="text-sm font-bold text-gray-800">Sales Targets</h2>
          </div>
          <Button size="sm" icon={<Plus size={13} />} onClick={() => setPlanModal({ plan: null })}>
            New Plan
          </Button>
        </div>

        {plans.length === 0 ? (
          <div className="px-5 py-10 text-center">
            <p className="text-sm text-gray-400">No target plans yet. Create a plan to track leads and revenue targets.</p>
          </div>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-gray-100 bg-gray-50">
                <th className="px-4 py-3 text-left font-semibold text-gray-600">Plan Name</th>
                <th className="px-4 py-3 text-left font-semibold text-gray-600">Period</th>
                <th className="px-4 py-3 text-left font-semibold text-gray-600">Metrics</th>
                <th className="px-4 py-3 text-left font-semibold text-gray-600">Applies To</th>
                <th className="px-4 py-3 text-center font-semibold text-gray-600">Status</th>
                <th className="px-4 py-3 text-right font-semibold text-gray-600">Actions</th>
              </tr>
            </thead>
            <tbody>
              {plans.map(plan => {
                const enabledMetrics = Object.entries(plan.metrics)
                  .filter(([, m]) => m.enabled).map(([k]) => METRIC_LABELS[k])
                const appliesToLabel = plan.appliesTo.mode === 'all'
                  ? 'All team'
                  : `${plan.appliesTo.userIds.length} member${plan.appliesTo.userIds.length !== 1 ? 's' : ''}`
                return (
                  <tr key={plan.id} className="border-b border-gray-100 hover:bg-gray-50 transition-colors">
                    <td className="px-4 py-3 font-medium text-gray-900">{plan.name}</td>
                    <td className="px-4 py-3 text-gray-600 text-xs">
                      <span className="inline-block px-2 py-0.5 rounded bg-blue-50 text-blue-700 font-semibold">
                        {PERIOD_TYPE_LABELS[plan.periodType]}
                      </span>
                      <span className="ml-2 text-gray-500">{formatPlanPeriod(plan)}</span>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap gap-1">
                        {enabledMetrics.map(m => (
                          <span key={m} className="inline-block px-2 py-0.5 rounded-full text-[11px] bg-purple-50 text-purple-700 font-medium">
                            {m}
                          </span>
                        ))}
                        {enabledMetrics.length === 0 && <span className="text-xs text-gray-400">None</span>}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-xs text-gray-600">{appliesToLabel}</td>
                    <td className="px-4 py-3 text-center">
                      <span className={`inline-block px-2 py-0.5 rounded-full text-[11px] font-bold ${STATUS_COLORS[plan.status] ?? 'bg-gray-100 text-gray-600'}`}>
                        {plan.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          onClick={() => setPlanModal({ plan })}
                          className="p-1.5 rounded hover:bg-gray-100 text-gray-500 hover:text-gray-700 transition-colors"
                          title="Edit"
                        >
                          <Pencil size={13} />
                        </button>
                        <button
                          onClick={() => handleDuplicatePlan(plan.id)}
                          className="p-1.5 rounded hover:bg-gray-100 text-gray-500 hover:text-gray-700 transition-colors"
                          title="Duplicate"
                        >
                          <Copy size={13} />
                        </button>
                        {plan.status !== 'Closed' && (
                          <button
                            onClick={() => handleClosePlan(plan.id)}
                            className="p-1.5 rounded hover:bg-red-50 text-gray-400 hover:text-red-600 transition-colors"
                            title="Close plan"
                          >
                            <X size={13} />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        )}
      </div>

      {/* Incentive cards — side by side at xl+ */}
      <div className="grid gap-5 xl:grid-cols-2">
        {/* Sales Incentive card */}
        <div className="bg-white rounded-xl border border-gray-200 p-5 space-y-4">
          <h2 className="text-sm font-bold text-gray-800">Sales Incentive Amounts (per new connection, earned on first payment)</h2>
          <div className="grid grid-cols-2 gap-4 max-w-sm">
            <div>
              <label className="block text-xs font-semibold text-gray-600 mb-1">Residential (₹)</label>
              <input
                type="number" min={0}
                value={form.salesResidential}
                onChange={e => setForm(f => ({ ...f, salesResidential: e.target.value }))}
                className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#0A8DCD]/30"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-600 mb-1">Corporate (₹)</label>
              <input
                type="number" min={0}
                value={form.salesCorporate}
                onChange={e => setForm(f => ({ ...f, salesCorporate: e.target.value }))}
                className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#0A8DCD]/30"
              />
            </div>
          </div>
          <div className="flex items-center gap-3">
            <Button onClick={handleSaveSettings} icon={saved ? <CheckCircle2 size={15} /> : <Target size={15} />}>
              {saved ? 'Saved' : 'Save Changes'}
            </Button>
            {saved && <span className="text-sm text-emerald-600 font-medium">Incentive amounts updated.</span>}
          </div>
        </div>

        {/* Engineer Incentive card */}
        <div className="bg-white rounded-xl border border-gray-200 p-5 space-y-4">
          <h2 className="text-sm font-bold text-gray-800">Engineer Incentives (per completed job)</h2>
          <div className="grid grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-gray-600 mb-1">Ticket Resolved (₹)</label>
              <input
                type="number" min={0}
                value={form.engineerTicket ?? 30}
                onChange={e => setForm(f => ({ ...f, engineerTicket: e.target.value }))}
                className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#0A8DCD]/30"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-600 mb-1">Installation Completed (₹)</label>
              <input
                type="number" min={0}
                value={form.engineerInstallation ?? 150}
                onChange={e => setForm(f => ({ ...f, engineerInstallation: e.target.value }))}
                className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#0A8DCD]/30"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-600 mb-1">Hardware Recovery (₹)</label>
              <input
                type="number" min={0}
                value={form.engineerRecovery ?? 50}
                onChange={e => setForm(f => ({ ...f, engineerRecovery: e.target.value }))}
                className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#0A8DCD]/30"
              />
            </div>
          </div>
          <p className="text-xs text-gray-400">Not eligible if the ticket was reopened or the same customer raised a new ticket within 7 days of resolution.</p>
          <div className="flex items-center gap-3">
            <Button onClick={handleSaveEngSettings} icon={engSaved ? <CheckCircle2 size={15} /> : <Target size={15} />}>
              {engSaved ? 'Saved' : 'Save Changes'}
            </Button>
            {engSaved && <span className="text-sm text-emerald-600 font-medium">Engineer incentive amounts updated.</span>}
          </div>
        </div>
      </div>

      {/* Monthly targets table */}
      <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100">
          <h2 className="text-sm font-bold text-gray-800">Monthly Targets</h2>
          <div className="flex items-center gap-3">
            <Button variant="secondary" size="sm" icon={<Copy size={13} />} onClick={handleCopyFromLastMonth}>
              Copy from last month
            </Button>
            <div className="flex items-center gap-1">
              <button onClick={() => handlePeriodChange(prevPeriod(period))}
                className="p-1 rounded hover:bg-gray-100 text-gray-500 transition-colors">
                <ChevronLeft size={16} />
              </button>
              <span className="text-sm font-semibold text-gray-800 w-36 text-center">{formatPeriod(period)}</span>
              <button onClick={() => handlePeriodChange(nextPeriod(period))}
                className="p-1 rounded hover:bg-gray-100 text-gray-500 transition-colors">
                <ChevronRight size={16} />
              </button>
            </div>
          </div>
        </div>

        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-gray-100 bg-gray-50">
              <th className="px-4 py-3 text-left font-semibold text-gray-600">Salesperson</th>
              <th className="px-4 py-3 text-center font-semibold text-gray-600">Target</th>
              <th className="px-4 py-3 text-center font-semibold text-gray-600">Achieved</th>
              <th className="px-4 py-3 text-center font-semibold text-gray-600">% Achieved</th>
              <th className="px-4 py-3 text-right font-semibold text-gray-600">Earned ₹</th>
              <th className="px-4 py-3 text-right font-semibold text-gray-600">Pending ₹</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(row => (
              <tr
                key={row.exec}
                className="border-b border-gray-100 hover:bg-gray-50 cursor-pointer transition-colors"
                onClick={() => { if (editingExec !== row.exec) setDetailExec(row.exec) }}
              >
                <td className="px-4 py-3 font-medium text-gray-900">{row.exec}</td>
                <td className="px-4 py-3 text-center" onClick={e => { e.stopPropagation(); handleStartEdit(row.exec) }}>
                  {editingExec === row.exec ? (
                    <div className="flex items-center justify-center gap-1" onClick={e => e.stopPropagation()}>
                      <input
                        type="number" min={0}
                        value={editValue}
                        onChange={e => setEditValue(e.target.value)}
                        onKeyDown={e => { if (e.key === 'Enter') handleSaveTarget(row.exec); if (e.key === 'Escape') setEditingExec(null) }}
                        autoFocus
                        className="w-16 border border-brand-blue rounded px-2 py-1 text-sm text-center focus:outline-none focus:ring-2 focus:ring-[#0A8DCD]/30"
                      />
                      <button onClick={() => handleSaveTarget(row.exec)} className="text-emerald-600 hover:text-emerald-700 font-semibold text-xs">✓</button>
                      <button onClick={() => setEditingExec(null)} className="text-gray-400 hover:text-gray-600 text-xs">✕</button>
                    </div>
                  ) : (
                    <span className="cursor-pointer hover:underline text-gray-800">{row.target}</span>
                  )}
                </td>
                <td className="px-4 py-3 text-center font-semibold text-emerald-700">{row.achieved}</td>
                <td className="px-4 py-3 text-center">
                  <span className={`inline-block px-2 py-0.5 rounded-full text-[11px] font-bold ${
                    row.pct >= 100 ? 'bg-emerald-100 text-emerald-700'
                    : row.pct >= 60 ? 'bg-blue-100 text-blue-700'
                    : 'bg-amber-100 text-amber-700'
                  }`}>{row.pct}%</span>
                </td>
                <td className="px-4 py-3 text-right font-semibold text-emerald-700">₹{row.earnedAmt.toLocaleString()}</td>
                <td className="px-4 py-3 text-right text-amber-700">₹{row.pendingAmt.toLocaleString()}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="bg-gray-50 border-t-2 border-gray-200">
              <td className="px-4 py-3 font-bold text-gray-700">Team Total</td>
              <td className="px-4 py-3 text-center font-bold text-gray-700">{rows.reduce((s, r) => s + r.target, 0)}</td>
              <td className="px-4 py-3 text-center font-bold text-emerald-700">{rows.reduce((s, r) => s + r.achieved, 0)}</td>
              <td className="px-4 py-3 text-center">
                {(() => {
                  const totalTarget = rows.reduce((s, r) => s + r.target, 0)
                  const totalAchieved = rows.reduce((s, r) => s + r.achieved, 0)
                  const pct = totalTarget > 0 ? Math.round((totalAchieved / totalTarget) * 100) : 0
                  return <span className={`inline-block px-2 py-0.5 rounded-full text-[11px] font-bold ${pct >= 100 ? 'bg-emerald-100 text-emerald-700' : pct >= 60 ? 'bg-blue-100 text-blue-700' : 'bg-amber-100 text-amber-700'}`}>{pct}%</span>
                })()}
              </td>
              <td className="px-4 py-3 text-right font-bold text-emerald-700">₹{rows.reduce((s, r) => s + r.earnedAmt, 0).toLocaleString()}</td>
              <td className="px-4 py-3 text-right font-bold text-amber-700">₹{rows.reduce((s, r) => s + r.pendingAmt, 0).toLocaleString()}</td>
            </tr>
          </tfoot>
        </table>
      </div>

      {/* Detail modal */}
      <Modal isOpen={!!detailExec} onClose={() => setDetailExec(null)} title={`${detailExec} — ${formatPeriod(period)}`} size="lg">
        {detailInc && (
          <div className="space-y-4 p-1">
            <div className="grid grid-cols-3 gap-3 text-center">
              <div className="bg-gray-50 rounded-xl p-3">
                <p className="text-xl font-bold text-gray-900">{detailInc.activated}</p>
                <p className="text-xs text-gray-500">Connections</p>
              </div>
              <div className="bg-emerald-50 rounded-xl p-3">
                <p className="text-xl font-bold text-emerald-700">₹{detailInc.earnedAmount.toLocaleString()}</p>
                <p className="text-xs text-gray-500">Earned</p>
              </div>
              <div className="bg-amber-50 rounded-xl p-3">
                <p className="text-xl font-bold text-amber-700">₹{detailInc.pendingAmount.toLocaleString()}</p>
                <p className="text-xs text-gray-500">Pending</p>
              </div>
            </div>
            <div className="border border-gray-200 rounded-lg overflow-hidden">
              <table className="w-full text-sm">
                <thead className="bg-gray-50 border-b border-gray-100">
                  <tr>
                    <th className="px-3 py-2 text-left text-xs font-semibold text-gray-500">Customer</th>
                    <th className="px-3 py-2 text-left text-xs font-semibold text-gray-500">Type</th>
                    <th className="px-3 py-2 text-left text-xs font-semibold text-gray-500">Activated</th>
                    <th className="px-3 py-2 text-left text-xs font-semibold text-gray-500">First Payment</th>
                    <th className="px-3 py-2 text-right text-xs font-semibold text-gray-500">Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {detailInc.rows.length === 0 && (
                    <tr><td colSpan={5} className="px-3 py-6 text-center text-gray-400">No activations this month.</td></tr>
                  )}
                  {detailInc.rows.map(r => (
                    <tr key={r.customerId} className="border-b border-gray-100">
                      <td className="px-3 py-2.5">
                        <p className="font-medium text-gray-900">{r.customer}</p>
                        <p className="text-xs text-gray-400 font-mono">{r.customerId}</p>
                      </td>
                      <td className="px-3 py-2.5">
                        <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium ${r.type === 'Corporate' ? 'bg-purple-100 text-purple-700' : 'bg-blue-100 text-blue-700'}`}>
                          {r.type}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-gray-600 text-xs">{r.activationDate}</td>
                      <td className="px-3 py-2.5 text-xs">
                        {r.firstPaymentDate
                          ? <span className="text-emerald-700 font-semibold">{r.firstPaymentDate}</span>
                          : <span className="text-amber-600">Pending</span>}
                      </td>
                      <td className="px-3 py-2.5 text-right">
                        <span className={`font-bold text-sm ${r.earned ? 'text-emerald-700' : 'text-amber-600'}`}>
                          ₹{r.amount.toLocaleString()}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </Modal>

      {/* Plan create/edit modal */}
      <Modal
        isOpen={!!planModal}
        onClose={() => setPlanModal(null)}
        title={planModal?.plan?.id ? `Edit Plan — ${planModal.plan.name}` : 'Create New Target Plan'}
        size="lg"
      >
        {planModal && (
          <PlanModal
            initPlan={planModal.plan}
            onSave={handleSavePlan}
            onClose={() => setPlanModal(null)}
          />
        )}
      </Modal>
    </div>
  )
}
