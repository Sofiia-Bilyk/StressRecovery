import { useId, useMemo, useState } from 'react'
import SignalChart from '../components/dashboard/SignalChart'
import type { Signal } from '../types/signal'
import type { Session } from '../types/session'
import { processSignal, fmt } from './math'
import { csv, download } from './data'

export default function Analysis({ signals, session }: { signals: Signal[]; session: Session }) {
  const groupId = useId()
  const options = signals.flatMap((s) =>
    s.channels.map((c, i) => ({ s, c, i, key: s.id + '-' + i })),
  )
  const [visible, select] = useState(options.slice(0, 1).map((o) => o.key))
  const [start, setStart] = useState(0),
    [end, setEnd] = useState((session.durationMs ?? 0) / 1000)
  const [width, smooth] = useState(1),
    [limit, reject] = useState(0)
  const [original, show] = useState(true)
  const phases = useMemo(
    () =>
      session.phases.map((p) => ({
        name: p.name,
        startMs: p.startTimeMs,
        endMs: p.endTimeMs ?? 0,
        color: p.type === 'stress' ? '#dc2626' : p.type === 'recovery' ? '#059669' : '#64748b',
      })),
    [session],
  )
  if (!options.length) return <p className="mt-5">No signals recorded.</p>
  return (
    <div className="desk mt-6 space-y-5">
      <section className="space-y-4">
        <h2>Signal analysis</h2>
        <div className="fields">
          {options.map(({ key, s, c }) => (
            <label key={key}>
              <input
                type="checkbox"
                checked={visible.includes(key)}
                onChange={(e) =>
                  select(e.target.checked ? [...visible, key] : visible.filter((v) => v !== key))
                }
              />{' '}
              {c.name} · {c.unit} · {s.deviceName ?? s.type}
            </label>
          ))}
        </div>
        <div className="fields">
          <label>
            From (s)
            <input
              type="number"
              min="0"
              value={start}
              onChange={(e) => setStart(+e.target.value)}
            />
          </label>
          <label>
            Until (s)
            <input type="number" min="0" value={end} onChange={(e) => setEnd(+e.target.value)} />
          </label>
          <label>
            Trailing samples
            <input
              type="number"
              min="1"
              max="1000"
              value={width}
              onChange={(e) => smooth(Math.max(1, Math.min(1000, Math.floor(+e.target.value))))}
            />
          </label>
          <label>
            Absolute limit
            <input
              type="number"
              min="0"
              value={limit}
              onChange={(e) => reject(Math.max(0, +e.target.value))}
            />
          </label>
          <label>
            <input type="checkbox" checked={original} onChange={(e) => show(e.target.checked)} />{' '}
            Show original
          </label>
        </div>
        <p className="text-muted">
          The interval excludes its end. The trailing mean resets at missing or flagged samples. A
          positive limit excludes larger magnitudes in each selected channel’s own units. Set 0 to
          disable it. Original data stays unchanged.
        </p>
      </section>
      {!visible.length ? (
        <p>Choose a channel.</p>
      ) : start < 0 || end <= start ? (
        <p role="alert">Choose a valid time interval.</p>
      ) : (
        options
          .filter((o) => visible.includes(o.key))
          .map(({ key, s, c, i }) => {
            const { raw, filtered, stats, artifacts } = processSignal(
              s,
              i,
              start * 1000,
              end * 1000,
              width,
              limit,
            )
            return (
              <section key={key} className="space-y-3">
                <div className="fields">
                  <h2>
                    {c.name} · {c.unit}
                  </h2>
                  <button
                    onClick={() =>
                      download(
                        'processed.csv',
                        csv([
                          [
                            'timestampMs',
                            'original',
                            'processed',
                            'unit',
                            'windowSamples',
                            'absoluteLimit',
                          ],
                          ...raw.timestampsMs.map((t, j) => [
                            t,
                            raw.channels[0].values[j],
                            filtered.channels[0].values[j],
                            c.unit,
                            width,
                            limit,
                          ]),
                        ]),
                      )
                    }
                  >
                    Export processed CSV
                  </button>
                </div>
                <p>
                  {stats.n} usable · {artifacts} flagged ·{' '}
                  {raw.timestampsMs.length - stats.n - artifacts} missing
                </p>
                <div className="fields">
                  {Object.entries(stats)
                    .slice(1)
                    .map(([k, v]) => (
                      <span key={k} className="rounded-lg bg-surface p-3">
                        {k} <strong>{fmt(v)}</strong>
                      </span>
                    ))}
                </div>
                {[...(original ? [raw] : []), filtered].map((sig) => (
                  <SignalChart
                    key={sig.deviceName}
                    signal={sig}
                    groupId={groupId}
                    resetVersion={0}
                    startMs={start * 1000}
                    durationMs={end * 1000}
                    phases={phases}
                    showPhases
                  />
                ))}
              </section>
            )
          })
      )}
    </div>
  )
}
