import test from 'node:test'
import assert from 'node:assert/strict'
import {
  analyzeRecovery, cyclesFor, distanceReduction, ratingRecovery,
} from '../src/analysis/recoveryProfile.ts'

const phase = (type, start, end) => ({
  name: type, type, startTimeMs: start * 1000, endTimeMs: end * 1000, cycle: 1,
})
const base = phase('working-baseline', 0, 4)
const stress = phase('stress', 4, 8)
const recovery = phase('recovery', 8, 14)
const phases = [base, stress, recovery]
const settings = { holdSec: 3, coverage: 80, windowSec: 1, bandSD: 1, tailSec: 2 }
function signal(rest, task = [13, 16, 15, 12], baseline = [9, 11, 9, 11]) {
  const values = [...baseline, ...task, ...rest]
  return {
    samplingRateHz: 1,
    timestampsMs: values.map((_, i) => i * 1000),
    channels: [{ values }],
  }
}
const analyze = (s, opts = {}) =>
  analyzeRecovery(s, phases, base, { ...settings, ...opts }).cycles[0]

test('Peak, latency, signed response and sustained return use phase-relative times', () => {
  const c = analyze(signal([14, 13, 11, 10, 10, 12]))
  assert.equal(c.peak, 16)
  assert.equal(c.peakSec, 1)
  assert.equal(c.reactivity, 4)
  assert.equal(c.returnSec, 2)
  assert.equal(c.status, 'Recovery observed')
  assert.equal(c.residual, 1)
  assert.equal(c.recoveryPercent, 100 * (1 - Math.abs(c.rest.mean - 10) / 4))
})
test('Finds downward responses and returns beginning at zero', () => {
  const c = analyze(signal([10, 10, 10, 12, 14, 14], [8, 6, 3, 7]))
  assert.equal(c.peak, 3)
  assert.equal(c.returnSec, 0)
  assert.equal(c.endInBand, false)
})
test('Does not turn an unobserved return into the recording duration', () => {
  const c = analyze(signal([15, 14, 13, 12, 11, 10]))
  assert.equal(c.returnSec, null)
  assert.equal(c.status, 'Recovery not observed')
  assert.ok(Math.abs(c.slope + 60) < 1e-10)
  assert.ok(Math.abs(c.area - 0.25) < 1e-10)
})
test('Gaps interrupt the hold and suppress incomplete area', () => {
  const c = analyze(signal([10, 10, null, 10, 10, 14]))
  assert.equal(c.returnSec, null)
  assert.equal(c.area, null)
  assert.equal(c.status, 'Insufficient data')
})
test('Flags distinguish unreliable measurements from absent samples', () => {
  const s = signal([10, 10, 10, 10, 10, 10])
  s.channels[0].quality = s.timestampsMs.map(t => t >= 8000 ? 'unreliable' : 'good')
  assert.equal(analyze(s).status, 'Unreliable signal')
  assert.equal(analyze(signal([])).status, 'Insufficient data')
})
test('Distinguishes a weak response from a flat or absent baseline', () => {
  const r = [10, 10, 10, 10, 10, 10]
  const c = analyze(signal(r, [10, 10, 10, 10]))
  assert.equal(c.status, 'No measurable stress response')
  assert.equal(c.recoveryPercent, null)
  assert.equal(analyze(signal(r, undefined, [10, 10, 10, 10])).status, 'Insufficient data')
  assert.equal(analyze(signal(r, undefined, [null, null, null, null])).returnSec, null)
})
test('Changing band or hold changes classification without changing raw means', () => {
  const s = signal([12, 12, 12, 13, 13, 13])
  assert.equal(analyze(s).returnSec, null)
  assert.equal(analyze(s, { bandSD: 2 }).returnSec, 0)
  assert.equal(analyze(s, { bandSD: 2, holdSec: 4 }).returnSec, null)
  assert.equal(analyze(s).rest.mean, 12.5)
})
test('Rejects duplicate or interrupted pairs and preserves next stressor name', () => {
  assert.equal(cyclesFor([...phases, recovery]).pairs.length, 0)
  assert.equal(cyclesFor([...phases, { ...stress, cycle: 2, startTimeMs: 6000 }]).pairs.length, 0)
  const second = { ...phase('stress', 14, 18), cycle: 2, name: 'Second' }
  assert.equal(analyzeRecovery(signal([]), [...phases, second], base, settings).cycles[0].next, 'Second')
})
test('Rating gap inputs require actual in-phase measurements', () => {
  const ratings = { timestampsMs: [0, 4000, 8000], channels: [{ values: [2, 8, 5] }] }
  assert.equal(ratingRecovery(ratings, phases, base)[0].percent, 50)
  ratings.timestampsMs[2] = 14000
  assert.equal(ratingRecovery(ratings, phases, base)[0].percent, null)
  assert.equal(distanceReduction(10, 12, 7), -50)
  assert.equal(distanceReduction(10, 10, 10), null)
})
