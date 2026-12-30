import type { SignalType } from './study'

export type MeasurementMethod =
  | 'wearable'
  | 'laboratory-sensor'
  | 'webcam-rppg'
  | 'contact-ppg'
  | 'self-report'
  | 'behavioral-task'
  | 'derived'
  | 'simulated'
  | 'unknown'

export type SignalQuality =
  | 'good'
  | 'questionable'
  | 'unreliable'
  | 'missing'
  | 'unknown'

export interface SignalChannel {
  id: string
  name: string
  unit: string

  values: (number | null)[]
  quality?: SignalQuality[]
}

export interface Signal {
  id: string
  sessionId: string

  type: SignalType
  method: MeasurementMethod

  samplingRateHz: number | null
  timestampsMs: number[]

  channels: SignalChannel[]

  isProcessed: boolean
  sourceSignalId?: string

  deviceName?: string
  processingDescription?: string
}

export function isCameraSignal(signal: Signal) {
  return signal.method === 'webcam-rppg' || signal.method === 'contact-ppg'
}
