import {isCameraSignal} from '../../types/signal.ts'
import { useMemo, useState } from 'react'
import {isPico} from '../../lab/pico'
import type { Session } from '../../types/session'
import type { Signal } from '../../types/signal'
import { signalLabels } from '../../config/signalLabels'
import {
  analyzeRecovery, completed, cyclesFor, defaults, ratingRecovery,
  type Profile, type Settings,
} from '../../analysis/recoveryProfile'
import RecoveryPlot from './RecoveryPlot'

const control = 'mt-1 block w-full rounded-lg border border-border bg-white px-3 py-2 text-sm'
const cell = 'border-b border-border px-3 py-3 text-right whitespace-nowrap tabular-nums'
const panel = 'overflow-x-auto rounded-panel border border-border'
const options: [keyof Settings, string, number[]][] = [
  ['bandSD', 'Band (± baseline SD)', [0.5, 1, 1.5, 2, 3]],
  ['holdSec', 'Sustained for (s)', [10, 30, 60, 90]],
  ['windowSec', 'Window (s)', [1, 2, 5, 10]],
  ['coverage', 'Min. coverage (%)', [70, 80, 90, 95, 100]],
  ['tailSec', 'Final interval (s)', [10, 30, 60, 90]],
]

type Cycle = Profile['cycles'][number]
type Metric = [string, string, (c: Cycle) => number | null, string?]
const metrics: Metric[] = [
  ['Recovery half-time','Start of the first usable window within half the stress-mean distance from baseline. Requires complete windows and a measurable response.',c=>c.halfway,'s'],
  ['Stress mean', 'Average of usable stress samples. A phase summary can hide transient responses.', c => c.task.mean],
  ['Peak response', 'Value of the full stress window furthest from the baseline mean in either direction. Ties use the earliest window.', c => c.peak],
  ['Time to peak', 'Start of that window, measured from stress onset. Resolution depends on window length.', c => c.peakSec, 's'],
  ['Stress reactivity', 'Stress mean minus baseline mean. The sign describes response direction.', c => c.reactivity],
  ['Recovery mean', 'Average of usable recovery samples. This summarizes the whole interval, including early recovery.', c => c.rest.mean],
  ['Stress → recovery', 'Recovery mean minus stress mean. Decreasing values do not always mean a return toward baseline.', c => c.change.absoluteChange],
  ['Distance to baseline', 'Absolute difference between recovery and baseline means. Opposite excursions can cancel in the mean.', c => c.distance],
  ['Distance reduction', '100 × (1 − recovery distance / stress distance), using phase means. Negative means further away. Suppressed without a measurable stress deviation.', c => c.recoveryPercent, '%'],
  ['Time to return', 'Start of the first uninterrupted run of usable recovery windows inside the band for the selected duration. A later departure is possible.', c => c.returnSec, 's'],
  ['Recovery slope', 'Least-squares slope of available window means against their midpoint times in minutes. At least two windows required. A linear trend can miss rebounds.', c => c.slope, '/min'],
  ['Absolute area', 'Sum of absolute deviations of window means from baseline × window duration in minutes. Requires all windows. Longer intervals can produce larger areas.', c => c.area, '·min'],
  ['End residual', 'Mean of the selected final interval minus baseline. Requires the full interval and sufficient coverage. A signed endpoint estimate.', c => c.residual],
]

function fmt(v: number | null, digits = 3) {
  if (v === null || !Number.isFinite(v)) return '—'
  return Number(v.toFixed(digits)) === 0 ? (0).toFixed(digits) : v.toFixed(digits)
}

function coverage(p: Cycle['task']) {
  return p.coverage === null ? 'Unknown' : fmt(p.coverage * 100, 1) + '%'
}

function MetricTable({ profile }: { profile: Profile }) {
  const { cycles, signal } = profile
  const unit = signal.channels[0].unit
  return (
    <div className={panel}>
      <table className="w-full text-sm">
        <thead className="bg-surface">
          <tr>
            <th className="px-3 py-3 text-left">Measure</th>
            {cycles.map(c => <th className={cell} key={c.cycle}>Cycle {c.cycle}</th>)}
            {cycles.length > 1 && <th className={cell}>Last − first</th>}
          </tr>
        </thead>
        <tbody>
          {metrics.map(([name, description, read, suffix]) => {
            const values = cycles.map(read)
            const first = values[0], last = values.at(-1)
            const diff = first === null || last == null ? null : last - first
            const label = suffix === '%' || suffix === 's' ? suffix : unit + (suffix ?? '')
            const digits = suffix === '%' ? 2 : suffix === 's' ? 1 : 3
            return (
              <tr key={name}>
                <th scope="row" className="min-w-56 border-b border-border px-3 py-3 text-left font-medium">
                  <details>
                    <summary className="cursor-pointer text-primary" title={description}>
                      {name} ({label})
                    </summary>
                    <p className="mt-2 max-w-md font-normal text-slate-600">{description}</p>
                  </details>
                </th>
                {values.map((value, i) => <td className={cell} key={cycles[i].cycle}>{fmt(value, digits)}</td>)}
                {cycles.length > 1 && <td className={cell}>{fmt(diff, digits)}{suffix === '%' && diff !== null ? ' pp' : ''}</td>}
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

function Comparison({ profiles, ratings }: {
  profiles: Profile[]
  ratings: ReturnType<typeof ratingRecovery>
}) {
  const maxTime = Math.max(1, ...profiles.flatMap(p => p.cycles.map(c => c.rest.duration)))
  return (
    <section className="space-y-3">
      <h3 className="font-semibold">Return timing across signals</h3>
      <p className="text-sm text-slate-600">
        Bars measure elapsed time to the first qualifying window on a shared {fmt(maxTime, 0)} s scale.
        A return applies only to the recorded recovery interval. A later stressor may follow a gap.
      </p>
      <div className={panel}>
        <table className="w-full text-sm">
          <thead className="bg-surface"><tr>
            {['Cycle', 'Signal', 'Status', 'Return time', 'At end', 'Next stressor', 'Rating gap'].map(h =>
              <th key={h} className="whitespace-nowrap p-3 text-left">{h}</th>)}
          </tr></thead>
          <tbody>
            {profiles[0].cycles.map(({ cycle }, i) => profiles.map(({ signal, cycles }) => {
              const c = cycles[i]
              const rating = ratings.find(r => r.cycle === cycle)?.percent
              const gap = rating == null || c.recoveryPercent === null ? null : rating - c.recoveryPercent
              return (
                <tr key={signal.id + ':' + cycle} className="border-t border-border">
                  <td className="p-3">{cycle}</td>
                  <td className="p-3">{signalLabels[signal.type]}</td>
                  <td className="p-3">{c.status}</td>
                  <td className="min-w-32 p-3">
                    {c.returnSec === null ? '—' : <>
                      {fmt(c.returnSec, 1)} s
                      <div className="mt-1 h-1.5 rounded bg-slate-100">
                        <div className="h-full rounded bg-primary" style={{ width: c.returnSec / maxTime * 100 + '%' }} />
                      </div>
                    </>}
                  </td>
                  <td className="p-3">{c.endInBand === null ? '—' : c.endInBand ? 'In band' : 'Outside'}</td>
                  <td className="p-3">{c.next ?? '—'}</td>
                  <td className="whitespace-nowrap p-3">{gap === null ? '—' : fmt(gap, 2) + ' pp'}</td>
                </tr>
              )
            }))}
          </tbody>
        </table>
      </div>
      <p className="text-sm text-slate-600">
        {ratings.length ? 'Rating gap is self-reported distance reduction minus signal distance reduction in percentage points. Lab scores come from the immediately following assessment. Imported scores use in-phase values. Sparse ratings and different scales limit interpretation.' :
          'No matched self-report signal. A subjective versus physiological comparison is unavailable.'}
      </p>
    </section>
  )
}

export default function RecoveryWorkspace({ signals, session }: { signals: Signal[], session: Session }) {
  const [signalId, setSignalId] = useState('')
  const [baselineId, setBaselineId] = useState('')
  const [settings, setSettings] = useState(defaults)
  const phases = session.phases
  const references = useMemo(() => phases.filter(p => completed(p) &&
    (p.type === 'resting-baseline' || p.type === 'working-baseline')), [phases])
  const reference = references.find(p => p.id === baselineId)
    ?? references.find(p => p.type === 'working-baseline') ?? references[0]
  const profiles = useMemo(() => reference ? signals
    .filter(s => (!s.isProcessed || isCameraSignal(s) || isPico(s) || s.channels[0]?.id==='emg-rms') && s.channels[0] && ['HR', 'EDA', 'TEMP', 'EMG'].includes(s.type))
    .map(s => analyzeRecovery(s, phases, reference, settings)) : [],
  [signals, phases, reference, settings])
  const ratingSignal = signals.find(s => !s.isProcessed && s.type === 'subjective-stress')
  const ratings = useMemo(() => reference && ratingSignal
    ? ratingRecovery(ratingSignal, phases, reference) : [], [reference, ratingSignal, phases])
  const profile = profiles.find(p => p.signal.id === signalId) ?? profiles[0]
  const notice = !cyclesFor(phases).pairs.length ? 'No complete, unambiguous stress and recovery pairs with matching cycle numbers.'
    : !reference ? 'Add a completed resting or working baseline to compare recovery.'
    : !profile ? 'No eligible heart rate, skin conductance, muscle activity or temperature signal available.' : ''
  if (notice) return <p className="my-8 rounded-panel border border-border p-5">{notice} Phase summaries remain in Overview.</p>

  const { base, band, signal, cycles, excluded } = profile
  const unit = signal.channels[0].unit
  return (
    <div className="my-7 space-y-6">
      <header>
        <h2 className="text-xl font-semibold">Recovery analysis</h2>
        <p className="mt-1 text-sm text-slate-600">Compare each recovery interval with its preceding stress phase and a shared baseline.</p>
        {session.notes && <p className="mt-2 text-sm text-slate-600">{session.notes}</p>}
        {excluded > 0 && <p className="mt-2 text-sm text-amber-800">{excluded} unpaired, incomplete or ambiguous phases excluded.</p>}
      </header>
      <section className="space-y-4 rounded-panel border border-border bg-surface p-4">
        <div className="grid gap-3 text-sm font-medium sm:grid-cols-2">
          <label>Signal
            <select className={control} value={signal.id} onChange={e => setSignalId(e.target.value)}>
              {profiles.map(p => <option key={p.signal.id} value={p.signal.id}>{signalLabels[p.signal.type]}</option>)}
            </select>
          </label>
          <label>Reference baseline
            <select className={control} value={reference.id} onChange={e => setBaselineId(e.target.value)}>
              {references.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </label>
        </div>
        <div className="grid grid-cols-2 gap-3 text-sm lg:grid-cols-5">
          {options.map(([key, label, values]) => (
            <label key={key}>{label}
              <select className={control} value={settings[key]} onChange={e => setSettings({ ...settings, [key]: Number(e.target.value) })}>
                {values.map(v => <option key={v}>{v}</option>)}
              </select>
            </label>
          ))}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <span>Exploratory thresholds apply to all signals in this tab.</span>
          <button type="button" className="font-medium text-primary underline" onClick={() => setSettings(defaults)}>Reset thresholds</button>
        </div>
      </section>
      <dl className="grid gap-3 sm:grid-cols-3">
        {[
          ['Baseline mean', fmt(base.mean) + ' ' + unit],
          ['Sample SD', fmt(base.sd) + ' ' + unit],
          ['Return band', band && base.mean !== null ? fmt(base.mean - band) + ' – ' + fmt(base.mean + band) + ' ' + unit : 'Unavailable'],
        ].map(([name, value]) => <div key={name} className="rounded-panel border border-border p-4">
          <dt className="text-sm text-slate-600">{name}</dt>
          <dd className="mt-1 text-lg font-semibold tabular-nums">{value}</dd>
        </div>)}
      </dl>
      <p className="text-sm text-slate-600">
        Baseline coverage {coverage(base)} · {base.n} usable samples · {base.bad} flagged · {base.unknown} without quality ratings.
        {!base.usable || !band ? ' A usable baseline with positive variability is required for return timing.' : ''}
      </p>
      <div className="grid gap-3 sm:grid-cols-2" aria-live="polite">
        {cycles.map(c => <article key={c.cycle} className="rounded-panel border border-border p-4">
          <h3 className="text-sm font-medium">{c.stressName} → {c.recoveryName}</h3>
          <p className="mt-2 text-lg font-semibold">
            {c.returnSec === 0 ? 'In band from the first window' : c.status}
            {c.returnSec !== null && c.returnSec > 0 && ' · ' + fmt(c.returnSec, 1) + ' s'}
          </p>
          {c.endInBand !== null && (
            <p className="mt-1 text-sm">
              Final {settings.tailSec} s mean {c.endInBand ? 'inside' : 'outside'} the band
              {c.next ? ' before ' + c.next : ''}.
            </p>
          )}
          <p className="mt-2 text-sm text-slate-600">
            Stress coverage {coverage(c.task)} · Recovery coverage {coverage(c.rest)} · {c.task.bad + c.rest.bad} flagged · {c.task.unknown + c.rest.unknown} unrated
          </p>
          {!c.referencePrecedes && <p>Reference ends after stress onset. Choose an earlier baseline.</p>}
        </article>)}
      </div>
      <RecoveryPlot profile={profile} />
      <section className="space-y-3">
        <h3 className="font-semibold">Cycle measurements</h3>
        <p className="text-sm text-slate-600">Open a measure for its definition. A dash means unavailable. Differences use unrounded values. Percentage differences are in percentage points (pp).</p>
        <MetricTable profile={profile} />
      </section>
      <Comparison profiles={profiles} ratings={ratings} />
      <details className="rounded-panel border border-border p-4 text-sm leading-6">
        <summary className="cursor-pointer font-semibold">Methods, interpretation and sources</summary>
        <div className="mt-3 space-y-3">
          <p>Each phase includes its start and excludes its end. Means and sample SD use finite first-channel samples excluding missing, questionable and unreliable values. Unrated samples are retained. Coverage compares usable count with duration × sampling rate. Descriptive values may remain visible with partial data.</p>
          <p>The band is the baseline mean ± the selected multiple of sample SD. A measurable response requires the stress mean outside that band in either direction. Return time requires consecutive non-overlapping window means within it. Flagged or undercovered windows break the run. A return at zero means the first window qualified. End status compares the final interval mean with the band.</p>
          <p>Recovery not observed means no qualifying run within the available interval. Low coverage, incomplete observation, absent sampling rate or zero baseline variability can prevent classification. A lack of measurable deviation applies only to this rule. Distance reduction uses whole-phase means and cannot establish a sustained return.</p>
          <p>These are adjustable exploratory rules, not validated clinical thresholds. HR and skin conductance reflect different peripheral autonomic processes. Movement, task demands, breathing, sensor contact and ambient temperature can change readings. They cannot establish psychological stress or identify a neural cause. Raw pulse amplitude remains descriptive in Overview. Cycle differences alone do not isolate intervention effects.</p>
          <p>Methodological background: <a className="text-primary underline" href="https://pubmed.ncbi.nlm.nih.gov/10934913/">Christenfeld et al. on cardiovascular recovery</a> and <a className="text-primary underline" href="https://pubmed.ncbi.nlm.nih.gov/22680988/">Boucsein et al. on electrodermal measurement</a>. The specific window and threshold choices are BaseLine defaults.</p>
        </div>
      </details>
    </div>
  )
}
