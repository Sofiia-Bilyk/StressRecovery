export type PhaseType =
  | 'resting-baseline'
  | 'working-baseline'
  | 'stress'
  | 'recovery'
  | 'washout'
  | 'calibration'
  | 'questionnaire'
  | 'other'

export type SessionStatus =
  | 'in-progress'
  | 'completed'
  | 'interrupted'
  | 'withdrawn'

export interface ExperimentalPhase {
  id: string
  name: string
  type: PhaseType

  startTimeMs: number
  endTimeMs: number | null

  conditionId?: string
  cycle?: number
}

export interface SessionEvent {
  id: string
  timestampMs: number
  type: string
  description?: string
}

export interface Session {
  id: string
  studyId: string
  participantId: string

  status: SessionStatus
  isDemo: boolean

  startedAt: string | null
  endedAt?: string | null
  durationMs: number | null

  phases: ExperimentalPhase[]
  events: SessionEvent[]

  notes?: string
}
