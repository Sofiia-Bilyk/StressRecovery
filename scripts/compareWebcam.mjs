import assert from 'node:assert/strict'
import {RegionalPulse} from '../src/webcam/pulse.ts'
import {rolling,RateTracker} from '../src/webcam/v2/engine/rolling.ts'
import {defaults} from '../src/webcam/v2/engine/signal.ts'

// Same colors per region and capture times. No extra spatial information for V2.
export function replay(mode) {
  const legacy=new RegionalPulse(),kalman=new RateTracker(),frames=[],rows=[]
  let seed=17,angle=0
  const noise=()=>((seed=Math.imul(48271,seed)>>>0)/4294967296-.5)*.04
  for(let i=0;i<=60*30;i++){
    const t=i/30
    const bpm=mode==='step'&&t>20&&t<=40?96:72
    angle+=bpm*Math.PI/900
    const p=mode==='flat'?0:Math.sin(angle)
    const zones=[0,1,2].map(k=>mode==='flat'?[151,103,84]:[151+k+.38*p+noise(),103+p+noise(),84+.15*p+noise()])
    const reason=mode==='gap'&&t>25&&t<=28?'No face':''
    if(reason)legacy.interrupt(t*1000,reason)
    else legacy.push(t*1000,{zones})
    frames.push({t,x:.5,y:.5,light:122,motion:0,reason,z:zones,tiles:zones.map(rgb=>Array(6).fill(rgb))})
    if(frames.length>901)frames.shift()
    if(i&&i%30===0){
      const v=rolling(frames,{...defaults,correction:true},kalman)
      rows.push({t,bpm,legacy:legacy.selected.bpm,fusion:v.hr==null?null:v.raw,tracked:v.hr})
    }
  }
  return rows
}
for(const mode of ['step','flat','gap']){
  const rows=replay(mode)
  for(const key of ['legacy','fusion','tracked']){
    const available=rows.filter(r=>r[key]!=null)
    const delay=at=>available.find(r=>r.t>at&&Math.abs(r[key]-r.bpm)<=3)?.t-at
    console.log(mode,key,available.length,'/60','first',available[0]?.t,mode==='step'?[delay(20),delay(40)]:mode==='gap'?delay(28):'')
    if(mode==='flat')assert.equal(available.length,0)
    else assert.ok(available.length>0)
    if(mode==='gap')assert.ok(!available.some(r=>r.t>25&&r.t<=28))
  }
}
