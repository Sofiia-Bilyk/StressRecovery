import jStat from 'jstat'
import type { Signal } from '../types/signal'

export function mean(a: number[]) {
  return a.reduce((x, y) => x + y, 0) / a.length
}
export function describe(a: number[]) {
  const v = a.toSorted((x, y) => x - y),
    n = v.length
  const m = mean(v)
  const sd = n > 1 ? Math.sqrt(v.reduce((s, x) => s + (x - m) ** 2, 0) / (n - 1)) : null
  const median = n ? (v[Math.floor(n / 2)] + v[Math.floor((n - 1) / 2)]) / 2 : null
  return { n, mean: n ? m : null, median, sd, min: v[0] ?? null, max: v.at(-1) ?? null }
}
export const fmt = (n: number | null | undefined) =>
  n == null || !Number.isFinite(n) ? '—' : String(+n.toFixed(4))
export function paired(pairs: [number, number][]) {
  const n = pairs.length,
    x = pairs.map((p) => p[0]),
    y = pairs.map((p) => p[1])
  const d = pairs.map(([a, b]) => b - a)
  const a = describe(x),
    b = describe(y),
    delta = describe(d)
  const r =
    a.sd && b.sd
      ? pairs.reduce((s, [u, v]) => s + (u - a.mean!) * (v - b.mean!), 0) / ((n - 1) * a.sd * b.sd)
      : null
  if (!delta.sd || delta.mean === null) return { a, b, delta, r, test: null }
  const se = delta.sd / Math.sqrt(n),
    t = delta.mean / se
  const radius = jStat.studentt.inv(0.975, n - 1) * se
  const dev = d.map((v) => Math.abs(v - delta.median!)),
    mad = describe(dev).median!
  const flags = dev.filter((v) => v > 4.45 * mad).length
  return {
    a,
    b,
    delta,
    r,
    test: {
      t,
      df: n - 1,
      p: 2 * jStat.studentt.cdf(-Math.abs(t), n - 1),
      low: delta.mean - radius,
      high: delta.mean + radius,
      dz: delta.mean / delta.sd,
      flags,
    },
  }
}

export function repeated(rows: number[][]) {
  const n = rows.length,
    k = rows[0]?.length
  if (n < 2 || k < 3 || rows.some((r) => r.length !== k)) return null
  const centers = rows.map(mean),
    m = mean(centers)
  const cols = rows[0].map((_, i) => mean(rows.map((r) => r[i])))
  const ss = n * cols.reduce((s, c) => s + (c - m) ** 2, 0)
  const residual = rows.reduce(
    (sum, row, i) => sum + row.reduce((s, v, j) => s + (v - centers[i] - cols[j] + m) ** 2, 0),
    0,
  )
  if (residual < 1e-12) return null
  const f = (ss * (n - 1)) / residual
  return {
    n,
    f,
    df1: k - 1,
    df2: (k - 1) * (n - 1),
    p: 1 - jStat.centralF.cdf(f, k - 1, (k - 1) * (n - 1)),
    partialEta2: ss / (ss + residual),
  }
}

export function processSignal(
  s: Signal,
  channel: number,
  start: number,
  end: number,
  width: number,
  limit: number,
) {
  const c = s.channels[channel],
    t: number[] = [],
    raw: (number | null)[] = [],
    values: (number | null)[] = []
  let sum = 0,
    from = 0,
    artifacts = 0
  for (let i = 0; i < s.timestampsMs.length; i++) {
    const time = s.timestampsMs[i]
    if (time < start || time >= end) continue
    t.push(time)
    const v = c.values[i],
      q = c.quality?.[i]
    const bad =
      q === 'missing' ||
      q === 'unreliable' ||
      q === 'questionable' ||
      (limit > 0 && v !== null && Math.abs(v) > limit)
    if (bad && v !== null) artifacts++
    raw.push(v)
    if (v === null || bad) {
      values.push(null)
      sum = 0
      from = t.length
      continue
    }
    if (s.samplingRateHz && i && time - s.timestampsMs[i - 1] > 1500 / s.samplingRateHz) {
      sum = 0
      from = t.length - 1
    }
    sum += v
    while (t.length - from > width) sum -= raw[from++]!
    values.push(sum / (t.length - from))
  }
  const make = (data: (number | null)[], suffix: string): Signal => ({
    ...s,
    timestampsMs: t,
    channels: [{ ...c, values: data, quality: undefined, name: c.name + ' · ' + suffix }],
    deviceName: c.name + ' · ' + suffix,
  })
  return {
    raw: make(raw, 'Original'),
    filtered: make(values, 'Filtered'),
    artifacts,
    stats: describe(values.filter((v) => v !== null)),
  }
}
