import { Link, useSearchParams } from 'react-router-dom'
import {
  BarChart3, Boxes, Radio, Users, Zap, Cable, Network, AlertTriangle, Package, ShieldCheck, ArrowLeft,
} from 'lucide-react'
import { useMicroPermission } from '../../../data/rolesStore'
import { REPORTS, canViewReport } from './ftthReportsModel'

const ICONS = {
  capacity: Boxes, 'fat-utilisation': BarChart3, 'pon-utilisation': Radio, penetration: Users, 'power-exceptions': Zap,
  'core-duct': Cable, ill: Network, faults: AlertTriangle, bom: Package, 'data-quality': ShieldCheck,
}

export default function FtthReportsHome() {
  const [params] = useSearchParams()
  const project = params.get('project')
  const suffix = project ? `?project=${project}` : ''
  const canAll = useMicroPermission('FTTH', 'reports')
  const canSales = useMicroPermission('FTTH', 'reportsSales')
  const visible = REPORTS.filter(r => canViewReport(r.slug, { all: canAll, sales: canSales }))

  return (
    <div className="p-6 space-y-5">
      <div>
        <Link to="/ftth/projects" className="inline-flex items-center gap-1 text-xs text-gray-500 hover:text-gray-800 mb-1"><ArrowLeft size={12} />FTTH Projects</Link>
        <h1 className="text-xl font-bold text-gray-900">FTTH Reports</h1>
        <p className="text-sm text-gray-500">Ten operational reports computed live from the FTTH project data.</p>
      </div>
      {visible.length === 0 ? (
        <div className="bg-white rounded-xl border border-surface-border p-10 text-center text-sm text-gray-400">You do not have access to any FTTH reports.</div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {visible.map((r, i) => {
            const Icon = ICONS[r.slug] ?? BarChart3
            return (
              <Link key={r.slug} to={`/ftth/reports/${r.slug}${suffix}`} className="bg-white rounded-xl shadow-card border border-surface-border p-5 hover:border-brand-blue/50 hover:shadow-md transition-all block">
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-lg bg-brand-navy/10 text-brand-navy flex items-center justify-center shrink-0"><Icon size={18} /></div>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-gray-900">{i + 1}. {r.name}</p>
                    <p className="text-xs text-gray-500 mt-1">{r.summary}</p>
                    <p className="text-[11px] text-gray-400 mt-2">Used by: {r.users}</p>
                  </div>
                </div>
              </Link>
            )
          })}
        </div>
      )}
    </div>
  )
}
