import { useMemo, useState } from 'react'

import type { Signal } from '../../types/signal'
import type { Session } from '../../types/session'
import { signalLabels } from '../../config/signalLabels'
import { calculatePhaseStatistics } from '../../analysis/calculatePhaseStatistics'
import { calculateBaselineChange } from '../../analysis/calculateBaselineChange'

interface PhaseStatisticsProps {
  signals: Signal[]
  session: Session
}

function formatChange(value: number | null, digits: number, suffix: string) {
  if (value === null) return '—'
  const rounded = value.toFixed(digits)
  if (Number(rounded) === 0) return `${(0).toFixed(digits)}${suffix}`
  return `${value > 0 ? '+' : ''}${rounded}${suffix}`
}

export default function PhaseStatistics({
  signals,
  session,
}: PhaseStatisticsProps) {
  const [selectedId, setSelectedId] = useState('')
  const [baselineId, setBaselineId] = useState('')

  const signal = signals.find((item) => item.id === selectedId) ?? signals[0]

  const rows = useMemo(() => {
    if (!signal) return []

    return session.phases.flatMap((phase) => {
      const stats = calculatePhaseStatistics(signal, phase)
      return stats ? [{ ...stats, id: phase.id, type: phase.type }] : []
    })
  }, [signal, session.phases])

  if (!signal || !rows.length) return null

  const baselines = rows.filter(
    (row) => row.type === 'resting-baseline' || row.type === 'working-baseline'
  )
  const baseline =
    baselines.find((row) => row.id === baselineId)
    ?? baselines.find((row) => row.type === 'working-baseline')
    ?? baselines[0]
  const showPercentage = signal.type === 'HR' || signal.type === 'EDA'
  const headings = [
    'Phase', 'Mean', 'SD', 'Min', 'Max', 'Δ Mean',
    ...(showPercentage ? ['Δ %'] : []), 'Valid', 'Missing',
  ]
  const comparisons = rows.map((row) => ({
    ...row,
    ...calculateBaselineChange(row.mean, baseline?.mean ?? null),
  }))

  return (
    <section className="mt-8">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-base font-semibold">Phase statistics</h2>
        <select
          aria-label="Statistics signal"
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
              aria-label="Reference baseline"
              value={baseline.id}
              onChange={(event) => setBaselineId(event.target.value)}
              className="rounded-lg border border-border px-3 py-2"
            >
              {baselines.map((row) => (
                <option key={row.id} value={row.id}>
                  {row.phase}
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
            {comparisons.map((row) => (
              <tr key={row.id} className="border-t border-border">
                <td className="px-4 py-3">{row.phase}</td>
                {[row.mean, row.standardDeviation, row.min, row.max].map((value, i) => (
                  <td key={i} className="whitespace-nowrap px-4 py-3">
                    {value === null ? '—' : `${value.toFixed(3)} ${row.unit}`}
                  </td>
                ))}
                <td className="whitespace-nowrap px-4 py-3">
                  {formatChange(row.absoluteChange, 3, ` ${row.unit}`)}
                </td>
                {showPercentage && (
                  <td className="whitespace-nowrap px-4 py-3">
                    {formatChange(row.percentageChange, 2, '%')}
                  </td>
                )}
                <td className="px-4 py-3">{row.count}</td>
                <td className="px-4 py-3">{row.missing}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}
