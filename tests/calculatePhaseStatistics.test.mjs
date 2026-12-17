import test from 'node:test'
import assert from 'node:assert/strict'

import { calculatePhaseStatistics } from '../src/analysis/calculatePhaseStatistics.ts'

function calculate(values, start = 0, end = values.length) {
  return calculatePhaseStatistics(
    {
      type: 'HR',
      timestampsMs: values.map((_, i) => i * 1000),
      channels: [{ unit: 'bpm', values }],
    },
    {
      name: 'Test phase',
      startTimeMs: start * 1000,
      endTimeMs: end * 1000,
    }
  )
}

test('Calculates descriptive statistics', () => {
  const result = calculate([10, 20, 30])

  assert.equal(result.mean, 20)
  assert.equal(result.standardDeviation, 10)
  assert.equal(result.min, 10)
  assert.equal(result.max, 30)
})

test('Excludes missing measurements', () => {
  const result = calculate([10, null, 20, NaN, 30])

  assert.equal(result.count, 3)
  assert.equal(result.missing, 2)
  assert.equal(result.mean, 20)
})

test('Respects phase boundaries', () => {
  const result = calculate([10, 20, 30, 40], 1, 3)

  assert.equal(result.count, 2)
  assert.equal(result.mean, 25)
})

test('Handles constant measurements', () => {
  assert.equal(calculate([5, 5, 5]).standardDeviation, 0)
})

test('Handles insufficient samples', () => {
  assert.equal(calculate([5]).standardDeviation, null)
})

test('Handles entirely missing measurements', () => {
  const result = calculate([null, null])

  assert.equal(result.mean, null)
  assert.equal(result.standardDeviation, null)
  assert.equal(result.count, 0)
})
