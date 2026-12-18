// FTTH access helpers (spec §7.4) — the one place pages ask "may this user do /
// see X". Permission keys live in rolesStore (FTTH_ROLE_PRESETS); this file
// only reads them, plus applies project scoping from `project.team`.
import { getCurrentUser } from '../data/sessionStore'
import { getCurrentUserRole, hasMicroPermission } from '../data/rolesStore'
import { LIFECYCLE_STAGES } from '../data/ftthStore'

export const canFtth = key => hasMicroPermission(getCurrentUserRole(), 'FTTH', key)

// 'all'  — viewAllProjects (Admin, Project head, NOC, Stores)
// 'rfs'  — sales: RFS-and-later projects only, no network columns
// 'team' — everyone else: projects whose team lists the user
export function ftthScopeMode() {
  if (canFtth('viewAllProjects')) return 'all'
  if (canFtth('reportsSales') && !canFtth('viewNetworkDetail') && !canFtth('editProject')) return 'rfs'
  return 'team'
}

export function isOnTeam(project, user = getCurrentUser()) {
  if (!user) return false
  return (project?.team ?? []).some(t => (t.userId && t.userId === user.id) || (!t.userId && t.name === user.name))
}

export function projectVisible(project) {
  if (!project) return false
  const mode = ftthScopeMode()
  if (mode === 'all') return true
  if (mode === 'rfs') return LIFECYCLE_STAGES.indexOf(project.lifecycleStage) >= LIFECYCLE_STAGES.indexOf('RFS') && project.lifecycleStage !== 'Decommission'
  return isOnTeam(project)
}

export const visibleProjects = list => list.filter(projectVisible)

// Sales-style view: capacity numbers & tower grid counts only.
export const isCountsOnlyView = () => !canFtth('viewNetworkDetail')

// Guard used by pages before calling a mutating ftthStore function. Shows a
// toast and returns false on denial:  if (!assertFtthPerm('design')) return
let _toastEl = null
export function assertFtthPerm(key, what = 'do this') {
  if (canFtth(key)) return true
  if (typeof document !== 'undefined') {
    _toastEl?.remove()
    const el = document.createElement('div')
    el.textContent = `Not allowed: your role cannot ${what} (needs FTTH "${key}").`
    el.className = 'fixed bottom-6 right-6 z-[9999] max-w-sm rounded-lg bg-red-600 px-4 py-2.5 text-sm text-white shadow-lg'
    document.body.appendChild(el)
    _toastEl = el
    setTimeout(() => { el.remove(); if (_toastEl === el) _toastEl = null }, 3500)
  }
  return false
}
