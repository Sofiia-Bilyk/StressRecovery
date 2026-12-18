import { openDatabase, STORES } from './database'

import type { Session } from '../types/session'
import type { Signal } from '../types/signal'
import {temporarySignals,temporaryStudy} from './temporary'

async function getRecordsByIndex<T>(
  storeName: string,
  indexName: string,
  value: string
): Promise<T[]> {
  const database = await openDatabase()

  try {
    return await new Promise<T[]>((resolve, reject) => {
      const transaction = database.transaction(
        storeName,
        'readonly'
      )

      const store = transaction.objectStore(storeName)
      const index = store.index(indexName)
      const request = index.getAll(value)

      transaction.oncomplete = () => {
        resolve(request.result)
      }

      transaction.onabort = () => {
        reject(
          transaction.error ??
          new Error('Unable to retrieve recordings.')
        )
      }
    })
  } finally {
    database.close()
  }
}

export async function getStudySessions(
  studyId: string
): Promise<Session[]> {
  const temporary = temporaryStudy(studyId)
  if (temporary) return temporary.sessions
  const sessions = await getRecordsByIndex<Session>(
    STORES.sessions,
    'studyId',
    studyId
  )

  return sessions.sort((a, b) => {
    if (!a.startedAt && !b.startedAt) return 0
    if (!a.startedAt) return 1
    if (!b.startedAt) return -1

    return Date.parse(a.startedAt) - Date.parse(b.startedAt)
  })
}

export async function getSessionSignals(
  sessionId: string
): Promise<Signal[]> {
  const temporary = temporarySignals(sessionId)
  if (temporary) return temporary
  return getRecordsByIndex<Signal>(
    STORES.signals,
    'sessionId',
    sessionId
  )
}
