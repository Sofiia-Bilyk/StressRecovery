import type { Bundle } from '../research/data'
import type { Study } from '../types/study'

// Page-scoped only. sessionStorage would survive a refresh.
export const online = typeof location !== 'undefined' &&
  !['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)
const labs = new Map<string, Bundle>()
export const isTemporary = (study: Study) => online && study.source === 'virtual-lab'
export const temporaryStudy = (id: string) => labs.get(id)
export const temporaryStudies = () => Array.from(labs.values(), b => b.study)
export const forgetStudy = (id: string) => labs.delete(id)

export function temporarySignals(sessionId: string) {
  for (const b of labs.values()) {
    if (b.sessions.some(s => s.id === sessionId))
      return b.signals.filter(s => s.sessionId === sessionId)
  }
}

export function storeTemporary(data: Bundle, append: boolean, remove?: string) {
  const old = labs.get(data.study.id)
  if (old && (!append || old.study.updatedAt !== data.study.updatedAt))
    throw Error('Study changed. Reopen the draft.')
  const study = {...data.study, updatedAt: new Date().toISOString()}
  labs.set(study.id, {
    study,
    sessions: [...(old?.sessions ?? []), ...data.sessions].filter(s => s.id !== remove),
    signals: [...(old?.signals ?? []), ...data.signals].filter(s => s.sessionId !== remove),
  })
  return study
}
