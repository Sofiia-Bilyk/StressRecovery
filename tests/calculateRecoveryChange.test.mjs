import test from 'node:test'
import assert from 'node:assert/strict'

import { calculateRecoveryChange } from '../src/analysis/calculateRecoveryChange.ts'

test('Calculates recovery decrease', () => {
  assert.deepEqual(calculateRecoveryChange(100, 80), {
    absoluteChange: -20,
    percentageChange: -20,
  })
})

test('Calculates recovery increase', () => {
  assert.deepEqual(calculateRecoveryChange(100, 120), {
    absoluteChange: 20,
    percentageChange: 20,
  })
})

test('Handles zero stress mean', () => {
  assert.deepEqual(calculateRecoveryChange(0, 10), {
    absoluteChange: 10,
    percentageChange: null,
  })
})

test('Handles invalid recovery measurements', () => {
  for (const value of [null, NaN, Infinity, -Infinity]) {
    for (const pair of [[value, 100], [100, value]]) {
      assert.deepEqual(calculateRecoveryChange(...pair), {
        absoluteChange: null,
        percentageChange: null,
      })
    }
  }
})
