import type { Signal } from '../types/signal'
import type { ExperimentalPhase } from '../types/session'
import { calculateRecoveryChange } from './calculateRecoveryChange.ts'
import { calculateRecoveryDistance } from './calculateRecoveryDistance.ts'
import { pairRecoveryPhases } from './pairRecoveryPhases.ts'

export const defaults = { windowSec: 5, holdSec: 30, bandSD: 1, coverage: 80, tailSec: 30 }
export type Settings = typeof defaults

export function completed(p: ExperimentalPhase) {
  return p.endTimeMs !== null && Number.isFinite(p.startTimeMs) &&
    Number.isFinite(p.endTimeMs) && p.endTimeMs > p.startTimeMs
}

export function cyclesFor(phases: ExperimentalPhase[]) {
  const tasks = phases.filter(p => p.type === 'stress' || p.type === 'recovery')
  const pairs = pairRecoveryPhases(tasks.filter(completed)).filter(pair =>
    Number.isFinite(pair.cycle) &&
    tasks.filter(p => p.cycle === pair.cycle).length === 2 &&
    !tasks.some(p => p.cycle !== pair.cycle &&
      p.startTimeMs < pair.recovery.endTimeMs! &&
      (p.endTimeMs ?? Infinity) > pair.stress.startTimeMs)
  )
  return { pairs, excluded: tasks.length - pairs.length * 2 }
}

export function distanceReduction(base: number, stress: number, recovery: number) {
  const initial = calculateRecoveryDistance(base, stress)
  const final = calculateRecoveryDistance(base, recovery)
  return !initial || final === null ? null : 100 * (1 - final / initial)
}

type Interval = Pick<ExperimentalPhase, 'startTimeMs' | 'endTimeMs'>

function summarize(signal: Signal, phase: Interval, settings: Settings) {
  const { startTimeMs: start, endTimeMs: end } = phase
  const duration = ((end ?? start) - start) / 1000
  const channel = signal.channels[0]
  const hz = signal.samplingRateHz
  const regular = hz !== null && hz > 0 && Number.isFinite(hz)
  const width = settings.windowSec
  const bins = Array.from({ length: Math.ceil(duration / width) }, (_, i) => ({
    time: i * width, span: Math.min(width, duration - i * width), sum: 0, n: 0, bad: 0,
  }))
  let n = 0, mean = 0, m2 = 0, bad = 0, unknown = 0
  for (let i = 0; i < signal.timestampsMs.length; i++) {
    const t = (signal.timestampsMs[i] - start) / 1000
    if (t < 0 || t >= duration) continue
    const bin = bins[Math.floor(t / width)]
    const value = channel?.values[i]
    const quality = channel?.quality?.[i]
    if (quality === 'unreliable' || quality === 'questionable') {
      bad++
      bin.bad++
      continue
    }
    if (value == null || !Number.isFinite(value) || quality === 'missing') continue
    if (!quality || quality === 'unknown') unknown++
    bin.sum += value
    bin.n++
    n++
    const delta = value - mean
    mean += delta / n
    m2 += delta * (value - mean)
  }
  const ratio = settings.coverage / 100
  const expected = regular ? duration * hz : null
  const coverage = expected ? Math.min(n / expected, 1) : null
  const windows = bins.map(({ time, span, n, sum, bad }) => ({
    time, span,
    value: regular && n && !bad && n >= ratio * hz * span ? sum / n : null,
  }))
  return {
    duration, coverage, n, bad, unknown, windows,
    mean: n ? mean : null,
    sd: n > 1 ? Math.sqrt(m2 / (n - 1)) : null,
    usable: coverage !== null && coverage >= ratio && n > 0,
    unreliable: bad > 0 && (coverage === null || coverage < ratio),
  }
}

type Window = ReturnType<typeof summarize>['windows'][number]

function slope(points: Window[]) {
  let x = 0, y = 0, xx = 0, xy = 0, n = 0
  for (const { time, span, value } of points) {
    if (value === null) continue
    const t = (time + span / 2) / 60
    n++
    x += t
    y += value
    xx += t * t
    xy += t * value
  }
  return n < 2 ? null : (n * xy - x * y) / (n * xx - x * x)
}

export function analyzeRecovery(
  signal: Signal,
  phases: ExperimentalPhase[],
  reference: ExperimentalPhase,
  settings = defaults
) {
  const base = summarize(signal, reference, settings)
  const band = base.sd === null ? null : base.sd * settings.bandSD
  const { pairs, excluded } = cyclesFor(phases)
  const cycles = pairs.map(({ cycle, stress, recovery }) => {
    const task = summarize(signal, stress, settings)
    const rest = summarize(signal, recovery, settings)
    const tail = summarize(signal, {
      startTimeMs: Math.max(recovery.startTimeMs, recovery.endTimeMs! - settings.tailSec * 1000),
      endTimeMs: recovery.endTimeMs,
    }, settings)
    const b = base.mean
    const eligible = reference.endTimeMs! <= stress.startTimeMs && base.usable &&
      task.usable && rest.usable && band !== null && band > 0
    const stressMean = task.mean
    const recoveryMean = rest.mean
    const change = calculateRecoveryChange(stressMean, recoveryMean)
    const ready = eligible && b !== null && stressMean !== null && recoveryMean !== null
    const response = ready && Math.abs(stressMean - b) > band
    const peak = task.windows.reduce<Window | null>((best, point) => {
      if (b === null || point.value === null || point.span < settings.windowSec) return best
      return !best || Math.abs(point.value - b) > Math.abs(best.value! - b) ? point : best
    }, null)
    let run = 0, returnSec: number | null = null
    for (const { time, span, value } of rest.windows) {
      if (!response || value === null || Math.abs(value - b) > band) {
        run = 0
        continue
      }
      run += span
      if (run >= settings.holdSec) {
        returnSec = time + span - run
        break
      }
    }
    const complete = rest.windows.every(p => p.value !== null)
    const halfway = response && complete && b!==null && stressMean!==null
      ? rest.windows.find(p=>Math.abs(p.value!-b)<=Math.abs(stressMean-b)/2)?.time ?? null : null
    const status = [base, task, rest].some(p => p.unreliable) ? 'Unreliable signal'
      : !ready || rest.duration < settings.holdSec ? 'Insufficient data'
      : !response ? 'No measurable stress response'
      : returnSec !== null ? 'Recovery observed'
      : !complete ? (rest.bad ? 'Unreliable signal' : 'Insufficient data')
      : 'Recovery not observed'
    const next = phases.filter(p => p.type === 'stress' && p.startTimeMs >= recovery.endTimeMs!)
      .sort((a, b) => a.startTimeMs - b.startTimeMs)[0]
    const residual = tail.usable && b !== null && tail.mean !== null && tail.duration >= settings.tailSec
      ? tail.mean - b : null
    const endInBand = ready && residual !== null ? Math.abs(residual) <= band : null
    return {
      cycle, task, rest, status, returnSec, halfway, next: next?.name,
      referencePrecedes: reference.endTimeMs! <= stress.startTimeMs,
      stressName: stress.name, recoveryName: recovery.name,
      change, peak: peak?.value ?? null, peakSec: peak?.time ?? null,
      reactivity: task.mean !== null && b !== null ? task.mean - b : null,
      distance: calculateRecoveryDistance(b, rest.mean),
      recoveryPercent: response ? distanceReduction(b, stressMean, recoveryMean) : null,
      residual, endInBand,
      slope: rest.usable ? slope(rest.windows) : null,
      area: complete && base.usable && b !== null
        ? rest.windows.reduce((sum, p) => sum + Math.abs(p.value! - b) * p.span / 60, 0)
        : null,
    }
  })
  return { signal, base, band, cycles, excluded }
}

export type Profile = ReturnType<typeof analyzeRecovery>

export function ratingRecovery(signal: Signal, phases: ExperimentalPhase[], reference: ExperimentalPhase) {
  const mean = (phase: ExperimentalPhase) => {
    const channel = signal.channels[0]
    const adjacent=phases[phases.indexOf(phase)+1]
    const rating=signal.method==='self-report' && adjacent?.type==='questionnaire' ? adjacent : null
    const values = signal.timestampsMs.flatMap((time, i) => {
      const quality = channel?.quality?.[i]
      const value = channel?.values[i]
      const matches=rating
        ? time>rating.startTimeMs && time<=rating.endTimeMs!
        : time >= phase.startTimeMs && time < phase.endTimeMs!
      return matches &&
        value != null && Number.isFinite(value) &&
        (!quality || quality === 'good' || quality === 'unknown') ? [value] : []
    })
    return values.length ? values.reduce((sum, v) => sum + v, 0) / values.length : null
  }
  const b = mean(reference)
  return cyclesFor(phases).pairs.map(({ stress, recovery, cycle }) => {
    const s = mean(stress), r = mean(recovery)
    return { cycle, percent: b === null || s === null || r === null || reference.endTimeMs! > stress.startTimeMs
      ? null : distanceReduction(b, s, r) }
  })
}
