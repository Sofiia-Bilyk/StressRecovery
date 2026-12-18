import type { Study } from '../../types/study'
import type { Session } from '../../types/session'

import { parseRegularSignal } from './parseRegularSignal'
import { parseStudyPhases } from './parseStudyPhases'

interface ExampleFiles {
  HR: string
  EDA: string
  BVP: string
  TEMP: string
  tags: string
}

const signalTypes = ['HR', 'EDA', 'BVP', 'TEMP'] as const

export function buildExampleStudy(files: ExampleFiles) {
  const now = new Date().toISOString()

  const studyId = 'physionet-stress-resilience-v1'
  const participantId = `${studyId}-p01`
  const sessionId = `${participantId}-session-1`

  const sessionStartSeconds = Math.min(
    ...signalTypes.map((type) =>
      Number(files[type].split(/\r?\n/, 1)[0])
    )
  )

  const study: Study = {
    id: studyId,
    name: 'Stress Resilience During Human-Computer Interaction',
    description:
      'Roy & Nuamah (2026) · PhysioNet · Participant p01',
    source: 'example',
    status: 'completed',

    participants: [
      {
        id: participantId,
        code: 'p01',
        createdAt: now,
      },
    ],

    conditions: [],
    createdAt: now,
    updatedAt: now,
  }

  const recordings = signalTypes.map((type) =>
    parseRegularSignal({
      csv: files[type],
      type,
      sessionId,
      sessionStartSeconds,
    })
  )

  const signals = recordings.map((result) => result.signal)

  const warnings = recordings.flatMap(
    (result) => result.warnings
  )

  const { phases, events, timingSource } = parseStudyPhases(
    files.tags,
    sessionStartSeconds
  )

  const durationMs = Math.max(
    ...signals.map((signal) =>
      (signal.timestampsMs.at(-1) ?? 0) +
      1000 / signal.samplingRateHz!
    )
  )

  const session: Session = {
    id: sessionId,
    studyId,
    participantId,
    status: 'completed',
    isDemo: false,

    startedAt: new Date(
      sessionStartSeconds * 1000
    ).toISOString(),

    durationMs,
    phases,
    events,

    notes:
      'Real PhysioNet recording. Phase boundaries reconstructed ' +
      'from the Working Baseline marker and published protocol.',
  }

  return {
    study,
    session,
    signals,
    warnings,
    timingSource,
  }
}
