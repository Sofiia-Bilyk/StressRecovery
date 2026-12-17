import type { Session } from '../types/session'
import type { Signal } from '../types/signal'
import { analyzeRecovery } from '../analysis/recoveryProfile'
import { csv, download } from './data'

export default function Export({ session, signals }: { session: Session; signals: Signal[] }) {
  function samples() {
    const chunks = [
      csv([
        [
          'signalId',
          'measurement',
          'channel',
          'unit',
          'method',
          'processed',
          'timestampMs',
          'value',
          'quality',
        ],
      ]),
    ]
    for (const s of signals)
      for (const c of s.channels) {
        for (let i = 0; i < s.timestampsMs.length; i += 10000) {
          chunks.push(
            csv(
              s.timestampsMs
                .slice(i, i + 10000)
                .map((t, j) => [
                  s.id,
                  s.type,
                  c.name,
                  c.unit,
                  s.method,
                  s.isProcessed,
                  t,
                  c.values[i + j],
                  c.quality?.[i + j],
                ]),
            ),
          )
        }
      }
    download('measurements.csv', chunks.join('\r\n'))
  }
  const base = session.phases.find((p) => p.endTimeMs !== null && p.type.endsWith('baseline'))
  function recovery() {
    if (!base) return
    const rows = signals
      .filter((s) => ['HR', 'EDA', 'TEMP'].includes(s.type))
      .flatMap((s) =>
        analyzeRecovery(s, session.phases, base).cycles.map((c) => [
          s.id,
          s.type,
          s.channels[0].unit,
          base.name,
          c.cycle,
          c.recoveryName,
          c.task.mean,
          c.rest.mean,
          c.recoveryPercent,
          c.returnSec,
          c.halfway,
          c.area,
          c.slope,
          c.status,
        ]),
      )
    download(
      'recovery.csv',
      csv([
        [
          'signalId',
          'type',
          'unit',
          'baseline',
          'cycle',
          'condition',
          'stressMean',
          'recoveryMean',
          'reductionPercent',
          'returnSeconds',
          'halfTimeSeconds',
          'absoluteAreaMinutes',
          'slopePerMinute',
          'status',
        ],
        ...rows,
      ]),
    )
  }
  return (
    <details className="desk my-5 rounded-lg border border-border p-4">
      <summary>Export session</summary>
      <p className="my-3">
        Measurements include stored behavioral, subjective and physiological samples. Event logs
        include questionnaire answers. Recovery uses the first baseline and default thresholds.
      </p>
      <div className="fields">
        <button onClick={samples} disabled={!signals.length}>
          Measurements CSV
        </button>
        <button
          onClick={() =>
            download(
              'events.csv',
              csv([
                ['timestampMs', 'type', 'description'],
                ...session.events.map((e) => [e.timestampMs, e.type, e.description]),
              ]),
            )
          }
        >
          Events CSV
        </button>
        <button
          onClick={() =>
            download(
              'phases.csv',
              csv([
                ['name', 'type', 'startMs', 'endMs', 'cycle', 'condition'],
                ...session.phases.map((p) => [
                  p.name,
                  p.type,
                  p.startTimeMs,
                  p.endTimeMs,
                  p.cycle,
                  p.conditionId,
                ]),
              ]),
            )
          }
        >
          Phases CSV
        </button>
        <button
          disabled={!base || !signals.some((s) => ['HR', 'EDA', 'TEMP'].includes(s.type))}
          onClick={recovery}
        >
          Recovery CSV
        </button>
        <button onClick={() => download('session.json', JSON.stringify({ session, signals }))}>
          Session JSON
        </button>
      </div>
    </details>
  )
}
