import {test} from 'node:test'
import assert from 'node:assert/strict'
import {packet,fromPhone} from '../src/phone/protocol.ts'

const data={
  hr:75,raw:76,time:12,windowStart:1.8,sqi:87,reason:'',
  wave:[{t:11,v:1}],beats:[{t:11,ms:800,amp:5}],rmssd:null,sdnn:null,rr:null,regularity:null,
}
test('Only derived, allowlisted fields can enter the phone packet',()=>{
  const message=packet({...data,images:['private'],tiles:[123],landmarks:[1],sessionId:'private'},2)
  assert.equal(message.epoch,2)
  assert.deepEqual(message.value,{...data,beats:[{t:11,ms:800}]})
  assert.equal(fromPhone.safeParse(message).success,true)
})
test('Invalid estimates, timestamps and short HR windows fail closed',()=>{
  for(const bad of [{time:3},{hr:900},{windowStart:14},{sqi:101},{raw:NaN},{wave:[{t:2,v:Infinity}]}]){
    assert.equal(packet({...data,...bad},2),null)
  }
  assert.equal(packet({...data,hr:null,raw:null,sqi:null,reason:'No signal'},2).value.hr,null)
})
