import {test} from 'node:test'
import assert from 'node:assert/strict'
import {FingertipPulse,lensRegions} from '../src/phone/fingertip.ts'
import {packet} from '../src/phone/protocol.ts'
import {v2Recorder} from '../src/webcam/v2/record.ts'

function collect(engine, start, duration, color, fps=30) {
  const readings=[]
  for(let i=0;i<duration*fps;i++){
    const t=start+i/fps
    const r=engine.read(t,[color(t)])
    if(r)readings.push(r)
  }
  return readings
}
const pulse=t=>[255,64+Math.sin(2*Math.PI*1.5*t),36]

test('Uneven torch exposure retains the pulse from unclipped regions',()=>{
  const engine=new FingertipPulse()
  const pixels=new Uint8ClampedArray(16*16*4)
  for(let frame=0;frame<=360;frame++){
    const t=frame/30
    for(let i=0;i<256;i++)pixels.set(i<128?[255,255,220,255]:[...pulse(t),255],i*4)
    const reading=engine.read(t,lensRegions(pixels))
    if(frame===360)assert.ok(Math.abs(reading.hr-90)<=1)
  }
  engine.read(13,[[10,10,10]])
  assert.match(engine.message,/Too dark/)
  assert.equal(engine.ready,false)
  engine.read(14,[[255,0,0]])
  assert.match(engine.message,/exposure/)
})

test('Contact PPG recovers synthetic 90 bpm from green with saturated red and retains phase boundaries',()=>{
  const readings=collect(new FingertipPulse(),0,24,pulse)
  const run={signals:[],session:{id:'run',phases:[{startTimeMs:0},{startTimeMs:12000}]}}
  const recorder=v2Recorder(run,[],'fingertip')
  assert.ok(readings.length>=10)
  for(const r of readings){
    assert.ok(Math.abs(r.hr-90)<=1)
    assert.ok(r.time>=10)
    assert.ok(packet(r,1))
    recorder.write(r,r.time*1000+100)
  }
  assert.deepEqual(run.signals.map(s=>s.type),['HR','BVP'])
  const hr=run.signals[0]
  assert.equal(hr.method,'contact-ppg')
  assert.ok(hr.channels[0].values.at(-1)>0)
  // Windows that began in the previous phase are kept and flagged.
  const flags=hr.channels.find(c=>c.id==='crossPhase').values
  assert.ok(hr.channels[0].values.slice(11,21).every(v=>v>0))
  assert.ok(flags.slice(11,21).every(v=>v===1))
  assert.equal(flags.at(-1),0)
})

test('Flat, clipped, conflicting, uncovered and slow input cannot produce accepted rates',()=>{
  for(const [rgb,fps] of [
    [()=>[180,70,20],30],[()=>[255,255,200],30],[()=>[60,90,70],30],
    [t=>[180+2*Math.sin(2*Math.PI*1.1*t),64+Math.sin(2*Math.PI*1.8*t),36],30],[pulse,10],
    [t=>[255,64+Math.sin(2*Math.PI*3.3*t),36],30]
  ]){
    const engine=new FingertipPulse()
    assert.ok(collect(engine,0,14,rgb,fps).every(r=>r.hr===null && !r.wave.length))
    assert.equal(engine.ready,false)
  }
})
test('Contact loss and time gaps require a fresh window',()=>{
  const engine=new FingertipPulse()
  collect(engine,0,12,pulse)
  engine.read(12,[[50,70,65]])
  assert.equal(engine.ready,false)
  assert.equal(collect(engine,13,9,pulse).length,0)
  assert.equal(collect(engine,23,9,pulse).length,0)
  assert.ok(collect(engine,32,3,pulse).some(r=>r.hr!==null))
})
