export function calculateRecoveryDistance(
  baselineMean: number | null,
  recoveryMean: number | null
) {
  if (
    baselineMean === null ||
    recoveryMean === null ||
    !Number.isFinite(baselineMean) ||
    !Number.isFinite(recoveryMean)
  ) {
    return null
  }

  return Math.abs(recoveryMean - baselineMean)
}
