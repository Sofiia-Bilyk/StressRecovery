import test from 'node:test'
import assert from 'node:assert/strict'
import {
  experiment, duplicate, duration, orderedPhases, prepareStudy, validate, isRecovery, phase, recommendations,
} from '../src/lab/protocol.ts'

function example() {
  return {...experiment(), name: 'Recovery'}
}

test('Default protocol covers two cycles with unique, timed phases', () => {
  const study = example()
  const {phases} = study.protocol
  assert.deepEqual(validate(study), [])
  assert.equal(new Set(phases.map(p => p.id)).size, 15)
  assert.equal(duration(phases), 870)
  phases[0].seconds += 10
  assert.equal(duration(phases), 880)
})

test('Counterbalancing swaps recovery instructions without changing the template', () => {
  const {protocol} = example()
  const recovery = i => orderedPhases(protocol, i).filter(isRecovery)
  assert.deepEqual(recovery(1), recovery(0).reverse())
  assert.deepEqual(recovery(2).map(p => p.kind), ['rest', 'breathing'])
  protocol.order = 'Randomized'
  assert.equal(orderedPhases(protocol, 0, () => 0)[6].kind, 'breathing')
  assert.equal(orderedPhases(protocol, 0, () => 0.9)[6].kind, 'rest')
  protocol.order = 'Fixed'
  assert.deepEqual(recovery(1), recovery(0))
})

test('Study round trip retains conditions and template reuse excludes identities', () => {
  const study = prepareStudy(example())
  study.protocol.participantCode = 'P1'
  study.participants.push({code:'P1'})
  assert.deepEqual(study.conditions.map(c => c.id), ['rest', 'breathing'])
  assert.deepEqual(experiment(structuredClone(study)), study)
  const copy = duplicate(study)
  assert.notEqual(copy.id, study.id)
  assert.equal(copy.protocol.participantCode, '')
  assert.deepEqual(copy.participants, [])
  copy.protocol.phases.pop()
  assert.equal(study.protocol.phases.length, 15)
})

test('Only the camera and phase errors block an unpaired design', () => {
  const study = example()
  study.protocol.phases.splice(1,1)
  study.protocol.phases[0].seconds = 0
  study.protocol.phases = study.protocol.phases.filter(p => p.kind !== 'rest')
  const errors = validate(study).join(' ')
  assert.match(errors, /webcam/)
  assert.match(errors, /seconds/)
  assert.equal(validate(study).length,2)
  assert.match(recommendations(study.protocol).join(' '),/paired tasks/)
  study.protocol.phases = []
  assert.ok(validate(study).length)
})

test('Consent plus breathing runs with no task, debrief, baseline or research metadata',()=>{
  const s=example()
  s.hypothesis=s.researchQuestion=''
  s.protocol.measurements=[]
  s.protocol.deadline=0
  s.protocol.phases=['welcome','breathing'].map(phase)
  assert.deepEqual(validate(s),[])
  s.protocol.measurements=['Estimated heart rate']
  assert.match(validate(s).join(' '),/calibration/)
  s.protocol.phases.splice(1,0,phase('calibration'))
  assert.deepEqual(validate(s),[])
  s.protocol.phases.pop()
  assert.match(validate(s).join(' '),/active experimental/)
  s.protocol.phases.shift()
  assert.match(validate(s).join(' '),/consent/)
})
