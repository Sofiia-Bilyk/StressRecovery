import type { Study } from '../types/study'

export const templates = {
  welcome: ['Welcome and consent', 60, 'Read the study information and decide whether to participate. You may stop at any time.'],
  calibration: ['Camera calibration', 30, 'Center your face in the frame and remain still.'],
  baseline: ['Resting baseline', 120, 'Sit quietly and breathe normally.'],
  rating: ['Stress rating', 15, 'Rate your current stress from 0 to 10.'],
  questionnaire: ['Optional questionnaire', 45, 'How demanding was the task?\nHow comfortable did you feel?'],
  arithmetic: ['Mental arithmetic', 90, 'Solve each problem as accurately as you can before time runs out.'],
  rest: ['Passive rest', 120, 'Rest quietly and let your breathing follow its natural rhythm.'],
  breathing: ['Guided breathing', 120, 'Follow the breathing guide at a comfortable pace.'],
  washout: ['Washout', 90, 'Return to your usual breathing and relax before the next task.'],
  debrief: ['Debriefing', 60, 'Thank you for participating. This study compares recovery after different activities.'],
} as const

export type Kind = keyof typeof templates
export interface Phase {
  id: string
  kind: Kind
  name: string
  seconds: number
  instructions: string
}

export const sources = {
  Webcam: ['Estimated heart rate'],
  Task: ['Reaction time', 'Accuracy'],
  Questionnaire: ['Subjective stress'],
  'External sensor': ['HR', 'EDA', 'BVP', 'IBI', 'TEMP', 'ACC', 'RESP', 'EEG', 'EMG', 'fNIRS'],
} as const
type Measure = (typeof sources)[keyof typeof sources][number]

export interface Protocol {
  demo?: boolean
  deadline?: number
  inhale?: number
  exhale?: number
  version: 1
  participantCode: string
  order: 'Fixed' | 'Randomized' | 'Counterbalanced'
  difficulty: 'Easy' | 'Moderate' | 'Hard'
  measurements: Measure[]
  phases: Phase[]
}
export type Experiment = Study & { protocol: Protocol }

export function phase(kind: Kind): Phase {
  const [name, seconds, instructions] = templates[kind]
  return { id: crypto.randomUUID(), kind, name, seconds, instructions }
}

export function experiment(study?: Study): Experiment {
  const now = new Date().toISOString()
  const sequence: Kind[] = [
    'welcome', 'calibration', 'baseline', 'rating',
    'arithmetic', 'rating', 'rest', 'rating', 'washout',
    'rating', 'arithmetic', 'rating', 'breathing', 'rating', 'debrief',
  ]
  return {
    id: crypto.randomUUID(), name: '', description: '',
    researchQuestion: 'Does guided breathing accelerate recovery after mental arithmetic compared with passive rest?',
    hypothesis: 'Heart rate and subjective stress will return to baseline faster with guided breathing.',
    participants: [], conditions: [], source: 'virtual-lab', status: 'draft',
    createdAt: now, updatedAt: now, ...study,
    protocol: study?.protocol ?? {
      version: 1, participantCode: '', order: 'Counterbalanced', difficulty: 'Moderate',
      measurements: ['Estimated heart rate', 'Reaction time', 'Accuracy', 'Subjective stress'],
      phases: sequence.map(phase),
    },
  }
}

export function demonstration(): Experiment {
  const study = experiment()
  study.name = 'Recovery demonstration'
  const seconds: Partial<Record<Kind, number>> = {
    baseline: 15, arithmetic: 20, rest: 25, breathing: 25, washout: 15, rating: 8,
  }
  study.protocol = {
    ...study.protocol, demo: true, order: 'Fixed', deadline: 5,
    measurements: ['Reaction time', 'Accuracy', 'Subjective stress'],
    phases: study.protocol.phases.filter(p => p.kind !== 'calibration')
      .map(p => ({...p, seconds: seconds[p.kind] ?? p.seconds})),
  }
  return study
}

export function duplicate(source: Experiment): Experiment {
  return {
    ...experiment(), name: source.name + ' (copy)', description: source.description,
    researchQuestion: source.researchQuestion, hypothesis: source.hypothesis,
    protocol: { ...structuredClone(source.protocol), participantCode: '' },
  }
}

export function isRecovery(p: Phase) {
  return p.kind === 'rest' || p.kind === 'breathing'
}

export function prepareStudy(draft: Experiment): Experiment {
  const kinds = new Set(draft.protocol.phases.filter(isRecovery).map(p => p.kind))
  return {
    ...draft, name: draft.name.trim(), updatedAt: new Date().toISOString(),
    conditions: Array.from(kinds, id => ({ id, name: templates[id][0] })),
  }
}

export function orderedPhases(protocol: Protocol, participantIndex: number, random = Math.random) {
  const { phases, order } = protocol
  const reverse = order === 'Randomized' ? random() < 0.5 :
    order === 'Counterbalanced' && participantIndex % 2 === 1
  if (!reverse) return phases
  const reversed = phases.filter(isRecovery).reverse()
  let index = 0
  return phases.map(p => isRecovery(p) ? reversed[index++] : p)
}

export function duration(phases: Phase[]) {
  return phases.reduce((sum, p) => sum + p.seconds, 0)
}

export function validate(study: Experiment) {
  const { phases, measurements, participantCode, order } = study.protocol
  const errors: string[] = []
  for (const value of [study.protocol.deadline ?? 6, study.protocol.inhale ?? 4, study.protocol.exhale ?? 6]) {
    if (!Number.isInteger(value) || value < 1 || value > 60) {
      errors.push('Set the response deadline and breathing intervals to 1–60 whole seconds.')
      break
    }
  }
  if (!study.name.trim()) errors.push('Name your study.')
  if (!study.researchQuestion?.trim() || !study.hypothesis?.trim()) errors.push('Add a research question and hypothesis.')
  if (participantCode && !/^[A-Za-z0-9_-]{1,32}$/.test(participantCode)) errors.push('Use up to 32 letters, numbers, underscores or hyphens for the code.')
  if (!measurements.length) errors.push('Select at least one measurement.')
  const kinds = phases.map(p => p.kind)
  if (kinds[0] !== 'welcome' || kinds.at(-1) !== 'debrief') errors.push('Start with consent and finish with debriefing.')
  if (measurements.includes('Estimated heart rate') && (kinds.indexOf('calibration') < 1 || kinds.indexOf('calibration') > kinds.indexOf('baseline'))) errors.push('Calibrate the webcam before baseline.')
  if (measurements.includes('Subjective stress') && !kinds.includes('rating')) errors.push('Add a stress rating or deselect subjective stress.')
  if (!kinds.includes('baseline') || kinds.indexOf('baseline') > kinds.indexOf('arithmetic')) errors.push('Include a resting baseline before the first task.')
  const cycles = phases.filter(p => p.kind === 'arithmetic' || isRecovery(p))
  if (!cycles.length || cycles.length % 2 || cycles.some((p,i) => isRecovery(p) !== Boolean(i % 2))) errors.push('Alternate arithmetic and recovery in complete pairs.')
  const conditions = phases.filter(isRecovery).map(p => p.kind)
  if (order !== 'Fixed' && conditions.join() === [...conditions].reverse().join()) errors.push('Use distinct forward and reverse recovery orders or choose Fixed.')
  phases.forEach((p,i) => {
    if (!p.name.trim() || !p.instructions.trim() || !Number.isSafeInteger(p.seconds) || p.seconds < 1 || p.seconds > 86400)
      errors.push('Phase ' + (i+1) + ' needs a name, instructions and 1–86400 whole seconds.')
  })
  return errors
}
