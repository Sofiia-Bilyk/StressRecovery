import type { ExperimentalPhase } from '../types/session'

export interface RecoveryPair {
  cycle: number
  stress: ExperimentalPhase
  recovery: ExperimentalPhase
}

export function pairRecoveryPhases(
  phases: ExperimentalPhase[]
): RecoveryPair[] {
  const pairs: RecoveryPair[] = []

  for (const stress of phases) {
    const { cycle, endTimeMs } = stress
    if (stress.type !== 'stress' || cycle === undefined || endTimeMs === null) {
      continue
    }

    const recovery = phases.find(
      (phase) =>
        phase.type === 'recovery' &&
        phase.cycle === cycle &&
        phase.endTimeMs !== null &&
        phase.startTimeMs >= endTimeMs
    )

    if (!recovery) continue

    pairs.push({ cycle, stress, recovery })
  }

  return pairs.sort((a, b) => a.cycle - b.cycle)
}
