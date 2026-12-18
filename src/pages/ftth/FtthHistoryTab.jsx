import { useState, useEffect } from 'react'
import Badge from '../../components/ui/Badge'
import { Select } from '../../components/ui/FormInputs'
import { subscribeFtth, getDesignVersions, diffDesignVersions, DIFF_GROUPS } from '../../data/ftthStore'
import { formatDateTime } from './ftthShared'
import { VERSION_BADGE } from './FtthDesignUi'
import { ProjectAuditSection } from '../../components/ftth/AuditTrail'

const MARK = { added: ['+', 'text-emerald-600'], removed: ['−', 'text-red-600'], changed: ['~', 'text-amber-600'] }

function DiffList({ diff }) {
  if (!diff.length) return <p className="text-sm text-gray-400 px-4 py-3">No differences.</p>
  return (
    <div className="divide-y divide-surface-border">
      {DIFF_GROUPS.map(([, title]) => {
        const items = diff.filter(d => d.group === title)
        if (!items.length) return null
        return (
          <div key={title} className="px-4 py-3">
            <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1.5">{title} ({items.length})</p>
            <ul className="space-y-1">
              {items.map((d, i) => <li key={i} className="text-sm text-gray-700 flex gap-2"><span className={`font-mono w-3 ${MARK[d.kind][1]}`}>{MARK[d.kind][0]}</span>{d.text}</li>)}
            </ul>
          </div>
        )
      })}
    </div>
  )
}

export default function FtthHistoryTab({ project }) {
  const [, tick] = useState(0)
  useEffect(() => subscribeFtth(() => tick(n => n + 1)), [])
  const versions = getDesignVersions(project.id)
  const [a, setA] = useState('')
  const [b, setB] = useState('')
  const nos = versions.map(v => v.no)
  const selB = b || String(nos[0] ?? '')
  const selA = a || String(nos[1] ?? nos[0] ?? '')
  const diff = diffDesignVersions(project.id, selA, selB)
  const overrides = project.overrides ?? []
  return (
    <div className="p-6 space-y-6">
      <section>
        <h3 className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">Versions</h3>
        <div className="rounded-xl border border-surface-border bg-white divide-y divide-surface-border">
          {versions.map(v => (
            <div key={v.no} className="px-4 py-3 flex items-start gap-3">
              <span className="text-sm font-semibold text-gray-800 w-8">v{v.no}</span>
              <Badge variant={VERSION_BADGE[v.status]} size="sm">{v.status}</Badge>
              <div className="min-w-0 flex-1 text-xs text-gray-500">
                <p>Created {formatDateTime(v.createdAt)} · {v.createdBy}{v.submittedAt && ` · submitted ${formatDateTime(v.submittedAt)}`}{v.approvedAt && ` · approved ${formatDateTime(v.approvedAt)} by ${v.approvedBy}`}</p>
                {v.note && <p className="text-gray-600 mt-0.5">{v.note}</p>}
                {v.rejectedReason && v.status === 'Draft' && <p className="text-red-600 mt-0.5">Returned: {v.rejectedReason}</p>}
              </div>
              <span className="text-xs text-gray-500">{v.diffFromPrev.length} change(s)</span>
            </div>
          ))}
        </div>
      </section>

      <section>
        <h3 className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">Compare versions</h3>
        <div className="flex items-center gap-2 mb-2 text-sm">
          <div className="w-28"><Select value={selA} onChange={e => setA(e.target.value)}>{nos.map(n => <option key={n} value={n}>v{n}</option>)}</Select></div>
          <span className="text-gray-400">→</span>
          <div className="w-28"><Select value={selB} onChange={e => setB(e.target.value)}>{nos.map(n => <option key={n} value={n}>v{n}</option>)}</Select></div>
        </div>
        <div className="rounded-xl border border-surface-border bg-white"><DiffList diff={diff} /></div>
      </section>

      <section>
        <h3 className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">Validation overrides</h3>
        <div className="rounded-xl border border-surface-border bg-white divide-y divide-surface-border">
          {overrides.length === 0 && <p className="text-sm text-gray-400 px-4 py-3">None.</p>}
          {[...overrides].reverse().map((o, i) => (
            <div key={i} className="px-4 py-2.5 text-sm">
              <span className="font-medium text-gray-800">{o.ruleId} · {o.code ?? o.objectId}</span>
              <span className="text-gray-600"> — {o.reason}</span>
              <p className="text-xs text-gray-400">{formatDateTime(o.at)} · {o.by}</p>
            </div>
          ))}
        </div>
      </section>

      <ProjectAuditSection project={project} />

      <section>
        <h3 className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">Stage history</h3>
        <ol className="space-y-2">
          {[...project.stageHistory].reverse().map((h, i) => (
            <li key={`${h.at}-${i}`} className="text-sm"><span className="font-medium text-gray-800">{h.stage}</span> <span className="text-xs text-gray-400">{formatDateTime(h.at)} · {h.by}</span>{h.note && <span className="text-xs text-gray-600"> — {h.note}</span>}</li>
          ))}
        </ol>
      </section>
    </div>
  )
}
