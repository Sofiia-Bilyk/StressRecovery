const DATABASE_NAME = 'BaseLine'
const DATABASE_VERSION = 1

export const STORES = {
  studies: 'studies',
  sessions: 'sessions',
  signals: 'signals',
} as const

export function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(
      DATABASE_NAME,
      DATABASE_VERSION
    )

    request.onupgradeneeded = () => {
      const database = request.result

      if (!database.objectStoreNames.contains(STORES.studies)) {
        database.createObjectStore(STORES.studies, {
          keyPath: 'id',
        })
      }

      if (!database.objectStoreNames.contains(STORES.sessions)) {
        const sessions = database.createObjectStore(
          STORES.sessions,
          { keyPath: 'id' }
        )

        sessions.createIndex('studyId', 'studyId')
        sessions.createIndex('participantId', 'participantId')
      }

      if (!database.objectStoreNames.contains(STORES.signals)) {
        const signals = database.createObjectStore(
          STORES.signals,
          { keyPath: 'id' }
        )

        signals.createIndex('sessionId', 'sessionId')
        signals.createIndex('type', 'type')
      }
    }

    request.onsuccess = () => {
      const database = request.result

      database.onversionchange = () => {
        database.close()
      }

      resolve(database)
    }

    request.onerror = () => {
      reject(request.error)
    }
  })
}
