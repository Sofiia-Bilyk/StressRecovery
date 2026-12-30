import {Tracker} from './engine/tracking'
import {defaults,type Frame} from './engine/signal'
import {guidance} from './engine/guidance'
import {planWindow} from './engine/windows'
import {ModelRunner} from './engine/modelRunner'
import {hybridRate,networks} from './engine/neural'
import type {Reading} from './record'

const options={...defaults,correction:true,tracking:true}

// All frame and worker times are seconds relative to the active clock.
export function pipeline(files:File[], clock:()=>number, accept:(r:Reading,now:number)=>void, fail:()=>void){
  const worker=new Worker(new URL('./workers/analyze.ts',import.meta.url),{type:'module'})
  const runner=new ModelRunner()
  runner.names=networks.filter(name=>files.some(f=>f.name===name+'.onnx'))
  runner.localFiles=files
  void runner.start()
  let tracker=new Tracker()
  const frames:Frame[]=[]
  let current:Reading|undefined
  let epoch=0,busy=false,next=1,invalid=-1,lastGood=-1
  let hint='',pending='',since=0
  function clear(){
    epoch++
    frames.length=0
    current=undefined
    tracker=new Tracker()
    worker.postMessage({clear:true})
    runner.clear()
    next=1
    invalid=lastGood=-1
    hint=pending=''
  }
  // Move buffered frames onto a new clock, for example from calibration time
  // to session time, so the session starts with a full window. In-flight
  // results on the old clock are dropped.
  function rebase(offset:number){
    if(!Number.isFinite(offset))return clear()
    epoch++
    busy=false
    for(const f of frames)f.t+=offset
    next+=offset
    if(invalid>=0)invalid+=offset
    if(lastGood>=0)lastGood+=offset
    since+=offset
    current=undefined
    runner.clear()
    worker.postMessage({shift:offset})
  }
  worker.onerror=fail
  worker.onmessage=({data:r}:{data:Reading})=>{
    busy=false
    const now=clock()
    if(r.epoch!==epoch || !Number.isFinite(now) || r.time<=invalid || now-r.time>1.4)return
    if(runner.names.length && r.hr!=null && runner.names.every(n=>{
      const result=runner.results[n]
      return result?.hr!=null && Math.abs(r.time-result.time)<=0.85
    }))r.agreement=Number(hybridRate(r.hr,r.time,runner.names,runner.results)!==null)
    current=r
    accept(r,now)
  }
  function read(video:HTMLVideoElement,model:Parameters<Tracker['sample']>[1],t:number){
    const last=frames.at(-1)
    if(!Number.isFinite(t)||t<0||(last&&t<=last.t))return
    const {frame,overlay}=tracker.sample(video,model,t)
    frames.push(frame)
    while(t-frames[0].t>30)frames.shift()
    const recent=frames.slice(-120).filter(f=>t-f.t<=2)
    const span=t-recent[0].t
    const fps=Math.round((recent.length-1)/(span||1))
    if(span>1 && fps<15){frame.reason='Close other camera apps';frame.recoverable=false}
    if(frame.reason){
      current=undefined
      invalid=t
      runner.clear()
    }else{
      if(lastGood>=0 && t-lastGood>.35){
        current=undefined
        invalid=t-1e-6
        worker.postMessage({clear:true})
        runner.clear()
      }
      lastGood=t
      if(runner.names.length){
        try{runner.sample(tracker,overlay,t,options)}catch{runner.stop();runner.status='Model unavailable'}
      }
    }
    if(t>=next&&!busy){
      next=Math.floor(t)+1
      if(frame.reason)worker.postMessage({clear:true})
      else{
        busy=true
        worker.postMessage({frames,options,epoch})
      }
    }
    if(current && t-current.time>1.6)current=undefined
    const message=guidance(frame,current)
    if(message!==pending){pending=message;since=t}
    if(!hint||t-since>.25||frame.reason||!current?.hr)hint=message
    const ready=!!current?.hr && fps>=15
    return {ready,quality:ready?(current!.sqi!>=75?'Good':'Moderate'):current?.sqi?'Weak':'No signal',
      message:hint+' · '+fps+' fps'+(current?.sqi!=null?' · SQI '+current.sqi+'/100':'')+
        (files.length?' · Neural check: '+runner.status:''),
      progress:()=>planWindow(frames).progress,polys:overlay.polys}
  }
  return {read,clear,rebase,names:runner.names,stop:()=>{epoch++;worker.terminate();runner.stop();frames.length=0}}
}
