import { useRef, useState, useEffect } from 'react'
import type { Study, SignalType } from '../types/study'
import type { ExperimentalPhase, PhaseType } from '../types/session'
import { assemble, parseTable, phaseTypes, types, units, type FileMap, type Bundle } from './data'
import { restore } from './backup'
import { preferences } from './preferences'
import { writeBundle } from '../storage/bundles'

export default function Import({
  studies,
  close,
  done,
}: {
  studies: Study[]
  close: () => void
  done: (s: Study) => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = dialog.current!
    d.showModal()
    return () => d.close()
  }, [])
  const [files, set] = useState<FileMap[]>([])
  const [name, setName] = useState('')
  const [target, choose] = useState('')
  const [code, identify] = useState('P01')
  const [label, describe] = useState('')
  const [phases, plan] = useState<ExperimentalPhase[]>([])
  const [review, confirm] = useState<Bundle>()
  const [backup, restoreMode] = useState(false)
  const [error, fail] = useState('')
  const [busy, wait] = useState(false)
  const existing = studies.find((s) => s.id === target)
  async function load(list: File[]) {
    if (!list.length || busy) return
    wait(true)
    fail('')
    set([])
    confirm(undefined)
    restoreMode(false)
    try {
      if (list.length === 1 && /\.json$/i.test(list[0].name)) {
        confirm(restore(JSON.parse(await list[0].text())))
        restoreMode(true)
      } else {
        const parsed = await Promise.all(list.map(async (f) => parseTable(f.name, await f.text())))
        set(parsed)
        setName(list[0].name.replace(/\.csv$/i, ''))
      }
    } catch (e) {
      fail(String(e))
    } finally {
      wait(false)
    }
  }
  async function save() {
    if (!review) return
    wait(true)
    try {
      done(await writeBundle(review, !!existing && !backup))
    } catch (e) {
      fail(String(e))
    } finally {
      wait(false)
    }
  }
  function change(i: number, patch: Partial<FileMap>) {
    set(files.with(i, { ...files[i], ...patch }))
  }
  return (
    <dialog
      ref={dialog}
      onCancel={(e) => {
        e.preventDefault()
        if (!busy) close()
      }}
      className="desk m-auto max-h-[90dvh] w-4xl max-w-[95vw] rounded-xl p-6 text-foreground shadow-xl backdrop:bg-black/35"
    >
      <fieldset disabled={busy} className="min-w-0 space-y-5">
        <div className="flex items-center justify-between">
          <h2>Import dataset</h2>
          <button onClick={close}>Cancel</button>
        </div>
        <label
          className="block rounded-lg border border-dashed border-primary bg-primary-light p-5"
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault()
            load([...e.dataTransfer.files])
          }}
        >
          Drop CSV files for one session or a BaseLine JSON backup
          <input
            type="file"
            multiple
            accept=".csv,.json"
            onChange={(e) => load([...(e.target.files ?? [])])}
          />
        </label>
        {busy && <p role="status">Processing locally…</p>}
        {review ? (
          <section className="space-y-3">
            <h2>{review.study.name}</h2>
            <p>
              {backup
                ? 'Restore as a separate copy'
                : existing
                  ? 'Append session to existing study'
                  : 'Create a study'}{' '}
              · {review.sessions.length} sessions · {review.signals.length} signals
            </p>
            {review.signals.map((s) => (
              <p key={s.id}>
                {s.type} · {s.channels[0].name} · {s.timestampsMs.length} samples ·{' '}
                {s.channels[0].values.filter((x) => x === null).length} missing ·{' '}
                {s.samplingRateHz?.toFixed(2) ?? 'Irregular'} Hz
              </p>
            ))}
            {!backup && (
              <button
                onClick={() => {
                  confirm(undefined)
                  fail('')
                }}
              >
                Back to mapping
              </button>
            )}
            <button className="primary ml-2" onClick={save}>
              {backup ? 'Restore copy' : 'Save import'}
            </button>
          </section>
        ) : (
          files.length > 0 && (
            <>
              <div className="fields">
                <label>
                  Destination
                  <select value={target} onChange={(e) => choose(e.target.value)}>
                    <option value="">New study</option>
                    {studies
                      .filter((s) => s.source === 'imported' && s.status !== 'archived')
                      .map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                  </select>
                </label>
                {!existing && (
                  <label>
                    Study name
                    <input value={name} onChange={(e) => setName(e.target.value)} />
                  </label>
                )}
                <label>
                  Participant code
                  <input value={code} onChange={(e) => identify(e.target.value)} />
                </label>
                <label>
                  Session label
                  <input value={label} onChange={(e) => describe(e.target.value)} />
                </label>
              </div>
              <p>
                Use elapsed time relative to the session. Leave Hz at 0 to infer regular timing.
                Without timestamps, specify Hz. Blank cells and NA remain missing.
              </p>
              {files.map((f, i) => (
                <section key={i} className="space-y-3">
                  <h3>
                    {f.filename} · {f.rows.length} rows {f.hasStartTime && '· Fixed sampling rate'}
                  </h3>
                  <div className="overflow-auto">
                    <table>
                      <thead>
                        <tr>
                          {f.columns.map((c) => (
                            <th key={c.name}>{c.name}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {!preferences().hidePreview &&
                          f.rows.slice(0, 4).map((r, k) => (
                            <tr key={k}>
                              {r.map((v, l) => (
                                <td key={l}>{v || '—'}</td>
                              ))}
                            </tr>
                          ))}
                      </tbody>
                    </table>
                  </div>
                  <div className="fields">
                    <label>
                      Timestamp
                      <select
                        disabled={f.hasStartTime}
                        value={f.time}
                        onChange={(e) => change(i, { time: +e.target.value })}
                      >
                        <option value={-1}>Generate from Hz</option>
                        {f.columns.map((c, k) => (
                          <option key={k} value={k}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                    </label>
                    {f.time >= 0 && (
                      <label>
                        Time unit
                        <select
                          value={Number(f.seconds)}
                          onChange={(e) => change(i, { seconds: !!+e.target.value })}
                        >
                          <option value={0}>Milliseconds</option>
                          <option value={1}>Seconds</option>
                        </select>
                      </label>
                    )}
                    <label>
                      Hz
                      <input
                        type="number"
                        step="any"
                        min="0"
                        value={f.hz}
                        onChange={(e) => change(i, { hz: +e.target.value })}
                      />
                    </label>
                    <label>
                      {f.hasStartTime ? 'Epoch' : 'Offset'} (ms)
                      <input
                        type="number"
                        disabled={f.hasStartTime}
                        value={f.offset}
                        onChange={(e) => change(i, { offset: +e.target.value })}
                      />
                    </label>
                  </div>
                  {f.columns.map(
                    (c, k) =>
                      k !== f.time && (
                        <div className="fields" key={k}>
                          <label>
                            {c.name}
                            <select
                              value={c.type}
                              onChange={(e) => {
                                const type = e.target.value as SignalType
                                change(i, {
                                  columns: f.columns.with(k, {
                                    ...c,
                                    type,
                                    unit: units[type] ?? '',
                                  }),
                                })
                              }}
                            >
                              <option value="">Ignore</option>
                              {types.map((t) => (
                                <option key={t}>{t}</option>
                              ))}
                            </select>
                          </label>
                          {c.type && (
                            <label>
                              Measurement unit
                              <input
                                value={c.unit}
                                onChange={(e) =>
                                  change(i, {
                                    columns: f.columns.with(k, { ...c, unit: e.target.value }),
                                  })
                                }
                              />
                            </label>
                          )}
                        </div>
                      ),
                  )}
                </section>
              ))}
              <h3>Experimental phases · optional</h3>
              {phases.map((p, i) => {
                const update = (x: Partial<ExperimentalPhase>) =>
                  plan(phases.with(i, { ...p, ...x }))
                return (
                  <div key={p.id} className="fields">
                    <label>
                      Name
                      <input value={p.name} onChange={(e) => update({ name: e.target.value })} />
                    </label>
                    <label>
                      Type
                      <select
                        value={p.type}
                        onChange={(e) => update({ type: e.target.value as PhaseType })}
                      >
                        {phaseTypes.map((t) => (
                          <option key={t}>{t}</option>
                        ))}
                      </select>
                    </label>
                    <label>
                      Start (s)
                      <input
                        type="number"
                        value={p.startTimeMs / 1000}
                        onChange={(e) => update({ startTimeMs: +e.target.value * 1000 })}
                      />
                    </label>
                    <label>
                      End (s)
                      <input
                        type="number"
                        value={(p.endTimeMs ?? 0) / 1000}
                        onChange={(e) => update({ endTimeMs: +e.target.value * 1000 })}
                      />
                    </label>
                    <label>
                      Cycle
                      <input
                        type="number"
                        value={p.cycle ?? 1}
                        onChange={(e) => update({ cycle: +e.target.value })}
                      />
                    </label>
                    <button onClick={() => plan(phases.toSpliced(i, 1))}>Remove</button>
                  </div>
                )
              })}
              <div className="flex justify-between gap-3">
                <button
                  onClick={() => {
                    const t = phases.at(-1)?.endTimeMs ?? 0
                    plan([
                      ...phases,
                      {
                        id: crypto.randomUUID(),
                        name: 'Phase ' + (phases.length + 1),
                        type: 'other',
                        startTimeMs: t,
                        endTimeMs: t + 1000,
                        cycle: 1,
                      },
                    ])
                  }}
                >
                  Add phase
                </button>
                <button
                  className="primary"
                  onClick={() => {
                    try {
                      fail('')
                      confirm(
                        assemble(files, existing?.name ?? name, code, label, phases, existing),
                      )
                    } catch (e) {
                      fail(String(e))
                    }
                  }}
                >
                  Review import
                </button>
              </div>
            </>
          )
        )}
        {error && (
          <p role="alert" className="text-red-700">
            {error}
          </p>
        )}
      </fieldset>
    </dialog>
  )
}
