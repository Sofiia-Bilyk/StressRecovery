import {openDatabase, STORES} from './database'
import type {begin} from '../lab/run'
import type {Experiment} from '../lab/protocol'
import {online,storeTemporary} from './temporary'

export async function saveRun(study: Experiment, run: ReturnType<typeof begin>) {
  if (run.session.isDemo || run.session.status !== 'completed' || run.session.studyId !== study.id)
    throw new Error('Only completed research sessions can be saved to their study.')
  const updated = {...study, updatedAt: new Date().toISOString()}
  if (!study.participants.some(p => p.id === run.person.id)) {
    updated.participants = [...study.participants, run.person]
  }
  if (online) {
    const temporary=storeTemporary({
      study:{...updated,updatedAt:study.updatedAt},sessions:[run.session],signals:run.signals,
    },true)
    return {...temporary,protocol:study.protocol}
  }
  const db = await openDatabase()
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(Object.values(STORES), 'readwrite')
      tx.oncomplete = () => resolve()
      tx.onabort = () => reject(tx.error)
      const studies = tx.objectStore(STORES.studies)
      const request = studies.get(study.id)
      request.onsuccess = () => {
        if (request.result?.updatedAt !== study.updatedAt) {
          tx.abort()
          return
        }
        studies.put(updated)
        tx.objectStore(STORES.sessions).add(run.session)
        for (const signal of run.signals) tx.objectStore(STORES.signals).add(signal)
      }
    })
    return updated
  } finally {
    db.close()
  }
}
