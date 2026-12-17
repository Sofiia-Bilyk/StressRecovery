import { useMemo, useState } from 'react'

import type { Signal } from '../../types/signal'
import type { Session } from '../../types/session'
import { signalLabels } from '../../config/signalLabels'
import { pairRecoveryPhases } from '../../analysis/pairRecoveryPhases'
import { calculatePhaseStatistics } from '../../analysis/calculatePhaseStatistics'
import { calculateRecoveryChange } from '../../analysis/calculateRecoveryChange'
import { calculateRecoveryDistance } from '../../analysis/calculateRecoveryDistance'

interface RecoveryAnalysisProps {
  signals: Signal[]
  session: Session
}

function formatValue(value: number | null, digits = 3, signed = false) {
  if (value === null) return '—'

  const formatted = value.toFixed(digits)
  if (Number(formatted) === 0) return (0).toFixed(digits)

  return signed && value > 0 ? `+${formatted}` : formatted
}

export default function RecoveryAnalysis({
  signals,
  session,
}: RecoveryAnalysisProps) {
  const [selectedId, setSelectedId] = useState('')
  const [baselineId, setBaselineId] = useState('')
  const signal = signals.find((item) => item.id === selectedId) ?? signals[0]

  const baselines = useMemo(
    () => session.phases.filter(
      (phase) =>
        phase.endTimeMs !== null &&
        (phase.type === 'resting-baseline' || phase.type === 'working-baseline')
    ),
    [session.phases]
  )
  const baseline =
    baselines.find((phase) => phase.id === baselineId)
    ?? baselines.find((phase) => phase.type === 'working-baseline')
    ?? baselines[0]

  const baselineMean = useMemo(() => {
    if (!signal || !baseline) return null
    return calculatePhaseStatistics(signal, baseline)?.mean ?? null
  }, [signal, baseline])

  const rows = useMemo(() => {
    if (!signal) return []

    return pairRecoveryPhases(session.phases).map((pair) => {
      const stress = calculatePhaseStatistics(signal, pair.stress)
      const recovery = calculatePhaseStatistics(signal, pair.recovery)
      const stressMean = stress?.mean ?? null
      const recoveryMean = recovery?.mean ?? null

      return {
        cycle: pair.cycle,
        stressMean,
        recoveryMean,
        ...calculateRecoveryChange(stressMean, recoveryMean),
      }
    })
  }, [signal, session.phases])

  if (!signal || !rows.length) return null

  const showPercentage = signal.type === 'HR' || signal.type === 'EDA'
  const unit = signal.channels[0]?.unit ?? ''
  const headings = [
    'Cycle',
    `Stress mean (${unit})`,
    `Recovery mean (${unit})`,
    `Δ Mean (${unit})`,
    ...(showPercentage ? ['Δ %'] : []),
    `Distance to baseline (${unit})`,
  ]

  return (
    <section className="mt-8">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-base font-semibold">Recovery analysis</h2>
        <select
          aria-label="Recovery signal"
          value={signal.id}
          onChange={(event) => setSelectedId(event.target.value)}
          className="rounded-lg border border-border px-3 py-2"
        >
          {signals.map((item) => (
            <option key={item.id} value={item.id}>
              {signalLabels[item.type]}
            </option>
          ))}
        </select>
        {baseline && (
          <label className="flex flex-wrap items-center gap-2 text-sm">
            Reference baseline
            <select
              aria-label="Recovery reference baseline"
              value={baseline.id}
              onChange={(event) => setBaselineId(event.target.value)}
              className="rounded-lg border border-border px-3 py-2"
            >
              {baselines.map((phase) => (
                <option key={phase.id} value={phase.id}>
                  {phase.name}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>

      <div className="overflow-x-auto rounded-panel border border-border">
        <table className="w-full text-left text-sm">
          <thead className="bg-surface">
            <tr>
              {headings.map((heading) => (
                <th key={heading} scope="col" className="whitespace-nowrap px-4 py-3">
                  {heading}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.cycle} className="border-t border-border">
                <td className="px-4 py-3">Cycle {row.cycle}</td>
                <td className="px-4 py-3">{formatValue(row.stressMean)}</td>
                <td className="px-4 py-3">{formatValue(row.recoveryMean)}</td>
                <td className="px-4 py-3">
                  {formatValue(row.absoluteChange, 3, true)}
                </td>
                {showPercentage && (
                  <td className="px-4 py-3">
                    {row.percentageChange === null
                      ? '—'
                      : `${formatValue(row.percentageChange, 2, true)}%`}
                  </td>
                )}
                <td className="px-4 py-3">
                  {formatValue(calculateRecoveryDistance(baselineMean, row.recoveryMean))}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <p className="mt-3 text-xs text-muted">
        Change is calculated as recovery mean minus stress mean.
        Negative values indicate a decrease during recovery.
      </p>
    </section>
  )
}
