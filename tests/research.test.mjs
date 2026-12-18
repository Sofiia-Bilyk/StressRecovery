import test from 'node:test'
import assert from 'node:assert/strict'
import { assemble, parseTable, csv } from '../src/research/data.ts'
import { restore } from '../src/research/backup.ts'
import { paired, repeated, processSignal } from '../src/research/math.ts'
import { explorePulse } from '../src/webcam/explore.ts'
import { experiment } from '../src/lab/protocol.ts'
import { ratingRecovery } from '../src/analysis/recoveryProfile.ts'

const sample = () => parseTable('study.csv', 'time,HR,EDA\n0,60,1\n500,70,\n1000,NA,3\n1500,140,4')
test('Self-report timestamps on phase boundaries use the adjacent assessment', () => {
  const phases = [
    'resting-baseline',
    'questionnaire',
    'stress',
    'questionnaire',
    'recovery',
    'questionnaire',
  ].map((type, i) => ({ type, startTimeMs: i * 1000, endTimeMs: i * 1000 + 1000, cycle: 1 }))
  const signal = {
    method: 'self-report',
    timestampsMs: [2000, 4000, 6000],
    channels: [{ values: [1, 9, 3] }],
  }
  assert.equal(ratingRecovery(signal, phases, phases[0])[0].percent, 75)
})
const bundle = () => assemble([sample()], 'Demo', 'P01', 'First', [])
test('Imports time series, preserves gaps, separates participants and reuses codes', () => {
  const { study, signals } = bundle()
  assert.equal(signals[0].samplingRateHz, 2)
  assert.deepEqual(signals[1].channels[0].values, [1, null, 3, 4])
  const again = assemble([sample()], 'Demo', 'P01', 'Next', [], study)
  assert.equal(again.study.participants.length, 1)
  const second = assemble([sample()], 'Demo', 'P02', 'Next', [], study)
  assert.equal(second.study.participants.length, 2)
  assert.equal(study.participants.length, 1)
  assert.ok(csv([['=A1', -5]]).startsWith("'=A1,-5"))
})
test('Rejects malformed numeric values, duplicated timestamps, empty channels and overlapping phases', () => {
  for (const body of ['0,4\n0,5', '0,abc\n1,2', '0,NA\n1,NA', '-1,2\n2,3'])
    assert.throws(() => assemble([parseTable('f', 'time,HR\n' + body)], 'S', 'P', '', []))
  const p = { name: 'A', startTimeMs: 0, endTimeMs: 900 }
  assert.throws(() => assemble([sample()], 'S', 'P', '', [p, p]))
})
test('Aligns independent recording starts and preserves acceleration axes', () => {
  const hr = parseTable('HR.csv', '1600000000\n1\n75\n80')
  const acc = parseTable('ACC.csv', '1600000001,1600000001,1600000001\n32,32,32\n1,2,3\n2,3,4')
  const { signals } = assemble([hr, acc], 'Study', 'P', '', [])
  assert.equal(signals.length, 4)
  assert.equal(signals[0].deviceName, 'HR.csv')
  assert.equal(signals[0].method, 'unknown')
  assert.deepEqual(signals[2].timestampsMs, [1000, 1031.25])
})
test('Restoring produces separate linked records and rejects corrupted references', () => {
  const original = { format: 'BaseLine-1', ...bundle() }
  const copy = restore(original)
  assert.notEqual(copy.study.id, original.study.id)
  assert.equal(copy.sessions[0].studyId, copy.study.id)
  assert.equal(copy.sessions[0].participantId, copy.study.participants[0].id)
  assert.equal(copy.signals[0].sessionId, copy.sessions[0].id)
  original.signals[0].sessionId = 'orphan'
  assert.throws(() => restore(original))
  const study = experiment()
  study.name = 'Lab'
  assert.deepEqual(
    restore({ format: 'BaseLine-1', study, sessions: [], signals: [] }).study.protocol,
    study.protocol,
  )
})
test('Processing does not mutate samples, bridge gaps or include the interval end', () => {
  const s = bundle().signals[0]
  const result = processSignal(s, 0, 0, 2000, 2, 100)
  assert.deepEqual(result.filtered.channels[0].values, [60, 65, null, null])
  assert.equal(result.artifacts, 1)
  assert.deepEqual(processSignal(s, 0, 500, 1500, 3, 0).raw.timestampsMs, [500, 1000])
  assert.deepEqual(s.channels[0].values, [60, 70, null, 140])
})
test('Paired inference uses participants and rejects degenerate contrasts', () => {
  const r = paired([
    [1, 2],
    [2, 4],
    [3, 6],
  ])
  assert.equal(r.test.dz, 2)
  assert.equal(r.r, 1)
  assert.ok(Math.abs(r.test.p - 0.0741799) < 0.000001)
  assert.ok(r.test.low < 0 && r.test.high > 4)
  assert.equal(
    paired([
      [1, 2],
      [2, 3],
    ]).test,
    null,
  )
  assert.equal(paired([]).test, null)
  const a = repeated([
    [1, 2, 3],
    [1, 3, 2],
    [2, 3, 4],
  ])
  // Condition SS = 14/3, error SS = 4/3, degrees of freedom 2 and 4.
  assert.ok(Math.abs(a.f - 7) < 1e-8)
  assert.ok(Math.abs(a.p - 4 / 81) < 1e-7)
  assert.equal(a.df2, 4)
})
test('Pulse exploration requires continuous good windows with strong amplitude modulation', () => {
  const t = Array.from({ length: 1801 }, (_, i) => (i * 1000) / 30)
  const c = {
    quality: t.map(() => 'good'),
    values: t.map(
      (x) => Math.sin(x * 0.002 * Math.PI) * (1 + 0.2 * Math.sin(x * 0.0004 * Math.PI)),
    ),
  }
  const signal = { channels: [c], timestampsMs: t }
  assert.equal(explorePulse(signal)[0].resp, 12)
  c.quality[10] = 'missing'
  assert.deepEqual(explorePulse(signal), [])
})
