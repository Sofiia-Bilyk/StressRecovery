import test from 'node:test'
import assert from 'node:assert/strict'

import { validateSignal } from '../src/validation/validateSignal.ts'

const signal = {
  id: 'test-signal',
  sessionId: 'test-session',
  type: 'HR',
  method: 'simulated',
  samplingRateHz: 1,
  timestampsMs: [0, 1000, 2000],
  isProcessed: false,
  channels: [
    {
      id: 'hr',
      name: 'HR',
      unit: 'bpm',
      values: [70, 75, 72],
    },
  ],
}

test('Accepts a valid signal', () => {
  const result = validateSignal(signal)

  assert.equal(result.isValid, true)
  assert.deepEqual(result.errors, [])
  assert.deepEqual(result.warnings, [])
})

test('Rejects duplicate timestamps', () => {
  const result = validateSignal({
    ...signal,
    timestampsMs: [0, 1000, 1000],
  })

  assert.equal(result.isValid, false)
})

test('Accepts irregular sampling', () => {
  const result = validateSignal({
    ...signal,
    samplingRateHz: null,
    timestampsMs: [0, 850, 2130],
  })

  assert.equal(result.isValid, true)
})

test('Preserves missing measurements', () => {
  const data = structuredClone(signal)
  data.channels[0].values[1] = null

  const original = structuredClone(data)
  const result = validateSignal(data)

  assert.equal(result.isValid, true)
  assert.equal(result.warnings.length, 1)
  assert.deepEqual(data, original)
})

test('Rejects mismatched measurement counts', () => {
  const data = structuredClone(signal)
  data.channels[0].values.pop()

  assert.equal(validateSignal(data).isValid, false)
})

test('Rejects invalid numerical measurements', () => {
  for (const value of [NaN, Infinity, -Infinity]) {
    const data = structuredClone(signal)
    data.channels[0].values[1] = value

    assert.equal(validateSignal(data).isValid, false)
  }
})
