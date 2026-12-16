import type { Signal } from '../types/signal'

export interface ValidationResult {
  isValid: boolean
  errors: string[]
  warnings: string[]
}

export function validateSignal(signal: Signal): ValidationResult {
  const errors: string[] = []
  const warnings: string[] = []

  const { timestampsMs, samplingRateHz, channels } = signal

  if (timestampsMs.length === 0) {
    errors.push('Signal contains no timestamps.')
  }

  if (channels.length === 0) {
    errors.push('Signal contains no channels.')
  }

  if (
    samplingRateHz !== null &&
    (!Number.isFinite(samplingRateHz) || samplingRateHz <= 0)
  ) {
    errors.push('Sampling frequency must be positive and finite.')
  }

  for (let i = 0; i < timestampsMs.length; i++) {
    if (!Number.isFinite(timestampsMs[i])) {
      errors.push(`Invalid timestamp at index ${i}.`)
      break
    }

    if (i > 0 && timestampsMs[i] <= timestampsMs[i - 1]) {
      errors.push('Timestamps must be strictly increasing.')
      break
    }
  }

  for (const channel of channels) {
    const { name, values, quality } = channel

    if (values.length !== timestampsMs.length) {
      errors.push(`${name}: measurement count mismatch.`)
    }

    if (quality && quality.length !== timestampsMs.length) {
      errors.push(`${name}: quality count mismatch.`)
    }

    if (values.some(value =>
      value !== null && !Number.isFinite(value)
    )) {
      errors.push(`${name}: invalid numerical values.`)
    }

    const missing = values.filter(value => value === null).length

    if (missing > 0) {
      warnings.push(`${name}: ${missing} missing measurements.`)
    }
  }

  return {
    isValid: errors.length === 0,
    errors,
    warnings,
  }
}
