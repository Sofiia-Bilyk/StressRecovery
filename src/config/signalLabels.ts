import type { SignalType } from '../types/study'

export const signalLabels: Record<SignalType, string> = {
  HR: 'Heart rate',
  EDA: 'Electrodermal activity',
  BVP: 'Blood volume pulse',
  IBI: 'Interbeat intervals',
  TEMP: 'Skin temperature',
  ACC: 'Acceleration',
  RESP: 'Respiration',
  EEG: 'Electroencephalography',
  EMG: 'Electromyography',
  fNIRS: 'Functional near-infrared spectroscopy',
  'subjective-stress': 'Subjective stress',
  'reaction-time': 'Reaction time',
  accuracy: 'Task accuracy',
}
