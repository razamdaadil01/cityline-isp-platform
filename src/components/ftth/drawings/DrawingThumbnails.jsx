import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { getTowers, getShafts } from '../../../data/ftthStore'
import { buildRiserData, buildRackData, popOptions } from './drawingData'
import RiserDrawing from './RiserDrawing'
import RackDrawing from './RackDrawing'

function Card({ title, to, children, empty }) {
  return (
    <div className="rounded-lg border border-surface-border bg-white overflow-hidden">
      <div className="flex items-center justify-between px-3 py-2 border-b border-surface-border">
        <p className="text-sm font-semibold text-gray-800">{title}</p>
        {to && <Link to={to} className="text-xs text-brand-blue hover:underline">Open →</Link>}
      </div>
      {empty ? <p className="px-3 py-6 text-sm text-gray-400">{empty}</p> : (
        <Link to={to} className="block overflow-hidden relative" style={{ height: 230 }} aria-label={title}>{children}</Link>
      )}
    </div>
  )
}

// Overview: small, non-interactive previews that link to the full views.
export default function DrawingThumbnails({ project }) {
  const riser = useMemo(() => {
    for (const t of getTowers(project.id)) {
      for (const sh of getShafts(t.id)) {
        const d = buildRiserData(project.id, t.id, sh.id)
        if (d && d.risers.length) return d
      }
    }
    return null
  }, [project.id])
  const rack = useMemo(() => {
    const pop = popOptions(project.id)[0]
    const d = pop ? buildRackData(project.id, pop.key) : null
    return d && d.devices.length ? d : null
  }, [project.id])
  const base = `/ftth/projects/${project.id}/network`
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
      <Card title={riser ? `Riser – Tower ${riser.tower.code}` : 'Riser'} to={riser ? `${base}?sub=riser&tower=${riser.tower.id}&shaft=${riser.shaft.id}` : base} empty={riser ? null : 'No riser cable drawn yet.'}>
        {riser && <RiserDrawing data={riser} showIssues interactive={false} maxWidth={440} />}
      </Card>
      <Card title="POP rack" to={`${base}?sub=pop`} empty={rack ? null : 'No POP equipment yet.'}>
        {rack && <RackDrawing data={rack} interactive={false} maxWidth={300} />}
      </Card>
    </div>
  )
}
