import {test} from 'node:test'
import assert from 'node:assert/strict'
import {appendReading,conductance,edaSignal} from '../src/lab/pico.ts'
import {validateSignal} from '../src/validation/validateSignal.ts'

test('Pico calibration is bounded and preserves raw values separately',()=>{
  assert.equal(conductance(657).toFixed(2),'9.53')
  assert.equal(conductance(24759).toFixed(2),'2.00')
  const signal=edaSignal('test')
  for(const [t,v] of [[-1,42],[0,656],[50,10000],[50,300],[48,300],[100,24760]])appendReading(signal,t,v)
  assert.deepEqual(signal.timestampsMs,[0,50,100])
  assert.deepEqual(signal.channels[0].values,[null,conductance(10000),null])
  assert.deepEqual(signal.channels[1].values,[656,10000,24760])
  assert.ok(validateSignal(signal).isValid)
})
