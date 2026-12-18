import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Pulse,spectrum,RegionalPulse,grade} from '../src/webcam/pulse.ts'
import {recorder} from '../src/webcam/record.ts'
import {compareReference} from '../src/webcam/compare.ts'
import {experiment} from '../src/lab/protocol.ts'
import {begin} from '../src/lab/run.ts'
import {validateSignal} from '../src/validation/validateSignal.ts'

function rgb(t,bpm) {
  const v=Math.sin(t*bpm*Math.PI/30000)
  return [150+v*.2,100+v,75+v*.1]
}

test('Causal color projection recovers synthetic frequencies at irregular frame times',()=>{
  for(const bpm of [48,72,99,144,170]) {
    const p=new Pulse()
    for(let i=0;i<480;i++){
      const t=i*1000/30+Math.sin(i)*4
      p.push(t,rgb(t,bpm))
    }
    assert.ok(p.bpm!==null && Math.abs(p.bpm-bpm)<=1, String(p.bpm))
    p.push(18000,rgb(18000,bpm))
    assert.equal(p.bpm,null)
  }
})

test('Flat, undersampled, out-of-band and common lighting signals are rejected',()=>{
  const p=new Pulse()
  for(let i=0;i<500;i++){
    const x=1+.02*Math.sin(i/5)
    p.push(i*35,[100*x,120*x,70*x])
  }
  assert.equal(p.bpm,null)
  for (const [rate, interval] of [[0,40],[200,40],[75,200]]) {
    const samples=Array.from({length:251},(_,i)=>({t:i*interval,value:.005*Math.sin(i*interval*rate*Math.PI/30000)}))
    assert.equal(spectrum(samples).bpm,null)
  }
})

test('Brief tracking interruptions are missing during loss, then recover without a new 12 second warmup',()=>{
  const run=begin(experiment())
  const rec=recorder(run)
  for(let t=0;t<=22000;t+=40){
    const lost=(t>=14880&&t<=15120)||(t>=19000&&t<20000)
    rec.read(t,lost?'Motion':rgb(t,72))
  }
  const hr=run.signals[0].channels[0].values
  assert.equal(hr[13],72)
  assert.equal(hr[14],null)
  assert.equal(hr[15],72)
  assert.equal(hr[19],null)
  assert.equal(hr[21],null)
})

test('Sparse dropouts do not erase clean signal but frequent interruptions fail coverage',()=>{
  for(const every of [3000,1000]){
    const p=new Pulse()
    for(let t=0;t<=16400;t+=40){
      if(t%every<160)p.interrupt(t,'tracking')
      else p.push(t,rgb(t,90))
    }
    assert.equal(p.bpm,every===3000?90:null)
  }
})

test('Camera signals align with the session and preserve missing segments',()=>{
  const run=begin(experiment())
  const rec=recorder(run)
  for(let t=0;t<16000;t+=40) rec.read(t,rgb(t,78))
  rec.read(16000,'face lost')
  rec.tick(19000)
  const [hr,wave]=run.signals
  assert.equal(hr.timestampsMs.length,19)
  assert.equal(hr.channels[0].values[0],null)
  assert.equal(hr.channels[0].values[14],78)
  assert.deepEqual(hr.channels[0].values.slice(-3),[null,null,null])
  assert.equal(wave.channels[0].values.at(-1),null)
  assert.ok(wave.channels[0].values.some(v=>v!==null))
  for(const signal of run.signals) assert.equal(validateSignal(signal).isValid,true)
  const report=compareReference(hr,'timestampMs,bpm\n1000,80\n13000,76\n14000,80\n18000,77')
  assert.equal(report.count,2)
  assert.equal(report.mae,2)
  assert.equal(report.rmse,2)
  assert.equal(report.bias,0)
  assert.throws(()=>compareReference(hr,'timestampMs,bpm\n13000,76\n13000,79'))
})

test('Regional tracking isolates glare, rejects missing data and reacquires a different cheek',()=>{
  const p=new RegionalPulse()
  for(let i=0;i<400;i++){
    const t=i*33
    p.push(t,{zones:[null,rgb(t,72),[100,100,100]]})
  }
  assert.equal(p.selected.bpm,72)
  assert.equal(grade(p.selected.bpm,p.selected.concentration),'Good')
  p.interrupt(14000,'Motion')
  assert.equal(p.selected.bpm,null)
  assert.equal(grade(null,0),'No signal')
  assert.equal(grade(null,.44),'Weak')
  assert.equal(grade(80,.6),'Moderate')
  for(let i=0;i<400;i++){
    const t=14100+i*33
    p.push(t,{zones:[null,null,rgb(t,90)]})
  }
  assert.equal(p.selected.bpm,90)
})
