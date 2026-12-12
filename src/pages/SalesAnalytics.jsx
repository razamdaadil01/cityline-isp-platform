import { useState, useEffect } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import {
  Users, TrendingUp, CheckCircle2, XCircle, PhoneCall,
  Layers, ArrowLeft, Target, Award, AlertCircle, Eye,
} from 'lucide-react'
import { getSalesPermission, subscribeSalesPermission, CURRENT_USER } from '../data/salesPermissionStore'
import {
  getSalesTargets, ensureMonth, subscribeSalesTargets, SALES_TEAM,
  getPlans, getPlansForPeriod, subscribePlans,
  getUserTargets, computeAchievement, formatPlanPeriod, getPeriodWindow,
} from '../data/salesTargetsStore'
import { getAllCustomers } from '../data/customersData'
import { getPayments } from '../data/paymentsStore'
import { computeSalesIncentive } from '../utils/incentiveCalc'
import Modal from '../components/ui/Modal'
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, Legend, PieChart, Pie, Cell,
  LineChart, Line,
} from 'recharts'
import Button from '../components/ui/Button'
import Badge from '../components/ui/Badge'

// ── Brand colours ─────────────────────────────────────────────────────────────

const NAVY   = '#0F2744'
const BLUE   = '#0A8DCD'
const ORANGE = '#E8541A'

// ── Mock data ─────────────────────────────────────────────────────────────────

const FUNNEL_DATA = [
  { stage: 'New Inquiry',  count: 28, fill: BLUE    },
  { stage: 'Contacted',    count: 20, fill: '#22d3ee' },
  { stage: 'Follow-up',    count: 15, fill: '#a855f7' },
  { stage: 'Site Survey',  count: 11, fill: '#f59e0b' },
  { stage: 'Quotation',    count:  8, fill: ORANGE  },
  { stage: 'Negotiation',  count:  5, fill: '#ec4899' },
  { stage: 'Won',          count: 24, fill: '#10b981' },
]

const SOURCE_DATA = [
  { name: 'Website',   value: 28 },
  { name: 'Referral',  value: 24 },
  { name: 'Walk-in',   value: 19 },
  { name: 'Cold Call', value: 16 },
]
const SOURCE_COLORS = [BLUE, '#10b981', ORANGE, '#6b7280']

const REVENUE_DATA = [
  { month: 'Jan', forecast: 420000, actual: 380000 },
  { month: 'Feb', forecast: 480000, actual: 460000 },
  { month: 'Mar', forecast: 520000, actual: 510000 },
  { month: 'Apr', forecast: 560000, actual: 540000 },
  { month: 'May', forecast: 620000, actual: null   },
]

const TOP_EXECS = [
  { name: 'Arjun Kumar',  leads: 28, won: 9, rate: '32.1', revenue: '₹2.4L' },
  { name: 'Preethi Nair', leads: 24, won: 7, rate: '29.2', revenue: '₹2.1L' },
  { name: 'Anita Sharma', leads: 20, won: 5, rate: '25.0', revenue: '₹1.8L' },
  { name: 'Suresh Babu',  leads: 15, won: 3, rate: '20.0', revenue: '₹1.2L' },
  { name: 'Ravi Menon',   leads: 12, won: 2, rate: '16.7', revenue: '₹0.9L' },
]

const TEAM_DATA = [
  { rep: 'Arjun Kumar',  assigned: 28, active: 18, won: 9, lost: 3, rate: '32.1', overdue: 2 },
  { rep: 'Preethi Nair', assigned: 24, active: 16, won: 7, lost: 2, rate: '29.2', overdue: 1 },
  { rep: 'Anita Sharma', assigned: 20, active: 14, won: 5, lost: 3, rate: '25.0', overdue: 3 },
  { rep: 'Suresh Babu',  assigned: 15, active: 11, won: 3, lost: 2, rate: '20.0', overdue: 0 },
]

const TEAM_CONVERSION = TEAM_DATA.map(r => ({ rep: r.rep.split(' ')[0], rate: parseFloat(r.rate) }))

const FOLLOWUP_RATE = [
  { rep: 'Arjun',  rate: 85 },
  { rep: 'Preethi', rate: 78 },
  { rep: 'Anita',  rate: 72 },
  { rep: 'Suresh', rate: 92 },
]

const PIPELINE_DIST = [
  { name: 'B2C',        value: 52, fill: BLUE       },
  { name: 'Enterprise', value: 22, fill: '#0ea5e9'  },
  { name: 'ILL',        value: 13, fill: '#7c3aed'  },
  { name: 'Custom',     value: 10, fill: ORANGE     },
]

const MY_STAGES = [
  { stage: 'Negotiation',  count: 2 },
  { stage: 'Quotation',    count: 2 },
  { stage: 'Site Survey',  count: 2 },
  { stage: 'Follow-up',    count: 3 },
  { stage: 'Contacted',    count: 4 },
  { stage: 'New Inquiry',  count: 5 },
]

const MY_FOLLOWUPS = [
  { name: 'Ramesh Nair',     phone: '9876001122', time: '10:00 AM', priority: 'high'   },
  { name: 'Harish Kulkarni', phone: '9988001133', time: '02:30 PM', priority: 'medium' },
  { name: 'Arun Pillai',     phone: '9087654321', time: '04:00 PM', priority: 'medium' },
]

// ── Helpers ───────────────────────────────────────────────────────────────────

function KpiCard({ label, value, sub, icon: Icon, color, bg }) {
  return (
    <div className="bg-white rounded-xl border border-surface-border shadow-card px-5 py-4 flex items-center gap-4">
      <div className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${bg}`}>
        <Icon size={20} className={color} />
      </div>
      <div>
        <p className="text-2xl font-bold text-gray-900">{value}</p>
        <p className="text-xs text-gray-500 leading-tight">{label}</p>
        {sub && <p className="text-[11px] text-gray-400 mt-0.5">{sub}</p>}
      </div>
    </div>
  )
}

function SectionCard({ title, children }) {
  return (
    <div className="bg-white rounded-xl border border-surface-border shadow-card p-5">
      {title && <h3 className="text-sm font-bold text-gray-800 mb-4">{title}</h3>}
      {children}
    </div>
  )
}

function fmtRevenue(v) {
  if (v >= 100000) return `₹${(v / 100000).toFixed(1)}L`
  return `₹${(v / 1000).toFixed(0)}K`
}

const CustomTooltip = ({ active, payload, label }) => {
  if (!active || !payload?.length) return null
  return (
    <div className="bg-white border border-surface-border rounded-lg shadow-lg px-3 py-2 text-xs">
      <p className="font-semibold text-gray-700 mb-1">{label}</p>
      {payload.map((p, i) => (
        <p key={i} style={{ color: p.color }} className="font-medium">
          {p.name}: {typeof p.value === 'number' && p.value > 10000 ? fmtRevenue(p.value) : p.value}
        </p>
      ))}
    </div>
  )
}

function _currentPeriod() {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

function _formatPeriod(period) {
  const [y, m] = period.split('-')
  return new Date(Number(y), Number(m) - 1, 1).toLocaleString('default', { month: 'long', year: 'numeric' })
}

// ── Role views ────────────────────────────────────────────────────────────────

const METRIC_DISPLAY = {
  leadsWon:         { label: 'Leads Won',    fmt: v => v        },
  leadsCreated:     { label: 'Leads Created', fmt: v => v        },
  revenueCollected: { label: 'Revenue',       fmt: v => `₹${(v / 1000).toFixed(0)}K` },
}

function OwnerView() {
  const period = _currentPeriod()
  const today = new Date()
  const [targets, setTargets] = useState(() => { ensureMonth(period); return getSalesTargets() })
  const [plans, setPlans] = useState(getPlans)
  const [detailExec, setDetailExec] = useState(null)
  const [periodView, setPeriodView] = useState('month') // 'month' | 'quarter' | 'custom'
  const [customMonth, setCustomMonth] = useState(period)

  useEffect(() => subscribeSalesTargets(setTargets), [])
  useEffect(() => subscribePlans(setPlans), [])

  const refDate = periodView === 'custom'
    ? (() => { const [y, m] = customMonth.split('-').map(Number); return new Date(y, m - 1, 15) })()
    : today

  const selectedPlan = (() => {
    const all = getPlansForPeriod(refDate)
    if (periodView === 'month')   return all.find(p => p.periodType === 'monthly') ?? all[0] ?? null
    if (periodView === 'quarter') return all.find(p => p.periodType === 'quarterly') ?? all[0] ?? null
    return all[0] ?? null
  })()

  const enabledMetricKeys = selectedPlan
    ? Object.entries(selectedPlan.metrics).filter(([, m]) => m.enabled).map(([k]) => k)
    : []

  const periodTargets = targets.filter(t => t.period === period)
  const teamRows = SALES_TEAM.map(exec => {
    const tgt = periodTargets.find(t => t.salesExecutive === exec)
    const target = tgt?.targetConnections ?? 0
    const inc = computeSalesIncentive(exec, period)
    const pct = target > 0 ? Math.round((inc.activated / target) * 100) : 0
    const ach = selectedPlan ? computeAchievement(exec, selectedPlan) : null
    const planTargets = selectedPlan
      ? (getUserTargets(exec, refDate).find(t => t.plan.id === selectedPlan.id) ?? null)
      : null
    return { exec, target, achieved: inc.activated, pct, earnedAmt: inc.earnedAmount, pendingAmt: inc.pendingAmount, inc, ach, planTargets }
  }).sort((a, b) => b.achieved - a.achieved)

  const detailInc = detailExec ? computeSalesIncentive(detailExec, period) : null

  return (
    <div className="space-y-5">
      {/* KPI row */}
      <div className="grid grid-cols-4 gap-4">
        <KpiCard label="Total Leads"      value={87}      icon={Users}        color="text-brand-blue"   bg="bg-brand-blue/10"   />
        <KpiCard label="Won This Month"   value={24}      icon={CheckCircle2} color="text-emerald-700"  bg="bg-emerald-100"     />
        <KpiCard label="Lost"             value={12}      icon={XCircle}      color="text-red-600"      bg="bg-red-100"         />
        <KpiCard label="Conversion Rate"  value="27.6%"   icon={TrendingUp}   color="text-brand-orange" bg="bg-brand-orange/10" />
      </div>

      {/* Charts row 1 */}
      <div className="grid grid-cols-3 gap-5">
        <div className="col-span-2">
          <SectionCard title="Pipeline Funnel — Stage-wise Lead Count">
            <ResponsiveContainer width="100%" height={220}>
              <BarChart data={FUNNEL_DATA} margin={{ top: 4, right: 8, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="stage" tick={{ fontSize: 10, fill: '#6b7280' }} tickLine={false} axisLine={false} />
                <YAxis tick={{ fontSize: 10, fill: '#6b7280' }} tickLine={false} axisLine={false} />
                <Tooltip content={<CustomTooltip />} />
                <Bar dataKey="count" name="Leads" radius={[4, 4, 0, 0]}>
                  {FUNNEL_DATA.map((entry, i) => <Cell key={i} fill={entry.fill} />)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </SectionCard>
        </div>

        <SectionCard title="Source-wise Leads">
          <ResponsiveContainer width="100%" height={220}>
            <PieChart>
              <Pie data={SOURCE_DATA} cx="50%" cy="50%" innerRadius={52} outerRadius={78}
                dataKey="value" nameKey="name" paddingAngle={3}>
                {SOURCE_DATA.map((_, i) => <Cell key={i} fill={SOURCE_COLORS[i]} />)}
              </Pie>
              <Tooltip content={<CustomTooltip />} />
              <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 11 }} />
            </PieChart>
          </ResponsiveContainer>
        </SectionCard>
      </div>

      {/* Charts row 2 */}
      <div className="grid grid-cols-3 gap-5">
        <div className="col-span-2">
          <SectionCard title="Monthly Revenue Forecast">
            <ResponsiveContainer width="100%" height={200}>
              <LineChart data={REVENUE_DATA} margin={{ top: 4, right: 8, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="month" tick={{ fontSize: 10, fill: '#6b7280' }} tickLine={false} axisLine={false} />
                <YAxis tick={{ fontSize: 10, fill: '#6b7280' }} tickLine={false} axisLine={false}
                  tickFormatter={v => `${(v / 100000).toFixed(1)}L`} />
                <Tooltip content={<CustomTooltip />} />
                <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 11 }} />
                <Line type="monotone" dataKey="forecast" name="Forecast" stroke={BLUE} strokeWidth={2}
                  strokeDasharray="5 3" dot={{ r: 3, fill: BLUE }} />
                <Line type="monotone" dataKey="actual" name="Actual" stroke={ORANGE} strokeWidth={2.5}
                  dot={{ r: 4, fill: ORANGE }} connectNulls={false} />
              </LineChart>
            </ResponsiveContainer>
          </SectionCard>
        </div>

        {/* Top performers by connections */}
        <SectionCard title="Top — New Connections">
          <div className="space-y-2">
            {teamRows.filter(r => r.achieved > 0).map((r, i) => (
              <div key={r.exec} className="flex items-center gap-2 cursor-pointer hover:bg-gray-50 rounded-lg p-1 transition-colors" onClick={() => setDetailExec(r.exec)}>
                <span className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold text-white shrink-0 ${
                  i === 0 ? 'bg-amber-400' : i === 1 ? 'bg-gray-400' : i === 2 ? 'bg-orange-600' : 'bg-gray-300'
                }`}>{i + 1}</span>
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-semibold text-gray-800 truncate">{r.exec}</p>
                  <div className="flex items-center gap-2 mt-0.5">
                    <span className="text-[10px] text-gray-400">{r.achieved}/{r.target} target</span>
                    <span className="text-[10px] text-emerald-600 font-semibold">{r.pct}%</span>
                  </div>
                </div>
                <span className="text-xs font-bold text-emerald-700 shrink-0">₹{r.earnedAmt.toLocaleString()}</span>
              </div>
            ))}
            {teamRows.every(r => r.achieved === 0) && (
              <p className="text-xs text-gray-400 text-center py-4">No activations this month yet.</p>
            )}
          </div>
        </SectionCard>
      </div>

      {/* Team targets & incentives table */}
      <div className="bg-white rounded-xl border border-surface-border shadow-card">
        {/* Header with period picker */}
        <div className="flex items-center justify-between px-5 py-3 border-b border-surface-border">
          <h3 className="text-sm font-bold text-gray-800">Team Targets &amp; Incentives — {_formatPeriod(period)}</h3>
          <div className="flex items-center gap-2">
            <div className="flex rounded-lg border border-gray-200 overflow-hidden text-xs">
              {[['month', 'This Month'], ['quarter', 'This Quarter'], ['custom', 'Custom']].map(([v, l]) => (
                <button
                  key={v}
                  onClick={() => setPeriodView(v)}
                  className={`px-3 py-1.5 font-medium transition-colors ${periodView === v ? 'bg-brand-blue text-white' : 'bg-white text-gray-600 hover:bg-gray-50'}`}
                >
                  {l}
                </button>
              ))}
            </div>
            {periodView === 'custom' && (
              <input
                type="month" value={customMonth}
                onChange={e => setCustomMonth(e.target.value)}
                className="border border-gray-200 rounded-lg px-2 py-1 text-xs focus:outline-none focus:ring-2 focus:ring-[#0A8DCD]/30"
              />
            )}
            {selectedPlan && (
              <span className="text-[11px] text-gray-500 italic">
                Plan: {selectedPlan.name}
              </span>
            )}
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left border-b border-surface-border">
                <th className="pb-2.5 pt-3 text-xs font-semibold text-gray-500 uppercase tracking-wide px-4 whitespace-nowrap">Salesperson</th>
                {enabledMetricKeys.map(k => (
                  <th key={k} className="pb-2.5 pt-3 text-xs font-semibold text-purple-600 uppercase tracking-wide pr-4 whitespace-nowrap">
                    {METRIC_DISPLAY[k]?.label ?? k}
                  </th>
                ))}
                <th className="pb-2.5 pt-3 text-xs font-semibold text-gray-500 uppercase tracking-wide pr-4 whitespace-nowrap">Earned ₹</th>
                <th className="pb-2.5 pt-3 text-xs font-semibold text-gray-500 uppercase tracking-wide whitespace-nowrap">Pending ₹</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-surface-border">
              {teamRows.map(row => (
                <tr key={row.exec} className="hover:bg-gray-50/50 transition-colors cursor-pointer" onClick={() => setDetailExec(row.exec)}>
                  <td className="py-2.5 pl-4 pr-4 font-semibold text-gray-800">{row.exec}</td>
                  {enabledMetricKeys.map(k => {
                    const achVal = row.ach ? row.ach[k] : 0
                    const tgtVal = row.planTargets ? row.planTargets[k] : null
                    const mpct = tgtVal > 0 ? Math.min(100, Math.round((achVal / tgtVal) * 100)) : null
                    return (
                      <td key={k} className="py-2.5 pr-4">
                        <div className="flex flex-col gap-0.5 min-w-[80px]">
                          <span className="text-xs font-semibold text-purple-700">
                            {METRIC_DISPLAY[k]?.fmt(achVal) ?? achVal}
                            {tgtVal != null && <span className="font-normal text-gray-400"> / {METRIC_DISPLAY[k]?.fmt(tgtVal) ?? tgtVal}</span>}
                          </span>
                          {mpct != null && (
                            <div className="h-1.5 bg-gray-100 rounded-full overflow-hidden w-20">
                              <div className="h-full rounded-full" style={{ width: `${mpct}%`, backgroundColor: mpct >= 80 ? '#10b981' : mpct >= 50 ? BLUE : ORANGE }} />
                            </div>
                          )}
                        </div>
                      </td>
                    )
                  })}
                  <td className="py-2.5 pr-4 font-semibold text-emerald-700">₹{row.earnedAmt.toLocaleString()}</td>
                  <td className="py-2.5 text-amber-700">₹{row.pendingAmt.toLocaleString()}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-surface-border bg-gray-50/50">
                <td className="py-2.5 pl-4 pr-4 font-bold text-gray-700">Team Total</td>
                {enabledMetricKeys.map(k => {
                  const total = teamRows.reduce((s, r) => s + (r.ach ? r.ach[k] : 0), 0)
                  return <td key={k} className="py-2.5 pr-4 font-bold text-purple-700">{METRIC_DISPLAY[k]?.fmt(total) ?? total}</td>
                })}
                <td className="py-2.5 pr-4 font-bold text-emerald-700">₹{teamRows.reduce((s, r) => s + r.earnedAmt, 0).toLocaleString()}</td>
                <td className="py-2.5 font-bold text-amber-700">₹{teamRows.reduce((s, r) => s + r.pendingAmt, 0).toLocaleString()}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>

      {/* Detail modal */}
      <Modal isOpen={!!detailExec} onClose={() => setDetailExec(null)}
        title={`${detailExec}${selectedPlan ? ` — ${formatPlanPeriod(selectedPlan)}` : ''}`} size="lg">
        {detailInc && (
          <div className="space-y-5 p-1">
            {/* Earned / Pending summary */}
            <div className="grid grid-cols-2 gap-3 text-center">
              <div className="bg-emerald-50 rounded-xl p-3">
                <p className="text-xl font-bold text-emerald-700">₹{detailInc.earnedAmount.toLocaleString()}</p>
                <p className="text-xs text-gray-500">Incentive Earned</p>
              </div>
              <div className="bg-amber-50 rounded-xl p-3">
                <p className="text-xl font-bold text-amber-700">₹{detailInc.pendingAmount.toLocaleString()}</p>
                <p className="text-xs text-gray-500">Incentive Pending</p>
              </div>
            </div>

            {/* Plan metric achievement */}
            {selectedPlan && (() => {
              const ach = computeAchievement(detailExec, selectedPlan)
              const tgt = getUserTargets(detailExec, refDate).find(t => t.plan.id === selectedPlan.id) ?? null
              const enabledKeys = Object.entries(selectedPlan.metrics).filter(([, m]) => m.enabled).map(([k]) => k)
              if (enabledKeys.length === 0) return null
              return (
                <div className="space-y-2">
                  <p className="text-xs font-bold text-gray-500 uppercase tracking-wide">Target vs Achievement</p>
                  <div className={`grid gap-3 grid-cols-${Math.min(enabledKeys.length, 3)}`}>
                    {enabledKeys.map(k => {
                      const achVal = ach[k] ?? 0
                      const tgtVal = tgt ? tgt[k] : null
                      const pct = tgtVal > 0 ? Math.min(100, Math.round((achVal / tgtVal) * 100)) : 0
                      const display = METRIC_DISPLAY[k] ?? { label: k, fmt: v => v }
                      return (
                        <div key={k} className="bg-gray-50 rounded-lg p-3 space-y-1.5">
                          <p className="text-[11px] text-gray-500 font-semibold uppercase tracking-wide">{display.label}</p>
                          <p className="text-xl font-bold text-gray-900">{display.fmt(achVal)}</p>
                          {tgtVal != null && (
                            <>
                              <div className="h-1.5 bg-gray-200 rounded-full overflow-hidden">
                                <div className="h-full rounded-full" style={{ width: `${pct}%`, backgroundColor: pct >= 80 ? '#10b981' : pct >= 50 ? BLUE : ORANGE }} />
                              </div>
                              <p className="text-[11px] text-gray-400">{pct}% of {display.fmt(tgtVal)}</p>
                            </>
                          )}
                        </div>
                      )
                    })}
                  </div>
                </div>
              )
            })()}

            {/* Leads won list */}
            {selectedPlan && (() => {
              const { start, end } = getPeriodWindow(selectedPlan.periodType, selectedPlan.periodStart)
              const inWin = d => d != null && d >= start && d <= end
              const wonList = getAllCustomers()
                .filter(c => c.salesExecutive === detailExec && inWin(c.activationDate ? new Date(c.activationDate) : null))
              if (wonList.length === 0) return null
              return (
                <div>
                  <p className="text-xs font-bold text-gray-500 uppercase tracking-wide mb-2">Leads Won ({wonList.length})</p>
                  <div className="border border-gray-200 rounded-lg overflow-hidden">
                    <table className="w-full text-xs">
                      <thead className="bg-gray-50 border-b border-gray-100">
                        <tr>
                          <th className="px-3 py-2 text-left font-semibold text-gray-500">Customer ID</th>
                          <th className="px-3 py-2 text-left font-semibold text-gray-500">Customer</th>
                          <th className="px-3 py-2 text-left font-semibold text-gray-500">Date</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-100">
                        {wonList.map(c => (
                          <tr key={c.id}>
                            <td className="px-3 py-2 font-mono text-gray-500">{c.id}</td>
                            <td className="px-3 py-2 font-medium text-gray-900">{c.name}</td>
                            <td className="px-3 py-2 text-gray-600">{c.activationDate ?? '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )
            })()}

            {/* Payments counted list */}
            {selectedPlan && (() => {
              const { start, end } = getPeriodWindow(selectedPlan.periodType, selectedPlan.periodStart)
              const parseDate = str => {
                if (!str) return null
                const p = str.split('-').map(Number)
                if (p.length !== 3) return null
                return p[0] > 999 ? new Date(p[0], p[1]-1, p[2]) : new Date(p[2], p[1]-1, p[0])
              }
              const inWin = d => d != null && d >= start && d <= end
              const myCustomers = getAllCustomers().filter(c => c.salesExecutive === detailExec)
              const myCustomerIds = new Set(myCustomers.map(c => c.id))
              const customerMap = Object.fromEntries(myCustomers.map(c => [c.id, c.name]))
              const pmts = getPayments().filter(p => myCustomerIds.has(p.customerId) && inWin(parseDate(p.paymentDate)))
              if (pmts.length === 0) return null
              return (
                <div>
                  <p className="text-xs font-bold text-gray-500 uppercase tracking-wide mb-2">Payments Counted ({pmts.length})</p>
                  <div className="border border-gray-200 rounded-lg overflow-hidden">
                    <table className="w-full text-xs">
                      <thead className="bg-gray-50 border-b border-gray-100">
                        <tr>
                          <th className="px-3 py-2 text-left font-semibold text-gray-500">Receipt</th>
                          <th className="px-3 py-2 text-left font-semibold text-gray-500">Customer</th>
                          <th className="px-3 py-2 text-right font-semibold text-gray-500">Amount</th>
                          <th className="px-3 py-2 text-left font-semibold text-gray-500">Date</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-100">
                        {pmts.map(p => (
                          <tr key={p.id}>
                            <td className="px-3 py-2 font-mono text-gray-500">{p.receiptNo ?? p.id}</td>
                            <td className="px-3 py-2 font-medium text-gray-900">{customerMap[p.customerId] ?? p.customerId}</td>
                            <td className="px-3 py-2 text-right font-semibold text-emerald-700">₹{(p.paid || p.total || 0).toLocaleString()}</td>
                            <td className="px-3 py-2 text-gray-600">{p.paymentDate ?? '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )
            })()}
          </div>
        )}
      </Modal>
    </div>
  )
}

function ManagerView() {
  return (
    <div className="space-y-5">
      {/* Team performance table */}
      <SectionCard title="Team Performance">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left border-b border-surface-border">
                {['Sales Rep', 'Assigned', 'Active', 'Won', 'Lost', 'Conversion %', 'Overdue Follow-ups'].map(h => (
                  <th key={h} className="pb-2.5 text-xs font-semibold text-gray-500 uppercase tracking-wide pr-4 whitespace-nowrap">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-surface-border">
              {TEAM_DATA.map(row => (
                <tr key={row.rep} className="hover:bg-gray-50/50 transition-colors">
                  <td className="py-3 pr-4 font-semibold text-gray-800">{row.rep}</td>
                  <td className="py-3 pr-4 text-gray-600">{row.assigned}</td>
                  <td className="py-3 pr-4 text-brand-blue font-medium">{row.active}</td>
                  <td className="py-3 pr-4 text-emerald-700 font-medium">{row.won}</td>
                  <td className="py-3 pr-4 text-red-600">{row.lost}</td>
                  <td className="py-3 pr-4">
                    <span className={`inline-block px-2 py-0.5 rounded-full text-[11px] font-bold ${
                      parseFloat(row.rate) >= 30 ? 'bg-emerald-100 text-emerald-700'
                      : parseFloat(row.rate) >= 25 ? 'bg-blue-100 text-blue-700'
                      : 'bg-amber-100 text-amber-700'
                    }`}>{row.rate}%</span>
                  </td>
                  <td className="py-3">
                    {row.overdue > 0
                      ? <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-red-600 bg-red-50 px-2 py-0.5 rounded-full">
                          <AlertCircle size={10} /> {row.overdue}
                        </span>
                      : <span className="text-[11px] text-emerald-600 font-semibold">Clear ✓</span>
                    }
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </SectionCard>

      {/* Charts row */}
      <div className="grid grid-cols-3 gap-5">
        <div className="col-span-2">
          <SectionCard title="Team Conversion Rate (%)">
            <ResponsiveContainer width="100%" height={200}>
              <BarChart data={TEAM_CONVERSION} margin={{ top: 4, right: 8, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="rep" tick={{ fontSize: 11, fill: '#6b7280' }} tickLine={false} axisLine={false} />
                <YAxis tick={{ fontSize: 10, fill: '#6b7280' }} tickLine={false} axisLine={false}
                  tickFormatter={v => `${v}%`} domain={[0, 40]} />
                <Tooltip content={<CustomTooltip />} />
                <Bar dataKey="rate" name="Conversion %" fill={BLUE} radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </SectionCard>
        </div>

        <SectionCard title="Pipeline Lead Distribution">
          <ResponsiveContainer width="100%" height={200}>
            <PieChart>
              <Pie data={PIPELINE_DIST} cx="50%" cy="50%" innerRadius={48} outerRadius={72}
                dataKey="value" nameKey="name" paddingAngle={3}>
                {PIPELINE_DIST.map((entry, i) => <Cell key={i} fill={entry.fill} />)}
              </Pie>
              <Tooltip content={<CustomTooltip />} />
              <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 11 }} />
            </PieChart>
          </ResponsiveContainer>
        </SectionCard>
      </div>

      {/* Follow-up completion */}
      <SectionCard title="Follow-up Completion Rate per Rep">
        <div className="space-y-4">
          {FOLLOWUP_RATE.map(r => (
            <div key={r.rep}>
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-sm font-semibold text-gray-700">{r.rep}</span>
                <span className="text-sm font-bold text-gray-900">{r.rate}%</span>
              </div>
              <div className="h-2 bg-gray-100 rounded-full overflow-hidden">
                <div
                  className="h-full rounded-full transition-all"
                  style={{ width: `${r.rate}%`, backgroundColor: r.rate >= 85 ? '#10b981' : r.rate >= 75 ? BLUE : ORANGE }}
                />
              </div>
            </div>
          ))}
        </div>
      </SectionCard>
    </div>
  )
}

function ExecView({ execName = CURRENT_USER }) {
  const today = new Date()
  const period = _currentPeriod()
  const [targets, setTargets] = useState(() => { ensureMonth(period); return getSalesTargets() })
  const [plans, setPlans] = useState(getPlans)

  useEffect(() => subscribeSalesTargets(setTargets), [])
  useEffect(() => subscribePlans(setPlans), [])

  const inc = computeSalesIncentive(execName, period)

  // Per-plan cards
  const activePlanCards = getPlansForPeriod(today).map(plan => {
    const ach = computeAchievement(execName, plan)
    const { end } = getPeriodWindow(plan.periodType, plan.periodStart)
    const daysLeft = Math.max(0, Math.ceil((end - today) / (1000 * 60 * 60 * 24)))
    const userTgt = getUserTargets(execName, today).find(t => t.plan.id === plan.id) ?? {}
    const enabledMetrics = Object.entries(plan.metrics).filter(([, m]) => m.enabled).map(([k]) => k)
    return { plan, ach, daysLeft, userTgt, enabledMetrics }
  })

  return (
    <div className="space-y-5">
      {/* KPI row */}
      <div className="grid grid-cols-3 gap-4">
        <KpiCard label="My Active Leads"    value={18}                                                        sub="Across all pipelines"                                           icon={Users}        color="text-brand-blue"   bg="bg-brand-blue/10"   />
        <KpiCard label="Incentive Earned"   value={`₹${inc.earnedAmount.toLocaleString()}`}                   sub={`${inc.earnedCount} connection${inc.earnedCount !== 1 ? 's' : ''} paid`}  icon={CheckCircle2} color="text-emerald-700"  bg="bg-emerald-100"     />
        <KpiCard label="Incentive Pending"  value={`₹${inc.pendingAmount.toLocaleString()}`}                  sub={`${inc.pendingCount} awaiting payment`}                         icon={Target}       color="text-amber-600"   bg="bg-amber-100"       />
      </div>

      {/* Plan progress cards */}
      {activePlanCards.length > 0 && (
        <div className="grid gap-4" style={{ gridTemplateColumns: `repeat(${Math.min(activePlanCards.length, 2)}, 1fr)` }}>
          {activePlanCards.map(({ plan, ach, daysLeft, userTgt, enabledMetrics }) => (
            <div key={plan.id} className="bg-white rounded-xl border border-surface-border shadow-card p-5 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-sm font-bold text-gray-900">{plan.name}</p>
                  <p className="text-xs text-gray-500 mt-0.5">{formatPlanPeriod(plan)}</p>
                </div>
                <span className="text-[11px] font-semibold text-gray-500 shrink-0 mt-0.5">{daysLeft}d left</span>
              </div>
              <div className="space-y-3">
                {enabledMetrics.map(k => {
                  const achVal = ach[k] ?? 0
                  const tgtVal = userTgt[k] ?? null
                  const pct = tgtVal > 0 ? Math.min(100, Math.round((achVal / tgtVal) * 100)) : 0
                  const display = METRIC_DISPLAY[k] ?? { label: k, fmt: v => v }
                  return (
                    <div key={k}>
                      <div className="flex items-center justify-between mb-1">
                        <span className="text-xs font-semibold text-gray-600">{display.label}</span>
                        <span className="text-xs font-bold text-gray-800">
                          {display.fmt(achVal)}{tgtVal != null && <span className="font-normal text-gray-400"> / {display.fmt(tgtVal)}</span>}
                          <span className={`ml-2 ${pct >= 80 ? 'text-emerald-600' : pct >= 50 ? 'text-blue-600' : 'text-amber-600'}`}>{pct}%</span>
                        </span>
                      </div>
                      <div className="h-2 bg-gray-100 rounded-full overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all"
                          style={{ width: `${pct}%`, backgroundColor: pct >= 80 ? '#10b981' : pct >= 50 ? BLUE : ORANGE }}
                        />
                      </div>
                    </div>
                  )
                })}
              </div>
              <div className="pt-2 border-t border-gray-100 flex items-center justify-between text-xs text-gray-500">
                <span>Incentive earned this period</span>
                <span className="font-bold text-emerald-700">₹{inc.earnedAmount.toLocaleString()}</span>
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="grid grid-cols-2 gap-5">
        {/* Today's follow-ups */}
        <SectionCard title="Today's Follow-ups">
          <div className="space-y-3">
            {MY_FOLLOWUPS.map(f => (
              <div key={f.name} className="flex items-center justify-between p-3 bg-gray-50 rounded-xl">
                <div className="flex items-center gap-3">
                  <div className={`w-2 h-2 rounded-full shrink-0 ${f.priority === 'high' ? 'bg-brand-orange' : 'bg-brand-blue'}`} />
                  <div>
                    <p className="text-sm font-semibold text-gray-800">{f.name}</p>
                    <p className="text-xs text-gray-500 font-mono">{f.phone}</p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold text-gray-600">{f.time}</span>
                  <a href={`tel:${f.phone}`}>
                    <Button variant="secondary" size="xs">Call</Button>
                  </a>
                </div>
              </div>
            ))}
          </div>
        </SectionCard>

        {/* Incentive status */}
        <SectionCard title="My Incentive Status">
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              {[
                { label: 'Connections Activated', value: inc.activated,                             color: 'text-gray-900'    },
                { label: 'Connections Earned',    value: inc.earnedCount,                           color: 'text-emerald-700' },
                { label: 'Earned Incentive',      value: `₹${inc.earnedAmount.toLocaleString()}`,   color: 'text-emerald-700' },
                { label: 'Pending Incentive',     value: `₹${inc.pendingAmount.toLocaleString()}`,  color: 'text-amber-600'   },
              ].map(s => (
                <div key={s.label} className="text-center p-3 bg-gray-50 rounded-xl">
                  <p className={`text-lg font-bold ${s.color}`}>{s.value}</p>
                  <p className="text-[11px] text-gray-500 mt-0.5 leading-tight">{s.label}</p>
                </div>
              ))}
            </div>
            <div className="flex items-center gap-3 text-xs text-gray-500 pt-1 border-t border-gray-100">
              <div className={`w-2 h-2 rounded-full shrink-0 ${inc.pendingCount > 0 ? 'bg-amber-400' : 'bg-emerald-400'}`} />
              {inc.pendingCount > 0
                ? `${inc.pendingCount} connection${inc.pendingCount !== 1 ? 's' : ''} awaiting first payment`
                : 'All activated connections have been paid'}
            </div>
          </div>
        </SectionCard>
      </div>

      {/* My conversion rate progress + My leads by stage */}
      <div className="grid grid-cols-2 gap-5">
        <SectionCard title="My Leads by Stage">
          <ResponsiveContainer width="100%" height={200}>
            <BarChart data={MY_STAGES} layout="vertical" margin={{ top: 0, right: 20, left: 10, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" horizontal={false} />
              <XAxis type="number" tick={{ fontSize: 10, fill: '#6b7280' }} tickLine={false} axisLine={false} />
              <YAxis type="category" dataKey="stage" tick={{ fontSize: 10, fill: '#6b7280' }} tickLine={false} axisLine={false} width={80} />
              <Tooltip content={<CustomTooltip />} />
              <Bar dataKey="count" name="Leads" fill={BLUE} radius={[0, 4, 4, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </SectionCard>

        <SectionCard title="My Conversion Rate">
          <div className="flex flex-col items-center justify-center h-full py-4">
            <div className="relative w-36 h-36">
              {/* SVG donut */}
              <svg viewBox="0 0 120 120" className="w-full h-full -rotate-90">
                <circle cx="60" cy="60" r="48" fill="none" stroke="#e2e8f0" strokeWidth="12" />
                <circle cx="60" cy="60" r="48" fill="none" stroke={BLUE} strokeWidth="12"
                  strokeDasharray={`${2 * Math.PI * 48 * 0.321} ${2 * Math.PI * 48 * (1 - 0.321)}`}
                  strokeLinecap="round" />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <span className="text-2xl font-bold text-gray-900">32.1%</span>
                <span className="text-[10px] text-gray-500">conversion</span>
              </div>
            </div>
            <div className="mt-4 flex gap-6 text-center">
              <div>
                <p className="text-lg font-bold text-emerald-700">9</p>
                <p className="text-[11px] text-gray-500">Won</p>
              </div>
              <div>
                <p className="text-lg font-bold text-gray-800">28</p>
                <p className="text-[11px] text-gray-500">Total</p>
              </div>
              <div>
                <p className="text-lg font-bold text-red-600">3</p>
                <p className="text-[11px] text-gray-500">Lost</p>
              </div>
            </div>
          </div>
        </SectionCard>
      </div>
    </div>
  )
}

// ── Main page ─────────────────────────────────────────────────────────────────

const ROLES = [
  { key: 'owner',   label: 'Owner'    },
  { key: 'manager', label: 'Manager'  },
  { key: 'exec',    label: 'Sales Exec' },
]

export default function SalesAnalytics() {
  // ?role=<owner|manager|exec> — the role-view toggle below, same URL-param
  // pattern used elsewhere in Sales & Leads, so the selected view is
  // shareable/bookmarkable and reapplies automatically on load. Omitted
  // from the URL entirely when set back to the "owner" default.
  const [searchParams, setSearchParams] = useSearchParams()
  const roleParam = searchParams.get('role')
  const role = ROLES.some(r => r.key === roleParam) ? roleParam : 'owner'
  function setRole(next) {
    setSearchParams(prev => {
      const params = new URLSearchParams(prev)
      if (next === 'owner') params.delete('role')
      else params.set('role', next)
      return params
    })
  }
  const [salesPerm, setSalesPerm] = useState(getSalesPermission)
  const [viewAsExec, setViewAsExec] = useState(null)

  useEffect(() => subscribeSalesPermission(setSalesPerm), [])

  const viewMy = salesPerm === 'view_my'
  const activeRole = viewMy ? 'exec' : role

  const ROLE_BG = { owner: NAVY, manager: BLUE, exec: ORANGE }

  return (
    <div className="flex flex-col h-full overflow-hidden">

      {/* Top bar */}
      <div className="px-6 pt-6 pb-4 shrink-0 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Link to="/sales">
              <button className="w-8 h-8 flex items-center justify-center rounded-lg border border-surface-border hover:bg-gray-50 transition-colors text-gray-500">
                <ArrowLeft size={15} />
              </button>
            </Link>
            <div>
              <h1 className="text-xl font-bold text-gray-900">Sales Analytics</h1>
              <p className="text-sm text-gray-500 mt-0.5">Performance insights across all pipelines</p>
            </div>
          </div>

          {/* Sales section nav */}
          <div className="flex items-center gap-2">
            <Link to="/sales">
              <Button variant="secondary" size="sm">Pipeline</Button>
            </Link>
            <Link to="/sales/followups">
              <Button variant="secondary" size="sm" icon={<PhoneCall size={13} />}>Follow-ups</Button>
            </Link>
            <Link to="/sales/pipelines">
              <Button variant="secondary" size="sm" icon={<Layers size={13} />}>Pipelines</Button>
            </Link>
          </div>
        </div>

        {/* Scope indicator */}
        {viewMy && (
          <div className="flex items-center gap-2 px-3 py-2 bg-brand-blue/8 border border-brand-blue/20 rounded-lg w-fit">
            <Eye size={13} className="text-brand-blue shrink-0" />
            <span className="text-xs font-medium text-brand-blue">Viewing your leads only — {CURRENT_USER}</span>
          </div>
        )}

        {/* Role toggle — hidden when view_my is active */}
        {!viewMy && (
          <div className="flex items-center gap-3 flex-wrap">
            <div className="flex items-center gap-1 bg-gray-100 p-1 rounded-xl w-fit shadow-sm">
              {ROLES.map(r => (
                <button
                  key={r.key}
                  onClick={() => setRole(r.key)}
                  style={role === r.key ? { backgroundColor: ROLE_BG[r.key], color: '#fff' } : {}}
                  className={`px-5 py-2 rounded-lg text-sm font-semibold transition-all ${
                    role === r.key ? 'shadow-sm' : 'text-gray-600 hover:bg-white/60'
                  }`}
                >
                  {r.label}
                </button>
              ))}
            </div>
            {role === 'exec' && (
              <div className="flex items-center gap-2">
                <span className="text-xs text-gray-500 font-medium">View as:</span>
                <select
                  value={viewAsExec ?? ''}
                  onChange={e => setViewAsExec(e.target.value || null)}
                  className="border border-gray-200 rounded-lg px-2.5 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-[#0A8DCD]/30 bg-white"
                >
                  <option value="">— Myself ({CURRENT_USER}) —</option>
                  {SALES_TEAM.filter(n => n !== CURRENT_USER).map(n => (
                    <option key={n} value={n}>{n}</option>
                  ))}
                </select>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Content */}
      <div className="flex-1 overflow-y-auto px-6 pb-6">
        {activeRole === 'owner'   && <OwnerView />}
        {activeRole === 'manager' && <ManagerView />}
        {activeRole === 'exec'    && <ExecView execName={viewMy ? CURRENT_USER : (viewAsExec ?? CURRENT_USER)} />}
      </div>
    </div>
  )
}
