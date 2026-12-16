import type { SignalType } from '../types/study'

export const signalColors: Partial<Record<SignalType, string>> = {
  HR: '#0F766E',
  EDA: '#7C3AED',
  BVP: '#2563EB',
  TEMP: '#B45309',
  RESP: '#0891B2',
  'subjective-stress': '#BE185D',
}

export function getSignalColor(type: SignalType): string {
  return signalColors[type] ?? '#64748B'
}
