export function calculateRecoveryChange(
  stressMean: number | null,
  recoveryMean: number | null
) {
  if (
    stressMean === null ||
    recoveryMean === null ||
    !Number.isFinite(stressMean) ||
    !Number.isFinite(recoveryMean)
  ) {
    return {
      absoluteChange: null,
      percentageChange: null,
    }
  }

  const absoluteChange = recoveryMean - stressMean

  return {
    absoluteChange,
    percentageChange:
      stressMean === 0
        ? null
        : (absoluteChange / stressMean) * 100,
  }
}
