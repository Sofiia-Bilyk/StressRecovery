import type {
  ExperimentalPhase,
  PhaseType,
  SessionEvent,
} from '../../types/session'

interface PhaseDefinition {
  name: string
  type: PhaseType
  offsetMinutes: number
  durationMinutes: number
  cycle?: number
}

const protocol: PhaseDefinition[] = [
  {
    name: 'Resting Baseline',
    type: 'resting-baseline',
    offsetMinutes: -1,
    durationMinutes: 1,
  },
  {
    name: 'Working Baseline',
    type: 'working-baseline',
    offsetMinutes: 0,
    durationMinutes: 6,
  },
  {
    name: 'Stress 1',
    type: 'stress',
    offsetMinutes: 6,
    durationMinutes: 6,
    cycle: 1,
  },
  {
    name: 'Recovery 1',
    type: 'recovery',
    offsetMinutes: 12,
    durationMinutes: 6,
    cycle: 1,
  },
  {
    name: 'Stress 2',
    type: 'stress',
    offsetMinutes: 18,
    durationMinutes: 6,
    cycle: 2,
  },
  {
    name: 'Recovery 2',
    type: 'recovery',
    offsetMinutes: 24,
    durationMinutes: 6,
    cycle: 2,
  },
]

export function parseStudyPhases(
  tagsCsv: string,
  sessionStartSeconds: number
) {
  const tags = tagsCsv
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)

  if (tags.length !== 1) {
    throw new Error(
      'Expected one Working Baseline marker. Manual review required.'
    )
  }

  const markerSeconds = Number(tags[0])

  if (
    !Number.isFinite(markerSeconds) ||
    !Number.isFinite(sessionStartSeconds)
  ) {
    throw new Error('Invalid session or event timestamp.')
  }

  const workingBaselineMs = Math.round(
    (markerSeconds - sessionStartSeconds) * 1000
  )

  const event: SessionEvent = {
    id: crypto.randomUUID(),
    timestampMs: workingBaselineMs,
    type: 'working-baseline-start',
    description: 'Recorded Empatica E4 event marker.',
  }

  const phases: ExperimentalPhase[] = protocol.map((phase) => {
    const startTimeMs =
      workingBaselineMs + phase.offsetMinutes * 60000

    return {
      id: crypto.randomUUID(),
      name: phase.name,
      type: phase.type,
      startTimeMs,
      endTimeMs: startTimeMs + phase.durationMinutes * 60000,
      cycle: phase.cycle,
    }
  })

  return {
    phases,
    events: [event],
    timingSource: 'protocol-reconstructed' as const,
  }
}
