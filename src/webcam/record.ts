import type {Signal} from '../types/signal'
import type {begin} from '../lab/run'
import {RegionalPulse, type RGB, type Regions} from './pulse.ts'

export function recorder(run: ReturnType<typeof begin>) {
  const pulse = new RegionalPulse()
  function signal(type: 'HR'|'BVP', name: string, unit: string): Signal {
    return {
      id:crypto.randomUUID(), sessionId:run.session.id, method:'webcam-rppg', type,
      timestampsMs:[], samplingRateHz:type==='HR'?1:null, isProcessed:true,
      deviceName:'Webcam · experimental estimate',
      processingDescription:'Adaptive regional selection · causal POS 1.6 s · trailing 10 s spectrum · experimental quality limits',
      channels:[{id:type,name,unit,values:[],quality:[]}],
    }
  }
  const hr=signal('HR','Estimated heart rate','bpm')
  hr.channels.push({id:'concentration',name:'Spectral concentration',unit:'fraction',values:[]})
  const wave=signal('BVP','Relative pulse estimate','a.u.')
  run.signals.push(hr,wave)
  run.session.notes='Experimental webcam rPPG. No frames retained. Times exclude interruptions.'
  let next=1000, last=-Infinity
  function add(s: Signal, t: number, value: number|null) {
    s.timestampsMs.push(t)
    s.channels[0].values.push(value)
    s.channels[0].quality!.push(value===null?'missing':'good')
  }
  function gap(reason: string,at?:number) {
    if(at===undefined)pulse.reset(reason)
    else pulse.interrupt(at,reason)
    const t=wave.timestampsMs.at(-1)
    if (t!==undefined && wave.channels[0].values.at(-1)!=null) add(wave,t+.001,null)
  }
  function tick(t: number) {
    if (t-last>150 && pulse.tracking) gap('Frame loss',t)
    while (next<=t) {
      const valid = next-last<=150 && last<=next
      add(hr,next,valid?pulse.selected.bpm:null)
      hr.channels[1].values.push(valid && pulse.selected.check!==-Infinity?pulse.selected.concentration:null)
      next+=1000
    }
  }
  return {
    tick,gap,
    read(t: number, sample: RGB|Regions|string) {
      if (t<=last || t<0) return
      tick(t)
      last=t
      if (typeof sample==='string') {
        gap(sample,t)
        return
      }
      const value=pulse.push(t,sample)
      add(wave,t,pulse.selected.bpm===null?null:value)
    },
  }
}
