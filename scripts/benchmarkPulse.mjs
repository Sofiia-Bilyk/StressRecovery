// Realistic synthetic benchmark for the camera pulse estimators.
// Face: per-tile RGB with a weak PPG (about 0.25% peak-to-peak in green), sensor
// noise sized to real patch areas, exposure and white-balance drift, head motion
// with shading and specular highlights. Fingertip: torch-lit lens regions with a
// PPG, pressure drift, auto-exposure, low frame rates and sampling noise.
// Scores coverage and error against the known rate. Synthetic only: it ranks
// engine changes but cannot establish real-world accuracy.
import {pathToFileURL} from 'node:url'
import {rolling, RateTracker} from '../src/webcam/v2/engine/rolling.ts'
import {defaults} from '../src/webcam/v2/engine/signal.ts'
import {FingertipPulse} from '../src/phone/fingertip.ts'

function rng(seed) {
  return () => {
    seed = (seed + 0x6D2B79F5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
const gauss = r => Math.sqrt(-2 * Math.log(r() + 1e-12)) * Math.cos(2 * Math.PI * r())

// Smooth band-limited random process (sum of random sinusoids).
function wander(r, amp, lo, hi, n = 6) {
  const parts = Array.from({length: n}, () => ({f: lo + r() * (hi - lo), p: r() * 6.283, a: amp * (0.5 + r()) / Math.sqrt(n)}))
  return t => parts.reduce((s, q) => s + q.a * Math.sin(6.283 * q.f * t + q.p), 0)
}

// PPG beat shape: systolic peak and dicrotic wave. Phase in cycles.
const ppg = ph => {
  const x = ph - Math.floor(ph)
  return Math.exp(-((x - 0.18) ** 2) / 0.006) + 0.35 * Math.exp(-((x - 0.5) ** 2) / 0.012) - 0.25
}

export const faceScenarios = {
  still: {noise: 1, motion: 0, exposure: 0, ramp: false},
  dim: {noise: 2.6, motion: 0, exposure: 0, ramp: false, dc: 0.55},
  talking: {noise: 1, motion: 1, exposure: 0, ramp: false},
  autoExposure: {noise: 1, motion: 0, exposure: 1, ramp: false},
  hrChange: {noise: 1, motion: 0, exposure: 0, ramp: true},
  realistic: {noise: 1.5, motion: 0.6, exposure: 0.6, ramp: true},
  // No pulse at all: any reported rate is a false reading.
  noPulse: {noise: 1.5, motion: 0.8, exposure: 0.8, ramp: false, amp: 0},
}

function heartRate(r, ramp) {
  const base = 62 + r() * 24
  const drift = wander(r, 2.5, 0.005, 0.03)
  return t => {
    let hr = base + drift(t) + 2.5 * Math.sin(6.283 * 0.25 * t) // respiratory sinus arrhythmia
    if (ramp) hr += 24 * Math.min(1, Math.max(0, (t - 30) / 12)) - 24 * Math.min(1, Math.max(0, (t - 62) / 15))
    return hr
  }
}

export function simulateFace(name, seed, seconds = 90) {
  const s = faceScenarios[name], r = rng(seed)
  const hrAt = heartRate(r, s.ramp)
  const dc = s.dc ?? 1
  const skin = [[158, 112, 92], [150, 104, 86], [152, 106, 88]].map(c => c.map(v => v * dc * (0.9 + 0.2 * r())))
  const pixels = [250, 150, 150] // per tile, after masking
  const pbv = [0.33, 0.77, 0.53] // relative pulsatile strength per channel
  const strength = Array.from({length: 3}, (_, roi) => Array.from({length: 6}, () => (roi === 0 ? 1.15 : 0.9) * (0.5 + r())))
  const amp = (s.amp ?? 0.002) * (0.75 + 0.5 * r()) // about 0.25% peak-to-peak in green
  const light = wander(r, 0.006, 0.01, 0.08)
  const wb = [0, 1, 2].map(() => wander(r, 0.004 * s.exposure, 0.02, 0.1))
  const steps = []
  if (s.exposure) for (let t = 8 + r() * 10; t < seconds; t += 10 + r() * 15) steps.push({t, size: (r() - 0.5) * 0.08 * s.exposure})
  const headX = wander(r, 0.012 * s.motion, 0.2, 2.2, 8), headY = wander(r, 0.009 * s.motion, 0.2, 2.6, 8)
  const shade = Array.from({length: 3}, () => Array.from({length: 6}, () => (r() - 0.5) * 1.6))
  const frames = []
  let phase = 0, t = 0, last = 0
  while (t < seconds) {
    t += 1 / 30 + (r() - 0.5) * 0.004
    if (r() < 0.004) continue // dropped frame
    phase += hrAt(t) / 60 * (t - last)
    last = t
    const pulse = ppg(phase) * (1 + 0.15 * Math.sin(6.283 * 0.25 * t))
    let exposure = 1 + light(t)
    for (const st of steps) if (t > st.t) exposure *= 1 + st.size * (1 - Math.exp(-(t - st.t) / 0.4))
    const x = 0.5 + headX(t), y = 0.52 + headY(t)
    const vx = (headX(t + 0.03) - headX(t)) / 0.03, vy = (headY(t + 0.03) - headY(t)) / 0.03
    const speed = Math.hypot(vx, vy) + Math.abs(gauss(r)) * 0.02
    const tiles = [0, 1, 2].map(roi => Array.from({length: 6}, (_, k) => {
      const shading = 1 + shade[roi][k] * (headX(t) + 0.6 * headY(t)) * 2
      const specular = s.motion ? 0.004 * Math.max(0, shade[roi][k]) * Math.abs(vx) * 10 : 0
      const sigma = 1.6 * s.noise / Math.sqrt(pixels[roi] / 4)
      return skin[roi].map((v, c) => {
        const ppgPart = 1 + amp * pbv[c] / 0.77 * strength[roi][k] * pulse
        const value = v * exposure * (1 + wb[c](t)) * shading * ppgPart + specular * 255 + sigma * gauss(r)
        return Math.min(255, Math.max(0, value))
      })
    }))
    const z = tiles.map(row => [0, 1, 2].map(c => row.reduce((a, p) => a + p[c], 0) / 6))
    const lum = z.reduce((a, p) => a + 0.299 * p[0] + 0.587 * p[1] + 0.114 * p[2], 0) / 3
    frames.push({t, z, tiles, x, y, scale: 0.32, light: lum, background: 120 * exposure, motion: speed, reason: ''})
  }
  return {frames, hrAt}
}

// Mean instantaneous HR over [a, b].
export function truth(hrAt, a, b) {
  let s = 0, n = 0
  for (let t = a; t <= b; t += 0.05) { s += hrAt(t); n++ }
  return s / n
}

function score(rows, nullScenario = false) {
  const out = rows.filter(r => r.t >= 15)
  if (nullScenario) {
    const falseRate = out.filter(r => r.hr != null).length / out.length
    return {coverage: falseRate, mae: NaN, within5: 0, gross: falseRate}
  }
  const got = out.filter(r => r.hr != null)
  const err = got.map(r => Math.abs(r.hr - r.truth))
  return {
    coverage: got.length / out.length,
    mae: err.length ? err.reduce((a, b) => a + b, 0) / err.length : NaN,
    within5: out.filter(r => r.hr != null && Math.abs(r.hr - r.truth) <= 5).length / out.length,
    gross: err.filter(e => e > 10).length / Math.max(1, err.length),
  }
}

export const defaultFace = {
  init: () => ({tracker: new RateTracker()}),
  step: (frames, st) => rolling(frames, {...defaults, correction: true}, st.tracker).raw,
}

export function runFace(name, seed, estimate = defaultFace) {
  const {frames, hrAt} = simulateFace(name, seed)
  const rows = [], buffer = []
  const state = estimate.init?.() ?? {}
  let next = 1
  for (const f of frames) {
    buffer.push(f)
    while (f.t - buffer[0].t > 30) buffer.shift()
    if (f.t >= next) {
      next = Math.floor(f.t) + 1
      rows.push({t: f.t, hr: estimate.step(buffer, state), truth: truth(hrAt, f.t - 10, f.t)})
    }
  }
  return score(rows, faceScenarios[name].amp === 0)
}

export const fingerScenarios = ['steady', 'weak', 'strong', 'noisy', 'lowFps', 'pressure', 'autoExposure', 'abrupt', 'hrChange', 'noContact']

// Fingertip under the torch: red near saturation, green carries most AC.
export function simulateFinger(name, seed, seconds = 90) {
  const r = rng(seed)
  const hrAt = heartRate(r, name === 'hrChange')
  const g0 = 70 + r() * 60, red0 = 215 + r() * 30
  const ac = (name === 'weak' ? 0.012 : name === 'strong' ? 0.14 : name === 'noContact' ? 0 : 0.04) * (0.7 + 0.6 * r())
  const fps = name === 'lowFps' ? 15 + r() * 5 : 30
  const noise = name === 'noisy' ? 1.8 : 0.35
  const pressure = wander(r, name === 'pressure' || name === 'noContact' ? 0.08 : 0.02, 0.02, name === 'noContact' ? 2.5 : 0.15)
  const steps = []
  if (name === 'autoExposure') for (let t = 6 + r() * 6; t < seconds; t += 8 + r() * 10) steps.push({t, size: (r() - 0.5) * 0.12, tau: 0.25})
  if (name === 'abrupt') for (let t = 5 + r() * 5; t < seconds; t += 6 + r() * 8) steps.push({t, size: (r() - 0.5) * 0.16, tau: 0.001})
  const frames = []
  let phase = 0, t = 0, last = 0
  while (t < seconds) {
    t += 1 / fps + (r() - 0.5) * 0.006
    if (r() < 0.005) continue
    phase += hrAt(t) / 60 * (t - last)
    last = t
    let gain = 1 + pressure(t)
    for (const st of steps) if (t > st.t) gain *= 1 + st.size * (1 - Math.exp(-(t - st.t) / st.tau))
    const pulse = ppg(phase)
    const regions = [0, 1, 2, 3].map(k => {
      const w = 0.85 + 0.1 * k
      return [red0 * gain * (1 - 0.3 * ac * pulse * w), g0 * gain * w * (1 - ac * pulse), 18 * gain * (1 - 0.6 * ac * pulse)]
        .map(v => Math.min(255, Math.max(0, v + noise * gauss(r))))
    })
    frames.push({t, regions})
  }
  return {frames, hrAt}
}

export function runFinger(name, seed, make = () => new FingertipPulse()) {
  const {frames, hrAt} = simulateFinger(name, seed)
  const engine = make(), rows = []
  for (const f of frames) {
    const o = engine.read(f.t, f.regions)
    if (o) rows.push({t: f.t, hr: o.hr, truth: truth(hrAt, f.t - 10, f.t)})
  }
  return score(rows, name === 'noContact')
}

function summarize(label, results, nullScenario) {
  const avg = k => results.reduce((a, r) => a + (Number.isFinite(r[k]) ? r[k] : 0), 0) / results.length
  const pct = v => (100 * v).toFixed(0).padStart(4) + '%'
  if (nullScenario) return console.log(label.padEnd(22), 'false readings', pct(avg('coverage')), '(lower is better)')
  console.log(label.padEnd(22), 'coverage', pct(avg('coverage')), ' within5', pct(avg('within5')),
    ' MAE', avg('mae').toFixed(1).padStart(5), ' gross>10', pct(avg('gross')))
}

export function benchmark({face = defaultFace, finger, only} = {}, seeds = [1, 2, 3, 4]) {
  if (only !== 'finger') for (const [name, s] of Object.entries(faceScenarios))
    summarize('face ' + name, seeds.map(seed => runFace(name, seed, face)), s.amp === 0)
  if (only !== 'face') for (const name of fingerScenarios)
    summarize('finger ' + name, seeds.map(seed => runFinger(name, seed, finger)), name === 'noContact')
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) benchmark({only: process.argv[2]})
