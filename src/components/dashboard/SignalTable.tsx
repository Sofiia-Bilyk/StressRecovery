import {isCameraSignal, type Signal} from '../../types/signal'
import { signalLabels } from '../../config/signalLabels'
import { getSignalColor } from '../../config/signalColors'

interface SignalTableProps {
  signals: Signal[]
}

export default function SignalTable({ signals }: SignalTableProps) {
  const columns = ['Signal', 'Sampling rate', 'Samples', 'Unit', 'Source']

  return (
    <section className="mt-8">
      <h2 className="mb-4 text-base font-semibold">Recorded signals</h2>

      {signals.length === 0 ? (
        <p className="text-sm text-muted">
          No signals recorded for this session.
        </p>
      ) : (
        <div className="overflow-x-auto rounded-panel border border-border">
          <table className="w-full min-w-[680px] text-left">
            <thead className="bg-surface">
              <tr>
                {columns.map((column) => (
                  <th
                    key={column}
                    scope="col"
                    className="px-5 py-3 text-xs font-medium text-muted"
                  >
                    {column}
                  </th>
                ))}
              </tr>
            </thead>

            <tbody className="divide-y divide-border">
              {signals.map((signal) => (
                <tr key={signal.id} className="text-sm">
                  <td className="px-5 py-4">
                    <div className="flex items-center gap-3">
                      <span
                        className="size-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: getSignalColor(signal.type) }}
                      />
                      {signalLabels[signal.type]}
                    </div>
                  </td>
                  <td className="measurement px-5 py-4">
                    {signal.samplingRateHz === null
                      ? 'Irregular or unknown'
                      : `${signal.samplingRateHz} Hz`}
                  </td>
                  <td className="measurement px-5 py-4">
                    {isCameraSignal(signal) && signal.type==='HR'
                      ? signal.channels[0].values.filter(Number.isFinite).length.toLocaleString()+' usable of '+signal.timestampsMs.length.toLocaleString()
                      : signal.timestampsMs.length.toLocaleString()}
                  </td>
                  <td className="px-5 py-4">
                    {[...new Set(
                      signal.channels.map((channel) => channel.unit)
                    )].join(', ')}
                  </td>
                  <td className="px-5 py-4 text-muted">
                    {signal.deviceName ?? 'Unknown'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}
