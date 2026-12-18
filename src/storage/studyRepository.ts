import { openDatabase, STORES } from './database'
import type { Study } from '../types/study'
import {forgetStudy,isTemporary,storeTemporary,temporaryStudies,temporaryStudy} from './temporary'

async function executeStudyRequest<T>(
  mode: IDBTransactionMode,
  operation: (store: IDBObjectStore) => IDBRequest<T>
): Promise<T> {
  const database = await openDatabase()

  try {
    return await new Promise<T>((resolve, reject) => {
      const transaction = database.transaction(
        STORES.studies,
        mode
      )

      const store = transaction.objectStore(STORES.studies)
      const request = operation(store)

      transaction.oncomplete = () => {
        resolve(request.result)
      }

      transaction.onabort = () => {
        reject(transaction.error ?? new Error('Transaction aborted'))
      }
    })
  } finally {
    database.close()
  }
}

export async function createStudy(study: Study): Promise<void> {
  if (isTemporary(study)) {
    storeTemporary({study,sessions:[],signals:[]},false)
    return
  }
  await executeStudyRequest(
    'readwrite',
    store => store.add(study)
  )
}

export async function getStudy(
  id: string
): Promise<Study | undefined> {
  const temporary = temporaryStudy(id)
  if (temporary) return temporary.study
  return executeStudyRequest(
    'readonly',
    store => store.get(id)
  )
}

export async function getAllStudies(): Promise<Study[]> {
  const studies = await executeStudyRequest<Study[]>(
    'readonly',
    store => store.getAll()
  )

  return [...temporaryStudies(), ...studies.filter(s=>!temporaryStudy(s.id))].sort(
    (a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt)
  )
}

export async function saveStudy(study: Study): Promise<Study> {
  if (isTemporary(study)) {
    const current=temporaryStudy(study.id)
    return storeTemporary({study:{...study,updatedAt:current?.study.updatedAt??study.updatedAt},sessions:[],signals:[]},true)
  }
  const updated = {...study, updatedAt: new Date().toISOString()}
  await executeStudyRequest(
    'readwrite',
    store => store.put(updated)
  )
  return updated
}

export async function deleteStudy(id: string): Promise<void> {
  if (forgetStudy(id)) return
  const database = await openDatabase()

  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction(
        [STORES.studies, STORES.sessions, STORES.signals],
        'readwrite'
      )

      const studies = transaction.objectStore(STORES.studies)
      const sessions = transaction.objectStore(STORES.sessions)
      const signals = transaction.objectStore(STORES.signals)

      const sessionRequest = sessions
        .index('studyId')
        .openKeyCursor(IDBKeyRange.only(id))

      sessionRequest.onsuccess = () => {
        const session = sessionRequest.result

        if (!session) return

        const signalRequest = signals
          .index('sessionId')
          .openKeyCursor(IDBKeyRange.only(session.primaryKey))

        signalRequest.onsuccess = () => {
          const signal = signalRequest.result

          if (!signal) return

          signals.delete(signal.primaryKey)
          signal.continue()
        }

        sessions.delete(session.primaryKey)
        session.continue()
      }

      studies.delete(id)

      transaction.oncomplete = () => resolve()

      transaction.onabort = () => {
        reject(transaction.error ?? new Error('Deletion aborted'))
      }
    })
  } finally {
    database.close()
  }
}
