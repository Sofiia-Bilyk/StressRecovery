export function calculateBaselineChange(
  phaseMean: number | null,
  baselineMean: number | null
) {
  if (
    phaseMean === null ||
    baselineMean === null ||
    !Number.isFinite(phaseMean) ||
    !Number.isFinite(baselineMean)
  ) {
    return {
      absoluteChange: null,
      percentageChange: null,
    }
  }

  const absoluteChange = phaseMean - baselineMean

  return {
    absoluteChange,
    percentageChange:
      baselineMean === 0
        ? null
        : (absoluteChange / baselineMean) * 100,
  }
}
