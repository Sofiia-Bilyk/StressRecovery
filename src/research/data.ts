import Papa from 'papaparse'
import { signalLabels } from '../config/signalLabels.ts'
import type { Study, SignalType } from '../types/study'
import type { Signal } from '../types/signal'
import type { Session, PhaseType, ExperimentalPhase } from '../types/session'

export type Bundle = { study: Study; sessions: Session[]; signals: Signal[] }
export const types = Object.keys(signalLabels) as SignalType[]
export const units: Record<SignalType, string> = {
  HR: 'bpm',
  EDA: 'µS',
  TEMP: '°C',
  BVP: 'a.u.',
  ACC: 'g',
  IBI: 'ms',
  RESP: 'breaths/min',
  EEG: 'µV',
  EMG: 'µV',
  fNIRS: 'µM',
  accuracy: '%',
  'reaction-time': 'ms',
  'subjective-stress': '0–10',
}
export const phaseTypes: PhaseType[] = [
  'resting-baseline',
  'working-baseline',
  'stress',
  'recovery',
  'washout',
  'questionnaire',
  'calibration',
  'other',
]
export type Column = { name: string; type: SignalType | ''; unit: string }
export type FileMap = {
  filename: string
  rows: string[][]
  columns: Column[]
  time: number
  seconds: boolean
  hz: number
  offset: number
  hasStartTime: boolean
}
export function parseTable(filename: string, csv: string): FileMap {
  const result = Papa.parse<string[]>(csv.replace(/^\uFEFF/, '').trimEnd(), {
    delimiter: /[;,\t]/.test(csv.split(/\r?\n/)[0]) ? '' : ',',
    delimitersToGuess: [',', ';', '\t'],
    skipEmptyLines: false,
  })
  const rows = result.data
  if (result.errors.length || rows.length < 2)
    throw Error(filename + ' needs a header and valid delimited records.')
  const first = rows.shift()!.map((x) => x.trim())
  const name = filename.replace(/\.csv$/i, '').toUpperCase()
  const hasStartTime =
    ['HR', 'EDA', 'BVP', 'TEMP', 'ACC'].includes(name) &&
    Number(first[0]) > 1e8 &&
    Number(rows[0][0]) > 0
  const hz = hasStartTime ? Number(rows.shift()![0]) : 0
  const header = hasStartTime ? (name === 'ACC' ? ['ACC X', 'ACC Y', 'ACC Z'] : [name]) : first
  if (
    !header.every(Boolean) ||
    new Set(header).size !== header.length ||
    !rows.length ||
    rows.some((r) => r.length !== header.length)
  )
    throw Error(filename + ' needs unique column names and equal row widths.')
  const columns = header.map((label) => {
    const type = types.find((t) => t.toUpperCase() === (hasStartTime ? name : label.toUpperCase()))
    return {
      name: label,
      type: type ?? ('' as const),
      unit: type ? (hasStartTime && type === 'ACC' ? '1/64 g' : units[type]) : '',
    }
  })
  const time = header.findIndex((h) => /^(time(stamp)?|elapsed)([ _]?(ms|s))?$/i.test(h))
  return {
    filename,
    rows,
    columns,
    hz,
    time,
    hasStartTime,
    seconds: /[ _]s$/i.test(header[time]),
    offset: hasStartTime ? Number(first[0]) * 1000 : 0,
  }
}
const numeric = (x: string) => {
  if (!/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(x.trim()) || !Number.isFinite(Number(x)))
    throw Error('Invalid number “' + x.slice(0, 35) + '”.')
  return Number(x)
}
export function assemble(
  files: FileMap[],
  name: string,
  code: string,
  label: string,
  phases: ExperimentalPhase[],
  existing?: Study,
): Bundle {
  if (!name.trim() || !code.trim() || !files.length)
    throw Error('Provide a study name, participant code and files.')
  const now = new Date().toISOString(),
    id = () => crypto.randomUUID()
  const study: Study = existing
    ? structuredClone(existing)
    : {
        name: name.trim(),
        description: 'Imported recordings',
        id: id(),
        source: 'imported',
        status: 'active',
        createdAt: now,
        updatedAt: now,
        conditions: [],
        participants: [],
      }
  let person = study.participants.find((p) => p.code === code.trim())
  if (!person) {
    person = { id: id(), code: code.trim(), createdAt: now }
    study.participants.push(person)
  }
  const origin = Math.min(...files.filter((f) => f.hasStartTime).map((f) => f.offset))
  const session: Session = {
    id: id(),
    studyId: study.id,
    participantId: person.id,
    notes: label.trim(),
    status: 'completed',
    isDemo: false,
    startedAt: Number.isFinite(origin) ? new Date(origin).toISOString() : null,
    durationMs: null,
    events: [],
    phases,
  }
  const signals: Signal[] = []
  let duration = 0
  for (const f of files) {
    if (!Number.isFinite(f.hz) || f.hz < 0 || f.hz > 100000 || (f.time < 0 && !f.hz))
      throw Error('Choose a timestamp or positive sample rate for ' + f.filename)
    const offset = f.offset - (f.hasStartTime ? origin : 0)
    let last = -1
    const times = f.rows.map((r, i) => {
      const t =
        offset + (f.time < 0 ? (1000 * i) / f.hz : numeric(r[f.time]) * (f.seconds ? 1000 : 1))
      if (!Number.isFinite(t) || t < 0 || t <= last || t > 604800000)
        throw Error(
          f.filename + ' row ' + (i + 2) + ' needs increasing elapsed time within 7 days.',
        )
      last = t
      return t
    })
    const inferred = times.length > 1 ? (1000 * (times.length - 1)) / (last - times[0]) : 0
    const regular =
      inferred &&
      times.every(
        (t, i) =>
          !i || Math.abs(t - times[i - 1] - 1000 / inferred) < Math.max(0.01, 50 / inferred),
      )
    if (f.time >= 0 && f.hz && inferred && Math.abs(f.hz - inferred) > 0.05 * f.hz)
      throw Error('Rate conflicts with timestamps. Set Hz to 0 for automatic detection.')
    const rate = f.hz || (regular ? inferred : null)
    if (rate && (rate < 1 / 86400 || rate > 100000))
      throw Error('Check sample rate and timestamp units in ' + f.filename)
    duration = Math.max(duration, last + (rate ? 1000 / rate : 1))
    const before = signals.length
    f.columns.forEach((c, i) => {
      if (i === f.time || !c.type) return
      if (!c.unit.trim()) throw Error('Specify units for ' + c.name)
      const values = f.rows.map((r, j) => {
        if (/^(|na|n\/a|nan|null)$/i.test(r[i].trim())) return null
        try {
          return numeric(r[i])
        } catch {
          throw Error(f.filename + ' · ' + c.name + ' · invalid value at data row ' + (j + 1))
        }
      })
      if (values.every((x) => x === null)) throw Error(c.name + ' has no usable measurements.')
      signals.push({
        id: id(),
        sessionId: session.id,
        type: c.type,
        method: 'unknown',
        deviceName: f.filename,
        samplingRateHz: rate,
        timestampsMs: times,
        isProcessed: false,
        channels: [{ id: id(), name: c.name, unit: c.unit.trim(), values }],
      })
    })
    if (before === signals.length) throw Error('Map at least one measurement in ' + f.filename)
  }
  let end = 0
  for (const p of phases) {
    if (
      !p.name.trim() ||
      !Number.isFinite(p.startTimeMs) ||
      p.startTimeMs < end ||
      !p.endTimeMs ||
      p.endTimeMs <= p.startTimeMs ||
      p.endTimeMs > duration + 0.001
    )
      throw Error(
        'Check phase names and times. Phases must be ordered, non-overlapping and within ' +
          (duration / 1000).toFixed(3) +
          ' s.',
      )
    if (
      ['stress', 'recovery'].includes(p.type) &&
      (!Number.isInteger(p.cycle) || Number(p.cycle) < 1)
    )
      throw Error('Stress and recovery phases need positive cycle numbers.')
    end = p.endTimeMs
  }
  session.durationMs = duration
  return { study, sessions: [session], signals }
}
export function csv(rows: unknown[][]) {
  return Papa.unparse(
    rows.map((row) =>
      row.map((v) => (typeof v === 'string' && /^[\s]*[=+@-]|^[\t\r]/.test(v) ? "'" + v : v)),
    ),
  )
}
export function download(file: string, body: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(
    new Blob([body], {
      type: file.endsWith('json') ? 'application/json' : 'text/csv;charset=utf-8',
    }),
  )
  a.download = file
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 2000)
}
