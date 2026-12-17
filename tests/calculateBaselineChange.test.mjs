import test from 'node:test'
import assert from 'node:assert/strict'

import { calculateBaselineChange } from '../src/analysis/calculateBaselineChange.ts'

test('Calculates an increase', () => {
  assert.deepEqual(calculateBaselineChange(120, 100), {
    absoluteChange: 20,
    percentageChange: 20,
  })
})

test('Calculates a decrease', () => {
  assert.deepEqual(calculateBaselineChange(80, 100), {
    absoluteChange: -20,
    percentageChange: -20,
  })
})

test('Handles equal measurements', () => {
  assert.deepEqual(calculateBaselineChange(100, 100), {
    absoluteChange: 0,
    percentageChange: 0,
  })
})

test('Handles a zero baseline', () => {
  assert.deepEqual(calculateBaselineChange(10, 0), {
    absoluteChange: 10,
    percentageChange: null,
  })
})

test('Handles missing measurements', () => {
  for (const values of [[null, 100], [100, null]]) {
    assert.deepEqual(calculateBaselineChange(...values), {
      absoluteChange: null,
      percentageChange: null,
    })
  }
})

test('Rejects non-finite measurements', () => {
  for (const value of [NaN, Infinity, -Infinity]) {
    for (const pair of [[value, 100], [100, value]]) {
      assert.deepEqual(calculateBaselineChange(...pair), {
        absoluteChange: null,
        percentageChange: null,
      })
    }
  }
})
