import { openDatabase, STORES } from './database'
import { getStudy } from './studyRepository'
import { buildExampleStudy } from '../importers/empatica/buildExampleStudy'

const exampleId = 'physionet-stress-resilience-v1'

const directory =
  `${import.meta.env.BASE_URL}examples/physionet/p01/`

async function loadCsv(filename: string) {
  const response = await fetch(`${directory}${filename}.csv`)

  if (!response.ok || response.headers.get('content-type')?.includes('text/html')) {
    throw new Error(`The deployment is missing ${filename}.csv. Rebuild with the PhysioNet example files.`)
  }

  return response.text()
}

export async function loadExampleStudy() {
  const existing = await getStudy(exampleId)

  if (existing) return existing

  const [HR, EDA, BVP, TEMP, tags] = await Promise.all([
    loadCsv('HR'),
    loadCsv('EDA'),
    loadCsv('BVP'),
    loadCsv('TEMP'),
    loadCsv('tags'),
  ])

  const { study, session, signals } = buildExampleStudy({
    HR,
    EDA,
    BVP,
    TEMP,
    tags,
  })

  const database = await openDatabase()

  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction(
        [STORES.studies, STORES.sessions, STORES.signals],
        'readwrite'
      )

      transaction.oncomplete = () => resolve()

      transaction.onabort = () => {
        reject(
          transaction.error ??
          new Error('Example study import failed.')
        )
      }

      try {
        transaction.objectStore(STORES.studies).add(study)
        transaction.objectStore(STORES.sessions).add(session)

        const signalStore = transaction.objectStore(STORES.signals)

        for (const signal of signals) {
          signalStore.add(signal)
        }
      } catch (error) {
        transaction.abort()
        reject(error)
      }
    })

    return study
  } finally {
    database.close()
  }
}
