import {test} from 'node:test'
import assert from 'node:assert/strict'
import {v2Recorder} from '../src/webcam/v2/record.ts'
import {validateSignal} from '../src/validation/validateSignal.ts'

function reading(time){
  return {time,windowStart:time-10,hr:73,raw:78,sqi:85,reason:'',wave:[{t:time-.6,v:1}],
    beats:[{t:time-.7,ms:810}],rr:12,regularity:85,sdnn:29,rmssd:30}
}
test('V2 uses window end, gates transitions, separates tracked HR and preserves secondary clocks',()=>{
  const run={signals:[],session:{id:'run',phases:[{startTimeMs:0},{startTimeMs:12000}]}}
  const out=v2Recorder(run,[])
  for(let i=1;i<=24;i++){
    out.tick(i*1000)
    if(i>=11)out.write(reading(i),i*1000+200)
  }
  const [hr,bvp,ibi,rr]=run.signals
  const c=id=>hr.channels.find(c=>c.id===id).values
  assert.equal(hr.timestampsMs[10],11000)
  assert.equal(c('HR')[10],78)
  assert.equal(c('kalman')[10],73)
  assert.equal(c('delayMs')[10],200)
  // Windows that began in the previous phase are kept and flagged.
  assert.deepEqual(c('HR').slice(11,21),Array(10).fill(78))
  assert.deepEqual(c('crossPhase').slice(11,21),Array(10).fill(1))
  assert.equal(c('HR')[21],78)
  assert.equal(c('crossPhase')[21],0)
  assert.equal(rr.channels[0].values.at(-1),12)
  assert.equal(bvp.timestampsMs.at(-1),23400)
  assert.equal(ibi.timestampsMs.at(-1),23300)
  for(const s of run.signals)assert.ok(validateSignal(s).isValid)
})
test('V2 rejects delayed, conflicting, low quality and unconfirmed estimates and never fills stale HR',()=>{
  const run={signals:[],session:{id:'run',phases:[{startTimeMs:0}]}}
  const out=v2Recorder(run,[])
  out.write(reading(11),12500)
  out.write({...reading(12),reason:'Analysis windows disagree'},12200)
  out.write({...reading(13),sqi:40,reason:'Weak pulse signal'},13200)
  out.write({...reading(14),hr:null},14200)
  out.finish(16000)
  assert.deepEqual(run.signals[0].channels[0].values,Array(16).fill(null))
  assert.equal(run.signals[2].timestampsMs.length,0)
})
