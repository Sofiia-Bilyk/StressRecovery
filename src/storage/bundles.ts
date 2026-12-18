import { openDatabase, STORES } from './database'
import {isTemporary,storeTemporary} from './temporary'
import type { Bundle } from '../research/data'
import type { Study } from '../types/study'
import { getStudySessions, getSessionSignals } from './recordingRepository'
export async function snapshot(study: Study): Promise<Bundle> {
  const sessions = await getStudySessions(study.id)
  const signals = (await Promise.all(sessions.map((s) => getSessionSignals(s.id)))).flat()
  return { study, sessions, signals }
}
export async function writeBundle(data: Bundle, append = false, remove?: string) {
  if (isTemporary(data.study)) return storeTemporary(data,append,remove)
  const db = await openDatabase()
  const updated = { ...data.study, updatedAt: new Date().toISOString() }
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(Object.values(STORES), 'readwrite')
      tx.oncomplete = () => resolve()
      tx.onabort = () =>
        reject(Error('Save failed. Check storage or reopen the study if another tab changed it.'))
      const studies = tx.objectStore(STORES.studies),
        sessions = tx.objectStore(STORES.sessions),
        signals = tx.objectStore(STORES.signals)
      const request = studies.get(updated.id)
      request.onsuccess = () => {
        if (append && request.result?.updatedAt !== data.study.updatedAt) {
          tx.abort()
          return
        }
        if (append) studies.put(updated)
        else studies.add(updated)
        for (const s of data.sessions) sessions.add(s)
        for (const s of data.signals) signals.add(s)
        if (remove) {
          const check = sessions.get(remove)
          check.onsuccess = () => {
            if (check.result?.studyId !== updated.id) {
              tx.abort()
              return
            }
            sessions.delete(remove)
            const keys = signals.index('sessionId').getAllKeys(remove)
            keys.onsuccess = () => keys.result.forEach((k) => signals.delete(k))
          }
        }
      }
    })
    return updated
  } finally {
    db.close()
  }
}
