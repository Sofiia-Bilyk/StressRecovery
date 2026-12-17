import type { Signal } from '../types/signal'

// Explore continuous 60 s blocks only. Reject ambiguous peak timing and weak modulation.
export function explorePulse(wave: Signal) {
  const ch = wave.channels[0]
  let times: number[] = [],
    values: number[] = []
  const rows: { start: number; beats: number; rmssd: number; resp: number | null }[] = []
  wave.timestampsMs.forEach((time, i) => {
    const v = ch.values[i]
    if (v === null || ch.quality?.[i] !== 'good' || time - (times.at(-1) ?? time) > 80) {
      times = []
      values = []
      return
    }
    times.push(time)
    values.push(v)
    if (time - times[0] < 60000) return
    if (times.length >= 1500) {
      const result = block(times, values)
      if (result) rows.push(result)
    }
    times = []
    values = []
  })
  return rows
}
const avg = (a: number[]) => a.reduce((s, x) => s + x, 0) / a.length
function block(t: number[], v: number[]) {
  const offset = avg(v)
  const rms = Math.sqrt(avg(v.map((x) => (x - offset) ** 2)))
  const peaks: number[] = []
  for (let i = 1; i < v.length - 1; i++) {
    if (v[i] < offset + 0.5 * rms || v[i] <= v[i - 1] || v[i] < v[i + 1]) continue
    const last = peaks.at(-1)
    if (last !== undefined && t[i] - t[last] < 320) {
      if (v[i] > v[last]) peaks[peaks.length - 1] = i
    } else peaks.push(i)
  }
  if (peaks.length < 42 || peaks.length > 170 || t[peaks.at(-1)!] - t[peaks[0]] < 56500) return
  const intervals = peaks.slice(1).map((p, i) => t[p] - t[peaks[i]])
  const mean = avg(intervals)
  if (intervals.some((dt) => Math.abs(dt - mean) > 0.25 * mean)) return
  const rmssd = Math.sqrt(avg(intervals.slice(1).map((x, i) => (x - intervals[i]) ** 2)))
  const amp = peaks.map((p) => v[p] - offset)
  const center = avg(amp)
  const power: number[] = []
  for (let rate = 4; rate <= Math.min(30, Math.floor(peaks.length * 0.45)); rate++) {
    let x = 0,
      y = 0
    peaks.forEach((p, i) => {
      const a = ((t[p] - t[0]) * rate * Math.PI) / 30000
      x += Math.sin(a) * (amp[i] - center)
      y += Math.cos(a) * (amp[i] - center)
    })
    power.push(x * x + y * y)
  }
  const max = Math.max(...power)
  const strong =
    Math.sqrt(avg(amp.map((a) => (a - center) ** 2))) > 0.05 * rms &&
    max > power.reduce((s, p) => s + p, 0) * 0.55
  return { start: t[0], beats: peaks.length, rmssd, resp: strong ? power.indexOf(max) + 4 : null }
}
