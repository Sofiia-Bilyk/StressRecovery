import type {Signal} from '../types/signal'
import type {ExperimentalPhase} from '../types/session'

export interface BandWindow {id:number,start:number,end:number,channels:(number|null)[]}
export interface Snapshot {stream:string|null,demo:boolean,now:number,windows:BandWindow[]}

export function bandSignal(sessionId:string):Signal {
  return {
    id:crypto.randomUUID(),sessionId,type:'EMG',method:'wearable',deviceName:'Meta Neural Band',
    isProcessed:true,samplingRateHz:8,timestampsMs:[],
    processingDescription:'125 ms non-overlapping centered RMS per channel (256 samples at nominal 2048 Hz). Mean requires all eight channels. Window end aligned by host receipt time. Flat or rail-hit channels excluded. Uncalibrated, contact and movement artifacts possible.',
    channels:['Mean RMS',...Array.from({length:8},(_,i)=>'Channel '+(i+1)+' RMS')].map((name,i)=>({
      id:i?'emg'+i:'emg-rms',name,unit:'ADC counts',values:[],quality:[],
    })),
  }
}

export function appendBand(signal:Signal,phases:ExperimentalPhase[],w:BandWindow,elapsed:(at:number)=>number|null){
  const start=elapsed(w.start),end=elapsed(w.end)
  if(start===null || end===null || start<0 || end<start || end-start>200 ||
    end<=(signal.timestampsMs.at(-1)??-1) ||
    !phases.some(p=>start>=p.startTimeMs && end<(p.endTimeMs??Infinity)))return false
  const mean=w.channels.every(v=>v!==null)?w.channels.reduce((a,b)=>a+b,0)/8:null
  signal.timestampsMs.push(end)
  ;[mean,...w.channels].forEach((value,i)=>{
    signal.channels[i].values.push(value)
    signal.channels[i].quality!.push(value===null?'missing':'unknown')
  })
  return true
}

// The reader and browser have different monotonic clock origins. Estimate
// their offset from the lowest-latency local request in each minute.
export function bandClock(){
  let best=Infinity,offset=0,until=0,last=0,stream:string|null=null
  return (s:Snapshot,before:number,after:number)=>{
    if(typeof s.demo!=='boolean'||!Number.isFinite(s.now)||!Array.isArray(s.windows)||s.windows.length>16 ||
      (stream && s.stream!==stream))throw Error('Reader stopped or changed. Reconnect before starting.')
    if(!s.stream)return []
    stream=s.stream
    if(after>=until){best=Infinity;until=after+60000}
    if(after-before>150)return []
    if(after-before<best){
      best=after-before
      offset=(before+after)/2-s.now
    }
    const fresh:BandWindow[]=[]
    for(const w of s.windows){
      if(!Number.isSafeInteger(w.id)||!Number.isFinite(w.start)||!Number.isFinite(w.end)||
        w.end<w.start||w.end>s.now||!Array.isArray(w.channels)||w.channels.length!==8||
        !w.channels.every(v=>v===null||(Number.isFinite(v)&&v>0&&v<=32768)))throw Error('Invalid EMG data.')
      if(w.id<=last || w.end+offset>after)continue
      last=w.id
      if(s.now-w.end<1500)fresh.push({...w,start:w.start+offset,end:w.end+offset})
    }
    return fresh
  }
}
