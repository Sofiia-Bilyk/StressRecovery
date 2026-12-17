import test from 'node:test'
import assert from 'node:assert/strict'
import { calculateRecoveryDistance } from '../src/analysis/calculateRecoveryDistance.ts'

for (const [name, base, end, expected] of [
  ['above baseline', 100, 120, 20],
  ['below baseline', 100, 80, 20],
  ['equal measurements', 100, 100, 0],
  ['zero baseline', 0, 15, 15],
  ['negative measurements', -5, 3, 8],
]) {
  test('Recovery distance with ' + name, () => {
    assert.equal(calculateRecoveryDistance(base, end), expected)
  })
}

test('Recovery distance excludes invalid measurements', () => {
  for (const value of [null, NaN, Infinity, -Infinity]) {
    assert.equal(calculateRecoveryDistance(value, 100), null)
    assert.equal(calculateRecoveryDistance(100, value), null)
  }
})
