import {useEffect,useRef,useState} from 'react'
import {appendReading,conductance,edaSignal,streamPico} from './pico'
import type {begin} from './run'

export function usePico(){
  const controller=useRef<AbortController|null>(null)
  const record=useRef<((at:number,v:number)=>void)|null>(null)
  const [state,setState]=useState<'idle'|'connecting'|'live'|'lost'>('idle')
  const [counts,setCounts]=useState(0)
  const [trace,setTrace]=useState<{at:number,g:number|null}[]>([])
  useEffect(()=>{
    const stop=()=>controller.current?.abort()
    window.addEventListener('pagehide',stop)
    return ()=>{stop();window.removeEventListener('pagehide',stop)}
  },[])
  function stop(){
    record.current=null
    controller.current?.abort()
    controller.current=null
    setState('idle')
    setTrace([])
  }
  async function connect(){
    stop()
    const link=new AbortController()
    controller.current=link
    setState('connecting')
    let last=-Infinity
    try{
      await streamPico(link.signal,(at,v)=>{
        if(link.signal.aborted)return
        record.current?.(at,v)
        if(record.current)return
        if(at-last>=200){
          setTrace(points=>[...points.filter(p=>at-p.at<15000),{at,g:conductance(v)}])
          setCounts(v)
          setState('live')
          last=at
        }
      })
    }catch{ /* Cancellation and USB errors both allow retry or skip. */ }
    if(!link.signal.aborted)setState('lost')
  }
  function start(run:ReturnType<typeof begin>,elapsed:(at:number)=>number|null){
    if(state!=='live')return
    setTrace([])
    const signal=edaSignal(run.session.id)
    run.session.events.push({id:crypto.randomUUID(),type:'eda-consent',timestampMs:0,description:'Optional Pico GSR enabled'})
    record.current=(at,v)=>{
      const t=elapsed(at)
      if(t===null||t<0)return
      if(!signal.timestampsMs.length)run.signals.push(signal)
      appendReading(signal,t,v)
    }
  }
  const g=conductance(counts)
  const message=state==='lost'?'Pico unavailable or disconnected. Check USB and close other serial apps.':
    state==='connecting'?'Waiting for Pico readings…':state==='live'?
    (g===null?'Outside calibration range · raw counts only':g.toFixed(2)+' µS · '+(1000/g).toFixed(1)+' kΩ')+' · '+counts+' counts':''
  return {state,connect,stop,start,message,trace}
}
