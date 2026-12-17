import type { Signal } from '../types/signal'
import type { ExperimentalPhase } from '../types/session'

export function calculatePhaseStatistics(
  signal: Signal,
  phase: ExperimentalPhase
) {
  const channel = signal.channels[0]
  const { startTimeMs, endTimeMs } = phase

  if (!channel || endTimeMs === null) {
    return null
  }

  let count = 0
  let missing = 0
  let mean = 0
  let m2 = 0
  let min = Infinity
  let max = -Infinity

  signal.timestampsMs.forEach((time, index) => {
    if (time < startTimeMs || time >= endTimeMs) return

    const value = channel.values[index]

    if (value == null || !Number.isFinite(value)) {
      missing++
      return
    }

    count++
    const delta = value - mean
    mean += delta / count
    const delta2 = value - mean
    m2 += delta * delta2
    min = Math.min(min, value)
    max = Math.max(max, value)
  })

  return {
    phase: phase.name,
    signal: signal.type,
    unit: channel.unit,
    count,
    missing,
    mean: count ? mean : null,
    standardDeviation: count > 1 ? Math.sqrt(m2 / (count - 1)) : null,
    min: count ? min : null,
    max: count ? max : null,
  }
}
