import { experiment } from '../lab/protocol'
import type { Study } from '../types/study'

export const initial = {
  deadline: 6,
  inhale: 4,
  exhale: 6,
  webcam: true,
  large: false,
  contrast: false,
  motion: false,
  hidePreview: false,
  fps: 30,
}
export function preferences(): typeof initial {
  try {
    return { ...initial, ...JSON.parse(localStorage.getItem('baseline.preferences') || '{}') }
  } catch {
    return initial
  }
}
export function draftFor(study?: Study) {
  const result = experiment(study)
  if (!study?.protocol) {
    const { deadline, inhale, exhale, webcam } = preferences()
    Object.assign(result.protocol, { deadline, inhale, exhale })
    if (!webcam) {
      result.protocol.measurements = result.protocol.measurements.filter(
        (m) => m !== 'Estimated heart rate',
      )
      result.protocol.phases = result.protocol.phases.filter((p) => p.kind !== 'calibration')
    }
  }
  return result
}
export function appearance() {
  const p = preferences()
  document.documentElement.style.fontSize = p.large ? '115%' : ''
  document.documentElement.classList.toggle('contrast-mode', p.contrast)
  document.documentElement.classList.toggle('reduce-motion', p.motion)
}
