import {isCameraSignal} from '../types/signal.ts'
import { useEffect, useState } from 'react'
import { getSessionSignals } from '../storage/recordingRepository'
import type { Study } from '../types/study'
import type { Session } from '../types/session'
import { csv, download } from './data'
import { fmt, mean, paired, repeated } from './math'

type Observation = {
  person: string
  session: string
  condition: string
  cycle: number
  measure: string
  value: number
}
async function observations(study: Study, sessions: Session[]) {
  const rows: Observation[] = []
  for (const [i, s] of sessions.entries()) {
    if (s.isDemo || s.status !== 'completed') continue
    const person = study.participants.find((p) => p.id === s.participantId)?.code
    if (!person) continue
    const signals = await getSessionSignals(s.id)
    for (const [j, p] of s.phases.entries()) {
      if (!p.endTimeMs) continue
      const condition = study.conditions.find((c) => c.id === p.conditionId)?.name ?? p.name
      const base = { person, session: String(i + 1), cycle: p.cycle ?? 0, condition }
      const next = s.phases[j + 1]
      if (next?.type === 'questionnaire' && p.type !== 'questionnaire') {
        const rating = s.events.find(
          (e) =>
            e.type === 'rating' &&
            e.timestampMs > next.startTimeMs &&
            e.timestampMs <= next.endTimeMs!,
        )
        if (rating?.description)
          rows.push({
            ...base,
            measure: 'Self-report after phase · 0–10',
            value: Number(rating.description),
          })
      }
      for (const signal of signals) {
        const c = signal.channels[0]
        const valid: number[] = []
        signal.timestampsMs.forEach((t, k) => {
          const v = c.values[k],
            q = c.quality?.[k]
          const inside =
            signal.method === 'behavioral-task' || signal.method === 'self-report'
              ? t > p.startTimeMs && t <= p.endTimeMs!
              : t >= p.startTimeMs && t < p.endTimeMs!
          if (inside && v != null && (!q || q === 'good' || q === 'unknown')) valid.push(v)
        })
        if (valid.length)
          rows.push({
            ...base,
            measure: [signal.type, c.name, c.unit, isCameraSignal(signal)?signal.deviceName??signal.method:signal.method].join(' · '),
            value: mean(valid),
          })
      }
    }
  }
  return rows
}
export default function Compare({ study, sessions }: { study: Study; sessions: Session[] }) {
  const [all, set] = useState<Observation[]>(),
    [error, fail] = useState(false)
  const [measure, select] = useState(''),
    [left, A] = useState(''),
    [right, B] = useState('')
  const [person, filter] = useState(''),
    [session, limit] = useState('')
  useEffect(() => {
    let live = true
    observations(study, sessions)
      .then((r) => {
        if (live) set(r)
      })
      .catch(() => {
        if (live) fail(true)
      })
    return () => {
      live = false
    }
  }, [study, sessions])
  if (error) return <p role="alert">Unable to load comparison data.</p>
  if (!all) return <p>Reading sessions…</p>
  if (!all.length)
    return (
      <p className="my-6">
        Add completed sessions with named phases and usable measurements to compare conditions.
      </p>
    )
  const unique = (v: string[]) => [...new Set(v)]
  const measures = unique(all.map((r) => r.measure))
  const rows = all.filter(
    (r) =>
      r.measure === (measure || measures[0]) &&
      (!person || r.person === person) &&
      (!session || r.session === session),
  )
  const names = unique(rows.map((r) => r.condition))
  const a = names.includes(left) ? left : names[0],
    b = names.includes(right) ? right : names.find((x) => x !== a)
  const people = unique(rows.map((r) => r.person))
  const matrix = people.map((code) =>
    names.map((condition) => {
      const vals = rows
        .filter((r) => r.person === code && r.condition === condition)
        .map((r) => r.value)
      return vals.length ? mean(vals) : NaN
    }),
  )
  const pairs = matrix
    .map((r) => [r[names.indexOf(a)], r[names.indexOf(b ?? '')]] as [number, number])
    .filter((p) => p.every(Number.isFinite))
  const { delta, test, r, a: first, b: second } = paired(pairs)
  const anova = repeated(matrix.filter((row) => row.every(Number.isFinite)))
  const options = (list: string[]) => list.map((x) => <option key={x}>{x}</option>)
  const max = rows.reduce((m, r) => Math.max(m, Math.abs(r.value)), 0) || 1
  return (
    <div className="desk mt-6 space-y-4">
      <section className="space-y-4">
        <h2>Condition comparisons</h2>
        <div className="fields">
          <label>
            Measure
            <select
              value={measure || measures[0]}
              onChange={(e) => {
                select(e.target.value)
                A('')
                B('')
              }}
            >
              {options(measures)}
            </select>
          </label>
          <label>
            Participant filter
            <select value={person} onChange={(e) => filter(e.target.value)}>
              <option value="">All participants</option>
              {options(unique(all.map((r) => r.person)))}
            </select>
          </label>
          <label>
            Session filter
            <select value={session} onChange={(e) => limit(e.target.value)}>
              <option value="">All sessions</option>
              {options(unique(all.map((r) => r.session)))}
            </select>
          </label>
        </div>
        <div className="fields">
          <label>
            Condition A
            <select value={a ?? ''} onChange={(e) => A(e.target.value)}>
              {options(names)}
            </select>
          </label>
          <label>
            Condition B
            <select value={b ?? ''} onChange={(e) => B(e.target.value)}>
              {options(names)}
            </select>
          </label>
          <button
            onClick={() =>
              download(
                'comparisons.csv',
                csv([
                  ['participant', 'session', 'condition', 'cycle', 'measure', 'phaseMean'],
                  ...rows.map((x) => [
                    x.person,
                    x.session,
                    x.condition,
                    x.cycle,
                    x.measure,
                    x.value,
                  ]),
                  [],
                  [
                    'A',
                    'B',
                    'pairedN',
                    'meanDifference',
                    'SD',
                    'CI_low',
                    'CI_high',
                    't',
                    'df',
                    'p',
                    'dz',
                    'Pearson_r',
                  ],
                  [
                    a,
                    b,
                    delta.n,
                    delta.mean,
                    delta.sd,
                    test?.low,
                    test?.high,
                    test?.t,
                    test?.df,
                    test?.p,
                    test?.dz,
                    r,
                  ],
                  ['completeN', 'F', 'df1', 'df2', 'p', 'partialEtaSquared'],
                  [anova?.n, anova?.f, anova?.df1, anova?.df2, anova?.p, anova?.partialEta2],
                ]),
              )
            }
            disabled={!b || a === b}
          >
            Export statistics
          </button>
        </div>
        {!b || a === b ? (
          <p>Select two distinct conditions with observations.</p>
        ) : (
          <>
            <p>
              {pairs.length} paired participants · {people.length - pairs.length} incomplete pairs ·
              A mean {fmt(first.mean)} · B mean {fmt(second.mean)}
            </p>
            <p className="rounded-lg bg-primary-light p-4">
              B − A · mean {fmt(delta.mean)} · median {fmt(delta.median)} · SD {fmt(delta.sd)} ·
              Pearson r {fmt(r)}
            </p>
            {test ? (
              <>
                <p>
                  95% CI [{fmt(test.low)}, {fmt(test.high)}] · paired t({test.df}) = {fmt(test.t)} ·
                  two-sided p = {test.p.toPrecision(4)} · Cohen’s dz = {fmt(test.dz)}
                </p>
                <p>
                  {test.flags} unusual differences beyond 4.45 median absolute deviations.{' '}
                  {pairs.length < 10 ? 'Small sample. ' : ''}Check normality of differences and
                  independence between participants before interpreting the test.
                </p>
              </>
            ) : (
              <p>Testing requires at least two complete pairs with variable differences.</p>
            )}
          </>
        )}
        {anova && (
          <p>
            Repeated-measures ANOVA across all {names.length} conditions · {anova.n} complete
            participants · F({anova.df1}, {anova.df2}) = {fmt(anova.f)} · p ={' '}
            {anova.p.toPrecision(4)} · partial η² {fmt(anova.partialEta2)}. Uncorrected, assumes
            sphericity.
          </p>
        )}
        <p className="text-muted">
          Each participant contributes the mean of their available phase means for each named
          condition. Check coverage, comparable units, order effects and missingness. Results are
          exploratory and unadjusted for multiple tests.
        </p>
      </section>
      <section className="overflow-auto">
        <h2>Individual observations</h2>
        <table>
          <thead>
            <tr>
              {['Participant', 'Session', 'Cycle', 'Condition', 'Mean', 'Magnitude'].map((x) => (
                <th key={x}>{x}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((x, i) => (
              <tr key={i}>
                <td>{x.person}</td>
                <td>{x.session}</td>
                <td>{x.cycle || '—'}</td>
                <td>{x.condition}</td>
                <td>{fmt(x.value)}</td>
                <td>
                  <div className="h-2 min-w-28 rounded bg-surface">
                    <div
                      className="h-full rounded bg-primary"
                      style={{ width: (Math.abs(x.value) / max) * 100 + '%' }}
                    />
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  )
}
