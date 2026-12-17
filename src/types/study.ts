export type StudySource =
  | 'imported'
  | 'virtual-lab'
  | 'example'
  | 'simulated'

export type StudyStatus =
  | 'draft'
  | 'active'
  | 'completed'
  | 'archived'

export type SignalType =
  | 'HR'
  | 'EDA'
  | 'BVP'
  | 'IBI'
  | 'TEMP'
  | 'ACC'
  | 'RESP'
  | 'EEG'
  | 'EMG'
  | 'fNIRS'
  | 'subjective-stress'
  | 'reaction-time'
  | 'accuracy'

export interface Participant {
  notes?: string
  id: string
  code: string
  createdAt: string
}

export interface ExperimentalCondition {
  id: string
  name: string
  description?: string
}

export interface Study {
  previousStatus?: StudyStatus
  versions?: {at:string,protocol:import('../lab/protocol').Protocol}[]
  protocol?: import('../lab/protocol').Protocol
  id: string
  name: string
  description: string

  source: StudySource
  status: StudyStatus

  researchQuestion?: string
  hypothesis?: string

  participants: Participant[]
  conditions: ExperimentalCondition[]

  createdAt: string
  updatedAt: string
}
