import test from 'node:test'
import assert from 'node:assert/strict'

import { pairRecoveryPhases } from '../src/analysis/pairRecoveryPhases.ts'

const stress = {
  type: 'stress',
  cycle: 1,
  startTimeMs: 0,
  endTimeMs: 1000,
}

const recovery = {
  type: 'recovery',
  cycle: 1,
  startTimeMs: 1000,
  endTimeMs: 2000,
}

test('Pairs matching phases', () => {
  assert.deepEqual(pairRecoveryPhases([stress, recovery]), [
    { cycle: 1, stress, recovery },
  ])
})

test('Rejects mismatched cycles', () => {
  assert.deepEqual(
    pairRecoveryPhases([stress, { ...recovery, cycle: 2 }]),
    []
  )
})

test('Rejects overlapping phases', () => {
  assert.deepEqual(
    pairRecoveryPhases([stress, { ...recovery, startTimeMs: 500 }]),
    []
  )
})

test('Skips incomplete recovery phases', () => {
  assert.deepEqual(
    pairRecoveryPhases([stress, { ...recovery, endTimeMs: null }]),
    []
  )
})
